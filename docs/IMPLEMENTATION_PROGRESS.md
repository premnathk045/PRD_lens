# PRD Lenses — Phased Implementation Log

This document tracks what has been implemented in **PRD Lenses** phase by phase so future AI agents and developers have an accurate, verified baseline before planning or building subsequent milestones.

> **Maintainer & AI Agent Rule:** Whenever a milestone is completed, append its summary, files, manifest/scope changes, resolver contracts, and verification commands here, and keep `docs/ARCHITECTURE.md`, `docs/DEVELOPMENT_SETUP.md`, and `README.md` in sync.

---

## Current Capability Matrix

| Capability | Status | Module / Package | Notes |
| --- | --- | --- | --- |
| Confluence Page & Space Read | **Active** | `@forge/api`, `confluenceService.ts`, `confluenceBodyParser.ts` | Implemented in Phase 2, Milestone 1 |
| Requirements Intelligence / AI | **Active** | `src/backend/ai/*`, `aiService.ts` | Phase 3 extraction & Phase 4 intelligence gap engine via Gemini Flash (`gemini-3.8-flash`) + `MockAIProvider` |
| Team Lenses Generation | **Active (Engineering, Design & QA Lenses)** | `EngineeringSpecificationService.ts`, `DesignSpecificationService.ts`, `QaSpecificationService.ts`, `TeamLensesSection.tsx` | Phase 5 Engineering Spec + Phase 7 Design & QA Specs with Cross-Lens Intelligence |
| Confluence Child Page Publishing | **Active (Engineering, Design & QA)** | `ConfluencePublishingService.ts`, `DesignSpecificationConfluenceRenderer.ts`, `QaSpecificationConfluenceRenderer.ts`, `ConfluencePublicationRepository.ts` | Phase 6 & 7 multi-lens child page creation/update in ADF (`write:page:confluence`) |
| PRD Execution Map | **Active** | `PrdExecutionGraphService.ts`, `src/frontend/components/execution-map/*` | Interactive 6-stage `@xyflow/react` traceability graph with coverage summary & deep links |
| Jira Integration | **Active** | `jiraService.ts`, `JiraProjectService.ts`, `JiraProjectCreationService.ts`, `DeliveryPlanService.ts`, `JiraIssueService.ts`, `TraceabilityService.ts`, `ChangeImpactService.ts`, `JiraSyncService.ts`, `JiraDeliverySection.tsx` | Phase 8 Jira Cloud discovery, deterministic project creation, delivery plans, idempotent issue creation, traceability, live status refresh & manual change-impact sync |
| Native Rovo Agent & Skills | **Active** | `rovo:agent`, `rovo:skill`, `src/backend/rovo/*`, `rovo/prompts/*`, `skills/*` | Phase 9 `PRD Lenses Coordinator` with 5 live-authorized actions, 3 skills & in-app Ask Coordinator triggers |
| Persistent Storage (`@forge/kvs`) | **Active** | `@forge/kvs`, `analysisRepository.ts`, `RequirementsIntelligenceRepository.ts`, `EngineeringSpecificationRepository.ts`, `DesignSpecificationRepository.ts`, `QaSpecificationRepository.ts`, `ConfluencePublicationRepository.ts`, `JiraProjectRepository.ts`, `JiraProjectCreationRepository.ts`, `DeliveryPlanRepository.ts`, `JiraIssueMappingRepository.ts`, `JiraSyncRepository.ts`, `PrdMetadataRepository.ts`, `configRepository.ts` | Phase 3–9 persistence with `:orig:` offload & single-pass `workspaceBundleService` (`storage:app`) |

---

## Completed Milestones

### Phase 1: Foundation Scaffold (Completed)

- **Forge Entry Point:** Configured `confluence:contentAction` (`key: prd-lenses-content-action`, `viewportSize: xlarge`) in `manifest.yml` pointing to Custom UI resource `prd-lenses-ui` (`build/frontend`) and resolver `prd-lenses-resolver` (`src/index.ts` -> `index.handler`).
- **Frontend Custom UI:** Scaffolded React 19 + TypeScript + Vite Custom UI (`base: './'`) with `Header`, `StatusBanner`, `SectionCard`, `DashboardPage`, `useAppStatus`, and `forgeBridgeService`.
- **Backend Resolver & Placeholders:** Implemented `makeResolver<PrdLensesResolverDefs>` with `healthCheck` and `getWorkspaceOverview`, plus placeholder service/repository interfaces (`confluenceService`, `jiraService`, `aiService`, `configRepository`).
- **Tooling & Validation:** Configured split `tsconfig.*.json` targets (`backend`, `frontend`, `test`), Node test runner (`npm test`), and local manifest/Custom UI check (`scripts/validate-manifest.mjs`).
- **Initial Scopes:** `permissions.scopes: []`.

---

### Phase 2, Milestone 1: Confluence Page Integration (Completed — 2026-12-11)

**Objective:** Identify the Confluence page from which PRD Lenses was launched, retrieve its metadata and body via Confluence Cloud REST API v2, and render it cleanly in the workspace with Refresh and error handling.

#### What Was Implemented

1. **Authoritative Forge Context & Security:**
   - Backend `getCurrentPage` resolver derives target `contentId`, `contentType`, `contentSubtype`, `space`, `location`, `siteUrl`, and `moduleKey` exclusively from Forge-injected `req.context` (never trusting client payload parameters for page targeting or authorization).
   - Executes Confluence API requests with `api.asUser().requestConfluence(...)` and `@forge/api`'s `route` template tag so Confluence enforces the invoking user's permissions.

