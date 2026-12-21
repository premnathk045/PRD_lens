# PRD Lenses — Features Reference

Concise map of **implemented** features in the PRD Lenses Atlassian Forge application. Derived directly from the codebase (`manifest.yml`, `src/backend/`, `src/frontend/`, `src/shared/`).

---

## 1. Platform & Entry Points

- **Runtime:** Atlassian Forge (`nodejs24.x`), React 19 Custom UI built with Vite (`vite.config.ts`).
- **Confluence Modules (`manifest.yml`):**
  - `confluence:globalPage` (`prd-lenses-global-page`, route `prd-lenses`) — Full workspace UI (`src/frontend/entries/global/main.tsx` → `GlobalWorkspaceView.tsx`).
  - `confluence:contentAction` (`prd-lenses-content-action`) — Page-level launcher card (`src/frontend/entries/launcher/main.tsx` → `LauncherView.tsx`) displaying a quick workflow summary and opening the active PRD in the global page.
- **Async Background Worker:** Forge Queue (`prd-analysis-queue`) consumed by `analysisConsumerHandler` (`timeoutSeconds: 300`) for long-running AI jobs (`extraction`, `intelligence`, `engineering_spec`, `design_spec`, `qa_spec`, `delivery_plan`).
- **Native Rovo Agent:** `prd-lenses-coordinator` with 5 Forge actions and 3 `rovo:skill` modules.
- **Permissions (`manifest.yml`):** `read:page:confluence`, `write:page:confluence`, `read:space:confluence`, `read:jira-work`, `write:jira-work`, `read:jira-user`, `manage:jira-project`, `manage:jira-configuration`, `storage:app`, plus backend egress to `generativelanguage.googleapis.com`.
- **Standalone Preview:** Frontend gracefully degrades to a `standalone`/preview state outside the Forge host (uses `window.history` instead of Forge bridge history).

---

## 2. Workspace Navigation, Discovery & Onboarding

- **Primary Views (`workspaceRouting.ts`):** `welcome` | `workspace` | `help`, synced via Forge bridge history (or `window.history` fallback) using query parameters (`view`, `pageId`, `section`).
- **Global App Bar (`GlobalAppBar.tsx`):** Primary nav tabs (`Workspace`, `Welcome`, `Help Centre`), **Ask Coordinator** button (when Rovo is enabled in Confluence), backend health status indicator/button, and **Back** button when viewing a PRD.
- **Welcome Page (`WelcomePage.tsx`):** First-visit onboarding screen (tracked via `localStorage` key `prd_lenses_welcome_seen_v1`) explaining the 7-stage workflow, benefits, and entry CTAs.
- **Help Centre (`HelpCentrePage.tsx`):** Tabbed in-app guide covering Getting Started, Workflow, Team Lenses, Publishing, Jira Integration, AI Assistance, and Troubleshooting.
- **PRD Discovery (`PrdSelectorPanel.tsx` / `prdWorkspaceService.ts`):**
  - Lists recently analyzed PRDs (with version, freshness, requirement/finding counts, review/publication badges) and accessible Confluence pages.
  - Supports title search, Confluence space filtering, and direct lookup by numeric page ID or full Confluence page URL.
  - Card and table (`list`) view toggle.
- **Workspace Sidebar (`WorkspaceSidebar.tsx`):** Collapsible, sticky (including cross-origin Forge iframe `IntersectionObserver` positioning) navigation grouped into:
  - *Workspace:* `Overview`, `Current PRD`, `Requirements`, `Intelligence`
  - *Insights:* `PRD Execution Map`, `AI Agent` (opens Rovo Coordinator)
  - *Specification:* `Team Lenses`
  - *Output:* `Publications`, `Jira`
- **Workspace Header (`WorkspacePrdHeader.tsx`):** Displays active PRD title/version, stage freshness/status badges, link to open source Confluence page, and return-to-workspaces navigation.
- **Workspace Overview (`WorkspaceOverviewSection.tsx`):** Stage-by-stage status dashboard summarizing Extraction, Intelligence, Team Lenses, Publications, and Jira delivery with direct navigation actions.
- **Unsaved Draft Protection:** `GlobalWorkspaceView.tsx` tracks dirty draft state and prompts confirmation (`AdsConfirmDialog`) before navigating away.

---

## 3. Confluence Integration

