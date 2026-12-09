# SG AI Oasis — MCP, Public REST API & Agent Skill Guide

SG AI Oasis exposes a **strictly read-only, zero-auth, stateless** interface so community builders can connect Claude, ChatGPT, Cursor, Codex, or custom bots directly to Singapore's live AI event & open-job graph.

- **Interactive Community & Connector Page**: `https://sgaioasis.vercel.app/en/community` (`/zh/community`)
- **Remote MCP Endpoint (Streamable HTTP / JSON-RPC 2.0)**: `https://sgaioasis.vercel.app/api/mcp`
- **Public REST Base URL**: `https://sgaioasis.vercel.app/api/v1`
- **OpenAPI 3.1 Spec**: `https://sgaioasis.vercel.app/api/openapi.json`
- **Open-Source Agent Skill**: [`skills/sg-ai-oasis/SKILL.md`](../skills/sg-ai-oasis/SKILL.md)

---

## 1. Claude Custom Connector (Web / Desktop)

1. Open **Claude → Settings → Connectors → Add custom connector**.
2. Set:
   - **Name**: `SG AI Oasis`
   - **Remote MCP Server URL**: `https://sgaioasis.vercel.app/api/mcp`
   - **Authentication**: None / No OAuth required
3. Enable the 4 read-only tools:
   - `list_upcoming_events`
   - `search_jobs`
   - `list_hiring_hosts`
   - `evaluate_event_gonogo`

---

## 2. Claude Code / Cursor / Codex (MCP Client Config)

### Claude Code CLI

```bash
claude mcp add --transport http sg-ai-oasis https://sgaioasis.vercel.app/api/mcp
```

### Standard `mcpServers` JSON (Cursor, Windsurf, Claude Desktop, etc.)

```json
{
  "mcpServers": {
    "sg-ai-oasis": {
      "type": "http",
      "url": "https://sgaioasis.vercel.app/api/mcp"
    }
  }
}
```

---

## 3. ChatGPT Custom GPT Actions (OpenAPI 3.1)

1. Create or edit a Custom GPT in ChatGPT.
2. Under **Actions → Import from URL**, paste:
   ```text
   https://sgaioasis.vercel.app/api/openapi.json
   ```
3. Set **Authentication** to **None**.
4. Recommended instruction snippet for your GPT:
   > Always query SG AI Oasis endpoints for live Singapore AI events and verified open roles. Keep official event and job titles verbatim, include official registration/apply links, and remind users that attending an event does not guarantee a referral or interview.

---

## 4. Open-Source Agent Skill

Copy [`skills/sg-ai-oasis/SKILL.md`](../skills/sg-ai-oasis/SKILL.md) into your agent's skills directory (for Claude Code, Codex, Antigravity, or OpenClaw):

```bash
mkdir -p ~/.agents/skills/sg-ai-oasis
curl -fsSL https://raw.githubusercontent.com/NodeXign/sg-ai-oasis/master/skills/sg-ai-oasis/SKILL.md \
  -o ~/.agents/skills/sg-ai-oasis/SKILL.md
```

---

## 5. REST API & `curl` Quick Test

### Upcoming Events

```bash
curl -s "https://sgaioasis.vercel.app/api/v1/events?days=7&hiringOnly=false" | jq .
```

### Open Jobs (by company or Remote Global)

```bash
curl -s "https://sgaioasis.vercel.app/api/v1/jobs?company=supabase&aiOnly=true&limit=10" | jq .
```

### Hiring Companies Showing Up at Upcoming Events

```bash
curl -s "https://sgaioasis.vercel.app/api/v1/hiring-hosts?days=14" | jq .
```

### Deterministic Go/No-Go Event Evaluation

```bash
curl -s -X POST "https://sgaioasis.vercel.app/api/v1/gonogo" \
  -H "Content-Type: application/json" \
  -d '{
    "eventQuery": "AI",
    "presetKeywords": ["llm_agents", "ai_eng", "job_search"],
    "weights": { "learning": 50, "networking": 20, "career": 30 },
    "lang": "en"
  }' | jq .
```

### Raw MCP `tools/list` Handshake Check

```bash
curl -s -X POST "https://sgaioasis.vercel.app/api/mcp" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | jq .
```

---

## 6. Security, Caching & Scope Boundaries

- **Strictly Read-Only**: Only public synced events (`publishToSite !== false`) and open verified roles are exposed. Private admin studio endpoints and non-public friend notes are never exposed.
- **No PII / Zero LLM Runtime Calls**: All filtering and Go/No-Go scoring run deterministically on server data without storing user resumes or personal credentials.
- **CDN Caching**: Public `GET /api/v1/*` and `/api/openapi.json` responses include `Cache-Control: public, s-maxage=300, stale-while-revalidate=600` plus permissive CORS headers.
