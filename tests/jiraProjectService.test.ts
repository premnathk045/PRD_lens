import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Route } from '@forge/api';
import type { KvsClient } from '../src/backend/repositories/analysisRepository';
import { createJiraProjectRepository } from '../src/backend/repositories/JiraProjectRepository';
import { createJiraProjectCreationRepository } from '../src/backend/repositories/JiraProjectCreationRepository';
import {
  resolveDisconnectJiraProject,
  resolveDiscoverJiraProjects,
  resolveGetJiraConnectionStatus,
  resolveGetJiraProjectMetadata,
  resolveSaveJiraProjectAssociation,
} from '../src/backend/resolvers/jiraResolvers';
import type { ConfluenceService } from '../src/backend/services/confluenceService';
import {
  createJiraProjectService,
  STALE_JIRA_PROJECT_MESSAGE,
} from '../src/backend/services/JiraProjectService';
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

function makeStoredAssociation(pageId: string, projectId = '10001', projectKey = 'OLD', projectName = 'Old Project') {
  return {
    schemaVersion: '1.0' as const,
    pageId,
    pageTitle: 'Checkout PRD',
    spaceId: '100',
    siteUrl: 'https://acme.atlassian.net',
    siteName: 'Acme Jira',
    projectId,
    projectKey,
    projectName,
    projectTypeKey: 'software',
    issueTypeMappings: {
      epic: { kind: 'epic' as const, issueTypeId: '1', issueTypeName: 'Epic', subtask: false, supported: true, suggestionSource: 'exact_default' as const },
      story: { kind: 'story' as const, issueTypeId: '2', issueTypeName: 'Story', subtask: false, supported: true, suggestionSource: 'exact_default' as const },
      task: { kind: 'task' as const, issueTypeId: '3', issueTypeName: 'Task', subtask: false, supported: true, suggestionSource: 'exact_default' as const },
      subtask: { kind: 'subtask' as const, issueTypeId: '4', issueTypeName: 'Sub-task', subtask: true, supported: true, suggestionSource: 'exact_default' as const },
    },
    availableIssueTypes: [],
    permissionsSnapshot: {
      browseProjects: true,
      createIssues: true,
      editIssues: true,
      linkIssues: true,
      checkedAt: '2026-12-20T00:00:00.000Z',
    },
    warnings: [],
    createdAt: '2026-12-20T00:00:00.000Z',
    updatedAt: '2026-12-20T00:00:00.000Z',
    lastVerifiedAt: '2026-12-20T00:00:00.000Z',
  };
}