2. **Confluence Service & Structured Body Parsing:**
   - Implemented `createConfluenceService` and `confluenceService` in `src/backend/services/confluenceService.ts` using `@forge/api` (`^8.6.0`).
   - Calls `GET /wiki/api/v2/pages/{id}?body-format=storage` to fetch page ID, title, status, `spaceId`, `version`, `_links`, and `body`.
   - Enriches space metadata via `GET /wiki/api/v2/spaces/{spaceId}` (`id`, `key`, `name`, `type`), falling back gracefully to `context.spaceKey` and `spaceId` if space lookup fails.
   - Implemented `src/backend/services/confluenceBodyParser.ts` (`parseConfluenceBody`, `blocksToPlainText`) with zero external dependencies:
     - Parses `storage` (XHTML), `view` (HTML), and `atlas_doc_format` (ADF JSON) into typed `ConfluenceContentBlock[]`: `heading`, `paragraph`, `list` (ordered/unordered), `taskList` (`<ac:task-list>`), `blockquote`, `code` (`<pre>` / code macro), `table`, `macro` (`<ac:structured-macro>`), and `divider`.
     - Traverses Confluence layout containers (`<ac:layout>`, `<ac:layout-section>`, `<ac:layout-cell>`), decodes HTML/XML entities, and detects empty bodies (`isEmpty: true`) including blank `<p><br /></p>`.

3. **Resolver & Shared Contracts:**
   - Added `getCurrentPage: () => CurrentPageResult` to `PrdLensesResolverDefs` in `src/shared/types.ts`.
   - Exported `resolveCurrentPage` and wired `getCurrentPage` in `src/backend/resolvers/index.ts`.
   - Updated `buildHealthStatus` capability `confluence` to `'active'` and `master-prd` section status to `'active'`.

4. **Frontend "Current PRD" Workspace Section:**
   - Added `fetchCurrentPage()` in `src/frontend/services/forgeBridgeService.ts` and `useCurrentPage()` hook in `src/frontend/hooks/useCurrentPage.ts`.
   - Added `CurrentPrdSection` (`src/frontend/components/CurrentPrdSection.tsx`) rendered in `DashboardPage.tsx` with:
     - **Page title**, **Space information**, **Version number**, **Status**, and **Synced timestamp**.
     - Structured React block rendering (XSS-safe, no `dangerouslySetInnerHTML`).
     - **Refresh** button to retrieve the latest page version on demand.
     - Dedicated **loading**, **empty** (empty page body), **success**, and **error** states.
     - Collapsible **Page Metadata & Debug Details** displaying Page ID, Space ID, Space Key, Content Type, Body Representation, Extension Location, and an optional raw storage body toggle.

5. **Error Handling Matrix:**
   - `MISSING_PAGE_CONTEXT` — Missing, blank, or unsafe `content.id` (also used when running outside Forge host iframe).
   - `UNSUPPORTED_CONTENT_TYPE` — Non-page content types (e.g., `blogpost`).
   - `PAGE_NOT_FOUND` — HTTP `404` from Confluence.
   - `PERMISSION_DENIED` — HTTP `401` / `403` from Confluence.
   - `CONFLUENCE_API_ERROR` — Other non-2xx HTTP statuses (marks `429` and `5xx` as retryable).
   - `INVALID_RESPONSE` — Unreadable JSON or unexpected/missing page fields or malformed ADF.
   - `NETWORK_ERROR` — Transport/runtime failures when reaching Confluence or Forge resolver.

6. **Manifest Scope Changes (Major Upgrade Triggered):**
   - Updated `manifest.yml` `permissions.scopes` from `[]` to:
     - `read:page:confluence`
     - `read:space:confluence`
   - Because scopes were modified, deploying requires running `forge install --upgrade --product confluence` after `forge deploy` (see `docs/DEVELOPMENT_SETUP.md`).

7. **Tests & Verification:**
   - Updated `tests/resolver.test.ts` and created `tests/confluenceService.test.ts`.
   - Verified `npm run build`, `npm test` (`12/12` passing), and `npm run validate:manifest` pass.
   - Verified `forge lint` reports `0 errors, 0 warnings, 1 approval (MAJOR_VERSION_RULE)` for the scope addition.

#### Architectural Invariants Established
- Do **not** accept a target `pageId` or `spaceId` from frontend invocation payloads for authorization or API targeting; always read `req.context` on the backend.
- Do **not** render raw Confluence HTML via `dangerouslySetInnerHTML` in Custom UI.
- Keep `confluenceService` dependency-injectable via `ConfluenceApiClient` so all Confluence REST integrations remain unit-testable offline.

---

### Phase 3: AI-Powered Requirements Extraction Using Gemini Flash (Completed — 2026-12-12)

**Objective:** Extract validated, traceable structured requirements from the current Confluence PRD using Google Gemini Flash behind a provider abstraction, persist results in Forge storage, and render them in the UI with stale-version detection.

#### What Was Implemented

1. **Provider Abstraction (`src/backend/ai/`):**
   - `AIProvider` interface (`providers/AIProvider.ts`, `types/AIProvider.types.ts`) decoupling extraction logic from any single LLM vendor.
   - `GeminiProvider` (`providers/GeminiProvider.ts`) calling `https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent` with `x-goog-api-key`, `systemInstruction`, `responseMimeType: "application/json"`, `responseJsonSchema`, `thinkingConfig` (`LOW` for Gemini 3 Flash models), timeout protection (`20s`), bounded retries on transient failures, and real `usageMetadata` extraction.
   - Default stable model: `gemini-3.8-flash` (configurable via `GEMINI_MODEL`, e.g., `gemini-3.5-flash-lite`).
   - `MockAIProvider` (`providers/MockAIProvider.ts`) for deterministic offline testing (`isMock: true`).
   - `AIProviderFactory` (`services/AIProviderFactory.ts`) selecting `gemini` (default) or `mock` exclusively via backend configuration (`AI_PROVIDER`, `GEMINI_MODEL`, `GEMINI_API_KEY`).

