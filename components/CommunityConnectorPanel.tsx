'use client';

import { useState } from 'react';
import type { Lang } from '@/lib/types';
import { getDict } from '@/lib/i18n';

type ClientTabKey = 'claude' | 'muse' | 'chatgpt' | 'gemini' | 'cursor' | 'skill';
type ChatGptMode = 'mcp' | 'plugin';
type CopiedKey = 'url' | 'snippet' | 'musePrompt' | 'museJson' | null;

const MCP_URL = 'https://sgaioasis.vercel.app/api/mcp';
const OPENAPI_URL = 'https://sgaioasis.vercel.app/api/openapi.json';
const PLUGIN_MANIFEST_URL = 'https://sgaioasis.vercel.app/.well-known/ai-plugin.json';
const DOCS_URL = 'https://github.com/NodeXign/sg-ai-oasis/blob/master/docs/CONNECTORS.md';
const SKILL_URL = 'https://github.com/NodeXign/sg-ai-oasis/blob/master/skills/sg-ai-oasis/SKILL.md';
const CLAUDE_CONNECTORS_URL = 'https://claude.ai/settings/connectors';
const CHATGPT_EDITOR_URL = 'https://chatgpt.com/gpts/editor';

// Precomputed base64 of `{"url":"https://sgaioasis.vercel.app/api/mcp"}` for SSR-safe Cursor deep link
const CURSOR_CONFIG_B64 = 'eyJ1cmwiOiJodHRwczovL3NnYWlvYXNpcy52ZXJjZWwuYXBwL2FwaS9tY3AifQ==';
const CURSOR_DEEPLINK = `cursor://anysphere.cursor-deeplink/mcp/install?name=sg-ai-oasis&config=${encodeURIComponent(CURSOR_CONFIG_B64)}`;
const VSCODE_DEEPLINK = `vscode:mcp/install?${encodeURIComponent(
  JSON.stringify({ name: 'sg-ai-oasis', type: 'http', url: MCP_URL }),
)}`;

const MUSE_CODE_SNIPPET = `{
  "schema_version": 1,
  "mcp_servers": {
    "sg-ai-oasis": {
      "transport": "streamable_http",
      "url": "${MCP_URL}"
    }
  }
}`;

const TAB_SNIPPETS: Record<Exclude<ClientTabKey, 'chatgpt'>, string> = {
  claude: MCP_URL,
  muse: MUSE_CODE_SNIPPET,
  gemini: `# Gemini CLI (writes ~/.gemini/settings.json)
gemini mcp add --transport http sg-ai-oasis ${MCP_URL}

# Or add to ~/.gemini/settings.json:
{
  "mcpServers": {
    "sg-ai-oasis": {
      "httpUrl": "${MCP_URL}"
    }
  }
}`,
  cursor: `{
  "mcpServers": {
    "sg-ai-oasis": {
      "type": "http",
      "url": "${MCP_URL}"
    }
  }
}`,
  skill: `mkdir -p ~/.agents/skills/sg-ai-oasis
curl -fsSL https://raw.githubusercontent.com/NodeXign/sg-ai-oasis/master/skills/sg-ai-oasis/SKILL.md \\
  -o ~/.agents/skills/sg-ai-oasis/SKILL.md`,
};

const CHATGPT_SNIPPETS: Record<ChatGptMode, string> = {
  mcp: MCP_URL,
  plugin: `# OpenAPI 3.1 (Custom GPT → Actions → Import from URL)
${OPENAPI_URL}

# GPT Plugin Manifest
${PLUGIN_MANIFEST_URL}`,
};

const TAB_ORDER: ClientTabKey[] = ['claude', 'muse', 'chatgpt', 'gemini', 'cursor', 'skill'];

