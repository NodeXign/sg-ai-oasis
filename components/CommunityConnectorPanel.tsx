'use client';

import { useState } from 'react';
import type { Lang } from '@/lib/types';
import { getDict } from '@/lib/i18n';

type ClientTabKey = 'claude' | 'cursor' | 'chatgpt' | 'skill';

const MCP_URL = 'https://sgaioasis.vercel.app/api/mcp';
const OPENAPI_URL = 'https://sgaioasis.vercel.app/api/openapi.json';
const DOCS_URL = 'https://github.com/NodeXign/sg-ai-oasis/blob/master/docs/CONNECTORS.md';
const SKILL_URL = 'https://github.com/NodeXign/sg-ai-oasis/blob/master/skills/sg-ai-oasis/SKILL.md';

const TAB_SNIPPETS: Record<ClientTabKey, string> = {
  claude: MCP_URL,
  cursor: `{
  "mcpServers": {
    "sg-ai-oasis": {
      "type": "http",
      "url": "${MCP_URL}"
    }
  }
}`,
  chatgpt: OPENAPI_URL,
  skill: `mkdir -p ~/.agents/skills/sg-ai-oasis
curl -fsSL https://raw.githubusercontent.com/NodeXign/sg-ai-oasis/master/skills/sg-ai-oasis/SKILL.md \\
  -o ~/.agents/skills/sg-ai-oasis/SKILL.md`,
};

const TAB_ORDER: ClientTabKey[] = ['claude', 'cursor', 'chatgpt', 'skill'];

export default function CommunityConnectorPanel({ lang }: { lang: Lang }) {
  const c = getDict(lang).community.connector;
  const [activeTab, setActiveTab] = useState<ClientTabKey>('claude');
  const [copiedKey, setCopiedKey] = useState<'url' | 'snippet' | null>(null);
  const [testState, setTestState] = useState<{
    status: 'idle' | 'loading' | 'ok' | 'err';
    toolCount?: number;
  }>({ status: 'idle' });

  async function copyText(text: string, key: 'url' | 'snippet') {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        throw new Error('Clipboard API unavailable');
      }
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
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 1500);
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

  return (
    <div className="card p-5 sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl">
          <div className="flex flex-wrap items-center gap-2">
            <span className="badge badge-primary">{c.badgeProtocol}</span>
            <span className="badge badge-muted">{c.badgeAuth}</span>
          </div>
          <h2 className="h-section mt-3">{c.title}</h2>
          <p className="mt-2 text-sm text-muted">{c.lead}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href="/api/openapi.json"
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-sm"
          >
            {c.openApiBtn} ↗
          </a>
          <a
            href={SKILL_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-sm"
          >
            {c.skillBtn} ↗
          </a>
          <a
            href={DOCS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-primary btn-sm"
          >
            {c.docsBtn} ↗
          </a>
        </div>
      </div>

      {/* Copyable Remote MCP Endpoint + Live Health Check */}
      <div className="mt-6 flex flex-col gap-2.5 rounded-lg border border-[var(--border)] bg-[#fafafa] px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-2.5 text-xs">
          <span className="shrink-0 font-semibold text-[var(--primary)]">{c.endpointLabel}</span>
          <code className="truncate font-mono text-[13px] text-[var(--foreground)]">{MCP_URL}</code>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={testLiveMcp}
            disabled={testState.status === 'loading'}
            className="btn btn-sm"
          >
            {testState.status === 'loading' ? c.testing : c.testBtn}
          </button>
          <button
            type="button"
            onClick={() => copyText(MCP_URL, 'url')}
            className="btn btn-primary btn-sm"
          >
            {copiedKey === 'url' ? c.copied : c.copyUrl}
          </button>
        </div>
      </div>

      {testState.status === 'ok' && (
        <p className="mt-2 text-xs font-medium text-[var(--primary)]">
          {c.testSuccess(testState.toolCount ?? 4)}
        </p>
      )}
      {testState.status === 'err' && (
        <p className="mt-2 text-xs font-medium text-red-600">{c.testFail}</p>
      )}

      {/* 4 Read-Only Tools */}
      <div className="mt-7">
        <h3 className="text-sm font-semibold">{c.toolsHeading}</h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {c.tools.map((tool) => (
            <div key={tool.name} className="rounded-lg border border-[var(--border)] bg-white p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <code className="font-mono text-[13px] font-semibold text-[var(--foreground)]">
                  {tool.name}
                </code>
                <code className="rounded bg-[var(--muted)] px-1.5 py-0.5 font-mono text-[11px] text-muted">
                  {tool.rest}
                </code>
              </div>
              <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{tool.desc}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Client Setup Tabs */}
      <div className="mt-7">
        <div className="tabs h-auto flex-wrap" role="tablist" aria-label="Connector clients">
          {TAB_ORDER.map((key) => {
            const active = key === activeTab;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(key)}
                className={`tab py-1.5 text-xs sm:text-[13px] ${active ? 'bg-white text-[var(--foreground)] shadow-sm' : ''}`}
              >
                {c.tabLabels[key]}
              </button>
            );
          })}
        </div>

        <div className="mt-3 rounded-lg border border-[var(--border)] bg-[#fafafa] p-3.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <p className="max-w-2xl text-[13px] leading-relaxed text-[var(--foreground)]">
              {c.tabs[activeTab].note}
            </p>
            <button
              type="button"
              onClick={() => copyText(TAB_SNIPPETS[activeTab], 'snippet')}
              className="btn btn-sm shrink-0"
            >
              {copiedKey === 'snippet' ? c.copied : c.copySnippet}
            </button>
          </div>
          <pre className="mt-3 overflow-x-auto rounded-md border border-[var(--border)] bg-white p-3 font-mono text-xs leading-relaxed text-[var(--foreground)]">
            <code>{TAB_SNIPPETS[activeTab]}</code>
          </pre>
        </div>
      </div>

      <p className="mt-5 border-t border-[var(--border)] pt-4 text-xs text-muted">
        {c.securityNote}
      </p>
    </div>
  );
}
