---
name: sg-ai-oasis
description: 新加坡 AI 活动、官网核实岗位、在招主办方、12 节点社区知识图谱与 Go/No-Go 参会决策助手（由「人在坡岛 / Stay SG」开源维护）。Find upcoming Singapore AI events across 12 open sources (including Eventbrite, Meetup, Peatix), verified open AI & tech roles (Singapore and Remote Global), hiring companies appearing at events, the 12-node community knowledge graph, and deterministic Go/No-Go event scoring via zero-auth read-only Remote MCP or public REST API.
---

# SG AI Oasis — 新加坡 AI 活动、岗位与参会决策 Skill

由 **「人在坡岛 / Stay SG」** 开源维护的只读社区基础设施（免登录、免 API Key、无写入权限）。  
A strictly read-only, zero-auth public Skill maintained by **Stay SG（人在坡岛）** for Singapore's AI community.

---

## 1. 适用场景 / When to Use

当用户提出以下任一需求时使用本 Skill / Activate this skill when a user asks about:

- **近期活动 / Upcoming Events**：新加坡本周或未来 60 天内的 AI Meetup、工作坊、黑客松、Demo Day、线上分享（覆盖 12 个公开活动源，含 Luma、Eventbrite、Meetup、Peatix、GDG、SGInnovate、Lorong AI、AI Tinkerers SG 等）
- **核实岗位 / Verified Open Jobs**：新加坡本地或 Remote Global 的 AI 与科技岗位（直接来自追踪公司官方招聘页，如 ByteDance、Shopee/Sea、AWS、Supabase、Temus、Anthropic、OpenAI 等）
- **在招团队活动 / Hiring Hosts**：哪些正在招人的公司或团队近期会作为主办方或嘉宾出现在新加坡线下/线上活动里
- **参会决策 / Go/No-Go Scoring**：基于用户关注主题及「学习 / 人脉 / 求职」权重，确定性评估某场活动是否值得去（`Go / Edge / Not Go`）及通勤耗时
- **社区知识图谱与 AI 客户端接入 / Community Graph & MCP Setup**：查询 12 个本地社区节点，或引导用户把 SG AI Oasis 一键接入 **Claude、Meta Muse / Muse Code、ChatGPT、Gemini、Cursor、VS Code**

---

## 2. 接入端点与站点入口 / Endpoints & Site Pages

### API 与协议端点（均只读、免登录、开启 CORS）

- **Remote MCP（Stateless Streamable HTTP，无鉴权）**：`https://sgaioasis.vercel.app/api/mcp`
- **Public REST Base URL**：`https://sgaioasis.vercel.app/api/v1`
- **OpenAPI 3.1 Schema（ChatGPT Custom GPT Actions / REST 客户端）**：`https://sgaioasis.vercel.app/api/openapi.json`
- **GPT Plugin Manifest**：`https://sgaioasis.vercel.app/.well-known/ai-plugin.json`

### 网页入口（中文 / English）

- 主页与机会地图 / Home & Map：`https://sgaioasis.vercel.app/zh`（EN: `/en`）
- 活动日历（12 公开源每日自动同步）/ Events：`https://sgaioasis.vercel.app/zh/events`（EN: `/en/events`）
- 官网核实岗位 / Jobs：`https://sgaioasis.vercel.app/zh/jobs`（EN: `/en/jobs`）
- Go/No-Go 决策器 / Decision Engine：`https://sgaioasis.vercel.app/zh/gonogo`（EN: `/en/gonogo`）
- **社区知识图谱 & 一键接入 / Community Graph & MCP Hub**：`https://sgaioasis.vercel.app/zh/community`（含 12 社区星轨图、「加入社区」开放位，以及 **Claude / Meta Muse & Muse Code / ChatGPT / Gemini / Cursor / VS Code** 接入指引）
- **关于我们（含 60 秒中英双语全景演示）/ About**：`https://sgaioasis.vercel.app/zh/about`（EN: `/en/about`）
- 开源仓库 / GitHub：`https://github.com/NodeXign/sg-ai-oasis`

> **调用优先级 / Preference**：若当前环境已连接 `sg-ai-oasis` MCP，优先调用 MCP 工具；若未配置 MCP，直接通过只读 HTTP `GET` / `POST` 请求公开 REST 接口即可，无需任何账号或 API Key。

---

## 3. 6 个只读工具与 REST 接口对照 / Tools & REST Endpoints