2. **Schema, Prompt & Extraction Service:**
   - `requirementsSchema.ts`: Versioned schema (`schemaVersion: "1.0"`) built with `zod` (`^4.6.7`) and exported as `EXTRACTION_JSON_SCHEMA` via `z.toJSONSchema()`. Supports 6 categories (`functional`, `non_functional`, `business_rule`, `technical_constraint`, `data_requirement`, `integration`), `explicit`/`inferred` evidence classification, `priority`, and `confidence`.
   - `requirementsExtractionPrompt.ts`: Hardened analyst prompt explicitly treating the PRD as untrusted input data and prohibiting invented implementation details or priorities.
   - `RequirementsExtractionService.ts`: Orchestrates extraction via `AIProvider`, splits large PRDs by headings into chunks, deduplicates merged requirements, assigns deterministic IDs (`REQ-F-001`, `REQ-NF-001`, `REQ-BR-001`, `REQ-TC-001`, `REQ-DR-001`, `REQ-INT-001`), and enforces `EMPTY_PRD` and `OVERSIZED_PRD` guards.

3. **Async Queue Processing, Persistence & Resolvers:**
   - `@forge/events` (`Queue`) + `consumer` module (`prd-analysis-consumer` -> `prd-analysis-worker` with `timeoutSeconds: 300`) runs `RequirementsExtractionService` asynchronously so Gemini Flash calls are never clipped by Forge's 25-second synchronous UI resolver timeout.
   - `analysisRepository.ts`: `@forge/kvs` repository persisting `StoredPrdAnalysis` under `prd:analysis:<pageId>` and transient job state under `prd:job:<pageId>` / `prd:job-input:<jobRunId>`, preserving prior successful analyses if a run fails.
   - Added `getSavedAnalysis`, `analysePrd`, and `getAnalysisStatus` resolvers (`src/backend/resolvers/index.ts`), reusing cached analyses for unchanged page versions unless `forceReanalyse` is set, and detecting `VERSION_CONFLICT` when Confluence updates mid-flight.

4. **Frontend "Requirements Extraction" Section:**
   - Added `useRequirementsExtraction` hook and `RequirementsExtractionSection` component (`src/frontend/components/RequirementsExtractionSection.tsx`) with initial, loading, error, stale-analysis warning, 14 expandable structured sections, explicit vs. inferred visual distinction, token usage metadata bar, and Raw JSON toggle.

5. **Manifest Updates (Major Upgrade Triggered):**
   - Added `storage:app` to `permissions.scopes`.
   - Added `generativelanguage.googleapis.com` to `permissions.external.fetch.backend`.

---

### Phase 4: Requirements Intelligence Engine (Completed — 2026-12-12)

**Objective:** Transform saved Phase 3 structured requirements into actionable, evidence-backed intelligence covering missing requirements, ambiguities, conflicts, incomplete acceptance criteria, unanswered product questions, and risks without modifying Phase 3 extraction data or automatically mutating the Confluence PRD.

#### What Was Implemented

1. **Reused AI Provider Abstraction (`src/backend/ai/`):**
   - Reused `AIProvider`, `GeminiProvider`, `AIProviderFactory`, and `MockAIProvider` without duplicating Gemini HTTP logic.
   - Extended `MockAIProvider` to generate deterministic, evidence-grounded intelligence findings alongside Phase 3 extraction mock output.

2. **Intelligence Schema, Prompt & Service:**
   - `src/backend/ai/types/Intelligence.types.ts` & `src/backend/ai/schemas/intelligenceSchema.ts`: Versioned schema (`schemaVersion: "1.0"`) with strict Zod validation (`INTELLIGENCE_JSON_SCHEMA` generated via `z.toJSONSchema()`), distinguishing `severity` (`critical`/`high`/`medium`/`low`), `confidence` (`high`/`medium`/`low`), and human `status` (`open`/`accepted`/`dismissed`/`resolved`).
   - `src/backend/ai/prompts/requirementsIntelligencePrompt.ts`: Hardened senior PM/analyst system instruction treating PRD content and extracted requirements as untrusted data, distinguishing AI observations from confirmed defects, and guarding against invented requirements or generic template complaints.
   - `src/backend/ai/services/RequirementsIntelligenceService.ts`: Enforces `EXTRACTION_REQUIRED` and `STALE_EXTRACTION` preconditions, derives deterministic `extractionId`s without mutating Phase 3 records, batches large extractions without truncating requirements (plus cross-batch conflict review), validates requirement IDs and source quotes against the PRD/extraction corpus, removes or flags unsupported evidence, deduplicates redundant findings, guards against inflated `critical` severity on routine items, calculates summary totals strictly in backend code, and reconciles user decision history across re-analyses.

