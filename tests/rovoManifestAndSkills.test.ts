import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as rootEntry from '../src/index';
import { GlobalAppBar } from '../src/frontend/components/GlobalAppBar';
import { WorkspaceSidebar } from '../src/frontend/components/WorkspaceSidebar';
import {
  buildRovoCoordinatorPrompt,
  sanitizeRovoPromptText,
} from '../src/frontend/services/forgeBridgeService';
import { ROVO_AGENT_KEY, ROVO_AGENT_NAME } from '../src/shared/types';

const ROOT_DIR = process.cwd();

const EXPECTED_SKILLS: Array<{ dir: string; key: string; tools: string[] }> = [
  {
    dir: 'prd-readiness',
    key: 'prd-readiness-skill',
    tools: ['get-prd-workspace-context', 'assess-prd-readiness', 'get-traceability-gaps'],
  },
  {
    dir: 'change-impact-analysis',
    key: 'change-impact-analysis-skill',
    tools: ['get-prd-workspace-context', 'assess-prd-change-impact', 'get-traceability-gaps'],
  },
  {
    dir: 'jira-delivery-planning',
    key: 'jira-delivery-planning-skill',
    tools: ['get-prd-workspace-context', 'assess-prd-readiness', 'prepare-jira-delivery-plan'],
  },
];

const ALLOWED_FRONTMATTER_KEYS = new Set([
  'name',
  'description',
  'compatibility',
  'metadata',
  'license',
  'allowed-tools',
]);

test('manifest declares Rovo agent, skills, actions, and prompt resource within Forge schema constraints', () => {
  const manifest = fs.readFileSync(path.join(ROOT_DIR, 'manifest.yml'), 'utf8');

  assert.match(manifest, /^\s+rovo:agent:/m);
  assert.match(manifest, /^\s+rovo:skill:/m);
  assert.match(manifest, /^\s+action:/m);
  assert.match(manifest, new RegExp(`key:\\s+${ROVO_AGENT_KEY}\\b`));
  assert.match(manifest, new RegExp(`name:\\s+${ROVO_AGENT_NAME}\\b`));
  assert.ok(ROVO_AGENT_NAME.length <= 30, 'rovo:agent name must be <= 30 chars');

  // Verify no scope expansion or unintended compatibility block was introduced (ignoring comments).
  const uncommentedManifest = manifest
    .split(/\r?\n/)
    .filter((line) => !line.trimStart().startsWith('#'))
    .join('\n');
  assert.doesNotMatch(uncommentedManifest, /^\s+compatibility:/m);
  assert.doesNotMatch(uncommentedManifest, /read:chat:rovo/);

  // Verify all function keys stay within Forge's 23-character limit.
  const fnBlockMatch = manifest.match(/^\s+function:\r?\n((?:\s+(?:-\s+key:|handler:|timeoutSeconds:).+\r?\n)+)/m);
  assert.ok(fnBlockMatch, 'Expected function block in manifest.yml');
  for (const m of fnBlockMatch[1].matchAll(/^\s+-\s+key:\s+([^\s]+)/gm)) {
    assert.ok(m[1].length <= 23, `Function key exceeds 23 chars: "${m[1]}"`);
  }

  // Verify all 5 Forge action handlers are exported from src/index.ts.
  for (const fnName of [
    'rovoGetPrdWorkspaceContext',
    'rovoAssessPrdReadiness',
    'rovoGetTraceabilityGaps',
    'rovoAssessPrdChangeImpact',
    'rovoPrepareJiraDeliveryPlan',
  ] as const) {
    assert.equal(typeof rootEntry[fnName], 'function', `Expected ${fnName} export in src/index.ts`);
  }

  // Verify agent prompt resource exists and is non-empty markdown.
  const promptPath = path.join(ROOT_DIR, 'rovo', 'prompts', 'coordinator-prompt.md');
  assert.ok(fs.existsSync(promptPath));
  const promptContent = fs.readFileSync(promptPath, 'utf8');
  assert.ok(promptContent.trim().length > 200);
  assert.match(promptContent, /Never invent/i);
  assert.match(promptContent, /prepare-jira-delivery-plan/);

  // Verify conversation starters are each <= 85 chars.
  const startersMatch = manifest.match(/conversationStarters:\r?\n((?:\s+-\s+.+\r?\n)+)/);
  assert.ok(startersMatch, 'Expected conversationStarters block in manifest.yml');
  const starters = startersMatch[1]
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s+-\s+/, '').trim())
    .filter(Boolean);
  assert.ok(starters.length >= 5);
  for (const s of starters) {
    assert.ok(s.length <= 85, `Conversation starter exceeds 85 chars: "${s}"`);
  }
});