| 目标 / Goal | MCP Tool | Public REST Endpoint | 说明 / Notes |
|---|---|---|---|
| 浏览近期活动 | `list_upcoming_events` | `GET /api/v1/events` | 按时间排序，附地铁步行分钟数、报名状态、官网链接与在招公司 |
| 检索官网岗位 | `search_jobs` | `GET /api/v1/jobs` | 支持按公司、职能、资历、AI 相关、Remote Global 过滤 |
| 查找在招主办方活动 | `list_hiring_hosts` | `GET /api/v1/hiring-hosts` | 将近期活动与有在招岗位的公司直接关联 |
| Go/No-Go 参会评估 | `evaluate_event_gonogo` | `POST /api/v1/gonogo`（也支持 `GET`） | 确定性打分、维度拆解、耗时估算与反思问题 |
| 统一目录搜索（ChatGPT 兼容） | `search` | 仅 MCP（无对应 REST） | 跨活动、社区与岗位返回 `{ results: [{ id, title, url }] }` |
| 获取单条详情（ChatGPT 兼容） | `fetch` | 仅 MCP（无对应 REST） | 读取 `search` 返回的 `event:<id>` / `community:<id>` / `job:<id>` |

---

## 4. 参数说明 / Key Parameters

### 4.1 `list_upcoming_events` / `GET /api/v1/events`
- `days`：向后查询天数，`1..60`（默认 `7`）
- `q`：关键词筛选（匹配活动标题、主办方、场地、标签或关联公司）
- `hiringOnly`：布尔值，仅返回关联了在招公司的活动
- `freeOnly`：布尔值，仅返回免费活动
- `inPersonOnly`：布尔值，排除纯线上活动
- `sourceId`：可选，按来源 ID 精确筛选。当前 **12 个公开源 `sourceId`**：
  - `ai-at-singapore`（AI @ Singapore，Luma）
  - `luma-singapore`（Luma · Singapore，仅保留 AI 主题）
  - `gdg-singapore`（GDG Singapore，Bevy）
  - `gdg-cloud-singapore`（GDG Cloud Singapore，Bevy）
  - `notion-singapore`（Notion Singapore，Luma）
  - `lorong-ai`（Lorong AI，Luma / One-North）
  - `claude-sg`（Claude SG Community，Luma）
  - `sginnovate`（SGInnovate，仅保留 AI 深科技）
  - `ai-tinkerers-sg`（AI Tinkerers Singapore，Luma）
  - `eventbrite-sg-ai`（Eventbrite · Singapore AI）
  - `meetup-sg-ai`（Meetup · Singapore Tech & AI）
  - `peatix-sg-ai`（Peatix · Singapore AI）
- `limit`：返回上限，`1..100`（默认 `25`）
- `lang`：`'zh' | 'en'`（默认 `'en'`；面向中文用户请传 `'zh'`）

### 4.2 `search_jobs` / `GET /api/v1/jobs`
- `company`：公司 ID 或部分名称（如 `supabase`、`temus`、`openai`、`bytedance`、`aws`）
- `category`：`software | ai_ml | data | product | design | infra | solutions | strategy | gtm | corporate | other`
- `seniority`：`intern | junior | mid | senior | lead`
- `aiOnly`：布尔值，仅限 AI 相关岗位
- `remoteGlobal`：布尔值，仅限支持 Remote Global / 远程的岗位
- `q`：关键词搜索（匹配岗位标题、职能族、地点与公司）
- `limit`：返回上限，`1..100`（默认 `30`）

### 4.3 `list_hiring_hosts` / `GET /api/v1/hiring-hosts`
- `days`：向后查询天数，`1..60`（默认 `14`）
- `q`：按公司名、行业或活动标题筛选
- `lang`：`'zh' | 'en'`（默认 `'en'`；面向中文用户请传 `'zh'`）

### 4.4 `evaluate_event_gonogo` / `POST /api/v1/gonogo`（或 `GET`）
- `eventId`（推荐，来自 `list_upcoming_events` 的精确 ID）或 `eventQuery`（标题/主办方子串匹配）
- `presetKeywords`（24 个预设主题 ID，可多选）：
  - **AI 技术 / AI Tech**：`llm_agents`, `rag_search`, `multimodal`, `ai_eng`, `open_source`, `ai_safety`, `robotics`
  - **行业场景 / Industry**：`fintech`, `enterprise_saas`, `healthcare`, `consumer_media`, `cloud_infra`, `startups_vc`
  - **职业发展 / Career**：`job_search`, `career_pivot`, `founder_building`, `product_design`, `gtm_partnerships`, `research_academia`
  - **个人偏好 / Personal**：`hands_on`, `community_friends`, `public_speaking`, `tech_for_good`, `side_projects`
- `customKeywords`：自定义自由文本关键词数组（POST 支持）
- `weights`：`{ learning, networking, career }`（非负数，自动归一化为 `1.0`；默认 `0.5 / 0.15 / 0.35`）
- `lang`：`'zh' | 'en'`
- **GET 快捷参数**（适合仅支持 HTTP GET 的轻量客户端）：使用 `keywords=llm_agents,job_search`（逗号分隔）、`wLearning`、`wNetworking`、`wCareer`

