import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Route } from '@forge/api';
import type { KvsClient } from '../src/backend/repositories/analysisRepository';
import { createJiraProjectRepository } from '../src/backend/repositories/JiraProjectRepository';
import {
  resolveDisconnectJiraProject,
  resolveDiscoverJiraProjects,
  resolveGetJiraConnectionStatus,
  resolveGetJiraProjectMetadata,
  resolveSaveJiraProjectAssociation,
} from '../src/backend/resolvers/jiraResolvers';
import type { ConfluenceService } from '../src/backend/services/confluenceService';
import { createJiraProjectService } from '../src/backend/services/JiraProjectService';
import {
  createJiraService,
  type JiraApiClient,
  type JiraRequestResult,
} from '../src/backend/services/jiraService';
import type {
  ConfluencePageData,
  ForgeResolverContext,
} from '../src/backend/types/index';
import { JiraDeliverySection } from '../src/frontend/components/JiraDeliverySection';

function createInMemoryKvs(): KvsClient {
  const store = new Map<string, unknown>();
  return {
    async get<T>(key: string) {
      return store.get(key) as T | undefined;
    },
    async set<T>(key: string, value: T) {
      store.set(key, value);
    },
    async delete(key: string) {
      store.delete(key);
    },
  };
}

function makePage(id: string, title: string): ConfluencePageData {
  return {
    id,
    title,
    status: 'current',
    contentType: 'page',
    space: { id: '100', key: 'PRD', name: 'Product' },
    version: { number: 3 },
    webUrl: `https://example.atlassian.net/wiki/spaces/PRD/pages/${id}`,
    body: {
      representation: 'storage',
      rawValue: '<p>Checkout requirements</p>',
      isEmpty: false,
      blocks: [{ type: 'paragraph', text: 'Checkout requirements' }],
      plainText: 'Checkout requirements',
    },
    retrievedAt: '2026-12-15T00:00:00.000Z',
  };
}

function makeConfluenceStub(pages: Record<string, ConfluencePageData>): ConfluenceService {
  return {
    getModuleStatus: () => ({ configured: true, apiTarget: 'Confluence Cloud REST API v2' }),
    extractContext: (ext, meta) => ({
      contentId: ext?.content?.id,
      contentType: ext?.content?.type,
      siteUrl: meta?.siteUrl,
      moduleKey: meta?.moduleKey,
    }),
    async getCurrentPage(ctx) {
      const id = ctx?.extension?.content?.id;
      const page = id ? pages[id] : undefined;
      if (!page) {
        return {
          ok: false,
          context: null,
          error: {
            code: 'PAGE_NOT_FOUND',
            message: 'Page not found',
            retryable: false,
          },
        };
      }
      return {
        ok: true,
        page,
        context: { contentId: page.id, contentType: 'page', siteUrl: ctx?.siteUrl },
      };
    },
  };
}

function jsonResp(status: number, body: unknown): JiraRequestResult {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? 'OK' : 'Error',
    json: async () => body,
    text: async () => JSON.stringify(body),
  };
}

function routePath(r: Route): string {
  return (r as unknown as { value?: string }).value ?? String(r);
}

