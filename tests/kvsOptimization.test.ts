import test from 'node:test';
import assert from 'node:assert/strict';
import { createPrdMetadataRepository } from '../src/backend/repositories/PrdMetadataRepository';
import {
  readOffloadableRecord,
  readOffloadedOriginal,
  writeOffloadableRecord,
} from '../src/backend/repositories/lensStorageUtils';
import type { KvsClient } from '../src/backend/repositories/analysisRepository';
import { listSelectablePrds } from '../src/backend/services/prdWorkspaceService';

function createCountingKvsClient() {
  const store = new Map<string, unknown>();
  const getCalls: string[] = [];
  const setCalls: string[] = [];

  const client: KvsClient = {
    async get<T>(key: string): Promise<T | undefined> {
      getCalls.push(key);
      return store.get(key) as T | undefined;
    },
    async set<T>(key: string, value: T): Promise<void> {
      setCalls.push(key);
      store.set(key, value);
    },
    async delete(key: string): Promise<void> {
      store.delete(key);
    },
  };

  return { store, getCalls, setCalls, client };
}

test('readOffloadableRecord skips :orig: KVS read when includeOriginal is false and readOffloadedOriginal loads it on demand', async () => {
  const { store, getCalls, client } = createCountingKvsClient();

  const largeDoc = {
    schemaVersion: '1.0',
    specificationId: 'SPEC-1',
    items: Array.from({ length: 350 }, (_, i) => ({
      id: `ITEM-${i}`,
      text: 'A'.repeat(180),
    })),
  };

  const record: {
    specificationId: string;
    pageId: string;
    originalSpecification: typeof largeDoc;
    editedSpecification: typeof largeDoc;
    originalSpecificationOffloaded?: boolean;
  } = {
    specificationId: 'SPEC-1',
    pageId: '1001',
    originalSpecification: largeDoc,
    editedSpecification: largeDoc,
  };

  await writeOffloadableRecord({
    kvsClient: client,
    key: 'prd:design-spec:latest:1001',
    origKeyPrefix: 'prd:design-spec:orig:',
    record,
    label: 'DesignSpec',
  });

  assert.ok(store.has('prd:design-spec:orig:1001:SPEC-1'));

  getCalls.length = 0;
  const loadedLazy = await readOffloadableRecord({
    kvsClient: client,
    key: 'prd:design-spec:latest:1001',
    validator: (raw) => ({ ok: true, data: raw as typeof record }),
    label: 'DesignSpec',
    includeOriginal: false,
  });

  assert.ok(loadedLazy);
  assert.equal(loadedLazy.originalSpecificationOffloaded, true);
  assert.deepEqual(getCalls, ['prd:design-spec:latest:1001']);

  getCalls.length = 0;
  const orig = await readOffloadedOriginal({
    kvsClient: client,
    key: 'prd:design-spec:latest:1001',
    origKeyPrefix: 'prd:design-spec:orig:',
    pageId: '1001',
    specificationId: 'SPEC-1',
    extractInline: () => null,
    validateOriginal: (raw) => ({ ok: true, data: raw as typeof largeDoc }),
    label: 'DesignSpec',
  });

  assert.ok(orig);
  assert.equal(orig.specificationId, 'SPEC-1');
  assert.deepEqual(getCalls, [
    'prd:design-spec:latest:1001',
    'prd:design-spec:orig:1001:SPEC-1',
  ]);
});

test('listSelectablePrds uses lightweight prd:meta:<pageId> index without reading full AI documents', async () => {
  const { getCalls, client } = createCountingKvsClient();
  const metaRepo = createPrdMetadataRepository(client);

  await metaRepo.save({
    schemaVersion: '1.0',
    pageId: '2001',
    pageTitle: 'Payments PRD',
    spaceId: '10',
    hasSavedAnalysis: true,
    requirementCount: 12,
    analyzedPageVersion: 3,
    analyzedAt: '2026-12-15T10:00:00.000Z',
    findingCount: 4,
    engineeringReviewStatus: 'approved',
  });

  let fullRepoReads = 0;
  const failIfCalled = async () => {
    fullRepoReads += 1;
    return null;
  };

  getCalls.length = 0;
  const result = await listSelectablePrds(
    { siteUrl: 'https://example.atlassian.net' },
    undefined,
    {
      prdMetadataRepository: metaRepo,
      kvsQueryClient: {
        async listKeysWithPrefix() {
          return ['prd:analysis:2001'];
        },
      },
      apiClient: {
        async requestAsUser(pathObj) {
          const url = String(pathObj);
          if (url.includes('/spaces')) {
            return {
              ok: true,
              status: 200,
              async json() {
                return { results: [{ id: '10', key: 'ENG', name: 'Engineering' }] };
              },
            } as Response;
          }
          return {
            ok: true,
            status: 200,
            async json() {
              return {
                results: [
                  {
                    id: '2001',
                    title: 'Payments PRD',
                    status: 'current',
                    spaceId: '10',
                    version: { number: 3, createdAt: '2026-12-15T09:00:00.000Z' },
                  },
                ],
              };
            },
          } as Response;
        },
      },
      extractionRepository: {
        getByPageId: failIfCalled,
        save: async () => {},
        getJobByPageId: async () => null,
        saveJob: async () => {},
        getJobInput: async () => null,
        saveJobInput: async () => {},
        deleteJobInput: async () => {},
      },
      intelligenceRepository: {
        getLatestByPageId: failIfCalled,
      } as never,
      engineeringSpecRepository: {
        getLatestByPageId: failIfCalled,
      } as never,
      designSpecRepository: {
        getLatestByPageId: failIfCalled,
      } as never,
      qaSpecRepository: {
        getLatestByPageId: failIfCalled,
      } as never,
      publicationRepository: {
        getByPageId: failIfCalled,
      } as never,
    },
  );

  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.recentPrds.length, 1);
    assert.equal(result.recentPrds[0]?.requirementCount, 12);
    assert.equal(result.recentPrds[0]?.findingCount, 4);
    assert.equal(result.recentPrds[0]?.engineeringReviewStatus, 'approved');
  }
  assert.equal(fullRepoReads, 0);
  assert.deepEqual(getCalls, ['prd:meta:2001']);
});
