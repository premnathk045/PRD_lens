import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { KvsClient } from '../src/backend/repositories/analysisRepository';
import { createAnalysisRepository } from '../src/backend/repositories/analysisRepository';
import { createDeliveryPlanRepository } from '../src/backend/repositories/DeliveryPlanRepository';
import { createDesignSpecificationRepository } from '../src/backend/repositories/DesignSpecificationRepository';
import { createEngineeringSpecificationRepository } from '../src/backend/repositories/EngineeringSpecificationRepository';
import { createJiraProjectCreationRepository } from '../src/backend/repositories/JiraProjectCreationRepository';
import { createJiraProjectRepository } from '../src/backend/repositories/JiraProjectRepository';
import { createQaSpecificationRepository } from '../src/backend/repositories/QaSpecificationRepository';
import { createRequirementsIntelligenceRepository } from '../src/backend/repositories/RequirementsIntelligenceRepository';
import {
  resolveCreateJiraProject,
  resolveGetJiraProjectCreationState,
  resolveSaveJiraProjectDraft,
  resolveValidateJiraProjectCreation,
} from '../src/backend/resolvers/jiraResolvers';
import type { ConfluenceService } from '../src/backend/services/confluenceService';
import { createDeliveryPlanService } from '../src/backend/services/DeliveryPlanService';
import { createJiraProjectCreationService } from '../src/backend/services/JiraProjectCreationService';
import {
  createJiraService,
  type JiraApiClient,
  type JiraRequestInit,
  type JiraRequestResult,
} from '../src/backend/services/jiraService';
import { buildDeterministicJiraProjectConfig } from '../src/shared/jiraProjectConfigBuilder';
import type {
  ConfluencePageData,
  ForgeResolverContext,
  JiraProjectEditedConfig,
  StoredJiraProjectAssociation,
} from '../src/backend/types/index';
import { JiraDeliverySection } from '../src/frontend/components/JiraDeliverySection';
import { JiraProjectCreationPanel } from '../src/frontend/components/JiraProjectCreationPanel';

function createInMemoryKvs(): KvsClient {
  const store = new Map<string, unknown>();
  return {
    async get<T>(key: string) {
      return structuredClone(store.get(key)) as T | undefined;
    },
    async set<T>(key: string, value: T) {
      store.set(key, structuredClone(value));
    },
    async delete(key: string) {
      store.delete(key);
    },
  };
}

function makePage(id = '200', title = 'Loyalty Rewards Engine'): ConfluencePageData {
  return {
    id,
    title,
    status: 'current',
    contentType: 'page',
    space: { id: '100', key: 'PRD', name: 'Product' },
    version: { number: 2 },
    webUrl: `https://acme.atlassian.net/wiki/spaces/PRD/pages/${id}`,
    body: {
      representation: 'storage',
      rawValue: '<p>Build tiered loyalty points, redemption catalog, and fraud controls.</p>',
      isEmpty: false,
      blocks: [
        {
          type: 'paragraph',
          text: 'Build tiered loyalty points, redemption catalog, and fraud controls.',
        },
      ],
      plainText:
        'Build tiered loyalty points, redemption catalog, and fraud controls.',
    },
    retrievedAt: '2026-12-21T00:00:00.000Z',
  };
}

