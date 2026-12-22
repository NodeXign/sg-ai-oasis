import { NextResponse } from 'next/server';
import {
  CACHE_HEADERS_PUBLIC_GET,
  CORS_HEADERS,
  JOB_FUNCTIONS,
  JOB_SENIORITIES,
  PRESET_KEYWORD_IDS,
  SITE_URL,
} from '@/lib/public-api';

export const dynamic = 'force-dynamic';

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export function GET() {
  const spec = {
    openapi: '3.1.0',
    info: {
      title: 'SG AI Oasis Public API',
      version: '1.0.0',
      description:
        'Strictly read-only public API for SG AI Oasis: Singapore AI events, verified open AI & tech roles (Singapore and Remote Global), hiring companies appearing at upcoming events, and deterministic Go/No-Go event evaluation. Official event and job titles are preserved untranslated. Attending an event does not guarantee a referral or interview.',
      contact: {
        name: 'SG AI Oasis',
        url: SITE_URL,
      },
    },
    servers: [
      {
        url: SITE_URL,
        description: 'Production (Vercel)',
      },
    ],
    paths: {
      '/api/v1/events': {
        get: {
          operationId: 'listUpcomingEvents',
          'x-openai-isConsequential': false,
          summary: 'List upcoming AI events in Singapore',
          description:
            'Returns upcoming public Singapore AI events within the next `days` days (default 7, max 60), sorted chronologically, with MRT proximity and linked hiring companies.',
          parameters: [
            {
              name: 'days',
              in: 'query',
              description: 'Number of days ahead to inspect (1–60). Default is 7.',
              schema: { type: 'integer', minimum: 1, maximum: 60, default: 7 },
            },
            {
              name: 'q',
              in: 'query',
              description: 'Case-insensitive keyword filter matching title, organiser, venue, tags, or linked company.',
              schema: { type: 'string' },
            },
            {
              name: 'hiringOnly',
              in: 'query',
              description: 'Set true to return only events linked to companies with open roles.',
              schema: { type: 'boolean', default: false },
            },
            {
              name: 'freeOnly',
              in: 'query',
              description: 'Set true to return only free events.',
              schema: { type: 'boolean', default: false },
            },
            {
              name: 'inPersonOnly',
              in: 'query',
              description: 'Set true to exclude online-only events.',
              schema: { type: 'boolean', default: false },
            },
            {
              name: 'sourceId',
              in: 'query',
              description: 'Filter by event source calendar ID.',
              schema: { type: 'string' },
            },
            {
              name: 'limit',
              in: 'query',
              description: 'Maximum number of events to return (1–100). Default is 25.',
              schema: { type: 'integer', minimum: 1, maximum: 100, default: 25 },
            },
            {
              name: 'lang',
              in: 'query',
              description: 'Locale for date labels, summaries, and links.',
              schema: { type: 'string', enum: ['en', 'zh'], default: 'en' },
            },
          ],
          responses: {
            '200': {
              description: 'Upcoming events list and sync metadata',
              content: {
                'application/json': {
                  schema: { type: 'object' },
                },
              },
            },
          },
        },
      },
      '/api/v1/jobs': {
        get: {
          operationId: 'searchJobs',
          'x-openai-isConsequential': false,
          summary: 'Search open AI & tech jobs in Singapore and Remote Global',
          description:
            'Searches open roles verified from official company careers boards (Greenhouse, Lever, Ashby, etc.), preserving original job titles and direct application URLs.',
          parameters: [
            {
              name: 'company',
              in: 'query',
              description: 'Company slug or partial name (e.g. supabase, temus, anthropic, openai).',
              schema: { type: 'string' },
            },
            {
              name: 'category',
              in: 'query',
              description: 'Role function category.',
              schema: { type: 'string', enum: JOB_FUNCTIONS },
            },
            {
              name: 'seniority',
              in: 'query',
              description: 'Role seniority level.',
              schema: { type: 'string', enum: JOB_SENIORITIES },
            },
            {
              name: 'aiOnly',
              in: 'query',
              description: 'Set true to filter to AI-related roles only.',
              schema: { type: 'boolean', default: false },
            },
            {
              name: 'remoteGlobal',
              in: 'query',
              description: 'Set true to filter to remote-eligible / Remote Global roles.',
              schema: { type: 'boolean', default: false },
            },
            {
              name: 'q',
              in: 'query',
              description: 'Case-insensitive keyword search across job title, role family, location, and company.',
              schema: { type: 'string' },
            },
            {
              name: 'limit',
              in: 'query',
              description: 'Maximum number of jobs to return (1–100). Default is 30.',
              schema: { type: 'integer', minimum: 1, maximum: 100, default: 30 },
            },
          ],
          responses: {
            '200': {
              description: 'Matching open jobs and company summary',
              content: {
                'application/json': {
                  schema: { type: 'object' },
                },
              },
            },
            '400': {
              description: 'Invalid category or seniority parameter',
            },
          },
        },
      },
      '/api/v1/hiring-hosts': {
        get: {
          operationId: 'listHiringHosts',
          'x-openai-isConsequential': false,
          summary: 'List hiring companies showing up at upcoming Singapore AI events',
          description:
            'Joins upcoming Singapore AI events with companies actively hiring on SG AI Oasis, returning chronological event-company matches and sample open roles.',
          parameters: [
            {
              name: 'days',
              in: 'query',
              description: 'Lookahead window in days (1–60). Default is 14.',
              schema: { type: 'integer', minimum: 1, maximum: 60, default: 14 },
            },
            {
              name: 'q',
              in: 'query',
              description: 'Optional case-insensitive filter across company name, sector, or event title.',
              schema: { type: 'string' },
            },
            {
              name: 'lang',
              in: 'query',
              description: 'Locale for labels and links.',
              schema: { type: 'string', enum: ['en', 'zh'], default: 'en' },
            },
          ],
          responses: {
            '200': {
              description: 'Event-to-hiring-company matches and company summaries',
              content: {
                'application/json': {
                  schema: { type: 'object' },
                },
              },
            },
          },
        },
      },
      '/api/v1/gonogo': {
        post: {
          operationId: 'evaluateEventGoNoGo',
          'x-openai-isConsequential': false,
          summary: 'Deterministically score whether an upcoming event is worth attending (Go / Edge / Not Go)',
          description:
            'Runs the SG AI Oasis deterministic Go/No-Go rule engine across Learning, Networking, and Career Alignment dimensions, returning weighted total score, verdict (go | edge | not_go), time commitment estimate, and a reflective prompt.',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    eventId: {
                      type: 'string',
                      description: 'Exact event ID from listUpcomingEvents (preferred).',
                    },
                    eventQuery: {
                      type: 'string',
                      description: 'Case-insensitive substring match against event title or organiser if eventId is omitted.',
                    },
                    presetKeywords: {
                      type: 'array',
                      items: { type: 'string', enum: PRESET_KEYWORD_IDS },
                      description: 'Interest preset IDs to match against the event.',
                    },
                    customKeywords: {
                      type: 'array',
                      items: { type: 'string' },
                      description: 'Additional free-text interest keywords.',
                    },
                    weights: {
                      type: 'object',
                      description: 'Optional non-negative dimension weights (auto-normalized to sum to 1.0). Defaults: learning=0.5, networking=0.15, career=0.35.',
                      properties: {
                        learning: { type: 'number', minimum: 0 },
                        networking: { type: 'number', minimum: 0 },
                        career: { type: 'number', minimum: 0 },
                      },
                    },
                    lang: {
                      type: 'string',
                      enum: ['en', 'zh'],
                      default: 'en',
                    },
                  },
                },
              },
            },
          },
          responses: {
            '200': {
              description: 'Deterministic Go/No-Go decision breakdown',
              content: {
                'application/json': {
                  schema: { type: 'object' },
                },
              },
            },
            '400': {
              description: 'Missing eventId and eventQuery, or invalid JSON body',
            },
            '404': {
              description: 'No matching upcoming event found (returns candidate IDs)',
            },
          },
        },
      },
    },
  };

  return NextResponse.json(spec, {
    status: 200,
    headers: { ...CORS_HEADERS, ...CACHE_HEADERS_PUBLIC_GET },
  });
}