### 4.5 `search` & `fetch`（仅 MCP）
- `search({ query })`：统一检索活动、12 个社区节点与核实岗位，返回 `{ results: [{ id, title, url }] }`
- `fetch({ id })`：传入 `search` 返回的精确 ID（格式：`event:<id>`、`community:<id>` 或 `job:<id>`），获取完整详情

---

## 5. 零 MCP 快速查询示例 / Quick REST Examples (No MCP Required)

在未安装 MCP 的环境中，可直接执行以下只读 `curl` 命令：

```bash
# 1) 查询未来 7 天新加坡免费线下 AI 活动（中文标签）
curl -sS "https://sgaioasis.vercel.app/api/v1/events?days=7&freeOnly=true&inPersonOnly=true&limit=10&lang=zh"

# 2) 检索 AI 相关官方核实岗位
curl -sS "https://sgaioasis.vercel.app/api/v1/jobs?aiOnly=true&limit=10"

# 3) 使用 GET 快速执行 Go/No-Go 评估（中文结论）
curl -sS "https://sgaioasis.vercel.app/api/v1/gonogo?eventQuery=AI&keywords=llm_agents,job_search&wLearning=0.5&wNetworking=0.2&wCareer=0.3&lang=zh"
```

---

## 6. 高频工作流 / Recommended Workflows

1. **「新加坡这周有哪些 AI 活动？」/ "What AI events are happening in Singapore this week?"**
   - 调用 `list_upcoming_events({ days: 7, lang: 'zh' })`（英文提问传 `lang: 'en'`）。
   - 按新加坡日期 `sgDay` 顺序汇总，标注 `whenLabel`、是否免费/线上、最近地铁站与步行分钟数（如有 `mrt`），并附上官方报名链接 `url`。
2. **「哪里能认识在招团队？有哪些 AI 岗位？」/ "Where can I meet hiring teams or find AI roles?"**
   - 先调用 `list_hiring_hosts({ days: 14, lang: 'zh' })` 列出有在招公司参与的近期活动。
   - 再根据用户方向调用 `search_jobs`（按 `company`、`category`、`seniority`、`aiOnly` 或 `remoteGlobal` 筛选），直接给出 `applyUrl`。
3. **「这场活动值得我去吗？」/ "Should I attend event X?"**
   - 先用 `list_upcoming_events` 找到精确 `eventId`，再调用 `evaluate_event_gonogo`（带上用户的 `presetKeywords` / `customKeywords` 与权重）。
   - 输出结论（`go` 建议参加 / `edge` 边缘可斟酌 / `not_go` 暂不建议）、三维分数拆解、预估耗时（活动 + 新加坡地铁通勤）、反思问题与可交互链接 `gonogoUrl`。
4. **「我想在自己的 AI 工具里直连」/ "How do I connect this to Claude / Meta Muse / ChatGPT?"**
   - 引导用户打开 `https://sgaioasis.vercel.app/zh/community` 右侧的 Agent / Connector 面板：
     - **Claude / ChatGPT / Gemini / Cursor / VS Code**：一键复制 Remote MCP 地址 `https://sgaioasis.vercel.app/api/mcp` 或 OpenAPI URL `https://sgaioasis.vercel.app/api/openapi.json`
     - **Meta Muse（App / Web / WhatsApp）**：在社区页复制「开通提示词」发送给 Meta Muse 自动创建免认证 Custom Connector
     - **Muse Code**：在 `~/.config/muse/settings.json` 中使用 `transport: "streamable_http"` 配置 `https://sgaioasis.vercel.app/api/mcp`

---

## 7. 安全与诚实边界 / Operating Rules & Safety Boundaries

- **严格只读、零数据收集 / Strictly read-only, zero PII**：仅访问公开活动、社区与开放岗位数据；不执行任何写入/管理操作，不索要用户简历、邮箱、手机号、证件号或令牌。
- **零编造 / Zero fabrication**：绝不虚构接口未返回的活动、时间、场地、公司、岗位或报名状态；数据为空或接口异常时如实告知。
- **保留官方原标题 / Preserve official titles verbatim**：活动与岗位必须保留原始官方 `title`（可在旁补充简短中文说明，不改写专有名词）。
- **直达官方链接 / Direct official links**：报名给 `event.url`，投递给 `job.applyUrl`，评估给 `gonogoUrl`。
- **无内推/录用承诺 / No referral guarantee**：凡涉及「活动 + 求职」关联，必须明确提示：参加线下活动有助于认识团队，但不保证内推、面试或录用，请通过公司官方招聘页直接申请。
- **维护署名 / Maintainer**：人在坡岛 / Stay SG（开源仓库：`https://github.com/NodeXign/sg-ai-oasis`）。