test('all three SKILL.md files pass Forge @forge/manifest skill validation rules', () => {
  for (const skill of EXPECTED_SKILLS) {
    const skillPath = path.join(ROOT_DIR, 'skills', skill.dir, 'SKILL.md');
    assert.ok(fs.existsSync(skillPath), `Missing ${skillPath}`);
    const content = fs.readFileSync(skillPath, 'utf8').replace(/^\uFEFF/, '');
    const lines = content.split(/\r?\n/);
    assert.equal(lines[0], '---', `${skill.dir}/SKILL.md must start with ---`);
    const endIdx = lines.findIndex((l, i) => i > 0 && l === '---');
    assert.ok(endIdx > 0, `${skill.dir}/SKILL.md must close frontmatter with ---`);

    const frontmatter: Record<string, string> = {};
    for (const rawLine of lines.slice(1, endIdx)) {
      if (!rawLine.trim()) continue;
      const colonIdx = rawLine.indexOf(':');
      assert.ok(colonIdx > 0, `Invalid frontmatter line in ${skill.dir}: ${rawLine}`);
      const key = rawLine.slice(0, colonIdx).trim();
      const val = rawLine.slice(colonIdx + 1).trim();
      assert.ok(ALLOWED_FRONTMATTER_KEYS.has(key), `Unknown frontmatter key "${key}" in ${skill.dir}`);
      frontmatter[key] = val;
    }

    assert.equal(frontmatter.name, skill.dir);
    assert.match(frontmatter.name, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert.ok(frontmatter.name.length <= 55);
    assert.ok(frontmatter.description.length >= 50 && frontmatter.description.length <= 1024);

    const allowedTools = (frontmatter['allowed-tools'] ?? '').split(' ').filter(Boolean);
    for (const tool of skill.tools) {
      assert.ok(allowedTools.includes(tool), `${skill.dir} allowed-tools missing ${tool}`);
    }

    const bodyLines = lines.slice(endIdx + 1);
    const body = bodyLines.join('\n');
    assert.ok(body.trim().length > 0);
    assert.ok(bodyLines.length <= 500);
    for (const tool of skill.tools) {
      assert.match(body, new RegExp(`\\b${tool}\\b`), `${skill.dir} body must mention ${tool}`);
    }
  }
});

test('buildRovoCoordinatorPrompt sanitizes input and excludes raw content/secrets', () => {
  assert.equal(sanitizeRovoPromptText('Hello\n\t\rWorld   !', 40), 'Hello World !');
  const prompt = buildRovoCoordinatorPrompt({
    pageId: '123456',
    pageTitle: 'Checkout\nRedesign\t' + 'X'.repeat(200),
    pageVersion: 4,
    focusPrompt: 'Check QA coverage.',
  });
  assert.match(prompt, /pageId: 123456/);
  assert.match(prompt, /v4/);
  assert.match(prompt, /Check QA coverage\./);
  assert.ok(!prompt.includes('\n'));
  assert.ok(prompt.length < 380);
});

test('GlobalAppBar renders Ask Coordinator button immediately before Health Status', () => {
  const html = renderToStaticMarkup(
    React.createElement(GlobalAppBar, {
      view: 'workspace',
      pageId: '2785291',
      connectionState: 'connected',
      showHealthCheck: true,
      canOpenRovoCoordinator: true,
      onOpenRovoCoordinator: () => {},
      onSelectView: () => {},
      onRefreshHealthCheck: () => {},
    }),
  );

  const btnIdx = html.indexOf('ads-coordinator-btn');
  const healthIdx = html.indexOf('ads-connection-status');
  assert.ok(btnIdx > -1, 'Expected Ask Coordinator button in GlobalAppBar');
  assert.ok(healthIdx > -1, 'Expected Health Status element in GlobalAppBar');
  assert.ok(btnIdx < healthIdx, 'Ask Coordinator button must appear immediately before Health Status');
  assert.ok(html.includes('Ask Coordinator'));
  assert.ok(html.includes('ads-coordinator-btn__border'));
  assert.ok(html.includes('ads-coordinator-btn__halo'));
});

test('openRovoCoordinator supports both auto-submit prompt mode and open-only mode', () => {
  const bridgeSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src', 'frontend', 'services', 'forgeBridgeService.ts'),
    'utf8',
  );
  const openCalls = Array.from(
    bridgeSrc.matchAll(/await bridge\.rovo\.open\(\{([\s\S]*?)\}\);/g),
  ).map((m) => m[1]);
  assert.equal(openCalls.length, 2, 'Expected open-only and auto-submit rovo.open calls');
  assert.doesNotMatch(openCalls[0], /\bprompt\b/, 'open-only call must omit prompt');
  assert.match(openCalls[1], /\bprompt:\s*buildRovoCoordinatorPrompt\(request\)/, 'auto-submit call must pass contextual prompt');
});

test('WorkspaceSidebar renders AI Agent action item without marking it active', () => {
  const html = renderToStaticMarkup(
    React.createElement(WorkspaceSidebar, {
      groups: [
        {
          heading: 'Insights',
          items: [
            { key: 'execution-map', section: 'execution-map', label: 'PRD Execution Map', icon: 'network' },
            { key: 'ai-agent', label: 'AI Agent', icon: 'sparkle', onClick: () => {} },
          ],
        },
      ],
      activeSection: 'execution-map',
      isCollapsed: false,
      onToggleCollapse: () => {},
      onSelectSection: () => {},
    }),
  );
  assert.ok(html.includes('AI Agent'));
  const aiIdx = html.indexOf('AI Agent');
  const aiBtnStart = html.lastIndexOf('<button', aiIdx);
  const aiBtnHtml = html.slice(aiBtnStart, aiIdx + 20);
  assert.ok(!aiBtnHtml.includes('aria-current="page"'));
});