3. **Separate Versioned Persistence, Async Worker & Resolvers:**
   - `src/backend/repositories/RequirementsIntelligenceRepository.ts`: Separate Forge KVS keys (`prd:intelligence:latest:<pageId>`, `prd:intelligence:version:<pageId>:<analysisId>`, `prd:intelligence:history:<pageId>`, `prd:intelligence:job:<pageId>`, `prd:intelligence:job-input:<jobRunId>`) storing up to 10 historical snapshots and preserving prior analyses on failure.
   - Extended `src/backend/workers/analysisConsumer.ts` (`jobType: 'intelligence'`) on existing queue `prd-analysis-queue` (no manifest permission changes required).
   - Added resolvers `getSavedIntelligence`, `analyseIntelligence`, `getIntelligenceStatus`, `updateFindingStatus`, and `getIntelligenceVersion` in `src/backend/resolvers/index.ts`, verifying Confluence page permissions server-side via `confluence.getCurrentPage(req.context)`.

4. **Frontend "Requirements Intelligence" Workspace Section:**
   - Added `WorkspaceNavTab` navigation bar (`All Sections`, `Current PRD`, `Requirements Extraction`, `Requirements Intelligence`) in `DashboardPage.tsx`.
   - Added `useRequirementsIntelligence.ts` and `RequirementsIntelligenceSection.tsx` with severity summary metrics, interactive category breakdown cards, multi-axis filters (`category`, `severity`, `confidence`, `status` + reset), expandable finding cards with evidence/why-it-matters/impact/recommendation/clarification question, clickable requirement links (`REQ-*` -> scrolls & highlights inside `RequirementsExtractionSection.tsx`), `Accept` / `Dismiss` (optional reason) / `Mark as Resolved` (optional note) / `Reopen` controls, `View Raw Analysis JSON`, and archived version history inspection.

5. **Manifest Impact:**
   - **None.** All existing scopes (`read:page:confluence`, `read:space:confluence`, `storage:app`) and egress (`generativelanguage.googleapis.com`) were reused cleanly.

---

### Phase 5: Engineering Lens Specification Generation & Review (Completed — 2026-12-12)

**Objective:** Transform the Master PRD, saved Phase 3 structured requirements, saved Phase 4 Requirements Intelligence findings, and user-approved engineering clarifications into an actionable, traceable Engineering Specification with human review, editing, recommendation decisions, and versioned Forge persistence.

#### What Was Implemented

1. **Reused AI Provider & Async Queue Architecture (`src/backend/ai/` & `workers/`):**
   - Reused `AIProvider`, `GeminiProvider`, `MockAIProvider`, and `AIProviderFactory` with zero duplicate Gemini HTTP integration.
   - Extended `MockAIProvider` to generate deterministic, multi-classification Engineering Specifications when invoked for Phase 5.
   - Extended `src/backend/workers/analysisConsumer.ts` (`jobType: 'engineering_spec'`) on existing queue `prd-analysis-queue`.

2. **Schema, Prompt & Service (`src/backend/ai/`):**
   - `src/backend/ai/types/EngineeringSpecification.types.ts` & `src/backend/ai/schemas/engineeringSpecificationSchema.ts`: Versioned schema (`schemaVersion: "1.0"`) generating Gemini-compatible `ENGINEERING_SPEC_JSON_SCHEMA` (`z.toJSONSchema(..., { reused: 'inline' })`), enforcing the five evidence classifications (`confirmed_requirement`, `derived_requirement`, `recommended_approach`, `assumption`, `unresolved_question`), structured engineering sections, deterministic traceability matrix, and human review/edit/clarification models.
   - `src/backend/ai/prompts/engineeringSpecificationPrompt.ts`: Hardened technical lead/architect instruction treating PRD, Phase 3 requirements, Phase 4 findings, and user notes strictly as untrusted data; separating confirmed requirements from recommendations, assumptions, and open questions; and respecting Phase 4 human statuses and clarification approval status.
   - `src/backend/ai/services/EngineeringSpecificationService.ts`: Enforces Phase 3 & Phase 4 freshness preconditions (`EXTRACTION_REQUIRED`, `STALE_EXTRACTION`, `INTELLIGENCE_REQUIRED`, `STALE_INTELLIGENCE`) and explicit high/critical unresolved-finding acknowledgement (`HIGH_SEVERITY_ACKNOWLEDGEMENT_REQUIRED`), batches large PRDs without truncating requirements, strips unknown requirement/finding IDs and unverified quotes, enforces classification integrity (downgrading ungrounded confirmed claims and preventing candidate acceptance criteria or proposed components from masquerading as confirmed), synthesizes omitted high/critical unresolved findings, assigns deterministic item IDs (`ENG-OBJ-*`, `ENG-FR-*`, etc.), and computes `requirementTraceability` and `traceabilitySummary` deterministically.

3. **Separate Versioned Persistence, Human Review & Resolvers:**
   - `src/backend/repositories/EngineeringSpecificationRepository.ts`: Separate Forge KVS namespace (`prd:eng-spec:latest:<pageId>`, `prd:eng-spec:version:<pageId>:<specId>`, `prd:eng-spec:orig:<pageId>:<specId>` companion offload when combined original+edited exceeds 120 KiB, `prd:eng-spec:history:<pageId>`, `prd:eng-spec:job:<pageId>`, `prd:eng-spec:job-input:<jobRunId>`), preserving `originalSpecification` immutably alongside `editedSpecification`, `itemEdits`, `recommendationDecisions`, `clarifications`, `review` (`draft` / `in_review` / `approved`), and up to 10 historical snapshots.
   - Added 8 resolvers in `src/backend/resolvers/index.ts` (`getSavedEngineeringSpec`, `generateEngineeringSpec`, `getEngineeringSpecStatus`, `editEngineeringSpecItem`, `decideEngineeringRecommendation`, `upsertEngineeringClarification`, `updateEngineeringSpecReview`, `getEngineeringSpecVersion`), enforcing Confluence context authorization and reviewer `accountId` from `req.context`.

