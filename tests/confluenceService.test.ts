import assert from 'node:assert/strict';
import test from 'node:test';
import type { Route } from '@forge/api';
import { parseConfluenceBody } from '../src/backend/services/confluenceBodyParser';
import {
  createConfluenceService,
  type ConfluenceApiClient,
  type ConfluenceRequestResult,
} from '../src/backend/services/confluenceService';

function createMockResponse(
  status: number,
  body: unknown,
  options?: { throwOnJson?: boolean },
): ConfluenceRequestResult {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? 'OK' : 'Error',
    async json() {
      if (options?.throwOnJson) {
        throw new Error('Invalid JSON');
      }
      return body;
    },
  };
}

test('retrieves Confluence page and parses structured storage content', async () => {
  const requestedPaths: string[] = [];

  const mockClient: ConfluenceApiClient = {
    async requestAsUser(path: Route) {
      requestedPaths.push(path.value);

      if (path.value.startsWith('/wiki/api/v2/pages/12345')) {
        return createMockResponse(200, {
          id: '12345',
          status: 'current',
          title: 'Mobile Checkout PRD & Flows',
          spaceId: '67890',
          parentId: '11111',
          parentType: 'page',
          version: {
            number: 4,
            message: 'Updated acceptance criteria',
            createdAt: '2026-12-10T12:00:00.000Z',
          },
          body: {
            storage: {
              representation: 'storage',
              value: [
                '<h1>Overview</h1>',
                '<p>Support Apple Pay &amp; Google Pay.</p>',
                '<ac:structured-macro ac:name="info"><ac:parameter ac:name="title">Scope</ac:parameter><ac:rich-text-body><p>Phase 2 target</p></ac:rich-text-body></ac:structured-macro>',
                '<ul><li><p>Fast checkout</p></li><li><p>Clear errors</p></li></ul>',
                '<ac:task-list><ac:task><ac:task-status>complete</ac:task-status><ac:task-body>API contract</ac:task-body></ac:task></ac:task-list>',
                '<table><tbody><tr><th><p>Team</p></th><th><p>Owner</p></th></tr><tr><td><p>ENG</p></td><td><p>Alice</p></td></tr></tbody></table>',
                '<ac:structured-macro ac:name="code"><ac:parameter ac:name="language">ts</ac:parameter><ac:plain-text-body><![CDATA[const ready = true;]]></ac:plain-text-body></ac:structured-macro>',
              ].join(''),
            },
          },
          _links: {
            webui: '/spaces/PRD/pages/12345/Mobile+Checkout+PRD',
          },
        });
      }

      if (path.value === '/wiki/api/v2/spaces/67890') {
        return createMockResponse(200, {
          id: '67890',
          key: 'PRD',
          name: 'Product Requirements',
          type: 'global',
        });
      }

      throw new Error(`Unexpected path requested: ${path.value}`);
    },
  };

  const service = createConfluenceService(mockClient);
  const result = await service.getCurrentPage({
    siteUrl: 'https://example.atlassian.net',
    extension: {
      location: 'content-action',
      content: { id: '12345', type: 'page', subtype: 'live' },
      space: { id: '67890', key: 'PRD' },
    },
  });

  assert.equal(result.ok, true);
  if (!result.ok) {
    return;
  }

  assert.deepEqual(requestedPaths, [
    '/wiki/api/v2/pages/12345?body-format=storage',
    '/wiki/api/v2/spaces/67890',
  ]);
  assert.equal(result.page.id, '12345');
  assert.equal(result.page.title, 'Mobile Checkout PRD & Flows');
  assert.equal(result.page.version.number, 4);
  assert.equal(result.page.space.name, 'Product Requirements');
  assert.equal(result.page.space.key, 'PRD');
  assert.equal(
    result.page.webUrl,
    'https://example.atlassian.net/wiki/spaces/PRD/pages/12345/Mobile+Checkout+PRD',
  );
  assert.equal(result.page.body.representation, 'storage');
  assert.equal(result.page.body.isEmpty, false);
  assert.deepEqual(result.page.body.blocks, [
    { type: 'heading', level: 1, text: 'Overview' },
    { type: 'paragraph', text: 'Support Apple Pay & Google Pay.' },
    { type: 'macro', name: 'info', title: 'Scope', text: 'Phase 2 target' },
    { type: 'list', ordered: false, items: ['Fast checkout', 'Clear errors'] },
    { type: 'taskList', items: [{ done: true, text: 'API contract' }] },
    { type: 'table', headers: ['Team', 'Owner'], rows: [['ENG', 'Alice']] },
    { type: 'code', language: 'ts', text: 'const ready = true;' },
  ]);
});

test('falls back cleanly when space lookup fails', async () => {
  const mockClient: ConfluenceApiClient = {
    async requestAsUser(path: Route) {
      if (path.value.startsWith('/wiki/api/v2/pages/12345')) {
        return createMockResponse(200, {
          id: '12345',
          status: 'current',
          title: 'Page Title',
          spaceId: '67890',
          version: { number: 1 },
          body: {
            storage: {
              representation: 'storage',
              value: '<p>Hello PRD</p>',
            },
          },
        });
      }
      return createMockResponse(403, { message: 'Forbidden' });
    },
  };

  const service = createConfluenceService(mockClient);
  const result = await service.getCurrentPage({
    extension: {
      content: { id: '12345', type: 'page' },
      space: { id: '67890', key: 'PRD' },
    },
  });

  assert.equal(result.ok, true);
  if (!result.ok) {
    return;
  }
  assert.deepEqual(result.page.space, { id: '67890', key: 'PRD' });
});