- **Access & Authorization (`confluenceService.ts`, `resolveAuthorizedContext`):** Uses `api.asUser().requestConfluence` for every page fetch and verifies user read access before reading Forge KVS records. Content-action invocations enforce that `pageId` matches the active Confluence page context.
- **Body Parsing (`confluenceBodyParser.ts`):** Parses Confluence page body representations into structured blocks (headings, paragraphs, blockquotes, lists, task lists, etc.) for display in `CurrentPrdSection.tsx` and prompt formatting.
- **Current PRD View (`CurrentPrdSection.tsx`):** Shows source PRD metadata, version, freshness indicator (`Up to date` / `Stale` / `Empty source`), rendered body preview, refresh action, and external Confluence link.

---

## 4. Requirements Extraction & Requirements Intelligence

### Requirements Extraction (`RequirementsExtractionService.ts`, `RequirementsExtractionSection.tsx`)
- **Purpose:** Extract structured, categorized requirements from the active Confluence PRD using AI.
- **Capabilities:**
  - Categories: `functional` (`F`), `non_functional` (`NF`), `business_rule` (`BR`), `technical_constraint` (`TC`), `data_requirement` (`DR`), `integration` (`INT`).
  - Captures requirement evidence quotes, sections, and evidence classification (`explicit` vs `inferred`).
  - Chunks large PRDs automatically (defaults: single-pass 40,000 chars, chunk 28,000 chars, max 5 chunks, total limit 140,000 chars).
  - Caches results per `pageVersion`; reuses cached extraction unless `forceReanalyse` is requested.
  - Detects version conflicts (`expectedPageVersion`), empty PRDs, and oversized PRDs.
  - Runs asynchronously via `prd-analysis-queue` with frontend polling and stale-job timeout recovery (`320_000` ms).

### Requirements Intelligence (`RequirementsIntelligenceService.ts`, `RequirementsIntelligenceSection.tsx`)
- **Purpose:** Analyze extracted requirements against the source PRD to surface gaps and risks.
- **Capabilities:**
  - Identifies findings across categories including `ambiguity`, `conflict`, `missing_requirement`, `incomplete_acceptance_criteria`, `unanswered_question`, and `risk`, each with severity (`critical`, `high`, `medium`, `low`), confidence, source evidence, impact, recommendation, and clarification question.
  - Human triage: update finding status (`updateFindingStatus`) and navigate directly to linked extracted requirements.
  - Version history: browse historical intelligence snapshots (`getIntelligenceVersion`).
  - Enforces freshness against both the source PRD version and extraction ID.

---

## 5. Team Lenses (Engineering, Design & QA Specifications)

Managed via `TeamLensesSection.tsx`, `teamLensResolvers.ts`, and dedicated lens services/repositories.

- **Shared Capabilities Across All Three Lenses:**
  - Grounded in the current PRD, Phase 3 Extraction, and Phase 4 Intelligence (plus Engineering spec context for Design/QA).
  - Runs asynchronously on `prd-analysis-queue` with caching by `(pageVersion, extractionId, intelligenceAnalysisId)`.
  - Preserves immutable original AI output (offloaded to separate `:orig:` KVS key and lazy-loaded via `resolveLensOriginalSpecification`) alongside human-edited state.
  - Human review workflow: edit individual items, accept/reject recommendations, add/edit clarifications (with approval status and carryover across regenerations), resolve open questions (Design/QA), update overall review status (`draft` / `approved`, etc.), and inspect version history.
  - Cross-lens reference panel (`LensCrossReferencesPanel.tsx`) linking Design and QA items back to Engineering items and shared requirements/findings.
- **Engineering Lens (`EngineeringSpecificationService.ts`, `EngineeringLensSection.tsx`):** 19 structured sections (`engineeringObjectives`, `functionalRequirements`, `nonFunctionalRequirements`, `systemComponents`, `architectureConsiderations`, `apiRequirements`, `dataRequirements`, `businessLogic`, `securityRequirements`, `performanceRequirements`, `errorHandling`, `integrationRequirements`, `technicalConstraints`, `dependencies`, `engineeringAssumptions`, `engineeringRisks`, `openQuestions`, `engineeringAcceptanceCriteria`, `implementationConsiderations`). Tracks unresolved high-severity findings requiring acknowledgment.
- **Design Lens (`DesignSpecificationService.ts`, `DesignLensSection.tsx`):** 6 structured sections (`userJourneys`, `screenRequirements`, `uiStatesAndInteractions`, `uxAndAccessibilityConsiderations`, `designDependencies`, `openDesignQuestions`).
- **QA Lens (`QaSpecificationService.ts`, `QaLensSection.tsx`):** 7 structured sections (`acceptanceCriteria`, `functionalTestScenarios`, `edgeCasesAndNegativeTests`, `validationAndErrorHandling`, `nonFunctionalTesting`, `regressionTesting`, `openQaQuestions`).