4. **Frontend "Team Lenses → Engineering Lens" Experience:**
   - Added `Team Lenses` workspace tab (`DashboardPage.tsx`), `TeamLensesSection.tsx` (Engineering active; Design & QA marked planned), `useEngineeringSpecification.ts`, `EngineeringLensSection.tsx`, and `EngineeringSpecItemCard.tsx`.
   - Includes landing & precondition checks, high-severity acknowledgement gate, expandable sections with Expand All / Collapse All, section sub-navigation (`Overview`, `Requirements`, `Architecture`, `APIs`, `Data`, `Security`, `Integrations`, `Risks & Questions`, `Acceptance Criteria`, `Traceability`), evidence classification filtering, clickable `REQ-*` and `FIND-*` traceability navigation, inline editing with original AI comparison & reset, recommendation accept/reject workflow, engineering clarifications management, manual approval governance, Raw JSON view (working draft vs original baseline), and version history inspection.

5. **Manifest Impact:**
   - **None.** Reuses existing scopes (`read:page:confluence`, `read:space:confluence`, `storage:app`) and egress (`generativelanguage.googleapis.com`) without manifest or permission changes.

---

### Phase 6: Confluence Publishing for Approved Engineering Specifications (Completed — 2026-12-12)

**Objective:** Publish approved, non-stale Engineering Specifications as structured, traceable child pages under the original Confluence PRD without overwriting the source PRD or creating duplicate child pages.

#### What Was Implemented

1. **Confluence ADF Content Renderer (`EngineeringSpecificationConfluenceRenderer.ts`):**
   - Converts approved Phase 5 Engineering Specifications into strict Atlassian Document Format (`atlas_doc_format` v1 JSON) with structural validation (`validateAdfDocument`) and zero raw JSON dumps.
   - Generates predictable child page titles (`[PRD Lenses] Engineering Specification — {Original PRD Title}`, safely capped to 255 characters).
   - Preserves all available Engineering Specification sections (Executive Summary, Functional/Non-Functional Requirements, System Components & Architecture Considerations, API/Data/Integrations, Business Logic, Security & Performance, Error Handling, Dependencies, Assumptions, Risks, Open Questions & Clarifications, Acceptance Criteria, Implementation Considerations, Requirement Traceability), omitting empty optional sections gracefully.
   - Preserves all five evidence classifications with Confluence `status` lozenges and governance notices, distinguishes confirmed constraints from AI recommendations, and displays internal requirement/finding IDs as text/code without fabricating broken links (switching large/long traceability matrices from compact table layout to structured sections automatically).

2. **Separate Publication Persistence & Concurrency (`ConfluencePublicationRepository.ts`):**
   - Persists `ConfluencePublicationRecord` independently in Forge KVS (`prd:pub:latest:<sourcePageId>:engineering`, `prd:pub:lock:<sourcePageId>:engineering`) with `publicationHistory`, distinguishing original generated timestamp, approved specification update timestamp, and published Confluence version.
   - Prevents failed publish/update attempts from overwriting previously successful publication metadata (`recordFailureSafely`).

3. **Publishing Service & Resolvers (`ConfluencePublishingService.ts`, `resolvers/index.ts`):**
   - Enforces full backend eligibility validation (exists, valid schema, approved status, matching source page/space, non-stale relative to live PRD, Phase 3 extraction, and Phase 4 intelligence).
   - Creates child pages via `POST /wiki/api/v2/pages` (`parentId`, `spaceId`, `status: 'current'`, `atlas_doc_format`) and updates only recorded PRD Lenses child pages via `PUT /wiki/api/v2/pages/{id}` with optimistic Confluence version increments and safe `409` conflict handling.
   - Prevents duplicate pages via KVS locks, in-flight request guards, and Confluence title/parent/provenance discovery (`GET /wiki/api/v2/pages?space-id=...&title=...&status=current`), recovering partial failures where Confluence created a page before metadata persistence failed.
   - Rejects manipulated client target page IDs (`UNAUTHORIZED_TARGET_PAGE`) and adds resolvers `getEngineeringPublicationStatus`, `publishEngineeringSpec`, and `updatePublishedEngineeringSpec`.

4. **Frontend Publishing Panel (`EngineeringPublishingPanel.tsx`, `useEngineeringPublication.ts`):**
   - Extends `EngineeringLensSection` with eligibility/status display, itemized disabled explanations, native `<dialog>` confirmation modal (showing destination, proposed title, action, spec version, and content replacement warning), loading/success/error states, `View Published Page` navigation via `@forge/bridge` `router.open`, conflict overwrite confirmation, and publication history inspection.

5. **Manifest Scope Change (Major Upgrade Triggered):**
   - Added `write:page:confluence` to `permissions.scopes` (least-privilege write scope for creating/updating child pages). Requires `forge deploy --approve MAJOR_VERSION_RULE` and `forge install --upgrade --product confluence --confirm-scopes`.

---

### Phase 6.5: Hybrid Confluence Architecture (Completed — 2026-12-12)

**Objective:** Evolve PRD Lenses into a hybrid Confluence experience with a full-page `confluence:globalPage` workspace under Confluence Apps navigation and a compact contextual launcher via `confluence:contentAction`, preserving 100% of Phases 1–6 functionality and reusing all backend services.

#### What Was Implemented