function makeConfluenceStub(page: ConfluencePageData): ConfluenceService {
  return {
    getModuleStatus: () => ({
      configured: true,
      apiTarget: 'Confluence Cloud REST API v2',
    }),
    extractContext: (ext, meta) => ({
      contentId: ext?.content?.id,
      contentType: ext?.content?.type,
      siteUrl: meta?.siteUrl,
      moduleKey: meta?.moduleKey,
    }),
    async getCurrentPage(ctx) {
      const id = ctx?.extension?.content?.id;
      if (id !== page.id) {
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
    statusText: status >= 200 && status < 300 ? 'OK' : 'Error',
    json: async () => body,
    text: async () => JSON.stringify(body),
  };
}

interface FakeJiraState {
  administer: boolean;
  createProjectPerm: boolean;
  projects: Map<
    string,
    {
      id: string;
      key: string;
      name: string;
      projectTypeKey: string;
      style: string;
      archived?: boolean;
      deleted?: boolean;
    }
  >;
  componentsByProject: Map<string, Array<{ id: string; name: string; description?: string }>>;
  postProjectCalls: number;
  postComponentCalls: number;
  failNextProjectPost?: 'network_after_create' | 'http_403' | 'http_500';
  failComponentNames?: Set<string>;
}

function createFakeJiraClient(state: FakeJiraState): JiraApiClient {
  return {
    async requestAsUser(routePath, init?: JiraRequestInit) {
      const pathStr = routePath.value;
      const method = init?.method ?? 'GET';

      if (pathStr.startsWith('/rest/api/3/serverInfo')) {
        return jsonResp(200, {
          baseUrl: 'https://acme.atlassian.net',
          serverTitle: 'Acme Jira',
          deploymentType: 'Cloud',
        });
      }
      if (pathStr.startsWith('/rest/api/3/myself')) {
        return jsonResp(200, {
          accountId: 'acc-pm-1',
          displayName: 'Alex PM',
          active: true,
          accountType: 'atlassian',
        });
      }
      if (pathStr.startsWith('/rest/api/3/user/search')) {
        return jsonResp(200, [
          {
            accountId: 'acc-pm-1',
            displayName: 'Alex PM',
            active: true,
            accountType: 'atlassian',
          },
          {
            accountId: 'acc-eng-2',
            displayName: 'Taylor Eng',
            active: true,
            accountType: 'atlassian',
          },
        ]);
      }
      if (pathStr.startsWith('/rest/api/3/project/type')) {
        return jsonResp(200, [
          { key: 'software', formattedKey: 'Software' },
          { key: 'business', formattedKey: 'Business' },
        ]);
      }
      if (pathStr.startsWith('/rest/api/3/projectCategory')) {
        return jsonResp(200, [{ id: '10', name: 'Product' }]);
      }
      if (pathStr.startsWith('/rest/api/3/mypermissions')) {
        if (pathStr.includes('ADMINISTER')) {
          return jsonResp(200, {
            permissions: {
              ADMINISTER: { havePermission: state.administer },
              CREATE_PROJECT: { havePermission: state.createProjectPerm },
              USER_PICKER: { havePermission: true },
            },
          });
        }
        return jsonResp(200, {
          permissions: {
            BROWSE_PROJECTS: { havePermission: true },
            CREATE_ISSUES: { havePermission: true },
            EDIT_ISSUES: { havePermission: true },
            LINK_ISSUES: { havePermission: true },
          },
        });
      }
      if (pathStr.startsWith('/rest/api/3/project/search')) {
        const url = new URL(`https://local${pathStr}`);
        const keysParam = url.searchParams.get('keys');
        const values = Array.from(state.projects.values()).filter((p) => {
          if (keysParam && p.key.toUpperCase() !== keysParam.toUpperCase()) {
            return false;
          }
          return true;
        });
        return jsonResp(200, { values, total: values.length });
      }
      if (pathStr === '/rest/api/3/project' && method === 'POST') {
        state.postProjectCalls += 1;
        const body = JSON.parse(init?.body ?? '{}') as {
          key: string;
          name: string;
          projectTypeKey: string;
          projectTemplateKey: string;
        };
        if (state.failNextProjectPost === 'http_403') {
          state.failNextProjectPost = undefined;
          return jsonResp(403, { errorMessages: ['User is not a Jira admin'] });
        }
        if (state.failNextProjectPost === 'http_500') {
          state.failNextProjectPost = undefined;
          return jsonResp(500, { errorMessages: ['Internal server error'] });
        }
        const style = body.projectTemplateKey.includes('classic')
          ? 'classic'
          : 'next-gen';
        const created = {
          id: String(10000 + state.projects.size + 1),
          key: body.key,
          name: body.name,
          projectTypeKey: body.projectTypeKey,
          style,
        };
        state.projects.set(created.key, created);
        if (state.failNextProjectPost === 'network_after_create') {
          state.failNextProjectPost = undefined;
          throw new Error('Simulated timeout after Jira created project');
        }
        return jsonResp(201, {
          id: created.id,
          key: created.key,
          self: `https://acme.atlassian.net/rest/api/3/project/${created.id}`,
        });
      }
      if (
        pathStr.startsWith('/rest/api/3/project/') &&
        pathStr.endsWith('/components') &&
        method === 'GET'
      ) {
        const key = pathStr
          .replace('/rest/api/3/project/', '')
          .replace('/components', '');
        return jsonResp(200, state.componentsByProject.get(key) ?? []);
      }
      if (pathStr.startsWith('/rest/api/3/project/') && method === 'GET') {
        const key = pathStr.replace('/rest/api/3/project/', '').split('?')[0];
        const found = state.projects.get(key.toUpperCase());
        if (!found) {
          return jsonResp(404, { errorMessages: [`Project ${key} not found`] });
        }
        return jsonResp(200, {
          ...found,
          issueTypes: [
            { id: '1', name: 'Epic', subtask: false, hierarchyLevel: 1 },
            { id: '2', name: 'Story', subtask: false, hierarchyLevel: 0 },
            { id: '3', name: 'Task', subtask: false, hierarchyLevel: 0 },
            { id: '4', name: 'Sub-task', subtask: true, hierarchyLevel: -1 },
          ],
        });
      }
      if (pathStr === '/rest/api/3/component' && method === 'POST') {
        state.postComponentCalls += 1;
        const body = JSON.parse(init?.body ?? '{}') as {
          project: string;
          name: string;
          description?: string;
        };
        if (state.failComponentNames?.has(body.name)) {
          return jsonResp(500, { errorMessages: ['Component service unavailable'] });
        }
        const list = state.componentsByProject.get(body.project) ?? [];
        const item = {
          id: `cmp-${list.length + 1}`,
          name: body.name,
          ...(body.description ? { description: body.description } : {}),
        };
        list.push(item);
        state.componentsByProject.set(body.project, list);
        return jsonResp(201, item);
      }
      if (pathStr.includes('/issue/createmeta/') && pathStr.includes('/issuetypes/')) {
        return jsonResp(200, { fields: [] });
      }
      if (pathStr.includes('/issue/createmeta/')) {
        return jsonResp(200, {
          issueTypes: [
            { id: '1', name: 'Epic', subtask: false, hierarchyLevel: 1 },
            { id: '2', name: 'Story', subtask: false, hierarchyLevel: 0 },
            { id: '3', name: 'Task', subtask: false, hierarchyLevel: 0 },
            { id: '4', name: 'Sub-task', subtask: true, hierarchyLevel: -1 },
          ],
        });
      }
      if (pathStr.startsWith('/rest/api/3/priority')) {
        return jsonResp(200, [{ id: '3', name: 'Medium' }]);
      }
      if (pathStr.startsWith('/rest/api/3/issueLinkType')) {
        return jsonResp(200, {
          issueLinkTypes: [
            { id: '1', name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
          ],
        });
      }
      return jsonResp(404, { errorMessages: [`Unhandled ${method} ${pathStr}`] });
    },
  };
}

function setupHarness(params: {
  page: ConfluencePageData;
  kvs: KvsClient;
  jiraState: FakeJiraState;
}) {
  const creationRepo = createJiraProjectCreationRepository(params.kvs);
  const projectRepo = createJiraProjectRepository(params.kvs);
  const jira = createJiraService(createFakeJiraClient(params.jiraState));
  const confluence = makeConfluenceStub(params.page);
  const resolverCtx: ForgeResolverContext = {
    accountId: 'acc-pm-1',
    siteUrl: 'https://acme.atlassian.net',
    moduleKey: 'prd-lenses-global-page',
    extension: {
      type: 'confluence:globalPage',
      content: { id: params.page.id, type: 'page' },
    },
  };
  const deps = {
    confluence,
    jira,
    projectRepository: projectRepo,
    creationRepository: creationRepo,
  };
  const config: JiraProjectEditedConfig = buildDeterministicJiraProjectConfig({
    prd: {
      pageId: params.page.id,
      pageTitle: params.page.title,
      webUrl: params.page.webUrl,
      spaceId: params.page.space.id,
      spaceKey: params.page.space.key,
      spaceName: params.page.space.name,
    },
    currentUser: { accountId: 'acc-pm-1', displayName: 'Alex PM' },
  }).config;

  return { creationRepo, projectRepo, jira, resolverCtx, deps, config };
}

test('Deterministic workflow needs zero AI calls: initial state, draft save, validation, and permission/key/template guards', async () => {
  const page = makePage('201');
  const kvs = createInMemoryKvs();
  const state: FakeJiraState = {
    administer: false,
    createProjectPerm: true, // CREATE_PROJECT alone must NOT bypass ADMINISTER check
    projects: new Map([
      [
        'TAKEN',
        {
          id: '999',
          key: 'TAKEN',
          name: 'Existing Project',
          projectTypeKey: 'software',
          style: 'classic',
        },
      ],
    ]),
    componentsByProject: new Map(),
    postProjectCalls: 0,
    postComponentCalls: 0,
  };

  const { deps, resolverCtx, config } = setupHarness({
    page,
    kvs,
    jiraState: state,
  });

  // Initial state returns deterministic config immediately with no stored record or AI job
  const initialState = await resolveGetJiraProjectCreationState(
    resolverCtx,
    { pageId: page.id },
    deps,
  );
  assert.equal(initialState.ok, true);
  if (initialState.ok) {
    assert.equal(initialState.record, null);
    assert.equal(initialState.initialConfig?.projectName, 'Loyalty Rewards Engine');
    assert.equal(initialState.initialConfig?.projectKey, 'LRE');
    assert.equal(initialState.initialConfig?.labels[0]?.label, 'prd-lenses');
  }

  // Saving draft works without any AI blueprint record
  const draftRes = await resolveSaveJiraProjectDraft(
    resolverCtx,
    {
      pageId: page.id,
      config: {
        ...config,
        projectName: 'Edited Loyalty App',
        projectKey: 'TAKEN',
        description: 'Edited description summarizing the rewards engine PRD.',
      },
    },
    deps,
  );
  assert.equal(draftRes.ok, true);
  if (draftRes.ok) {
    assert.equal(draftRes.record.lifecycleStatus, 'awaiting_review');
    assert.equal(draftRes.record.editedConfig?.projectName, 'Edited Loyalty App');
  }

  // Validation blocks taken key AND missing ADMINISTER
  const valRes = await resolveValidateJiraProjectCreation(
    resolverCtx,
    { pageId: page.id },
    deps,
  );
  assert.equal(valRes.ok, true);
  if (valRes.ok) {
    assert.equal(valRes.validation.canCreate, false);
    assert.equal(valRes.validation.hasAdminPermission, false);
    assert.equal(valRes.validation.keyAvailable, false);
  }

  // Validation rejects invalid key syntax & mismatched type/template
  const badTplRes = await resolveValidateJiraProjectCreation(
    resolverCtx,
    {
      pageId: page.id,
      config: {
        ...config,
        projectKey: '1bad',
        projectTypeKey: 'business',
        projectTemplateKey:
          'com.pyxis.greenhopper.jira:gh-simplified-agility-scrum',
      },
    },
    deps,
  );
  assert.equal(badTplRes.ok, true);
  if (badTplRes.ok) {
    assert.equal(badTplRes.validation.isValid, false);
    assert.ok(
      badTplRes.validation.fieldIssues.some((i) => i.field === 'projectKey'),
    );
    assert.ok(
      badTplRes.validation.fieldIssues.some(
        (i) => i.field === 'projectTemplateKey',
      ),
    );
  }

  // Confirm creation rejects without explicit confirmation
  const unconfirmed = await resolveCreateJiraProject(
    resolverCtx,
    { pageId: page.id, config, confirmed: false },
    deps,
  );
  assert.equal(unconfirmed.ok, false);
  assert.equal(state.postProjectCalls, 0);

  // Confirm creation rejects when ADMINISTER is missing
  const denied = await resolveCreateJiraProject(
    resolverCtx,
    {
      pageId: page.id,
      config: { ...config, projectKey: 'LOYAL' },
      confirmed: true,
    },
    deps,
  );
  assert.equal(denied.ok, false);
  if (!denied.ok) {
    assert.equal(denied.error.code, 'ADMIN_PERMISSION_REQUIRED');
  }
  assert.equal(state.postProjectCalls, 0);
});

test('API failure preserves edits; timeout after Jira creates project recovers without duplicate POST', async () => {
  const page = makePage('202');
  const kvs = createInMemoryKvs();
  const state: FakeJiraState = {
    administer: true,
    createProjectPerm: true,
    projects: new Map(),
    componentsByProject: new Map(),
    postProjectCalls: 0,
    postComponentCalls: 0,
    failNextProjectPost: 'http_500',
  };
  const { deps, resolverCtx, config, creationRepo } = setupHarness({
    page,
    kvs,
    jiraState: state,
  });

  const edited: JiraProjectEditedConfig = {
    ...config,
    projectName: 'Loyalty Core',
    projectKey: 'LOY',
    leadAccountId: 'acc-pm-1',
    leadDisplayName: 'Alex PM',
  };

  // HTTP 500 -> failed, edits preserved
  const failRes = await resolveCreateJiraProject(
    resolverCtx,
    { pageId: page.id, config: edited, confirmed: true },
    deps,
  );
  assert.equal(failRes.ok, false);
  const afterFail = await creationRepo.getByPageId(page.id);
  assert.equal(afterFail?.lifecycleStatus, 'failed');
  assert.equal(afterFail?.editedConfig?.projectName, 'Loyalty Core');

  // Jira creates project, then network times out
  state.failNextProjectPost = 'network_after_create';
  const timeoutRes = await resolveCreateJiraProject(
    resolverCtx,
    { pageId: page.id, config: edited, confirmed: true },
    deps,
  );
  assert.equal(timeoutRes.ok, false);
  assert.equal(state.postProjectCalls, 2);
  assert.equal(state.projects.has('LOY'), true);
  const afterTimeout = await creationRepo.getByPageId(page.id);
  assert.equal(afterTimeout?.creationAttempt?.retryRequiresVerification, true);

  // Retry MUST discover LOY via GET and recover with ZERO additional POST /rest/api/3/project
  const retryRes = await resolveCreateJiraProject(
    resolverCtx,
    { pageId: page.id, config: edited, confirmed: true },
    deps,
  );
  assert.equal(retryRes.ok, true);
  if (retryRes.ok) {
    assert.equal(retryRes.recoveredExisting, true);
    assert.equal(retryRes.record.lifecycleStatus, 'created');
    assert.equal(retryRes.association?.projectKey, 'LOY');
  }
  assert.equal(state.postProjectCalls, 2);
});

test('Concurrent creation attempt is blocked by TTL lock; expired lock recovers cleanly', async () => {
  const page = makePage('203');
  const kvs = createInMemoryKvs();
  const state: FakeJiraState = {
    administer: true,
    createProjectPerm: true,
    projects: new Map(),
    componentsByProject: new Map(),
    postProjectCalls: 0,
    postComponentCalls: 0,
  };
  const { deps, resolverCtx, config, creationRepo } = setupHarness({
    page,
    kvs,
    jiraState: state,
  });

  const lock = await creationRepo.acquireLock({
    pageId: page.id,
    action: 'create_project',
  });
  assert.ok(lock);

  const blocked = await resolveCreateJiraProject(
    resolverCtx,
    { pageId: page.id, config, confirmed: true },
    deps,
  );
  assert.equal(blocked.ok, false);
  if (!blocked.ok) {
    assert.equal(blocked.error.code, 'CREATION_IN_PROGRESS');
  }
  assert.equal(state.postProjectCalls, 0);
  await creationRepo.releaseLock(page.id, lock!.lockId);

  // Expired lock does not block subsequent acquisition
  const expired = await creationRepo.acquireLock({
    pageId: page.id,
    action: 'create_project',
    ttlMs: -1000,
  });
  assert.ok(expired);
  const reacquired = await creationRepo.acquireLock({
    pageId: page.id,
    action: 'create_project',
  });
  assert.ok(reacquired);
  await creationRepo.releaseLock(page.id, reacquired!.lockId);
});

test('Protects existing Jira project association unless explicitly confirmed', async () => {
  const page = makePage('204');
  const kvs = createInMemoryKvs();
  const state: FakeJiraState = {
    administer: true,
    createProjectPerm: true,
    projects: new Map(),
    componentsByProject: new Map(),
    postProjectCalls: 0,
    postComponentCalls: 0,
  };
  const { deps, resolverCtx, config, projectRepo } = setupHarness({
    page,
    kvs,
    jiraState: state,
  });

  const existingAssoc: StoredJiraProjectAssociation = {
    schemaVersion: '1.0',
    pageId: page.id,
    pageTitle: page.title,
    spaceId: page.space.id,
    siteUrl: 'https://acme.atlassian.net',
    projectId: '500',
    projectKey: 'OLD',
    projectName: 'Old Project',
    projectTypeKey: 'software',
    issueTypeMappings: {
      epic: { kind: 'epic', issueTypeId: '1', issueTypeName: 'Epic', subtask: false, supported: true, suggestionSource: 'exact_default' },
      story: { kind: 'story', issueTypeId: '2', issueTypeName: 'Story', subtask: false, supported: true, suggestionSource: 'exact_default' },
      task: { kind: 'task', issueTypeId: '3', issueTypeName: 'Task', subtask: false, supported: true, suggestionSource: 'exact_default' },
      subtask: { kind: 'subtask', issueTypeId: '4', issueTypeName: 'Sub-task', subtask: true, supported: true, suggestionSource: 'exact_default' },
    },
    availableIssueTypes: [],
    permissionsSnapshot: {
      browseProjects: true,
      createIssues: true,
      editIssues: true,
      linkIssues: true,
      checkedAt: '2026-12-21T00:00:00.000Z',
    },
    warnings: [],
    createdAt: '2026-12-21T00:00:00.000Z',
    updatedAt: '2026-12-21T00:00:00.000Z',
    lastVerifiedAt: '2026-12-21T00:00:00.000Z',
  };
  await projectRepo.save(existingAssoc);

  const blocked = await resolveCreateJiraProject(
    resolverCtx,
    { pageId: page.id, config: { ...config, projectKey: 'NEWL' }, confirmed: true },
    deps,
  );
  assert.equal(blocked.ok, false);
  if (!blocked.ok) {
    assert.equal(blocked.error.code, 'ASSOCIATION_EXISTS');
  }
  assert.equal((await projectRepo.getByPageId(page.id))?.projectKey, 'OLD');
});

test('Partial component failure -> partially_configured, retry creates only missing component, integrates with Phase 8 DeliveryPlanService', async () => {
  const page = makePage('205');
  const kvs = createInMemoryKvs();
  const state: FakeJiraState = {
    administer: true,
    createProjectPerm: true,
    projects: new Map(),
    componentsByProject: new Map(),
    postProjectCalls: 0,
    postComponentCalls: 0,
    failComponentNames: new Set(['Fraud Controls']),
  };
  const { deps, resolverCtx, config, projectRepo, creationRepo } = setupHarness({
    page,
    kvs,
    jiraState: state,
  });

  const cfg: JiraProjectEditedConfig = {
    ...config,
    projectKey: 'LRE',
    projectTypeKey: 'software',
    projectTemplateKey: 'com.pyxis.greenhopper.jira:gh-simplified-scrum-classic',
    projectStyle: 'company-managed',
    leadAccountId: 'acc-pm-1',
    leadDisplayName: 'Alex PM',
    components: [
      {
        id: 'CMP-1',
        name: 'Points Ledger',
        description: 'Tracks earn/burn balance',
        rationale: 'User configured',
        referencedRequirementIds: [],
        provenance: 'user_configured',
        accepted: true,
      },
      {
        id: 'CMP-2',
        name: 'Fraud Controls',
        description: 'Abuse prevention rules',
        rationale: 'User configured',
        referencedRequirementIds: [],
        provenance: 'user_configured',
        accepted: true,
      },
    ],
    labels: [
      ...config.labels,
      {
        id: 'LBL-2',
        label: 'loyalty-rewards',
        rationale: 'User configured',
        provenance: 'user_configured',
        accepted: true,
      },
    ],
  };

  const created = await resolveCreateJiraProject(
    resolverCtx,
    { pageId: page.id, config: cfg, confirmed: true },
    deps,
  );
  assert.equal(created.ok, true);
  if (!created.ok) throw new Error('expected ok');
  assert.equal(created.record.lifecycleStatus, 'partially_configured');
  assert.equal(created.association?.projectKey, 'LRE');
  assert.deepEqual(created.association?.defaultLabels, ['prd-lenses', 'loyalty-rewards']);
  assert.equal(state.postProjectCalls, 1);

  // Duplicate create attempt is blocked
  const duplicate = await resolveCreateJiraProject(
    resolverCtx,
    { pageId: page.id, config: cfg, confirmed: true },
    deps,
  );
  assert.equal(duplicate.ok, false);
  if (!duplicate.ok) {
    assert.equal(duplicate.error.code, 'ALREADY_CREATED');
  }
  assert.equal(state.postProjectCalls, 1);

  // Retry failed setup without failing component -> upgrades to 'created' without duplicating project or Points Ledger
  state.failComponentNames = undefined;
  const service = createJiraProjectCreationService({
    jira: deps.jira,
    projectRepository: projectRepo,
    creationRepository: creationRepo,
  });
  const retried = await service.retryFailedSetup(
    page,
    { contentId: page.id, contentType: 'page' },
    resolverCtx,
  );
  assert.equal(retried.ok, true);
  if (retried.ok) {
    assert.equal(retried.record.lifecycleStatus, 'created');
    assert.equal(
      retried.record.componentResults.find((c) => c.name === 'Points Ledger')?.status,
      'already_existed',
    );
    assert.equal(
      retried.record.componentResults.find((c) => c.name === 'Fraud Controls')?.status,
      'created',
    );
  }
  assert.equal(state.postProjectCalls, 1);

  // Downstream Phase 8 DeliveryPlanService recognizes the newly created project seamlessly
  const planService = createDeliveryPlanService({
    projectRepository: projectRepo,
    planRepository: createDeliveryPlanRepository(kvs),
    extractionRepository: createAnalysisRepository(kvs),
    intelligenceRepository: createRequirementsIntelligenceRepository(kvs),
    engineeringSpecRepository: createEngineeringSpecificationRepository(kvs),
    designSpecRepository: createDesignSpecificationRepository(kvs),
    qaSpecRepository: createQaSpecificationRepository(kvs),
  });
  const savedPlanRes = await planService.getSavedPlan(page, {
    contentId: page.id,
    contentType: 'page',
  });
  assert.equal(savedPlanRes.ok, true);
  if (savedPlanRes.ok) {
    assert.equal(savedPlanRes.sourceReadiness.hasProjectAssociation, true);
  }
});

test('Legacy stored blueprint record is readable and reused without calling any AI provider', async () => {
  const page = makePage('207', 'Legacy Project PRD');
  const kvs = createInMemoryKvs();
  const state: FakeJiraState = {
    administer: true,
    createProjectPerm: true,
    projects: new Map(),
    componentsByProject: new Map(),
    postProjectCalls: 0,
    postComponentCalls: 0,
  };
  const { deps, resolverCtx } = setupHarness({ page, kvs, jiraState: state });

  // Seed legacy pre-refactor KVS record directly
  await kvs.set(`prd:jira:project-creation:${page.id}`, {
    schemaVersion: '1.0',
    pageId: page.id,
    pageTitle: page.title,
    spaceId: page.space.id,
    lifecycleStatus: 'blueprint_ready',
    reviewStatus: 'not_reviewed',
    blueprintVersion: 1,
    blueprint: {
      schemaVersion: '1.0',
      identity: {
        suggestedName: 'Legacy Carried Over',
        suggestedKey: 'LCO',
        description: 'Carried over from legacy blueprint.',
        suggestedCategoryId: null,
        suggestedCategoryName: null,
      },
      configuration: {
        recommendedProjectTypeKey: 'software',
        recommendedTemplateKey:
          'com.pyxis.greenhopper.jira:gh-simplified-scrum-classic',
        recommendedProjectStyle: 'company-managed',
        recommendedAssigneeType: 'PROJECT_LEAD',
      },
      organization: {
        suggestedComponents: [
          {
            id: 'CMP-1',
            name: 'Core Service',
            description: 'Main API',
            rationale: 'Legacy',
            referencedRequirementIds: [],
            provenance: 'ai_recommendation',
            accepted: true,
          },
        ],
        suggestedLabels: [
          {
            id: 'LBL-1',
            label: 'prd-lenses',
            rationale: 'Default',
            provenance: 'ai_recommendation',
            accepted: true,
          },
        ],
      },
    },
    blueprintMetadata: null,
    editedConfig: null,
    validationSnapshot: null,
    creationAttempt: null,
    createdProject: null,
    componentResults: [],
    appliedLabels: [],
    manualPendingItems: [],
    lastError: null,
    history: [],
    updatedAt: '2026-12-20T00:00:00.000Z',
  });

  const stateRes = await resolveGetJiraProjectCreationState(
    resolverCtx,
    { pageId: page.id },
    deps,
  );
  assert.equal(stateRes.ok, true);
  if (stateRes.ok) {
    assert.equal(stateRes.reusedLegacyBlueprint, true);
    assert.equal(stateRes.record?.lifecycleStatus, 'awaiting_review');
    assert.equal(stateRes.initialConfig?.projectName, 'Legacy Carried Over');
    assert.equal(stateRes.initialConfig?.projectKey, 'LCO');
    assert.equal(stateRes.initialConfig?.components[0]?.name, 'Core Service');
  }
});

test('UI renders Path A & Path B and deterministic JiraProjectCreationPanel with zero AI blueprint wording', () => {
  const html = renderToStaticMarkup(
    React.createElement(JiraDeliverySection, {
      page: makePage('206'),
      engineeringSpec: null,
      designSpec: null,
      qaSpec: null,
      readiness: 'not_configured',
      site: { siteUrl: 'https://acme.atlassian.net', siteName: 'Acme' },
      accessibleSites: [],
      association: null,
      permissions: null,
      warnings: [],
      checkedAt: null,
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
  assert.match(html, /Connect an Existing Project/);
  assert.match(html, /Create a New Project from this PRD/);
  assert.doesNotMatch(html, /Blueprint/i);

  const panelHtml = renderToStaticMarkup(
    React.createElement(JiraProjectCreationPanel, {
      pageId: '206',
      pageTitle: 'Loyalty Rewards Engine',
      prdWebUrl: 'https://acme.atlassian.net/wiki/spaces/PRD/pages/206',
      existingAssociation: null,
      record: null,
      options: null,
      leadResults: [],
      leadSearchRestrictedToSelf: false,
      leadSearchNote: null,
      keyCheckResult: null,
      isLoadingOptions: false,
      isSearchingLeads: false,
      isCheckingKey: false,
      isSavingDraft: false,
      isValidating: false,
      isCreatingProject: false,
      isRetryingSetup: false,
      error: null,
      recoveredExisting: false,
      onLoadOptions: () => {},
      onSearchLeads: () => {},
      onCheckKey: () => {},
      onSaveDraft: async () => true,
      onValidate: async () => true,
      onCreateProject: async () => true,
      onRetrySetup: async () => true,
      onDismissError: () => {},
      onClosePanel: () => {},
      onOpenDeliveryPlan: () => {},
    }),
  );

  assert.match(panelHtml, /1\. Project Details/);
  assert.match(panelHtml, /2\. Project Type/);
  assert.match(panelHtml, /3\. Components/);
  assert.match(panelHtml, /4\. Review/);
  assert.match(panelHtml, /Loyalty Rewards Engine/);
  assert.match(panelHtml, /Create Jira Project/);
  assert.doesNotMatch(panelHtml, /Generate Project Blueprint/i);
  assert.doesNotMatch(panelHtml, /AI Recommendations/i);
  assert.doesNotMatch(panelHtml, /Mock AI/i);
});
