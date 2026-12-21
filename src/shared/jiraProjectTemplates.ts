import type { JiraProjectStyle } from './types';

export interface JiraProjectTemplateOption {
  key: string;
  projectTypeKey: 'software' | 'business';
  style: JiraProjectStyle;
  name: string;
  shortDescription: string;
  bestFor: string;
  supportsClassicComponents: boolean;
  defaultIssueTypesHint: string;
}

export const SUPPORTED_JIRA_PROJECT_TEMPLATES: readonly JiraProjectTemplateOption[] =
  [
    {
      key: 'com.pyxis.greenhopper.jira:gh-simplified-agility-scrum',
      projectTypeKey: 'software',
      style: 'team-managed',
      name: 'Scrum (Team-managed)',
      shortDescription:
        'Autonomous team-managed agile project with sprints, backlog, and board.',
      bestFor:
        'Iterative software delivery by a single autonomous team without complex global Jira schemes.',
      supportsClassicComponents: false,
      defaultIssueTypesHint: 'Epic, Story, Task, Bug, Subtask',
    },
    {
      key: 'com.pyxis.greenhopper.jira:gh-simplified-agility-kanban',
      projectTypeKey: 'software',
      style: 'team-managed',
      name: 'Kanban (Team-managed)',
      shortDescription:
        'Continuous flow team-managed board without fixed sprints.',
      bestFor:
        'Continuous delivery, platform enhancements, or smaller incremental initiatives.',
      supportsClassicComponents: false,
      defaultIssueTypesHint: 'Epic, Story, Task, Bug, Subtask',
    },
    {
      key: 'com.pyxis.greenhopper.jira:gh-simplified-scrum-classic',
      projectTypeKey: 'software',
      style: 'company-managed',
      name: 'Scrum (Company-managed)',
      shortDescription:
        'Centrally administered Scrum project supporting classic Jira components and shared schemes.',
      bestFor:
        'Cross-team initiatives needing classic components, standardized workflows, or shared governance.',
      supportsClassicComponents: true,
      defaultIssueTypesHint: 'Epic, Story, Task, Bug, Sub-task',
    },
    {
      key: 'com.pyxis.greenhopper.jira:gh-simplified-kanban-classic',
      projectTypeKey: 'software',
      style: 'company-managed',
      name: 'Kanban (Company-managed)',
      shortDescription:
        'Centrally administered Kanban project supporting classic Jira components and shared schemes.',
      bestFor:
        'Cross-team continuous flow delivery with classic component tracking and shared governance.',
      supportsClassicComponents: true,
      defaultIssueTypesHint: 'Epic, Story, Task, Bug, Sub-task',
    },
    {
      key: 'com.atlassian.jira-core-project-templates:jira-core-simplified-project-management',
      projectTypeKey: 'business',
      style: 'team-managed',
      name: 'Project Management (Business)',
      shortDescription:
        'Business project for cross-functional tracking, milestones, and deliverables.',
      bestFor:
        'Non-engineering initiatives, operational rollouts, or cross-functional programs.',
      supportsClassicComponents: false,
      defaultIssueTypesHint: 'Task, Subtask',
    },
    {
      key: 'com.atlassian.jira-core-project-templates:jira-core-simplified-task-tracking',
      projectTypeKey: 'business',
      style: 'team-managed',
      name: 'Task Tracking (Business)',
      shortDescription:
        'Lightweight business project focused on tracking structured tasks.',
      bestFor:
        'Simple checklists, process tasks, or smaller operational initiatives.',
      supportsClassicComponents: false,
      defaultIssueTypesHint: 'Task, Subtask',
    },
    {
      key: 'com.atlassian.jira-core-project-templates:jira-core-simplified-process-control',
      projectTypeKey: 'business',
      style: 'team-managed',
      name: 'Process Control (Business)',
      shortDescription:
        'Business template tailored to repeatable review and approval workflows.',
      bestFor:
        'Compliance, QA/governance reviews, or standardized operational pipelines.',
      supportsClassicComponents: false,
      defaultIssueTypesHint: 'Task, Subtask',
    },
    {
      key: 'com.atlassian.jira-core-project-templates:jira-core-simplified-content-management',
      projectTypeKey: 'business',
      style: 'team-managed',
      name: 'Content Management (Business)',
      shortDescription:
        'Business template designed for drafting, reviewing, and publishing content.',
      bestFor:
        'Documentation, enablement, or content-driven launches.',
      supportsClassicComponents: false,
      defaultIssueTypesHint: 'Task, Subtask',
    },
  ] as const;

