# PRD Lenses — Forge KVS Read Optimization & Performance Reference

This document records the read-optimization architecture implemented on top of `@forge/kvs` (without migrating to Forge SQL or external databases) to minimize KVS read volume, reduce latency, and stay well within Forge KVS quotas.

---

## Summary of Optimizations Implemented

### 1. Consolidated Workspace Bootstrap (`getWorkspaceBundle`)
- **Problem:** Opening a PRD in `GlobalWorkspaceView.tsx` mounted 9 data-fetching hooks that fired ~12 parallel resolver calls, redundantly re-reading shared records (`extraction`, `intelligence`, `engSpec`, `designSpec`, `qaSpec`, `deliveryPlan`).
- **Solution:**
  - Added `getWorkspaceBundle(pageId)` in `src/backend/services/workspaceBundleService.ts` (registered in `src/backend/resolvers/index.ts` and `src/frontend/services/forgeBridgeService.ts`).
  - Reads each KVS key for the target `pageId` **once** in parallel and passes preloaded records into `ConfluencePublishingService.getPublicationStatus`, `JiraProjectService.getConnectionStatus`, `DeliveryPlanService.getSavedPlan`, `TraceabilityService.getTraceability`, and `ChangeImpactService.getChangeImpact`.
  - `GlobalWorkspaceView.tsx` fetches the bundle once per `pageId` and hydrates all 9 hooks (`disableAutoFetch: true` + `preloaded`).

### 2. Eliminated Cascading Jira & Publication Re-fetches
- **Problem:** `useJiraIntegration.ts` depended on `specVersionsKey`, causing 1–3 duplicate Jira fetch cycles as Engineering, Design, and QA specs resolved asynchronously. `useEngineeringPublication.ts` and `useLensPublication.ts` had similar `specification.*` re-triggers on mount.
- **Solution:**
  - Hooks hydrate directly from `workspaceBundle` on mount using signature refs (`hydratedPageIdRef`, `hydratedSpecVersionsKeyRef`, `hydratedSigRef`).
  - Post-hydration changes to `specVersionsKey` refresh only `deliveryPlan` and `changeImpact` (not `connection` or `traceability`).

### 3. Deduplicated Launcher Summary (`getPrdWorkflowSummary`)
- **Problem:** `getPrdWorkflowSummary` in `src/backend/services/prdWorkspaceService.ts` read extraction, intelligence, spec, and publication records, then called `ConfluencePublishingService.getPublicationStatus` 3 times, which re-read all of the same records.
- **Solution:**
  - Added `PreloadedPublicationInputs` to `ConfluencePublishingService.getPublicationStatus` (`src/backend/services/ConfluencePublishingService.ts`).
  - `getPrdWorkflowSummary` passes already-fetched `page`, `context`, `savedExtraction`, `savedIntelligence`, and `rawSpec` into `getPublicationStatus` and removes duplicate `pubRepo.getByPageId` calls.

### 4. Lightweight PRD Directory Metadata Index (`prd:meta:<pageId>`)
- **Problem:** `listSelectablePrds` enriched up to 25 PRDs by reading 8 full KVS documents per PRD (up to ~201–276 reads).
- **Solution:**
  - Added `PrdMetadataRepository` (`src/backend/repositories/PrdMetadataRepository.ts`) storing compact `< 1 KB` summary records under `prd:meta:<pageId>`.
  - Updated after authoritative writes in `analysisRepository.ts`, `RequirementsIntelligenceRepository.ts`, `EngineeringSpecificationRepository.ts`, `DesignSpecificationRepository.ts`, `QaSpecificationRepository.ts`, and `ConfluencePublicationRepository.ts` (best-effort; never masks or corrupts primary writes).
  - `enrichPageWithSavedMetadata` in `prdWorkspaceService.ts` reads `prd:meta:<pageId>` first (1 small read per PRD) and lazily backfills legacy PRDs on first encounter.

### 5. Lightweight Asynchronous Job Polling
- **Problem:** 2-second polling resolvers read `job`, `latest`, `history`, and offloaded `:orig:` records on every tick while jobs were `pending` or `running`.
- **Solution:**
  - `resolveAnalysisStatus`, `resolveIntelligenceStatus`, `resolveEngineeringSpecStatus` (`src/backend/resolvers/index.ts`), `resolveLensSpecStatus` (`src/backend/resolvers/teamLensResolvers.ts`), and `DeliveryPlanService.getPlanStatus` now read **only the `job` record** while `job.status` is `pending` or `running`.
  - Full results and history are loaded only once the job reaches `completed` (or `failed` / timed-out to preserve prior saved state).
  - Frontend polling hooks guard `setHistory` against empty intermediate arrays, and `useJiraIntegration.ts` avoids calling `refreshDeliveryPlan()` when `res.savedPlan` is already returned on completion.

### 6. Lazy Loading of Offloaded Original Specifications (`:orig:`)
- **Problem:** `readOffloadableRecord` eagerly fetched `:orig:` companion keys on every specification read.
- **Solution:**
  - Added `{ includeOriginal?: boolean }` to `getLatestByPageId` and `getVersion` across `EngineeringSpecificationRepository.ts`, `DesignSpecificationRepository.ts`, `QaSpecificationRepository.ts`, and `lensStorageUtils.ts`.
  - All normal workspace, summary, publishing, Jira, and non-reset mutation paths pass `{ includeOriginal: false }`, preserving offloaded envelopes on write without re-reading or re-writing `:orig:`.
  - Added `getOriginalSpecification` / `resolveLensOriginalSpecification` (`getLensOriginalSpecification` resolver) and `useLazyOriginalSpec` (`src/frontend/hooks/useLazyOriginalSpec.ts`) so `:orig:` is fetched on demand only when viewing Original AI JSON or performing `resetToOriginal`.

---

## Before-and-After KVS Read Impact

| Operation | Before | After | Basis |
| :--- | :--- | :--- | :--- |
| **PRD directory (`listSelectablePrds`, 25 PRDs)** | ~201–276 reads | **26 reads** (1 `kvs.query` + 25 × 1 `< 1 KB` `prd:meta:`) | Measured (`1` read/PRD in `tests/kvsOptimization.test.ts`) |
| **Workspace initialization (`GlobalWorkspaceView`)** | ~58–100+ reads | **27 reads** (1 per unique key in `getWorkspaceBundle`, 0 `:orig:`) | Estimated from `workspaceBundleService.ts` |
| **Launcher summary (`getPrdWorkflowSummary`)** | ~31–37 reads | **19 reads** (no duplicate `extraction`/`intelligence`/`spec` reads) | Estimated from `prdWorkspaceService.ts` |
| **Jira integration init (Global Workspace)** | ~20+ reads (×1–3 re-triggers) | **0 extra reads** (hydrated from `getWorkspaceBundle`) | Estimated from `GlobalWorkspaceView.tsx` & `useJiraIntegration.ts` |
| **Active job polling (per 2s tick, `pending`/`running`)** | 2–4 reads (incl. `latest`, `history`, `:orig:`) | **1 read** (`job` key only) | Estimated from status resolvers |
| **Offloaded `:orig:` on normal spec read** | 2 reads (`latest` + `:orig:`) | **1 read** (`latest` only; `:orig:` on demand) | Measured in `tests/kvsOptimization.test.ts` |
