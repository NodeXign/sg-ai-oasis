import { NextRequest, NextResponse } from 'next/server';
import {
  CACHE_HEADERS_NO_STORE,
  CORS_HEADERS,
  JOB_FUNCTIONS,
  JOB_SENIORITIES,
  PRESET_KEYWORD_IDS,
  PublicApiError,
  SITE_URL,
  clampInt,
  evaluateEventGoNoGo,
  fetchPublicRecord,
  parseLang,
  queryHiringHosts,
  queryOpenJobs,
  queryUpcomingEvents,
  searchPublicCatalog,
  type WeightInput,
} from '@/lib/public-api';

export const dynamic = 'force-dynamic';

const SERVER_INFO = {
  name: 'sg-ai-oasis',
  version: '1.0.0',
};

const SUPPORTED_PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'] as const;
const DEFAULT_PROTOCOL_VERSION = '2025-03-26';

const SERVER_INSTRUCTIONS =
  'Read-only SG AI Oasis server for Singapore AI events, open AI/tech jobs (Singapore & Remote Global), hiring-host linkage, and deterministic Go/No-Go event scoring. Preserve original event/job titles untranslated, always surface official registration or careers URLs, and note that attending an event does not guarantee a referral or interview.';

interface McpToolDef {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: {
    readOnlyHint: boolean;
    destructiveHint: boolean;
    idempotentHint: boolean;
    openWorldHint: boolean;
  };
}