test('returns MISSING_PAGE_CONTEXT when page ID is missing or unsafe', async () => {
  let apiCalled = false;
  const mockClient: ConfluenceApiClient = {
    async requestAsUser() {
      apiCalled = true;
      return createMockResponse(200, {});
    },
  };

  const service = createConfluenceService(mockClient);

  const missingResult = await service.getCurrentPage({});
  assert.equal(missingResult.ok, false);
  if (!missingResult.ok) {
    assert.equal(missingResult.error.code, 'MISSING_PAGE_CONTEXT');
  }

  const traversalResult = await service.getCurrentPage({
    extension: { content: { id: '../secret', type: 'page' } },
  });
  assert.equal(traversalResult.ok, false);
  if (!traversalResult.ok) {
    assert.equal(traversalResult.error.code, 'MISSING_PAGE_CONTEXT');
  }

  assert.equal(apiCalled, false);
});

test('returns UNSUPPORTED_CONTENT_TYPE for non-page Confluence content', async () => {
  let apiCalled = false;
  const mockClient: ConfluenceApiClient = {
    async requestAsUser() {
      apiCalled = true;
      return createMockResponse(200, {});
    },
  };

  const service = createConfluenceService(mockClient);
  const result = await service.getCurrentPage({
    extension: {
      content: { id: '555', type: 'blogpost' },
    },
  });

  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.error.code, 'UNSUPPORTED_CONTENT_TYPE');
  }
  assert.equal(apiCalled, false);
});

test('handles empty page body cleanly', async () => {
  const mockClient: ConfluenceApiClient = {
    async requestAsUser(path: Route) {
      if (path.value.startsWith('/wiki/api/v2/pages/12345')) {
        return createMockResponse(200, {
          id: '12345',
          status: 'current',
          title: 'Blank PRD Draft',
          spaceId: '67890',
          version: { number: 1 },
          body: {
            storage: {
              representation: 'storage',
              value: '<p><br /></p>',
            },
          },
        });
      }
      return createMockResponse(200, { id: '67890', key: 'PRD', name: 'PRD' });
    },
  };

  const service = createConfluenceService(mockClient);
  const result = await service.getCurrentPage({
    extension: { content: { id: '12345', type: 'page' } },
  });

  assert.equal(result.ok, true);
  if (!result.ok) {
    return;
  }
  assert.equal(result.page.title, 'Blank PRD Draft');
  assert.equal(result.page.body.isEmpty, true);
  assert.equal(result.page.body.blocks.length, 0);
});

test('handles 404, 403, 500 API failures and network failures', async () => {
  const scenarios: Array<{
    setup: ConfluenceApiClient;
    expectedCode: string;
    expectedStatus?: number;
    expectedRetryable: boolean;
  }> = [
    {
      setup: {
        requestAsUser: async () => createMockResponse(404, { message: 'Not found' }),
      },
      expectedCode: 'PAGE_NOT_FOUND',
      expectedStatus: 404,
      expectedRetryable: false,
    },
    {
      setup: {
        requestAsUser: async () => createMockResponse(403, { message: 'Forbidden' }),
      },
      expectedCode: 'PERMISSION_DENIED',
      expectedStatus: 403,
      expectedRetryable: false,
    },
    {
      setup: {
        requestAsUser: async () => createMockResponse(503, { message: 'Unavailable' }),
      },
      expectedCode: 'CONFLUENCE_API_ERROR',
      expectedStatus: 503,
      expectedRetryable: true,
    },
    {
      setup: {
        requestAsUser: async () => {
          throw new Error('ECONNRESET');
        },
      },
      expectedCode: 'NETWORK_ERROR',
      expectedRetryable: true,
    },
  ];

  for (const scenario of scenarios) {
    const service = createConfluenceService(scenario.setup);
    const result = await service.getCurrentPage({
      extension: { content: { id: '12345', type: 'page' } },
    });

    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.error.code, scenario.expectedCode);
      assert.equal(result.error.httpStatus, scenario.expectedStatus);
      assert.equal(result.error.retryable, scenario.expectedRetryable);
    }
  }
});

test('handles unexpected response structures safely', async () => {
  const malformedPayloads: ConfluenceRequestResult[] = [
    createMockResponse(200, null, { throwOnJson: true }),
    createMockResponse(200, ['not-an-object']),
    createMockResponse(200, { id: '12345', title: 'Missing version and body' }),
    createMockResponse(200, {
      id: '12345',
      title: 'Empty body object',
      spaceId: '67890',
      version: { number: 2 },
      body: {},
    }),
    createMockResponse(200, {
      id: '12345',
      title: 'Malformed ADF',
      spaceId: '67890',
      version: { number: 2 },
      body: {
        atlas_doc_format: {
          representation: 'atlas_doc_format',
          value: '{not valid json',
        },
      },
    }),
  ];

  for (const response of malformedPayloads) {
    const service = createConfluenceService({
      requestAsUser: async () => response,
    });
    const result = await service.getCurrentPage({
      extension: { content: { id: '12345', type: 'page' } },
    });

    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.error.code, 'INVALID_RESPONSE');
    }
  }
});

test('parseConfluenceBody parses atlas_doc_format (ADF) documents', () => {
  const adf = JSON.stringify({
    type: 'doc',
    version: 1,
    content: [
      {
        type: 'heading',
        attrs: { level: 2 },
        content: [{ type: 'text', text: 'Requirements' }],
      },
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'Must support dark mode.' }],
      },
    ],
  });

  const parsed = parseConfluenceBody('atlas_doc_format', adf);
  assert.equal(parsed.isEmpty, false);
  assert.deepEqual(parsed.blocks, [
    { type: 'heading', level: 2, text: 'Requirements' },
    { type: 'paragraph', text: 'Must support dark mode.' },
  ]);
});