---

## 6. Confluence Publishing

- **Services & UI:** `ConfluencePublishingService.ts`, ADF renderers (`EngineeringSpecificationConfluenceRenderer.ts`, `DesignSpecificationConfluenceRenderer.ts`, `QaSpecificationConfluenceRenderer.ts`), `PublicationsSection.tsx`, `EngineeringPublishingPanel.tsx`.
- **Capabilities:**
  - Publishes approved, non-stale Engineering, Design, and QA specifications as structured **child pages** under the source Confluence PRD using Atlassian Document Format (ADF).
  - Tracks publication states: `not_published`, `publishing`, `published`, `update_available`, `failed`.
  - Supports initial publish (`publish*Spec`), in-place updates (`updatePublished*Spec`) with expected published page version checks, recovery of existing Confluence child pages, and publication lock protection.
  - Checks publishing eligibility (spec must exist, be approved, and be fresh against current PRD/extraction/intelligence).

---

## 7. PRD Execution Map

- **Services & UI:** `PrdExecutionGraphService.ts`, `src/frontend/components/execution-map/*`, `@xyflow/react` canvas.
- **Purpose:** Interactive 6-stage end-to-end traceability graph connecting:
  1. Source Confluence PRD
  2. Extracted Requirements
  3. Intelligence Findings
  4. Team Specifications (Engineering, Design, QA)
  5. Confluence Publications
  6. Jira Delivery Plan & Issues
- **Capabilities:**
  - Expandable/collapsible stage groups, custom nodes/edges, minimap, toolbar filtering, and search.
  - Detail inspector panel showing node metadata, status, warnings, upstream/downstream relationships, and deep-link navigation back into any workspace section (including specific requirement IDs, finding IDs, team lens, or Jira sub-tab).
  - Computes coverage summaries (`mapped`, `partially_mapped`, `not_mapped`, `needs_review`, missing spec/QA coverage, stale artifacts, unpublished specs).
  - Reports unavailable storage stages gracefully (`isPartial` / `unavailableStages`).

---

## 8. Jira Integration

Managed through `JiraDeliverySection.tsx` (4 sub-tabs: `Overview & Connection`, `Delivery Plan`, `Traceability & Status`, `Change Impact & Sync`) and `jiraResolvers.ts`.

### Connection & Project Association (`JiraProjectService.ts`)
- Discovers accessible Jira Cloud sites and projects using `api.asUser()`.
- Verifies permissions (`browseProjects`, `createIssues`, `editIssues`, `linkIssues`).
- Saves project association with issue-type mappings (`epic`, `story`, `task`, `subtask`), optional acceptance-criteria custom field mapping, and default labels.
- Supports disconnecting a project and automatically detects/resets invalidated (deleted or trashed) connected projects on tab entry.

### Deterministic Jira Project Creation (`JiraProjectCreationService.ts`, `jiraProjectConfigBuilder.ts`, `jiraProjectTemplates.ts`, `JiraProjectCreationPanel.tsx`)
- Creates a new Jira project directly from a PRD using **deterministic configuration** (not AI-generated).
- Supports 8 Jira templates across `software` and `business` types, both `team-managed` and `company-managed` styles.
- Derives project name/key/description from PRD metadata, checks project key availability, searches project leads, edits components/labels, saves drafts, validates configuration, creates the project, and retries failed post-creation setup (e.g., components/labels).
- Classic components are supported only on `company-managed` templates; team-managed/simplified business templates mark them as manual-only.

### Delivery Plan Generation & Review (`DeliveryPlanService.ts`, `DeliveryPlanGenerator.ts`, `DeliveryPlanReviewPanel.tsx`)
- Generates a unified Jira delivery plan asynchronously from approved Engineering, Design, and QA specifications (optionally filtered by selected lenses or allowing partial specs).
- Human review: edit work item summary/description/kind/team/priority/parent/dependencies/acceptance criteria/source requirements, set review status (`draft`, `approved`, `excluded`), bulk update review status, and inspect version history.

