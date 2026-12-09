---
name: sg-ai-oasis
description: Find upcoming Singapore AI events, verified open AI & tech roles (Singapore and Remote Global), hiring companies showing up at events, and run deterministic Go/No-Go event scoring via the SG AI Oasis remote MCP server or public REST API.
---

# SG AI Oasis — Community Events, Jobs & Go/No-Go Skill

Use this skill when a user asks about:
- Upcoming AI meetups, hackathons, workshops, or founder/community events in Singapore
- Open AI & tech roles in Singapore or Remote Global from tracked companies (e.g. Supabase, Temus, Anthropic, OpenAI, Grab, Sea, ByteDance, etc.)
- Which actively hiring companies are hosting or appearing at upcoming events this week
- Whether an event is worth attending (`Go / Edge / Not Go`) given their focus topics and Learning vs. Networking vs. Career priority weights

## Connection Endpoints

- **Remote MCP (Stateless Streamable HTTP)**: `https://sgaioasis.vercel.app/api/mcp` (no auth required)
- **Public REST Base URL**: `https://sgaioasis.vercel.app/api/v1`
- **OpenAPI 3.1 Schema (for ChatGPT Custom GPT Actions / REST clients)**: `https://sgaioasis.vercel.app/api/openapi.json`

Prefer calling the MCP tools when connected to `sg-ai-oasis`. Otherwise, query the public REST endpoints directly via HTTP GET/POST.

## Tools & Endpoints

| Goal | MCP Tool | REST Endpoint |
|---|---|---|
| Browse upcoming events | `list_upcoming_events` | `GET /api/v1/events` |
| Search verified open roles | `search_jobs` | `GET /api/v1/jobs` |
| Match events to hiring companies | `list_hiring_hosts` | `GET /api/v1/hiring-hosts` |
| Score Go / Edge / Not Go | `evaluate_event_gonogo` | `POST /api/v1/gonogo` (or `GET`) |

### Key Parameters

1. **`list_upcoming_events` / `GET /api/v1/events`**
   - `days`: `1..60` (default `7`)
   - `q`: keyword match across title, organiser, venue, tags, or linked company
   - `hiringOnly`: boolean — return only events linked to companies with open roles
   - `freeOnly`: boolean — return only free events
   - `inPersonOnly`: boolean — exclude online-only events
   - `limit`: `1..100` (default `25`)
   - `lang`: `'en' | 'zh'` (default `'en'`)

2. **`search_jobs` / `GET /api/v1/jobs`**
   - `company`: company ID or partial name (e.g. `supabase`, `temus`, `openai`)
   - `category`: `software | ai_ml | data | product | design | infra | solutions | strategy | gtm | corporate | other`
   - `seniority`: `intern | junior | mid | senior | lead`
   - `aiOnly`: boolean — restrict to AI-related roles
   - `remoteGlobal`: boolean — restrict to remote-eligible roles
   - `q`: keyword search across title, role family, location, and company
   - `limit`: `1..100` (default `30`)

3. **`list_hiring_hosts` / `GET /api/v1/hiring-hosts`**
   - `days`: `1..60` (default `14`)
   - `q`: optional company, sector, or event filter
   - `lang`: `'en' | 'zh'` (default `'en'`)

4. **`evaluate_event_gonogo` / `POST /api/v1/gonogo`**
   - `eventId` (exact ID from `list_upcoming_events`) or `eventQuery` (title/organiser substring)
   - `presetKeywords`: array of topic IDs such as `llm_agents`, `rag_search`, `multimodal`, `ai_eng`, `open_source`, `ai_safety`, `robotics`, `fintech`, `enterprise_saas`, `healthcare`, `consumer_media`, `cloud_infra`, `startups_vc`, `job_search`, `career_pivot`, `founder_building`, `product_design`, `gtm_partnerships`, `research_academia`, `hands_on`, `community_friends`, `public_speaking`, `tech_for_good`, `side_projects`
   - `customKeywords`: additional free-text keywords
   - `weights`: `{ learning, networking, career }` (non-negative numbers, auto-normalized to sum to `1.0`; defaults `0.5 / 0.15 / 0.35`)
   - `lang`: `'en' | 'zh'`

## Recommended Workflows

1. **"What AI events are happening in Singapore this week?"**
   - Call `list_upcoming_events({ days: 7 })`. Summarize chronologically by Singapore date (`sgDay`), highlight MRT proximity when present, and include each official `url`.
2. **"Where can I meet hiring teams or find AI roles?"**
   - Call `list_hiring_hosts({ days: 14 })` first to show events where hiring teams appear, then call `search_jobs` filtered by `company`, `category`, or `remoteGlobal` as needed.
3. **"Should I attend event X?"**
   - Discover the exact `eventId` with `list_upcoming_events`, then call `evaluate_event_gonogo` with the user's `presetKeywords`/`customKeywords` and custom `weights` if they care more about networking or job hunting. Present the verdict (`go` / `edge` / `not_go`), dimension breakdown, estimated hours (event + Singapore MRT commute), reflection question, and `gonogoUrl`.

## Operating Rules & Honesty Boundaries

- **Strictly read-only**: Only query public event and open-job feeds. Do not attempt write/admin calls or request personal resumes/PII.
- **Zero fabrication**: Never invent events, timings, venues, companies, or job openings not returned by the API.
- **Preserve official titles**: Always display official `title` strings for events and jobs verbatim (do not translate proper titles).
- **Direct official links**: Always link users directly to `event.url` for registration, `job.applyUrl` for applications, and `gonogoUrl` for interactive scoring.
- **No referral guarantee**: Whenever connecting events to jobs, state clearly that attending an event does not guarantee a referral or interview—candidates should apply directly via the official careers page.