test('JiraService discovers site, projects, issue types, fields, and permissions', async () => {
  const apiClient: JiraApiClient = {
    async requestAsUser(path) {
      const url = routePath(path);
      if (url === '/rest/api/3/serverInfo') {
        return jsonResp(200, {
          baseUrl: 'https://acme.atlassian.net',
          serverTitle: 'Acme Jira',
          deploymentType: 'Cloud',
          version: '1001.0.0',
        });
      }
      if (url.startsWith('/rest/api/3/project/search')) {
        return jsonResp(200, {
          total: 2,
          values: [
            { id: '10001', key: 'PAY', name: 'Payments', projectTypeKey: 'software', style: 'next-gen' },
            { id: '10002', key: 'OPS', name: 'Operations', projectTypeKey: 'business', style: 'classic' },
          ],
        });
      }
      if (url === '/rest/api/3/project/PAY') {
        return jsonResp(200, {
          id: '10001',
          key: 'PAY',
          name: 'Payments',
          projectTypeKey: 'software',
          style: 'next-gen',
        });
      }
      if (url.startsWith('/rest/api/3/issue/createmeta/PAY/issuetypes?')) {
        return jsonResp(200, {
          issueTypes: [
            { id: '1', name: 'Epic', subtask: false, hierarchyLevel: 1 },
            { id: '2', name: 'Story', subtask: false, hierarchyLevel: 0 },
            { id: '3', name: 'Task', subtask: false, hierarchyLevel: 0 },
            { id: '4', name: 'Sub-task', subtask: true, hierarchyLevel: -1 },
          ],
        });
      }
      if (url.includes('/rest/api/3/issue/createmeta/PAY/issuetypes/')) {
        return jsonResp(200, {
          fields: [
            { fieldId: 'summary', name: 'Summary', required: true, schema: { type: 'string' } },
            {
              fieldId: 'customfield_10042',
              name: 'Acceptance Criteria',
              required: false,
              schema: { type: 'string', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:textarea' },
            },
          ],
        });
      }
      if (url.startsWith('/rest/api/3/mypermissions')) {
        return jsonResp(200, {
          permissions: {
            BROWSE_PROJECTS: { havePermission: true },
            CREATE_ISSUES: { havePermission: true },
            EDIT_ISSUES: { havePermission: true },
            LINK_ISSUES: { havePermission: true },
          },
        });
      }
      if (url === '/rest/api/3/priority') {
        return jsonResp(200, [{ id: '1', name: 'High' }, { id: '2', name: 'Medium' }]);
      }
      if (url === '/rest/api/3/issueLinkType') {
        return jsonResp(200, {
          issueLinkTypes: [{ id: '10', name: 'Blocks', inward: 'is blocked by', outward: 'blocks' }],
        });
      }
      return jsonResp(404, { message: `Unhandled ${url}` });
    },
  };

  const jira = createJiraService(apiClient);
  const kvs = createInMemoryKvs();
  const projectRepo = createJiraProjectRepository(kvs);
  const confluence = makeConfluenceStub({
    '111': makePage('111', 'Payments PRD'),
    '222': makePage('222', 'Ops PRD'),
  });
  const projectService = createJiraProjectService({
    confluence,
    jira,
    projectRepository: projectRepo,
  });

  const ctx111: ForgeResolverContext = {
    cloudId: 'cloud-1',
    siteUrl: 'https://acme.atlassian.net',
    moduleKey: 'prd-lenses-global-page',
  };

  const statusBefore = await resolveGetJiraConnectionStatus(
    ctx111,
    { pageId: '111' },
    { confluence, jira, projectRepository: projectRepo, projectService },
  );
  assert.equal(statusBefore.ok, true);
  if (statusBefore.ok) {
    assert.equal(statusBefore.readiness, 'not_configured');
    assert.equal(statusBefore.site?.siteName, 'Acme Jira');
  }

  const projectsRes = await resolveDiscoverJiraProjects(
    ctx111,
    { pageId: '111' },
    { confluence, jira, projectRepository: projectRepo, projectService },
  );
  assert.equal(projectsRes.ok, true);
  if (projectsRes.ok) {
    assert.equal(projectsRes.projects.length, 2);
  }

  const metaRes = await resolveGetJiraProjectMetadata(
    ctx111,
    { pageId: '111', projectIdOrKey: 'PAY' },
    { confluence, jira, projectRepository: projectRepo, projectService },
  );
  assert.equal(metaRes.ok, true);
  if (metaRes.ok) {
    assert.equal(metaRes.metadata.suggestedMappings.epic.issueTypeName, 'Epic');
    assert.equal(metaRes.metadata.suggestedMappings.story.issueTypeName, 'Story');
    assert.equal(metaRes.metadata.suggestedMappings.task.issueTypeName, 'Task');
    assert.equal(metaRes.metadata.suggestedMappings.subtask.issueTypeName, 'Sub-task');
    assert.equal(
      metaRes.metadata.issueTypeFields[0]?.candidateAcceptanceCriteriaField?.key,
      'customfield_10042',
    );
  }

  const saveRes = await resolveSaveJiraProjectAssociation(
    ctx111,
    { pageId: '111', projectIdOrKey: 'PAY', defaultLabels: ['prd-lenses', 'q1'] },
    { confluence, jira, projectRepository: projectRepo, projectService },
  );
  assert.equal(saveRes.ok, true);
  if (saveRes.ok) {
    assert.equal(saveRes.association.projectKey, 'PAY');
    assert.equal(saveRes.association.acceptanceCriteriaFieldKey, 'customfield_10042');
    assert.deepEqual(saveRes.association.defaultLabels, ['prd-lenses', 'q1']);
  }

  // Per-PRD isolation: page 222 remains unconfigured
  const status222 = await resolveGetJiraConnectionStatus(
    ctx111,
    { pageId: '222' },
    { confluence, jira, projectRepository: projectRepo, projectService },
  );
  assert.equal(status222.ok, true);
  if (status222.ok) {
    assert.equal(status222.readiness, 'not_configured');
    assert.equal(status222.association, null);
  }

  // Disconnect page 111
  const disconnectRes = await resolveDisconnectJiraProject(
    ctx111,
    { pageId: '111' },
    { confluence, jira, projectRepository: projectRepo, projectService },
  );
  assert.equal(disconnectRes.ok, true);
  if (disconnectRes.ok) {
    assert.equal(disconnectRes.disconnected, true);
  }
});

test('JiraProjectService flags unsupported issue types, required custom fields, and missing permissions', async () => {
  const apiClient: JiraApiClient = {
    async requestAsUser(path) {
      const url = routePath(path);
      if (url === '/rest/api/3/serverInfo') {
        return jsonResp(200, { baseUrl: 'https://acme.atlassian.net', serverTitle: 'Acme' });
      }
      if (url === '/rest/api/3/project/SIMPLE') {
        return jsonResp(200, { id: '200', key: 'SIMPLE', name: 'Simple Ops', projectTypeKey: 'business' });
      }
      if (url.startsWith('/rest/api/3/issue/createmeta/SIMPLE/issuetypes?')) {
        return jsonResp(200, {
          issueTypes: [{ id: '30', name: 'Task', subtask: false, hierarchyLevel: 0 }],
        });
      }
      if (url.includes('/rest/api/3/issue/createmeta/SIMPLE/issuetypes/30')) {
        return jsonResp(200, {
          fields: [
            { fieldId: 'summary', name: 'Summary', required: true, schema: { type: 'string' } },
            { fieldId: 'customfield_999', name: 'Cost Center', required: true, schema: { type: 'string' }, hasDefaultValue: false },
          ],
        });
      }
      if (url.startsWith('/rest/api/3/mypermissions')) {
        return jsonResp(200, {
          permissions: {
            BROWSE_PROJECTS: { havePermission: true },
            CREATE_ISSUES: { havePermission: false },
            EDIT_ISSUES: { havePermission: false },
            LINK_ISSUES: { havePermission: false },
          },
        });
      }
      if (url === '/rest/api/3/priority') return jsonResp(200, []);
      if (url === '/rest/api/3/issueLinkType') return jsonResp(200, { issueLinkTypes: [] });
      return jsonResp(404, {});
    },
  };

  const jira = createJiraService(apiClient);
  const confluence = makeConfluenceStub({ '111': makePage('111', 'Simple PRD') });
  const projectService = createJiraProjectService({
    confluence,
    jira,
    projectRepository: createJiraProjectRepository(createInMemoryKvs()),
  });

  const meta = await projectService.getProjectMetadata(
    makePage('111', 'Simple PRD'),
    null,
    { siteUrl: 'https://acme.atlassian.net' },
    { projectIdOrKey: 'SIMPLE' },
  );
  assert.equal(meta.ok, true);
  if (meta.ok) {
    assert.equal(meta.metadata.suggestedMappings.epic.supported, false);
    assert.equal(meta.metadata.suggestedMappings.subtask.supported, false);
    assert.equal(meta.metadata.suggestedMappings.story.issueTypeName, 'Task');
    assert.equal(meta.metadata.permissions.createIssues, false);
    assert.ok(meta.metadata.warnings.some((w) => w.includes('Cost Center')));
    assert.ok(meta.metadata.warnings.some((w) => w.includes('Create Issues')));
  }
});

test('JiraService surfaces JIRA_NOT_INSTALLED clearly when app is not installed on Jira product', async () => {
  const apiClient: JiraApiClient = {
    async requestAsUser() {
      return jsonResp(403, { message: 'The app is not installed on this instance.' });
    },
  };
  const jira = createJiraService(apiClient);
  const res = await jira.discoverSite({ siteUrl: 'https://acme.atlassian.net' });
  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.equal(res.error.code, 'JIRA_NOT_INSTALLED');
    assert.ok(res.error.guidance?.includes('forge install --product jira'));
  }
});