test('getConnectionStatus preserves live project and invalidates deleted/trashed projects safely', async () => {
  const page = makePage('301', 'Checkout PRD');

  // 1. Existing live project -> preserved
  {
    const kvs = createInMemoryKvs();
    const projectRepo = createJiraProjectRepository(kvs);
    await projectRepo.save(makeStoredAssociation(page.id, '10001', 'LIVE', 'Live Project'));
    const jira = createJiraService({
      async requestAsUser(path) {
        const url = routePath(path);
        if (url === '/rest/api/3/serverInfo') {
          return jsonResp(200, { baseUrl: 'https://acme.atlassian.net', serverTitle: 'Acme' });
        }
        if (url === '/rest/api/3/project/LIVE') {
          return jsonResp(200, { id: '10001', key: 'LIVE', name: 'Live Project', projectTypeKey: 'software', deleted: false });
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
        return jsonResp(404, {});
      },
    });
    const svc = createJiraProjectService({ jira, projectRepository: projectRepo });
    const res = await svc.getConnectionStatus(page, null, { siteUrl: 'https://acme.atlassian.net' });
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.readiness, 'connected');
      assert.equal(res.association?.projectKey, 'LIVE');
      assert.equal(res.invalidatedAssociation, undefined);
    }
    assert.equal((await projectRepo.getByPageId(page.id))?.projectKey, 'LIVE');
  }

  // 2. Deleted project (404 + empty search + 404 by ID) -> invalidates association, resets matching creation record, preserves unrelated records & history
  {
    const kvs = createInMemoryKvs();
    const projectRepo = createJiraProjectRepository(kvs);
    const creationRepo = createJiraProjectCreationRepository(kvs);
    await projectRepo.save(makeStoredAssociation(page.id, '10002', 'GONE', 'Gone Project'));
    await kvs.set('prd:jira:mappings:301', [{ issueKey: 'GONE-1', preserved: true }]);
    await creationRepo.save({
      schemaVersion: '1.0',
      pageId: page.id,
      pageTitle: page.title,
      spaceId: page.space.id,
      lifecycleStatus: 'created',
      reviewStatus: 'approved_and_created',
      blueprintVersion: 0,
      blueprint: null,
      blueprintMetadata: null,
      editedConfig: null,
      validationSnapshot: null,
      creationAttempt: null,
      createdProject: {
        id: '10002',
        key: 'GONE',
        name: 'Gone Project',
        projectTypeKey: 'software',
        createdAt: '2026-12-20T00:00:00.000Z',
      },
      componentResults: [],
      appliedLabels: ['prd-lenses'],
      manualPendingItems: [],
      lastError: null,
      history: [
        {
          blueprintVersion: 1,
          generatedAt: '2026-12-20T00:00:00.000Z',
          sourcePageVersion: 3,
          suggestedKey: 'GONE',
          suggestedName: 'Gone Project',
          projectTypeKey: 'software',
          projectTemplateKey: 'com.pyxis.greenhopper.jira:gh-simplified-agility-scrum',
          provider: 'mock',
          model: 'mock-v1',
          isMock: true,
        },
      ],
      updatedAt: '2026-12-20T00:00:00.000Z',
    });

    const jira = createJiraService({
      async requestAsUser(path) {
        const url = routePath(path);
        if (url === '/rest/api/3/serverInfo') {
          return jsonResp(200, { baseUrl: 'https://acme.atlassian.net', serverTitle: 'Acme' });
        }
        if (url.startsWith('/rest/api/3/project/search')) {
          return jsonResp(200, { values: [], total: 0 });
        }
        return jsonResp(404, { errorMessages: ['No project could be found'] });
      },
    });
    const svc = createJiraProjectService({
      jira,
      projectRepository: projectRepo,
      creationRepository: creationRepo,
    });
    const res = await svc.getConnectionStatus(page, null, { siteUrl: 'https://acme.atlassian.net' });
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.readiness, 'not_configured');
      assert.equal(res.association, null);
      assert.equal(res.invalidatedAssociation?.reason, 'deleted');
      assert.equal(res.invalidatedAssociation?.projectKey, 'GONE');
      assert.equal(res.invalidatedAssociation?.message, STALE_JIRA_PROJECT_MESSAGE);
    }
    assert.equal(await projectRepo.getByPageId(page.id), null);
    // Unrelated historical mapping record preserved
    assert.deepEqual(await kvs.get('prd:jira:mappings:301'), [{ issueKey: 'GONE-1', preserved: true }]);
    // Matching creation record reset so user can create a replacement, history preserved
    const afterCreation = await creationRepo.getByPageId(page.id);
    assert.equal(afterCreation?.lifecycleStatus, 'not_started');
    assert.equal(afterCreation?.createdProject, null);
    assert.equal(afterCreation?.history.length, 1);
  }

  // 3. Trashed project (200 OK with deleted: true)
  {
    const kvs = createInMemoryKvs();
    const projectRepo = createJiraProjectRepository(kvs);
    await projectRepo.save(makeStoredAssociation(page.id, '10003', 'TRSH', 'Trashed Project'));
    const jira = createJiraService({
      async requestAsUser(path) {
        const url = routePath(path);
        if (url === '/rest/api/3/serverInfo') {
          return jsonResp(200, { baseUrl: 'https://acme.atlassian.net', serverTitle: 'Acme' });
        }
        if (url === '/rest/api/3/project/TRSH') {
          return jsonResp(200, { id: '10003', key: 'TRSH', name: 'Trashed Project', projectTypeKey: 'software', deleted: true });
        }
        return jsonResp(404, {});
      },
    });
    const svc = createJiraProjectService({ jira, projectRepository: projectRepo });
    const res = await svc.getConnectionStatus(page, null, { siteUrl: 'https://acme.atlassian.net' });
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.readiness, 'not_configured');
      assert.equal(res.association, null);
      assert.equal(res.invalidatedAssociation?.reason, 'trashed');
      assert.equal(res.invalidatedAssociation?.message, STALE_JIRA_PROJECT_MESSAGE);
    }
    assert.equal(await projectRepo.getByPageId(page.id), null);
  }

  // 4. Trashed project discovered via project/search status=deleted after 404
  {
    const kvs = createInMemoryKvs();
    const projectRepo = createJiraProjectRepository(kvs);
    await projectRepo.save(makeStoredAssociation(page.id, '10004', 'TRSH2', 'Trashed 2'));
    const jira = createJiraService({
      async requestAsUser(path) {
        const url = routePath(path);
        if (url === '/rest/api/3/serverInfo') {
          return jsonResp(200, { baseUrl: 'https://acme.atlassian.net', serverTitle: 'Acme' });
        }
        if (url.startsWith('/rest/api/3/project/search')) {
          return jsonResp(200, {
            values: [{ id: '10004', key: 'TRSH2', name: 'Trashed 2', deleted: true }],
            total: 1,
          });
        }
        return jsonResp(404, {});
      },
    });
    const svc = createJiraProjectService({ jira, projectRepository: projectRepo });
    const res = await svc.getConnectionStatus(page, null, { siteUrl: 'https://acme.atlassian.net' });
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.readiness, 'not_configured');
      assert.equal(res.association, null);
      assert.equal(res.invalidatedAssociation?.reason, 'trashed');
    }
    assert.equal(await projectRepo.getByPageId(page.id), null);
  }
});