export default function CommunityConnectorPanel({ lang }: { lang: Lang }) {
  const c = getDict(lang).community.connector;
  const [activeTab, setActiveTab] = useState<ClientTabKey>('claude');
  const [chatGptMode, setChatGptMode] = useState<ChatGptMode>('plugin');
  const [copiedKey, setCopiedKey] = useState<CopiedKey>(null);
  const [quickNotice, setQuickNotice] = useState<string | null>(null);
  const [testState, setTestState] = useState<{
    status: 'idle' | 'loading' | 'ok' | 'err';
    toolCount?: number;
  }>({ status: 'idle' });

  async function writeClipboard(text: string) {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return;
      }
      throw new Error('Clipboard API unavailable');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } finally {
        document.body.removeChild(ta);
      }
    }
  }

  async function copyText(text: string, key: Exclude<CopiedKey, null>) {
    await writeClipboard(text);
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 1500);
  }

  async function copyAndOpen(copyValue: string, targetUrl: string, targetLabel: string) {
    await writeClipboard(copyValue);
    setQuickNotice(c.copiedAndOpening(targetLabel));
    window.open(targetUrl, '_blank', 'noopener,noreferrer');
    window.setTimeout(() => {
      setQuickNotice((prev) => (prev === c.copiedAndOpening(targetLabel) ? null : prev));
    }, 3200);
  }

  async function testLiveMcp() {
    setTestState({ status: 'loading' });
    try {
      const res = await fetch('/api/mcp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const tools = json?.result?.tools;
      if (!Array.isArray(tools)) throw new Error('Invalid MCP payload');
      setTestState({ status: 'ok', toolCount: tools.length });
    } catch {
      setTestState({ status: 'err' });
    }
  }

  const activeSnippet =
    activeTab === 'chatgpt' ? CHATGPT_SNIPPETS[chatGptMode] : TAB_SNIPPETS[activeTab];

  const statusDotClass =
    testState.status === 'ok'
      ? 'bg-[var(--primary)]'
      : testState.status === 'err'
        ? 'bg-red-500'
        : testState.status === 'loading'
          ? 'bg-[var(--primary)] animate-pulse'
          : 'bg-neutral-300';

  return (
    <div className="card p-4 sm:p-5">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="badge badge-primary">{c.badgeProtocol}</span>
        <span className="badge badge-muted">{c.badgeAuth}</span>
      </div>
      <h2 className="mt-2.5 text-lg font-semibold tracking-tight">{c.title}</h2>
      <p className="mt-1 text-[13px] leading-relaxed text-muted">{c.lead}</p>

      {/* Remote MCP Endpoint + Live Health Check */}
      <div className="mt-4 rounded-lg border border-[var(--border)] bg-[#fafafa] p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--foreground)]">
            <span className={`inline-block h-2 w-2 rounded-full ${statusDotClass}`} aria-hidden />
            <span>{c.endpointLabel}</span>
          </div>
          {testState.status === 'ok' && (
            <span className="text-[11px] font-medium text-[var(--primary)]">200 OK</span>
          )}
        </div>
        <code className="mt-1.5 block truncate rounded border border-[var(--border)] bg-white px-2.5 py-1.5 font-mono text-xs text-[var(--foreground)] select-all">
          {MCP_URL}
        </code>
        <div className="mt-2.5 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => copyText(MCP_URL, 'url')}
            className="btn btn-primary btn-sm w-full"
          >
            {copiedKey === 'url' ? c.copied : c.copyUrl}
          </button>
          <button
            type="button"
            onClick={testLiveMcp}
            disabled={testState.status === 'loading'}
            className="btn btn-sm w-full"
          >
            {testState.status === 'loading' ? c.testing : c.testBtn}
          </button>
        </div>
        {testState.status === 'ok' && (
          <p className="mt-2 text-xs font-medium text-[var(--primary)]">
            {c.testSuccess(testState.toolCount ?? 6)}
          </p>
        )}
        {testState.status === 'err' && (
          <p className="mt-2 text-xs font-medium text-red-600">{c.testFail}</p>
        )}
      </div>

      {/* One-Click & Quick Connect Strip */}
      <div className="mt-3.5">
        <p className="text-[11px] font-semibold text-muted">{c.quickConnectHeading}</p>
        <div className="mt-2 grid grid-cols-2 gap-1.5">
          <a href={CURSOR_DEEPLINK} className="btn btn-sm w-full !px-2 !text-xs">
            {c.quickCursor} ↗
          </a>
          <a href={VSCODE_DEEPLINK} className="btn btn-sm w-full !px-2 !text-xs">
            {c.quickVsCode} ↗
          </a>
          <button
            type="button"
            onClick={() => copyAndOpen(MCP_URL, CLAUDE_CONNECTORS_URL, 'Claude Connectors')}
            className="btn btn-sm w-full !px-2 !text-xs"
          >
            {c.quickClaude} ↗
          </button>
          <button
            type="button"
            onClick={() => copyAndOpen(OPENAPI_URL, CHATGPT_EDITOR_URL, 'ChatGPT GPT Editor')}
            className="btn btn-sm w-full !px-2 !text-xs"
          >
            {c.quickChatGpt} ↗
          </button>
        </div>
        {quickNotice && (
          <p className="mt-2 text-[11.5px] font-medium text-[var(--primary)]">{quickNotice}</p>
        )}
      </div>

      {/* 6-Platform Client Setup Tabs */}
      <div className="mt-4">
        <div
          className="tabs grid h-auto w-full grid-cols-3 gap-1 p-1"
          role="tablist"
          aria-label="Connector clients"
        >
          {TAB_ORDER.map((key) => {
            const active = key === activeTab;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(key)}
                className={`tab h-8 justify-center px-1.5 text-[11.5px] ${
                  active ? 'bg-white text-[var(--foreground)] shadow-sm' : ''
                }`}
              >
                {c.tabLabels[key]}
              </button>
            );
          })}
        </div>

        <div className="mt-2.5 rounded-lg border border-[var(--border)] bg-[#fafafa] p-3">
          <p className="text-xs leading-relaxed text-[var(--foreground)]">
            {c.tabs[activeTab].note}
          </p>

          {activeTab === 'muse' ? (
            <div className="mt-3 space-y-2.5">
              <div className="rounded-md border border-[var(--border)] bg-white p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold text-[var(--foreground)]">
                    {c.museGuide.promptTitle}
                  </h4>
                  <button
                    type="button"
                    onClick={() => copyText(c.museGuide.promptText, 'musePrompt')}
                    className="btn btn-primary btn-sm shrink-0 !h-7 !px-2.5 !text-xs"
                  >
                    {copiedKey === 'musePrompt' ? c.copied : c.museGuide.promptCopyBtn}
                  </button>
                </div>
                <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted">
                  {c.museGuide.promptDesc}
                </p>
                <pre className="mt-2 overflow-x-auto whitespace-pre-wrap rounded-md border border-[var(--border)] bg-[#fafafa] p-2.5 font-mono text-[11px] leading-relaxed text-[var(--foreground)]">
                  <code>{c.museGuide.promptText}</code>
                </pre>
              </div>

              <div className="rounded-md border border-[var(--border)] bg-white p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold text-[var(--foreground)]">
                    {c.museGuide.jsonTitle}
                  </h4>
                  <button
                    type="button"
                    onClick={() => copyText(MUSE_CODE_SNIPPET, 'museJson')}
                    className="btn btn-sm shrink-0 !h-7 !px-2.5 !text-xs"
                  >
                    {copiedKey === 'museJson' ? c.copied : c.museGuide.jsonCopyBtn}
                  </button>
                </div>
                <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted">
                  {c.museGuide.jsonDesc}
                </p>
                <pre className="mt-2 overflow-x-auto rounded-md border border-[var(--border)] bg-[#fafafa] p-2.5 font-mono text-[11px] leading-relaxed text-[var(--foreground)]">
                  <code>{MUSE_CODE_SNIPPET}</code>
                </pre>
              </div>
            </div>
          ) : (
            <>
              {activeTab === 'chatgpt' && (
                <div className="mt-2.5 flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setChatGptMode('plugin')}
                    className={`kw-chip !h-7 flex-1 justify-center !text-[11px] ${
                      chatGptMode === 'plugin' ? 'kw-chip--selected' : ''
                    }`}
                  >
                    {c.tabs.chatgpt.modePlugin}
                  </button>
                  <button
                    type="button"
                    onClick={() => setChatGptMode('mcp')}
                    className={`kw-chip !h-7 flex-1 justify-center !text-[11px] ${
                      chatGptMode === 'mcp' ? 'kw-chip--selected' : ''
                    }`}
                  >
                    {c.tabs.chatgpt.modeMcp}
                  </button>
                </div>
              )}

              <pre className="mt-2.5 overflow-x-auto rounded-md border border-[var(--border)] bg-white p-2.5 font-mono text-[11px] leading-relaxed text-[var(--foreground)]">
                <code>{activeSnippet}</code>
              </pre>

              <div className="mt-2.5 flex flex-col gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    copyText(
                      activeTab === 'chatgpt' && chatGptMode === 'plugin'
                        ? OPENAPI_URL
                        : activeSnippet,
                      'snippet',
                    )
                  }
                  className="btn btn-sm w-full"
                >
                  {copiedKey === 'snippet' ? c.copied : c.copySnippet}
                </button>
                {activeTab === 'claude' && c.tabs.claude.actionLabel && (
                  <button
                    type="button"
                    onClick={() => copyAndOpen(MCP_URL, CLAUDE_CONNECTORS_URL, 'Claude Connectors')}
                    className="btn btn-primary btn-sm w-full"
                  >
                    {c.tabs.claude.actionLabel} ↗
                  </button>
                )}
                {activeTab === 'chatgpt' && c.tabs.chatgpt.actionLabel && (
                  <button
                    type="button"
                    onClick={() => copyAndOpen(OPENAPI_URL, CHATGPT_EDITOR_URL, 'ChatGPT GPT Editor')}
                    className="btn btn-primary btn-sm w-full"
                  >
                    {c.tabs.chatgpt.actionLabel} ↗
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* 6 Read-Only Tools */}
      <div className="mt-5 border-t border-[var(--border)] pt-4">
        <h3 className="text-xs font-semibold text-[var(--foreground)]">{c.toolsHeading}</h3>
        <div className="mt-2.5 space-y-2">
          {c.tools.map((tool) => (
            <div key={tool.name} className="rounded-md border border-[var(--border)] bg-white px-3 py-2">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <code className="font-mono text-xs font-semibold text-[var(--foreground)]">
                  {tool.name}
                </code>
                <code className="rounded bg-[var(--muted)] px-1.5 py-0.5 font-mono text-[10px] text-muted">
                  {tool.rest}
                </code>
              </div>
              <p className="mt-1 text-[11.5px] leading-relaxed text-muted">{tool.desc}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Quick Links Bar */}
      <div className="mt-4 grid grid-cols-2 gap-1.5 border-t border-[var(--border)] pt-3.5">
        <a
          href="/.well-known/ai-plugin.json"
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn-sm !px-2 !text-xs"
        >
          {c.pluginBtn} ↗
        </a>
        <a
          href="/api/openapi.json"
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn-sm !px-2 !text-xs"
        >
          {c.openApiBtn} ↗
        </a>
        <a
          href={SKILL_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn-sm !px-2 !text-xs"
        >
          {c.skillBtn} ↗
        </a>
        <a
          href={DOCS_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn-sm !px-2 !text-xs"
        >
          {c.docsBtn} ↗
        </a>
      </div>

      <p className="mt-3 text-[11px] leading-relaxed text-muted">{c.securityNote}</p>
    </div>
  );
}