1. **Manifest & Multi-Entry Custom UI (`manifest.yml`, `vite.config.ts`):**
   - Added `confluence:globalPage` (`key: prd-lenses-global-page`, `title: PRD Lenses`, `route: prd-lenses`, `resource: prd-lenses-ui/global`, `resolver.function: prd-lenses-resolver`).
   - Updated `confluence:contentAction` (`key: prd-lenses-content-action`) to `resource: prd-lenses-ui/launcher` and `viewportSize: medium` for a compact launch experience.
   - Configured multi-entry `resources.prd-lenses-ui.entry` (`global: global.html`, `launcher: launcher.html`) built by Vite (`global.html`, `launcher.html`, `index.html`) sharing React components, hooks, CSS, and `@forge/bridge` services.

2. **Server-Side Authorization & Shared Workspace Services (`prdWorkspaceService.ts`, `resolvers/index.ts`, `confluenceService.ts`):**
   - Added `resolveAuthorizedContext`: `contentAction` continues deriving `contentId` exclusively from Forge `req.context` (rejecting mismatched `payload.pageId`), empty `{}` contexts continue failing with `MISSING_PAGE_CONTEXT`, and `globalPage` validates numeric `pageId` and enforces Confluence permissions via `api.asUser().requestConfluence(...)` before any Phase 3–6 read or mutation.
   - Added `getLauncherSummary` (`getPrdWorkflowSummary`) to retrieve live page metadata and persisted Phase 3–6 statuses in a single resolver call with zero AI requests.
   - Added `listSelectablePrds` to list accessible Confluence pages (`GET /wiki/api/v2/pages`), spaces (`GET /wiki/api/v2/spaces`), direct page URL/ID lookup, and recently analyzed PRDs from existing KVS keys (`prd:analysis:*`) filtered live through `api.asUser()`.
   - Added explicit `INVALID_PAGE_ID` and `PAGE_ARCHIVED` / trashed page handling in `confluenceService.ts`.

3. **Contextual Launcher & Full-Page Workspace (`src/frontend/`):**
   - **Contextual Launcher (`LauncherView.tsx`, `LauncherCard.tsx`, `useLauncherSummary.ts`):** Displays PRD title, space, version, freshness, Phase 3–6 workflow summary, **Open Full Workspace** (`router.navigate` targeting `prd-lenses-global-page` with `?pageId=...` + `view.close()`), and **Refresh PRD Status**.
   - **Global Page Workspace (`GlobalWorkspaceView.tsx`, `workspaceRouting.ts`, `useWorkspaceRoute.ts`):** Uses `@forge/bridge` `view.createHistory()` for URL `?pageId=...&section=...` persistence across browser refresh and internal navigation, supports **Mode A** (Welcome + Open a PRD + Recently Analysed PRDs via `PrdSelectorPanel.tsx`) and **Mode B** (persistent left navigation: `Overview`, `Current PRD`, `Requirements`, `Intelligence`, `Team Lenses`, `Publications`), keeps section state mounted during tab switches, protects open edit drafts via confirmation dialog & `beforeunload`, and keys Mode B workspace by `pageId` so switching PRDs never leaks prior PRD state.

4. **Manifest Impact:**
   - **None (no permission/scope changes).** Reuses existing `read:page:confluence`, `write:page:confluence`, `read:space:confluence`, `storage:app`, and `generativelanguage.googleapis.com`.

---

### Phase 7: Design Lens & QA Lens Implementation (Completed — 2026-12-14)

**Objective:** Extend PRD Lenses into a cross-functional requirement intelligence platform by introducing **Design Lens** (UX/UI design specifications) and **QA Lens** (traceable acceptance criteria, test scenarios, edge cases, and coverage gap specifications) integrated with Cross-Lens Intelligence and Confluence child-page publishing.

#### What Was Implemented

1. **Shared AI, Schemas & Guardrails (`src/backend/ai/` & `src/shared/types.ts`):**
   - Consolidated shared domain contracts in `src/shared/types.ts` re-exported through `src/backend/types/index.ts` and `src/frontend/types/index.ts`.
   - Reused `AIProvider`, `GeminiProvider`, `MockAIProvider` (extended with deterministic Design & QA payloads), `AIProviderFactory`, and queue `prd-analysis-queue` (`analysisConsumer.ts` extended for `design_spec` and `qa_spec`).
   - Added `DesignSpecificationService.ts` (`designSpecificationPrompt.ts`, `designSpecificationSchema.ts` + Gemini-compatible `DESIGN_SPEC_JSON_SCHEMA`) generating Sections A–G (Design Overview, User Journeys, Screen & UI Requirements, UI States & Interactions, UX & Accessibility Considerations, Design Dependencies, Open Design Questions) + deterministic requirement traceability.
   - Added `QaSpecificationService.ts` (`qaSpecificationPrompt.ts`, `qaSpecificationSchema.ts` + Gemini-compatible `QA_SPEC_JSON_SCHEMA`) generating Sections A–I (QA Overview, Given/When/Then Acceptance Criteria, Functional Test Scenarios, Edge Cases & Negative Testing, Validation & Error Handling, Non-Functional Testing Considerations, Regression Testing, Test Coverage & Gaps, Open QA Questions) without automating test execution.
   - Shared grounding & guardrail enforcement (`lensGroundingUtils.ts`) strips unknown IDs/unverified quotes, downgrades ungrounded `confirmed_requirement` claims and invented personas, flags undefined numerical non-functional thresholds as open questions, and deterministically links related Engineering items.