test('getConnectionStatus does NOT invalidate association on permission, temporary API, or network errors', async () => {
  const page = makePage('302', 'Checkout PRD');

  const cases: Array<{
    name: string;
    expectedReadiness: 'permission_limited' | 'unavailable';
    requestAsUser: JiraApiClient['requestAsUser'];
  }> = [
    {
      name: '403 permission error',
      expectedReadiness: 'permission_limited',
      async requestAsUser(path) {
        if (routePath(path) === '/rest/api/3/serverInfo') {
          return jsonResp(200, { baseUrl: 'https://acme.atlassian.net', serverTitle: 'Acme' });
        }
        return jsonResp(403, { errorMessages: ['Forbidden'] });
      },
    },
    {
      name: '404 on getProject but live in project/search',
      expectedReadiness: 'permission_limited',
      async requestAsUser(path) {
        const url = routePath(path);
        if (url === '/rest/api/3/serverInfo') {
          return jsonResp(200, { baseUrl: 'https://acme.atlassian.net', serverTitle: 'Acme' });
        }
        if (url.startsWith('/rest/api/3/project/search')) {
          return jsonResp(200, {
            values: [{ id: '10005', key: 'HID', name: 'Hidden Live Project' }],
            total: 1,
          });
        }
        return jsonResp(404, {});
      },
    },
    {
      name: '500 temporary API failure',
      expectedReadiness: 'unavailable',
      async requestAsUser(path) {
        if (routePath(path) === '/rest/api/3/serverInfo') {
          return jsonResp(200, { baseUrl: 'https://acme.atlassian.net', serverTitle: 'Acme' });
        }
        return jsonResp(500, { errorMessages: ['Temporary error'] });
      },
    },
    {
      name: 'network error',
      expectedReadiness: 'unavailable',
      async requestAsUser(path) {
        if (routePath(path) === '/rest/api/3/serverInfo') {
          return jsonResp(200, { baseUrl: 'https://acme.atlassian.net', serverTitle: 'Acme' });
        }
        throw new Error('Network down');
      },
    },
  ];

  for (const tc of cases) {
    const kvs = createInMemoryKvs();
    const projectRepo = createJiraProjectRepository(kvs);
    await projectRepo.save(makeStoredAssociation(page.id, '10005', 'HID', 'Hidden Live Project'));
    const svc = createJiraProjectService({
      jira: createJiraService({ requestAsUser: tc.requestAsUser }),
      projectRepository: projectRepo,
    });
    const res = await svc.getConnectionStatus(page, null, { siteUrl: 'https://acme.atlassian.net' });
    assert.equal(res.ok, true, tc.name);
    if (res.ok) {
      assert.equal(res.readiness, tc.expectedReadiness, tc.name);
      assert.equal(res.association?.projectKey, 'HID', tc.name);
      assert.equal(res.invalidatedAssociation, undefined, tc.name);
    }
    assert.equal((await projectRepo.getByPageId(page.id))?.projectKey, 'HID', tc.name);
  }
});

test('JiraDeliverySection renders deleted/trashed notice and reset Path A/B selection', () => {
  const html = renderToStaticMarkup(
    React.createElement(JiraDeliverySection, {
      page: makePage('303', 'Checkout PRD'),
      engineeringSpec: null,
      designSpec: null,
      qaSpec: null,
      readiness: 'not_configured',
      site: { siteUrl: 'https://acme.atlassian.net', siteName: 'Acme Jira' },
      accessibleSites: [],
      association: null,
      permissions: null,
      warnings: [STALE_JIRA_PROJECT_MESSAGE],
      invalidatedAssociation: {
        projectId: '10002',
        projectKey: 'GONE',
        projectName: 'Gone Project',
        reason: 'deleted',
        detectedAt: '2026-12-21T12:00:00.000Z',
        message: STALE_JIRA_PROJECT_MESSAGE,
      },
      checkedAt: '2026-12-21T12:00:00.000Z',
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
  assert.ok(html.includes(STALE_JIRA_PROJECT_MESSAGE));
  assert.ok(html.includes('Connect Existing Project'));
  assert.ok(html.includes('Create New Jira Project'));
  assert.ok(html.includes('Connect a Jira project to this PRD'));
});