### Issue Creation & Traceability (`JiraIssueService.ts`, `TraceabilityService.ts`, `JiraTraceabilityPanel.tsx`)
- Creates Jira issues for **approved** delivery plan work items only, supporting retry of failed items only (`retryFailedOnly`).
- Tracks requirement-to-Jira coverage states (`mapped`, `partially_mapped`, `not_mapped`, `needs_review`), displays persisted issue mappings, and refreshes live Jira issue statuses on demand (`refreshJiraIssueStatuses`).

### Change Impact & Manual Sync (`ChangeImpactService.ts`, `JiraSyncService.ts`, `JiraChangeImpactPanel.tsx`)
- Detects source changes when the Confluence PRD, extraction, intelligence, or team specs diverge from the delivery plan baseline.
- Analyzes change impact to generate proposed Jira updates (`pending_review`).
- **Manual human-in-the-loop sync:** users approve or reject each proposal (`decideJiraImpactProposal`) and explicitly apply approved updates (`applyApprovedJiraUpdates`), with conflict detection and optional `forceOverwriteOnConflict`. Never auto-syncs Jira issues.

---

## 9. AI Capabilities

- **Provider Abstraction (`src/backend/ai/services/AIProviderFactory.ts`):**
  - `gemini` (default): `GeminiProvider` calling `generativelanguage.googleapis.com/v1beta/models/<model>:generateContent` via `@forge/api` `fetch`. Default model `gemini-3.8-flash` (configurable via `GEMINI_MODEL`), API key from `GEMINI_API_KEY`. Uses `thinkingConfig: { thinkingLevel: 'LOW' }` for non-lite `gemini-3*` models to stay within Forge latency ceilings.
  - `mock`: `MockAIProvider` (`mock-deterministic-v1`) activated via `AI_PROVIDER=mock`, generating deterministic structured payloads for offline development and tests.
- **Structured Outputs:** All AI workflows enforce JSON schemas validated with `zod` (`src/backend/ai/schemas/*`).
- **Retry & Error Handling:** Bounded retries for transient failures (`429`, `5xx`, `408`), timeout handling, usage token tracking, and explicit mapping for missing/invalid API keys, invalid models, and malformed JSON.
- **Prompt Modules (`src/backend/ai/prompts/*`):** Dedicated system/user prompts for extraction, intelligence, engineering/design/QA specs, delivery plan generation, and Jira change impact. Untrusted PRD content is wrapped in delimiter blocks.

---

## 10. Ask Coordinator / Rovo Agent

Implemented as a native Forge Rovo Agent (`prd-lenses-coordinator`) with UI launch triggers (**Ask Coordinator** in `GlobalAppBar.tsx` and **AI Agent** in `WorkspaceSidebar.tsx`).

- **Frontend Bridge (`forgeBridgeService.ts`):** Checks `bridge.rovo.isEnabled()` and opens the native Rovo sidebar via `bridge.rovo.open()` with a sanitized initial prompt containing only PRD title, `pageId`, and version (never raw PRD body content).
- **Live Auth (`rovoAuth.ts`):** Every action accepts a numeric page ID or Confluence URL (or active context) and performs a live `api.asUser()` Confluence read before touching Forge KVS.
- **Data Budget (`rovoDataLoader.ts`):** Parallel KVS reads with zero `:orig:`/history payloads (12 reads for Actions A/C/D; 18 reads incl. job keys for Action B).
- **5 Implemented Forge Actions (`rovoActionHandlers.ts`):**
  1. `get-prd-workspace-context` (`GET`) — Compact summary of PRD version, freshness, team specs, publications, Jira link, and traceability counts.
  2. `assess-prd-readiness` (`GET`) — Categorical readiness (`ready`, `conditionally_ready`, `blocked`, `insufficient_data`) with blockers, risks, missing info, clarifications, and per-team readiness. Deliberately avoids invented numeric scores.
  3. `get-traceability-gaps` (`GET`) — Requirement-to-spec, QA, publication, and Jira coverage gaps plus unrepresentable relationship warnings.
  4. `assess-prd-change-impact` (`GET`, read-only) — Inspects confirmed PRD changes, potentially affected requirements/specs/Jira issues, and saved change-impact proposals.
  5. `prepare-jira-delivery-plan` (`CREATE`) — Verifies Jira access and approved current team specs, then queues or reuses a draft delivery plan for human review. **Never creates Jira issues.**
- **3 Rovo Skills (`manifest.yml`, `skills/*`):** `prd-readiness-skill`, `change-impact-analysis-skill`, and `jira-delivery-planning-skill`.

---

## 11. Data Storage & Performance Optimization

