import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const manifestPath = path.join(rootDir, 'manifest.yml');

if (!fs.existsSync(manifestPath)) {
  console.error('Missing manifest.yml at project root.');
  process.exit(1);
}

const manifestText = fs.readFileSync(manifestPath, 'utf8');

const requiredPatterns = [
  { label: 'app.id', pattern: /^\s+id:\s+ari:cloud:ecosystem::app\//m },
  { label: 'app.runtime.name', pattern: /^\s+name:\s+nodejs(22|24|26)\.x/m },
  {
    label: 'modules.confluence:globalPage',
    pattern: /^\s+confluence:globalPage:/m,
  },
  {
    label: 'globalPage resource prd-lenses-ui/global',
    pattern: /^\s+resource:\s+prd-lenses-ui\/global\b/m,
  },
  {
    label: 'modules.confluence:contentAction',
    pattern: /^\s+confluence:contentAction:/m,
  },
  {
    label: 'contentAction resource prd-lenses-ui/launcher',
    pattern: /^\s+resource:\s+prd-lenses-ui\/launcher\b/m,
  },
  { label: 'modules.function', pattern: /^\s+function:/m },
  { label: 'handler index.handler', pattern: /^\s+handler:\s+index\.handler/m },
  { label: 'resources block', pattern: /^resources:/m },
  {
    label: 'resources entry global.html',
    pattern: /^\s+global:\s+global\.html\b/m,
  },
  {
    label: 'resources entry launcher.html',
    pattern: /^\s+launcher:\s+launcher\.html\b/m,
  },
  { label: 'permissions.scopes', pattern: /^permissions:\s*\r?\n\s+scopes:/m },
  { label: 'storage:app scope', pattern: /-\s+storage:app\b/m },
  {
    label: 'read:page:confluence scope',
    pattern: /-\s+read:page:confluence\b/m,
  },
  {
    label: 'write:page:confluence scope',
    pattern: /-\s+write:page:confluence\b/m,
  },
  {
    label: 'read:jira-work scope',
    pattern: /-\s+read:jira-work\b/m,
  },
  {
    label: 'write:jira-work scope',
    pattern: /-\s+write:jira-work\b/m,
  },
  {
    label: 'read:jira-user scope',
    pattern: /-\s+read:jira-user\b/m,
  },
  {
    label: 'manage:jira-project scope',
    pattern: /-\s+manage:jira-project\b/m,
  },
  {
    label: 'manage:jira-configuration scope',
    pattern: /-\s+manage:jira-configuration\b/m,
  },
  {
    label: 'Gemini API backend egress',
    pattern: /generativelanguage\.googleapis\.com/m,
  },
  {
    label: 'modules.rovo:agent',
    pattern: /^\s+rovo:agent:/m,
  },
  {
    label: 'modules.rovo:skill',
    pattern: /^\s+rovo:skill:/m,
  },
  {
    label: 'modules.action',
    pattern: /^\s+action:/m,
  },
  {
    label: 'rovo-prompts resource',
    pattern: /^\s+-\s+key:\s+rovo-prompts\b/m,
  },
];

for (const check of requiredPatterns) {
  if (!check.pattern.test(manifestText)) {
    console.error(
      `Manifest validation failed: missing or invalid ${check.label}`,
    );
    process.exit(1);
  }
}

const rovoPromptPath = path.join(rootDir, 'rovo', 'prompts', 'coordinator-prompt.md');
if (!fs.existsSync(rovoPromptPath)) {
  console.error('Missing Rovo agent prompt file: rovo/prompts/coordinator-prompt.md');
  process.exit(1);
}

for (const skillDir of [
  'prd-readiness',
  'change-impact-analysis',
  'jira-delivery-planning',
]) {
  const skillFilePath = path.join(rootDir, 'skills', skillDir, 'SKILL.md');
  if (!fs.existsSync(skillFilePath)) {
    console.error(`Missing Rovo skill file: skills/${skillDir}/SKILL.md`);
    process.exit(1);
  }
  const skillContent = fs.readFileSync(skillFilePath, 'utf8');
  if (!skillContent.startsWith('---\n') && !skillContent.startsWith('---\r\n')) {
    console.error(`Rovo skill file missing YAML frontmatter: skills/${skillDir}/SKILL.md`);
    process.exit(1);
  }
}

const entryFile = path.join(rootDir, 'src', 'index.ts');
if (!fs.existsSync(entryFile)) {
  console.error('Missing Forge backend entrypoint: src/index.ts');
  process.exit(1);
}

for (const htmlFile of ['index.html', 'global.html', 'launcher.html']) {
  const builtHtmlPath = path.join(rootDir, 'build', 'frontend', htmlFile);
  if (!fs.existsSync(builtHtmlPath)) {
    console.error(
      `Missing built Custom UI entrypoint: build/frontend/${htmlFile} (run npm run build first)`,
    );
    process.exit(1);
  }

  const builtHtml = fs.readFileSync(builtHtmlPath, 'utf8');
  if (/\s(?:src|href)="\/assets\//.test(builtHtml)) {
    console.error(
      `Built ${htmlFile} contains absolute /assets/ paths; Vite base must be "./" for Forge Custom UI.`,
    );
    process.exit(1);
  }
}

console.log('Local manifest and Forge Custom UI structure checks passed.');