export const DEFAULT_TEMPLATE_BY_TYPE: Record<
  'software' | 'business',
  string
> = {
  software: 'com.pyxis.greenhopper.jira:gh-simplified-agility-scrum',
  business:
    'com.atlassian.jira-core-project-templates:jira-core-simplified-project-management',
};

export const JIRA_PROJECT_KEY_REGEX = /^[A-Z][A-Z0-9]{1,9}$/;
export const JIRA_PROJECT_NAME_MIN_LENGTH = 2;
export const JIRA_PROJECT_NAME_MAX_LENGTH = 80;
export const JIRA_PROJECT_DESCRIPTION_MAX_LENGTH = 2000;

export function getTemplatesForType(
  projectTypeKey: string,
): JiraProjectTemplateOption[] {
  const normalized = projectTypeKey.trim().toLowerCase();
  return SUPPORTED_JIRA_PROJECT_TEMPLATES.filter(
    (tpl) => tpl.projectTypeKey === normalized,
  );
}

export function findTemplateByKey(
  templateKey: string | undefined,
): JiraProjectTemplateOption | undefined {
  if (!templateKey) {
    return undefined;
  }
  const normalized = templateKey.trim();
  return SUPPORTED_JIRA_PROJECT_TEMPLATES.find((tpl) => tpl.key === normalized);
}

export function getDefaultTemplateForTypeAndStyle(
  projectTypeKey: string,
  style: JiraProjectStyle = 'team-managed',
): JiraProjectTemplateOption {
  const typeNormalized =
    projectTypeKey.trim().toLowerCase() === 'business'
      ? 'business'
      : 'software';
  if (typeNormalized === 'software') {
    const preferred =
      style === 'company-managed'
        ? 'com.pyxis.greenhopper.jira:gh-simplified-scrum-classic'
        : 'com.pyxis.greenhopper.jira:gh-simplified-agility-scrum';
    return (
      findTemplateByKey(preferred) ?? SUPPORTED_JIRA_PROJECT_TEMPLATES[0]
    );
  }
  return (
    findTemplateByKey(DEFAULT_TEMPLATE_BY_TYPE.business) ??
    SUPPORTED_JIRA_PROJECT_TEMPLATES[4]
  );
}

export function isValidJiraProjectKey(key: string): boolean {
  return JIRA_PROJECT_KEY_REGEX.test(key.trim());
}

export function normalizeJiraProjectKey(raw: string): string {
  const upper = raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (!upper) {
    return 'PRD';
  }
  const startsWithLetter = /^[A-Z]/.test(upper) ? upper : `P${upper}`;
  const trimmed = startsWithLetter.slice(0, 10);
  if (trimmed.length < 2) {
    return `${trimmed}P`;
  }
  return trimmed;
}

export function deriveFallbackProjectKeyFromTitle(title: string): string {
  const words = title
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length > 0 && !/^(the|and|for|with|from|prd)$/i.test(w));

  if (words.length >= 2) {
    const acronym = words
      .map((w) => w[0])
      .join('')
      .slice(0, 6);
    if (acronym.length >= 2) {
      return normalizeJiraProjectKey(acronym);
    }
  }
  if (words.length === 1) {
    return normalizeJiraProjectKey(words[0].slice(0, 5));
  }
  return 'PRD';
}

export function pickAvailableJiraProjectKey(
  candidateKey: string,
  takenKeys: ReadonlySet<string>,
): { key: string; adjusted: boolean } {
  const base = normalizeJiraProjectKey(candidateKey);
  if (!takenKeys.has(base)) {
    return { key: base, adjusted: base !== candidateKey.trim().toUpperCase() };
  }
  for (let i = 2; i <= 99; i += 1) {
    const suffix = String(i);
    const stem = base.slice(0, Math.max(1, 10 - suffix.length));
    const next = normalizeJiraProjectKey(`${stem}${suffix}`);
    if (!takenKeys.has(next)) {
      return { key: next, adjusted: true };
    }
  }
  const fallback = `${base.slice(0, 7)}NEW`;
  return { key: normalizeJiraProjectKey(fallback), adjusted: true };
}

export function normalizeJiraLabel(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9._-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 50);
}