const MCP_TOOLS: McpToolDef[] = [
  {
    name: 'list_upcoming_events',
    title: 'List Upcoming Singapore AI Events',
    description:
      'List upcoming public AI events in Singapore (default next 7 days, max 60), sorted chronologically with MRT walking proximity, registration status, official links, and linked hiring companies.',
    inputSchema: {
      type: 'object',
      properties: {
        days: {
          type: 'integer',
          minimum: 1,
          maximum: 60,
          default: 7,
          description: 'Number of days ahead to query (1-60). Default is 7.',
        },
        q: {
          type: 'string',
          description: 'Optional case-insensitive filter on title, organiser, venue, tags, or company.',
        },
        hiringOnly: {
          type: 'boolean',
          default: false,
          description: 'If true, return only events where at least one actively hiring company is linked.',
        },
        freeOnly: {
          type: 'boolean',
          default: false,
          description: 'If true, return only free events.',
        },
        inPersonOnly: {
          type: 'boolean',
          default: false,
          description: 'If true, exclude online-only events.',
        },
        sourceId: {
          type: 'string',
          description: 'Optional source calendar ID filter.',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 100,
          default: 25,
          description: 'Max events to return (1-100). Default is 25.',
        },
        lang: {
          type: 'string',
          enum: ['en', 'zh'],
          default: 'en',
          description: 'Locale for date labels, summaries, and links.',
        },
      },
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: 'search_jobs',
    title: 'Search Verified Open AI & Tech Jobs',
    description:
      'Search verified open roles in Singapore and Remote Global from tracked companies (Supabase, Temus, Anthropic, OpenAI, etc.). Preserves original job titles and direct official apply URLs.',
    inputSchema: {
      type: 'object',
      properties: {
        company: {
          type: 'string',
          description: 'Company ID or partial name (e.g. "supabase", "temus", "openai").',
        },
        category: {
          type: 'string',
          enum: JOB_FUNCTIONS,
          description: 'Role function category.',
        },
        seniority: {
          type: 'string',
          enum: JOB_SENIORITIES,
          description: 'Role seniority level.',
        },
        aiOnly: {
          type: 'boolean',
          default: false,
          description: 'If true, restrict to AI-related roles.',
        },
        remoteGlobal: {
          type: 'boolean',
          default: false,
          description: 'If true, restrict to remote-eligible / Remote Global roles.',
        },
        q: {
          type: 'string',
          description: 'Keyword search across title, roleFamily, location, and company.',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 100,
          default: 30,
          description: 'Max roles to return (1-100). Default is 30.',
        },
      },
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: 'list_hiring_hosts',
    title: 'List Hiring Companies Showing Up at Upcoming Events',
    description:
      'Find upcoming Singapore AI events where an actively hiring company is the host or featured participant, returning matching events and sample open roles.',
    inputSchema: {
      type: 'object',
      properties: {
        days: {
          type: 'integer',
          minimum: 1,
          maximum: 60,
          default: 14,
          description: 'Lookahead window in days (1-60). Default is 14.',
        },
        q: {
          type: 'string',
          description: 'Optional filter on company name, sector, or event title.',
        },
        lang: {
          type: 'string',
          enum: ['en', 'zh'],
          default: 'en',
          description: 'Locale for date labels and links.',
        },
      },
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: 'evaluate_event_gonogo',
    title: 'Evaluate Event with Go/No-Go Decision Engine',
    description:
      'Deterministically evaluate whether an upcoming event is GO, EDGE, or NOT GO based on interest keywords and priority weights across Learning, Networking, and Career Alignment, plus estimated commute/event hours.',
    inputSchema: {
      type: 'object',
      properties: {
        eventId: {
          type: 'string',
          description: 'Exact event ID from list_upcoming_events.',
        },
        eventQuery: {
          type: 'string',
          description: 'Substring match against event title or organiser when eventId is omitted.',
        },
        presetKeywords: {
          type: 'array',
          items: { type: 'string', enum: PRESET_KEYWORD_IDS },
          description: 'Preset interest topic IDs (e.g. llm_agents, ai_eng, job_search, startups_vc).',
        },
        customKeywords: {
          type: 'array',
          items: { type: 'string' },
          description: 'Additional free-text interest keywords.',
        },
        weights: {
          type: 'object',
          description:
            'Optional non-negative priority weights (auto-normalized to 1.0). Default: learning=0.5, networking=0.15, career=0.35.',
          properties: {
            learning: { type: 'number', minimum: 0 },
            networking: { type: 'number', minimum: 0 },
            career: { type: 'number', minimum: 0 },
          },
          additionalProperties: false,
        },
        lang: {
          type: 'string',
          enum: ['en', 'zh'],
          default: 'en',
          description: 'Language for rationale and reflection prompt.',
        },
      },
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: 'search',
    title: 'Search SG AI Oasis Catalog (ChatGPT Compatible)',
    description:
      'Unified read-only search across upcoming Singapore AI events, indexed communities, and verified open jobs. Returns `{ results: [{ id, title, url }] }` compatible with ChatGPT remote MCP connectors and deep research.',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Search query (e.g. "Claude", "Supabase", "AI Tinkerers", "agent").',
        },
      },
      required: ['query'],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: 'fetch',
    title: 'Fetch SG AI Oasis Record (ChatGPT Compatible)',
    description:
      'Fetch full details for a single event, community, or open job ID returned by `search` (`event:<id>`, `community:<id>`, or `job:<id>`). Compatible with ChatGPT remote MCP connectors and deep research.',
    inputSchema: {
      type: 'object',
      properties: {
        id: {
          type: 'string',
          description: 'Exact record identifier returned by `search`.',
        },
      },
      required: ['id'],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
];

type JsonRpcId = string | number | null;

interface JsonRpcRequest {
  jsonrpc?: unknown;
  id?: JsonRpcId;
  method?: unknown;
  params?: unknown;
}

function jsonRpcSuccess(id: JsonRpcId, result: unknown) {
  return { jsonrpc: '2.0', id, result };
}

function jsonRpcError(id: JsonRpcId, code: number, message: string, data?: unknown) {
  return {
    jsonrpc: '2.0',
    id,
    error: data !== undefined ? { code, message, data } : { code, message },
  };
}

function asObj(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

function asBool(v: unknown): boolean {
  return v === true || v === 'true' || v === 1;
}

function asString(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim() !== '' ? v.trim() : undefined;
}

function asStringArray(v: unknown): string[] | undefined {
  if (!Array.isArray(v)) return undefined;
  return v.filter((x): x is string => typeof x === 'string' && x.trim() !== '');
}

async function handleToolCall(params: Record<string, unknown>) {
  const name = typeof params.name === 'string' ? params.name : '';
  const args = asObj(params.arguments);

  try {
    let payload: unknown;
    switch (name) {
      case 'list_upcoming_events':
        payload = await queryUpcomingEvents({
          days: clampInt(args.days, 1, 60, 7),
          q: asString(args.q),
          hiringOnly: asBool(args.hiringOnly),
          freeOnly: asBool(args.freeOnly),
          inPersonOnly: asBool(args.inPersonOnly),
          sourceId: asString(args.sourceId),
          limit: clampInt(args.limit, 1, 100, 25),
          lang: parseLang(args.lang, 'en'),
        });
        break;

      case 'search_jobs':
        payload = await queryOpenJobs({
          company: asString(args.company),
          category: asString(args.category),
          seniority: asString(args.seniority),
          aiOnly: asBool(args.aiOnly),
          remoteGlobal: asBool(args.remoteGlobal),
          q: asString(args.q),
          limit: clampInt(args.limit, 1, 100, 30),
        });
        break;

      case 'list_hiring_hosts':
        payload = await queryHiringHosts({
          days: clampInt(args.days, 1, 60, 14),
          q: asString(args.q),
          lang: parseLang(args.lang, 'en'),
        });
        break;

      case 'evaluate_event_gonogo': {
        const wObj = asObj(args.weights);
        const weights: WeightInput | undefined =
          args.weights !== undefined
            ? {
                learning: typeof wObj.learning === 'number' ? wObj.learning : undefined,
                networking: typeof wObj.networking === 'number' ? wObj.networking : undefined,
                career: typeof wObj.career === 'number' ? wObj.career : undefined,
              }
            : undefined;
        payload = await evaluateEventGoNoGo({
          eventId: asString(args.eventId),
          eventQuery: asString(args.eventQuery),
          presetKeywords: asStringArray(args.presetKeywords),
          customKeywords: asStringArray(args.customKeywords),
          weights,
          lang: parseLang(args.lang, 'en'),
        });
        break;
      }

      case 'search':
        payload = await searchPublicCatalog(asString(args.query) ?? '');
        break;

      case 'fetch':
        payload = await fetchPublicRecord(asString(args.id) ?? '');
        break;

      default:
        throw new PublicApiError(400, `Unknown tool "${name}".`, {
          availableTools: MCP_TOOLS.map((t) => t.name),
        });
    }

    return {
      content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
      structuredContent: payload,
      isError: false,
    };
  } catch (err) {
    if (err instanceof PublicApiError) {
      const errorPayload = {
        error: err.message,
        ...(err.details ? { details: err.details } : {}),
      };
      return {
        content: [{ type: 'text', text: JSON.stringify(errorPayload, null, 2) }],
        isError: true,
      };
    }
    console.error(`[api/mcp] tool "${name}" error`, err);
    return {
      content: [{ type: 'text', text: JSON.stringify({ error: 'Internal server error' }) }],
      isError: true,
    };
  }
}

async function dispatchRpcMessage(raw: unknown): Promise<Record<string, unknown> | null> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return jsonRpcError(null, -32600, 'Invalid Request');
  }

  const msg = raw as JsonRpcRequest;
  const hasId = Object.prototype.hasOwnProperty.call(msg, 'id') && msg.id !== undefined;
  const id: JsonRpcId = hasId ? (msg.id as JsonRpcId) : null;

  if (msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    return jsonRpcError(id, -32600, 'Invalid Request');
  }

  // Notifications have no `id` and require no JSON-RPC response payload.
  if (!hasId || msg.method.startsWith('notifications/')) {
    return null;
  }

  const params = asObj(msg.params);

  switch (msg.method) {
    case 'initialize': {
      const requestedVersion = typeof params.protocolVersion === 'string' ? params.protocolVersion : '';
      const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.includes(
        requestedVersion as (typeof SUPPORTED_PROTOCOL_VERSIONS)[number],
      )
        ? requestedVersion
        : DEFAULT_PROTOCOL_VERSION;

      return jsonRpcSuccess(id, {
        protocolVersion,
        capabilities: {
          tools: { listChanged: false },
        },
        serverInfo: SERVER_INFO,
        instructions: SERVER_INSTRUCTIONS,
      });
    }

    case 'ping':
      return jsonRpcSuccess(id, {});

    case 'tools/list':
      return jsonRpcSuccess(id, { tools: MCP_TOOLS });

    case 'tools/call':
      return jsonRpcSuccess(id, await handleToolCall(params));

    case 'resources/list':
      return jsonRpcSuccess(id, { resources: [] });

    case 'prompts/list':
      return jsonRpcSuccess(id, { prompts: [] });

    default:
      return jsonRpcError(id, -32601, `Method not found: ${msg.method}`);
  }
}

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export function GET() {
  return NextResponse.json(
    {
      error: 'Method Not Allowed. Send JSON-RPC 2.0 requests via HTTP POST.',
      server: SERVER_INFO,
      transport: 'streamable-http-stateless',
      endpoint: `${SITE_URL}/api/mcp`,
      openapi: `${SITE_URL}/api/openapi.json`,
      pluginManifest: `${SITE_URL}/.well-known/ai-plugin.json`,
      tools: MCP_TOOLS.map((t) => t.name),
    },
    {
      status: 405,
      headers: {
        ...CORS_HEADERS,
        ...CACHE_HEADERS_NO_STORE,
        Allow: 'POST, OPTIONS',
      },
    },
  );
}

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(jsonRpcError(null, -32700, 'Parse error: invalid JSON'), {
      status: 400,
      headers: { ...CORS_HEADERS, ...CACHE_HEADERS_NO_STORE },
    });
  }

  if (Array.isArray(body)) {
    if (body.length === 0) {
      return NextResponse.json(jsonRpcError(null, -32600, 'Invalid Request: empty batch'), {
        status: 400,
        headers: { ...CORS_HEADERS, ...CACHE_HEADERS_NO_STORE },
      });
    }
    const responses = (await Promise.all(body.map(dispatchRpcMessage))).filter(
      (r): r is Record<string, unknown> => r !== null,
    );
    if (responses.length === 0) {
      return new NextResponse(null, {
        status: 202,
        headers: { ...CORS_HEADERS, ...CACHE_HEADERS_NO_STORE },
      });
    }
    return NextResponse.json(responses, {
      status: 200,
      headers: { ...CORS_HEADERS, ...CACHE_HEADERS_NO_STORE },
    });
  }

  const response = await dispatchRpcMessage(body);
  if (response === null) {
    return new NextResponse(null, {
      status: 202,
      headers: { ...CORS_HEADERS, ...CACHE_HEADERS_NO_STORE },
    });
  }

  return NextResponse.json(response, {
    status: 200,
    headers: { ...CORS_HEADERS, ...CACHE_HEADERS_NO_STORE },
  });
}