2. **Persistence, Versioning & Resolvers (`src/backend/repositories/` & `src/backend/resolvers/teamLensResolvers.ts`):**
   - Added `DesignSpecificationRepository.ts` (`prd:design-spec:*`) and `QaSpecificationRepository.ts` (`prd:qa-spec:*`) using shared `lensStorageUtils.ts` with 120 KiB companion original offload, edit/recommendation/clarification/resolve-open-question/review mutations, up to 10 version history snapshots, and preservation of prior approved specs on failed regeneration.
   - Added 18 Design & QA spec resolvers plus 6 parameterized Design/QA publishing resolvers (`getSavedDesignSpec`, `generateDesignSpec`, `getDesignSpecStatus`, `editDesignSpecItem`, `decideDesignRecommendation`, `resolveDesignOpenQuestion`, `upsertDesignClarification`, `updateDesignSpecReview`, `getDesignSpecVersion`, matching QA resolvers, and Design/QA publishing status/publish/update resolvers).

3. **Team Lenses UI, Cross-Lens Intelligence & Confluence Publishing:**
   - Integrated `DesignLensSection.tsx`, `QaLensSection.tsx`, `TeamLensItemCard.tsx`, and `LensCrossReferencesPanel.tsx` into `TeamLensesSection.tsx`, `PublicationsSection.tsx`, `WorkspaceOverviewSection.tsx`, `WorkspacePrdHeader.tsx`, `LauncherCard.tsx`, and `GlobalWorkspaceView.tsx` using shared ADS components and `--ds-*` tokens.
   - Parameterized `ConfluencePublicationRepository.ts` and `ConfluencePublishingService.ts` with `lens: TeamLensId` and added `DesignSpecificationConfluenceRenderer.ts` (`[PRD Lenses] Design Specification — {PRD Title}`) and `QaSpecificationConfluenceRenderer.ts` (`[PRD Lenses] QA Specification — {PRD Title}`) using shared `adfShared.ts` ADF validation.
   - **Manifest Impact:** None (reuses existing scopes and `prd-analysis-queue`).

---

### Phase 8: Jira Delivery Integration (Implemented — 2026-12-15)

**Objective:** Connect individual PRD workspaces to Jira Cloud, synthesize approved Engineering, Design, and QA specifications into a coordinated, review-first delivery plan, safely create approved Jira Epics/Stories/Tasks/Sub-tasks, maintain many-to-many traceability, and support manual user-approved change-impact synchronization.

#### What Was Implemented

1. **Jira Cloud Discovery & Project Association (`jiraService.ts`, `JiraProjectService.ts`, `JiraProjectRepository.ts`):**
   - Added `read:jira-work` and `write:jira-work` to `manifest.yml` (`scripts/validate-manifest.mjs` updated).
   - Implemented `@forge/api` `api.asUser().requestJira(...)` integration for site discovery (`serverInfo`), project search (`/rest/api/3/project/search`), project & issue type create metadata (`/rest/api/3/issue/createmeta/{key}/issuetypes` and `.../issuetypes/{id}`), live permissions (`/rest/api/3/mypermissions`), priorities, and issue link types.
   - Added per-PRD single-project association persistence (`prd:jira:project:<pageId>`) with dynamic issue-type mapping recommendations and explicit fallback/limitation disclosure.

2. **Unified AI Delivery Plan Generation & Validation (`DeliveryPlanGenerator.ts`, `deliveryPlanPrompt.ts`, `deliveryPlanSchema.ts`, `WorkItemValidationService.ts`, `DeliveryPlanService.ts`, `analysisConsumer.ts`):**
   - Synthesizes approved Engineering, Design, and QA specifications through `AIProviderFactory` / `GeminiProvider` + `MockAIProvider` via `@forge/events` (`jobType: 'delivery_plan'`).
   - Enforces approved & current source checks (with explicit partial-subset disclosure when enabled), cross-lens deduplication, cycle & hierarchy validation, evidence classification grounding, and requirement ID validation.

3. **Review-First UI & Idempotent Jira Issue Creation (`DeliveryPlanReviewPanel.tsx`, `JiraIssueService.ts`, `JiraIssueMappingRepository.ts`):**
   - Hierarchical Epic → Story/Task → Sub-task review tree with inline editing, approve/exclude controls, bulk review, parent-impact warnings, validation errors, and explicit creation confirmation.
   - Dependency-ordered Jira issue creation (`POST /rest/api/3/issue` + ADF descriptions + dynamic custom Acceptance Criteria field support + `POST /rest/api/3/issueLink`), persisting mappings idempotently (`prd:jira:mappings:<pageId>`) and supporting partial failure recovery without duplicating already-created issues.

4. **Many-to-Many Traceability & Live Status Refresh (`TraceabilityService.ts`, `JiraTraceabilityPanel.tsx`, `RequirementsExtractionSection.tsx`):**
   - Computes per-requirement coverage (`not_mapped`, `partially_mapped`, `mapped`, `needs_review`) and per-Jira-issue origin/requirement/spec traceability; displays coverage inline in the Requirements tab and in Jira Traceability.
   - Supports manual live status refresh (`POST /rest/api/3/search/jql` with `GET /rest/api/3/issue/{key}` fallback) and displays `lastStatusRefreshAt`.

5. **Manual Change Impact & Conflict-Safe Synchronization (`ChangeImpactService.ts`, `JiraSyncService.ts`, `JiraSyncRepository.ts`, `jiraChangeImpactPrompt.ts`, `JiraChangeImpactPanel.tsx`):**
   - Compares current Confluence PRD, extraction, intelligence, and Engineering/Design/QA specification versions against delivery plan baselines to surface affected requirements and candidate Jira issues.
   - Runs on-demand AI impact recommendations, flags active/terminal Jira issues (`In Progress`, `In Review`, `Done`, `Cancelled`), enforces explicit approval/rejection, checks concurrent remote edits before applying `PUT /rest/api/3/issue/{key}`, and persists audit records (`prd:jira:sync-history:<pageId>`).