- **Forge KVS Storage (`src/backend/repositories/*`):** All persisted application state (extractions, intelligence, team specs, publications, Jira associations/creation drafts/plans/mappings/sync snapshots, job records, PRD metadata) lives in Forge KVS.
- **Offloaded Originals (`lensStorageUtils.ts`):** Large `originalSpecification` payloads are stored separately under `:orig:` keys (`MAX_LENS_KVS_VALUE_BYTES = 120 KB`, `MAX_LENS_HISTORY_ENTRIES = 10`) and lazy-loaded on demand via `useLazyOriginalSpec` / `resolveLensOriginalSpecification`.
- **Workspace Bundle (`workspaceBundleService.ts`):** Fetches all persisted workspace state for an authorized `pageId` in a single parallel KVS pass on workspace load to minimize Forge resolver round trips and duplicate reads.

---

## 12. Supporting UI & Design System

- **ADS Wrapper Components (`src/frontend/components/ads/`):** Custom design-system-aligned components (`AdsButton`, `AdsConfirmDialog`, `AdsEmptyState`, `AdsHelpHint`, `AdsIcon`, `AdsLozenge`, `AdsMetadataStrip`, `AdsPageHeader`, `AdsSectionMessage`, `AdsSkeleton`, `AdsSpinner`, `AdsTabs`, `AdsToast`) styled with `@atlaskit/tokens` and `src/frontend/styles/app.css`.
- **Illustrations (`src/frontend/components/illustrations/`):** Custom SVG illustrations (`UndrawIllustrations.tsx`, `IllustratedFeatureBlock.tsx`) used in Welcome and Help Centre pages.
- **Status Presentation (`src/frontend/utils/statusPresentation.ts`):** Shared formatting helpers for timestamps, spaces, freshness, review status, and publication status.
- **Legacy/Alternate Page (`src/frontend/pages/DashboardPage.tsx`):** Tabbed single-page workspace component covering Current PRD, Extraction, Intelligence, and Engineering Lens (superseded for the main app by `GlobalWorkspaceView.tsx`).

---

## 13. Known Limitations & Constraints

Verified directly in the codebase:

- **No Automatic Jira Synchronization:** PRD updates never automatically modify Jira issues; users must run change-impact analysis, review proposals, and manually apply approved updates.
- **Rovo Agent Restrictions:**
  - `prepare-jira-delivery-plan` only queues/reuses a draft plan and never creates Jira issues directly.
  - `manifest.yml` includes `app.rovo` metadata (`tag: prdlens`) to satisfy the Jan 5, 2027 `rovo:skill` requirement; validated clean with `forge lint` (`@forge/cli 16.2.0`), though the local `@forge/manifest 13.11.0` schema file has not yet added `app.rovo`.
  - Ask Coordinator is only available inside Confluence when Rovo is enabled for the site/user.
  - Agent outputs reflect persisted PRD Lenses records (not live Jira issue queries outside explicit status refresh).
- **Jira Project Creation:** Uses deterministic configuration (no AI generation). Classic Jira components are not supported via REST API on team-managed or simplified business projects.
- **Execution Map Unrepresentable Relationships (`PrdExecutionGraphService.ts`):**
  - No persisted direct Design-item ↔ QA-item links (linked only via Engineering items or shared requirements).
  - Confluence publications link at the team specification level, not to individual items/requirements/Jira issues.
  - Clarifications do not link directly to individual Jira delivery work items.
  - Jira issue link records (e.g., Blocks/Relates IDs) are not persisted after issue creation.
  - Change-impact proposals link to requirement IDs rather than per-finding/per-spec-item trigger refs.
  - Source PRD references store section titles and quotes rather than stable Confluence heading anchor IDs.
- **PRD Size & Storage Ceilings:** Extraction enforces a `140,000`-character limit (max 5 chunks). Lens KVS records are capped at `120 KB` per key with up to `10` history entries.
- **Job Timeout:** Background queue jobs are marked timed out after `320_000` ms (`analysisConsumerHandler` has `timeoutSeconds: 300`).
- **Health Check Reporting (`aiService.ts`):** `aiService.getModuleStatus()` returns `configured: config.hasApiKey || config.isMock`, so `buildHealthStatus` accurately reports `ai: 'placeholder'` when `GEMINI_API_KEY` is unset under the `gemini` provider (and `ai: 'active'` when a key is set or `AI_PROVIDER=mock`). Standalone preview fallback (`createStandaloneFallbackOverview()`) reports capabilities as `'placeholder'`.
