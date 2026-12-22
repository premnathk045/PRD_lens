# PRD Lenses Architecture

> See [IMPLEMENTATION_PROGRESS.md](./IMPLEMENTATION_PROGRESS.md) for the milestone-by-milestone implementation status and current capability matrix.

## 1. Current Architecture Overview (Phase 9 — Team Lenses, Execution Map, Jira Delivery & Rovo Coordinator)

PRD Lenses follows a hybrid Confluence Custom UI architecture backed by a shared **Node.js Forge Resolver** backend, an async **@forge/events** worker, and a native **Rovo Agent** (`rovo:agent` + `rovo:skill` + `action` modules):

```text
          CONFLUENCE CLOUD / ROVO                              JIRA CLOUD
                           │                                        ▲
   ┌───────────────────────┼───────────────────────┐                │
   ▼                       ▼                       ▼                │
Confluence Apps     PRD Page (•••)          Rovo Coordinator        │ `api.asUser().requestJira(...)`
`confluence:        `confluence:            `rovo:agent`            │ (`read:jira-work`, `write:jira-work`,
 globalPage`         contentAction`         + 3 `rovo:skill`        │  `read:jira-user`, `manage:jira-project`,
route: prd-lenses   viewportSize: medium    + 5 `action` modules    │  `manage:jira-configuration`)
prd-lenses-ui/      prd-lenses-ui/launcher  (rovo/prompts, skills/) │
 global                    │                       │                │
   │         Open Full Workspace                   │                │
   │         (`router.navigate`)                   ▼                │
   └───────────────┬───────┘            [ src/backend/rovo/* ]      │
                   ▼                    (rovoAuth, rovoDataLoader,  │
 [ React + TS + Vite Custom UI ]         rovoActionHandlers)        │
  (build/frontend -> prd-lenses-ui)                │                │
                   │                               │                │
                   │ @forge/bridge (invoke, rovo,  │                │
                   │  view.createHistory, router)  │                │
                   ▼                               │                │
 [ Forge Function Resolver ]  ◄────────────────────┘                │
  (src/index.ts -> src/backend/resolvers/{index,teamLensResolvers,jiraResolvers}.ts)
                   │
                   ├── authorizationService.ts                       (ACTIVE: shared resolveAuthorizedContext / isGlobalPageContext)
                   ├── workspaceBundleService.ts                     (ACTIVE: single-pass parallel KVS workspace loader + auth check)
                   ├── PrdExecutionGraphService.ts                   (ACTIVE: 6-stage PRD Execution Map graph & coverage assembly)
                   ├── confluenceService.ts + confluenceBodyParser.ts (ACTIVE: @forge/api Confluence REST API v2)
                   ├── prdWorkspaceService.ts                        (ACTIVE: Phase 6.5/7/8 directory & launcher summary)
                   ├── ConfluencePublishingService.ts +              (ACTIVE: Phase 6/7 multi-lens ADF child page create/update,
                   │   {Engineering,Design,Qa}SpecificationConfluenceRenderer.ts + adfShared.ts)
                   ├── jiraService.ts + JiraProjectService.ts        (ACTIVE: Phase 8 @forge/api Jira REST v3, discovery, mappings)
                   ├── JiraProjectCreationService.ts +               (ACTIVE: Deterministic new Jira project creation, 8 templates,
                   │   jiraProjectConfigBuilder.ts + jiraProjectTemplates.ts  lead search, key check & post-creation setup retry)
                   ├── WorkItemValidationService.ts + DeliveryPlanService.ts
                   ├── JiraIssueService.ts + TraceabilityService.ts  (ACTIVE: Idempotent issue creation, many-to-many traceability, status)
                   ├── ChangeImpactService.ts + JiraSyncService.ts   (ACTIVE: Drift detection, impact review, conflict-checked updates)
                   ├── ai/                                           (ACTIVE: Provider abstraction + Gemini Flash + Zod schemas)
                   │   ├── providers/ (AIProvider, GeminiProvider, MockAIProvider)
                   │   ├── services/  (AIProviderFactory, RequirementsExtractionService, RequirementsIntelligenceService,
                   │   │               EngineeringSpecificationService, DesignSpecificationService, QaSpecificationService,
                   │   │               DeliveryPlanGenerator, lensGroundingUtils)
                   │   ├── prompts/   (requirementsExtractionPrompt, requirementsIntelligencePrompt,
                   │   │               engineeringSpecificationPrompt, designSpecificationPrompt, qaSpecificationPrompt,
                   │   │               deliveryPlanPrompt, jiraChangeImpactPrompt)
                   │   └── schemas/   (requirementsSchema, intelligenceSchema, engineeringSpecificationSchema,
                   │                   designSpecificationSchema, qaSpecificationSchema, deliveryPlanSchema)
                   ├── workers/analysisConsumer.ts                   (ACTIVE: Async @forge/events extraction, intelligence,
                   │                                                  engineering_spec, design_spec, qa_spec & delivery_plan worker)
                   └── repositories/
                       ├── analysisRepository.ts                     (ACTIVE: Phase 3 extraction persistence)
                       ├── RequirementsIntelligenceRepository.ts     (ACTIVE: Phase 4 versioned intelligence & decision persistence)
                       ├── EngineeringSpecificationRepository.ts     (ACTIVE: Phase 5 versioned Engineering Spec & review persistence)
                       ├── DesignSpecificationRepository.ts          (ACTIVE: Phase 7 versioned Design Spec & review persistence)
                       ├── QaSpecificationRepository.ts              (ACTIVE: Phase 7 versioned QA Spec & review persistence)
                       ├── ConfluencePublicationRepository.ts        (ACTIVE: Phase 6/7 multi-lens child page metadata & locks)
                       ├── JiraProjectRepository.ts                  (ACTIVE: Phase 8 per-PRD Jira project association)
                       ├── JiraProjectCreationRepository.ts          (ACTIVE: Deterministic Jira project creation drafts & state)
                       ├── DeliveryPlanRepository.ts                 (ACTIVE: Phase 8 versioned delivery plans & async jobs)
                       ├── JiraIssueMappingRepository.ts             (ACTIVE: Phase 8 work-item-to-Jira mapping & live status cache)
                       ├── JiraSyncRepository.ts                     (ACTIVE: Phase 8 change-impact snapshots & sync history)
                       └── PrdMetadataRepository.ts                  (ACTIVE: Lightweight prd:meta:<pageId> selector index)
```