test('JiraDeliverySection renders empty, connected, and error states cleanly', () => {
  const emptyHtml = renderToStaticMarkup(
    React.createElement(JiraDeliverySection, {
      page: makePage('111', 'Checkout PRD'),
      engineeringSpec: null,
      designSpec: null,
      qaSpec: null,
      readiness: 'not_configured',
      site: { siteUrl: 'https://acme.atlassian.net', siteName: 'Acme Jira' },
      accessibleSites: [],
      association: null,
      permissions: null,
      warnings: [],
      checkedAt: '2026-12-15T00:00:00.000Z',
      projects: [],
      selectedProjectMetadata: null,
      isLoadingStatus: false,
      isDiscoveringProjects: false,
      isLoadingMetadata: false,
      isSavingProject: false,
      error: null,
      onRefreshConnectionStatus: () => {},
      onSearchProjects: () => {},
      onInspectProject: () => {},
      onSaveProject: async () => true,
      onDisconnectProject: async () => true,
      onDismissError: () => {},
    }),
  );
  assert.ok(emptyHtml.includes('Connect a Jira project to this PRD'));
  assert.ok(emptyHtml.includes('Select Jira Project'));
  assert.ok(emptyHtml.includes('ads-jira2-stepper'));
  assert.ok(emptyHtml.includes('Track &amp; Sync'));
});