6. **Workspace Navigation & Entry Points (`JiraDeliverySection.tsx`, `WorkspaceOverviewSection.tsx`, `LauncherCard.tsx`, `GlobalWorkspaceView.tsx`):**
   - Added active `Jira` navigation item under **OUTPUT** alongside **Publications**, plus Step 7 in Overview and Jira row in the `confluence:contentAction` launcher.
   - **Manifest Impact:** **Major version upgrade required (`MAJOR_VERSION_RULE`)** — requires `forge deploy --approve MAJOR_VERSION_RULE`, `forge install --upgrade --product confluence --confirm-scopes`, and installing the app onto **Jira** on the same Atlassian site (`forge install --product jira --confirm-scopes`) so `api.asUser().requestJira(...)` can access Jira Cloud APIs.

---

### Phase 9: Native Forge Rovo Agent — PRD Lenses Coordinator (Implemented — 2026-12-21)

**Objective:** Add a single native Forge Rovo Agent (`PRD Lenses Coordinator`) backed by existing PRD Lenses services, persisted KVS records, and Gemini workflows—without replacing Gemini, adding scopes, altering `app.compatibility`, or bypassing user permissions/human approvals.

#### What Was Implemented

1. **Rovo Agent, Prompt Resource & Skills (`manifest.yml`, `rovo/prompts/coordinator-prompt.md`, `skills/*/SKILL.md`):**
   - Added `rovo:agent` (`key: prd-lenses-coordinator`, `name: PRD Lenses Coordinator` — 22 chars to satisfy `@forge/manifest@13.10.0` `maxLength: 30`), 7 conversation starters (≤ 85 chars each), and external prompt resource `resource:rovo-prompts;coordinator-prompt.md`.
   - Added three Preview `rovo:skill` modules (`prd-readiness-skill`, `change-impact-analysis-skill`, `jira-delivery-planning-skill`) using `source.dir` and `dependencies.tools`, with strict `SKILL.md` YAML frontmatter validated against `@forge/manifest@13.10.0` rules.
   - **Rovo Metadata (`app.rovo`):** Added `app.rovo` (`tag: prdlens`, `description`, `keywords`) and upgraded `@forge/cli` to `16.2.0`; `forge lint` passes with `No issues found.` (resolving the January 5, 2027 `rovo:skill` requirement even though local `@forge/manifest@13.11.0` JSON schema has not yet added the property).

2. **Backend Rovo Actions, Authorization & Consolidated KVS Loader (`src/backend/rovo/`):**
   - `rovoAuth.ts`: Validates numeric page ID / Confluence URL input, falls back to active page context, and enforces live `api.asUser().requestConfluence(...)` access verification via `confluenceService.getCurrentPage(...)` **before any KVS read**.
   - `rovoDataLoader.ts`: Single parallel KVS pass reusing `includeOriginal: false` (zero `:orig:`, zero history, zero `pub:lock`, zero sync history): **12 reads** for Actions A/C/D and **18 reads** (12 core + 6 lightweight job keys) for Action B.
   - `rovoActionHandlers.ts` (re-exported via `src/backend/index.ts` and `src/index.ts`):
     - `get-prd-workspace-context` (`GET`) — compact PRD status overview.
     - `assess-prd-readiness` (`GET`) — categorical readiness (`ready` / `conditionally_ready` / `blocked` / `insufficient_data`), strictly separating `persistedFacts` from `assessment`, no invented numerical score.
     - `get-traceability-gaps` (`GET`) — reuses `assemblePrdExecutionGraph` and `computeTraceabilitySnapshot`, preserves `not_mapped`, `partially_mapped`, `mapped`, `needs_review`, distinguishes `unavailableStages` from confirmed lack of coverage.
     - `assess-prd-change-impact` (`GET`) — read-only version-delta and downstream impact inspection using `detectSourceChangesAgainstPlan` and `isJiraIssueActiveOrTerminal`, explicitly disclosing lack of persisted historical Confluence diffs.
     - `prepare-jira-delivery-plan` (`CREATE`) — verifies live Jira project access (`jiraService.getProject`), enforces `allowPartialSpecs: false`, queues/reuses a **draft** plan via existing `DeliveryPlanService.generatePlan` (`prd-analysis-queue` Gemini worker), and never creates Jira issues automatically.

3. **In-App `@forge/bridge` Integration (`forgeBridgeService.ts`, `WorkspacePrdHeader.tsx`, `PrdExecutionMapSection.tsx`, `GlobalWorkspaceView.tsx`):**
   - Added `isRovoCoordinatorEnabled()`, `buildRovoCoordinatorPrompt()`, and `openRovoCoordinator()` calling `@forge/bridge`'s `rovo.isEnabled()` and `rovo.open({ type: 'forge', agentKey, agentName, prompt })`.
   - Added subtle **Ask Coordinator** buttons using existing ADS `sparkle` icon in the workspace header and PRD Execution Map top bar, omitting raw PRD bodies and secrets and handling unsupported/error states cleanly.

4. **Validation & Permissions Impact:**
   - **Manifest Impact:** **No new scopes** and **no `app.compatibility` change** (keeps existing dual-site Confluence + Jira installation model; `read:chat:rovo` not required).
   - Updated `scripts/validate-manifest.mjs`, added `tests/rovoActions.test.ts` and `tests/rovoManifestAndSkills.test.ts`.

---

## Planned Future Milestones (Not Yet Implemented)

- **Future Extensions:** Optional `find-prd` discovery action, Marketing Lens, and optional multi-project delivery portfolios.