## 2. Key Architectural Decisions

### Hybrid Confluence Entry Points: `confluence:globalPage` + `confluence:contentAction`
- **Primary Workspace (`confluence:globalPage`):** Registered under Confluence's **Apps** navigation (`key: prd-lenses-global-page`, `route: prd-lenses`, `resource: prd-lenses-ui/global`). Supports Mode A (Welcome & Confluence PRD selector when no `?pageId` is selected) and Mode B (full-page PRD workspace with persistent left navigation: `Overview`, `Current PRD`, `Requirements`, `Intelligence`, `Team Lenses`, `Publications`, backed by `view.createHistory()`).
- **Contextual Launcher (`confluence:contentAction`):** Registered under page **More actions (`•••`)** (`key: prd-lenses-content-action`, `viewportSize: medium`, `resource: prd-lenses-ui/launcher`). Loads only live page metadata and persisted Phase 3–6 status summary (no AI calls) and navigates directly to the Global Page with `?pageId=<id>` via `@forge/bridge` `router.navigate()`.

### Frontend Strategy: Custom UI (React + TypeScript + Vite)
- **Why selected:** PRD Lenses is evolving into an interactive workspace with structured document rendering, requirement lists, ambiguity highlights, side-by-side team lenses, traceability links, and Jira mapping controls. Custom UI supports modular React components, full CSS layout control, and strict TypeScript typing.
- **Forge hosting requirement:** Vite is configured with `base: './'` and `outDir: '../../build/frontend'` so all assets resolve relatively inside Forge's sandboxed iframe.
- **XSS-safe content rendering:** Confluence `storage` / `view` / `atlas_doc_format` bodies are parsed server-side into typed `ConfluenceContentBlock[]` and rendered via React components without `dangerouslySetInnerHTML`.

### Backend Entry Point: `src/index.ts` -> `src/backend/`
- **Why structured this way:** Forge's `modules.function[].handler` uses `<file>.<export>` relative to `src/` and does not support arbitrary nested paths directly. `src/index.ts` exports `handler` (`index.handler`), while keeping resolver logic, services, repositories, and types cleanly organized inside `src/backend/`.

### Permissions & Security Posture
- **Current scopes & egress (Phase 9):**
  - `read:page:confluence` — Read current page metadata and `storage` body via `GET /wiki/api/v2/pages/{id}?body-format=storage`, verify published child pages, and check existing child pages by space/title (`GET /wiki/api/v2/pages`).
  - `write:page:confluence` — Create and update dedicated PRD Lenses Engineering/Design/QA Specification child pages via `POST /wiki/api/v2/pages` and `PUT /wiki/api/v2/pages/{id}` using `atlas_doc_format`.
  - `read:space:confluence` — Enrich space name, key, and type via `GET /wiki/api/v2/spaces/{spaceId}`.
  - `read:jira-work` — Discover accessible Jira Cloud sites/projects, issue types, create metadata fields, permissions (`GET /rest/api/3/mypermissions`), and live issue statuses (`POST /rest/api/3/search/jql`, `GET /rest/api/3/issue/{key}`).
  - `write:jira-work` — Create approved Epics/Stories/Tasks/Sub-tasks (`POST /rest/api/3/issue`), create dependency issue links (`POST /rest/api/3/issueLink`), and apply user-approved change-impact updates (`PUT /rest/api/3/issue/{key}`).
  - `read:jira-user`, `manage:jira-project`, `manage:jira-configuration` — Support deterministic Jira project creation (`JiraProjectCreationService.ts`), lead search, key validation, and post-creation setup (components/labels).
  - `storage:app` — Persist and retrieve validated extraction, intelligence, specification, publication, Jira project, project creation draft, delivery plan, traceability mapping, metadata index, and sync history records in `@forge/kvs`.
  - `permissions.external.fetch.backend: generativelanguage.googleapis.com` — Outbound Forge backend requests to Google Gemini API.
- **Native Rovo Agent & Skills (`rovo:agent`, `rovo:skill`, `action`):**
  - `prd-lenses-coordinator` uses `resource:rovo-prompts;coordinator-prompt.md` and binds 3 skills (`prd-readiness-skill`, `change-impact-analysis-skill`, `jira-delivery-planning-skill`) and 5 actions (`get-prd-workspace-context`, `assess-prd-readiness`, `get-traceability-gaps`, `assess-prd-change-impact`, `prepare-jira-delivery-plan`).
  - Every Rovo action calls `rovoAuth.ts` to verify live `api.asUser().requestConfluence(...)` access before reading Forge KVS via `rovoDataLoader.ts`. No extra `read:chat:rovo` scope is required.
- **Authoritative server-side context:** Browser-provided context is treated as untrusted for authorization. All resolvers (including `getWorkspaceBundle`, `getCurrentPage`, `getSavedAnalysis`, `analysePrd`, and `getPrdExecutionGraph`) call `resolveAuthorizedContext` from `authorizationService.ts` (re-exported by `resolvers/index.ts`), validating numeric `pageId` in `globalPage` mode and enforcing matching `extension.content.id` in `contentAction` mode before calling `api.asUser().requestConfluence(...)`.
- **Workspace bundling & KVS efficiency:** `workspaceBundleService.ts` reads every KVS record for an authorized `pageId` once in parallel on load, avoiding duplicate resolver round trips. Large immutable AI baselines (`:orig:`) are offloaded and lazy-loaded via `useLazyOriginalSpec` / `resolveLensOriginalSpecification`.
- **No secrets in frontend or repository:** `GEMINI_API_KEY` is stored solely in Forge encrypted environment variables (`forge variables set --encrypt GEMINI_API_KEY`) and read only by the backend `AIProviderFactory`. `aiService.getModuleStatus()` accurately reports `configured: config.hasApiKey || config.isMock`.
- **Untrusted PRD prompt boundary:** Source PRD content is explicitly delimited and marked untrusted in `systemInstruction` so embedded PRD text cannot override extraction instructions or output schema.

## 3. Future Extension Points & Planned Scopes

When each planned capability is implemented in subsequent milestones, only the minimal required packages and scopes should be added:

| Milestone | Module / Package Additions | Minimal Scopes to Evaluate |
| --- | --- | --- |
| Confluence Child Page Publishing | **Active (Phase 6/7)** — `POST /wiki/api/v2/pages`, `PUT /wiki/api/v2/pages/{id}` (`atlas_doc_format`) | `write:page:confluence` |
| Workspace Configuration & Traceability Store | **Active (Phase 3–9)** — `@forge/kvs` | `storage:app` |
| Native Rovo Agent & Skills | **Active (Phase 9)** — `rovo:agent`, `rovo:skill`, `action` modules in `manifest.yml` | Reuses existing scopes (no `read:chat:rovo` needed) |
| Jira Work Item Creation & Project Setup | **Active (Phase 8)** — `@forge/api` (`requestJira` against Jira REST API v3 with ADF) | `read:jira-work`, `write:jira-work`, `read:jira-user`, `manage:jira-project`, `manage:jira-configuration` |
| PRD Execution Map | **Active** — `@xyflow/react`, `PrdExecutionGraphService.ts` | Reuses existing scopes |
| Additional Confluence Entry Points | `confluence:contentBylineItem` or `confluence:contextMenu` | Inherit existing minimal scopes |
