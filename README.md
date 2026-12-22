# PRD Lenses

> **Every team sees what matters. Every requirement stays connected.**

**PRD Lenses** is an Atlassian Forge application for Confluence designed to transform high-level Product Requirement Documents (PRDs) into structured, team-specific specifications using Confluence, Jira, and Rovo AI capabilities.

## Current Implementation Status

- **Phase 1 — Foundation Scaffold (Completed):** React + TypeScript + Vite Custom UI, Forge Resolver wiring (`healthCheck`, `getWorkspaceOverview`), and validation/test setup.
- **Phase 2 — Confluence Page Integration (Completed):** Authoritative Forge context extraction, Confluence Cloud REST API v2 page & space retrieval via `@forge/api` (`read:page:confluence`, `read:space:confluence`), structured `storage`/`view`/`atlas_doc_format` body parsing, and the **Current PRD** view with Refresh and error handling.
- **Phase 3 — AI-Powered Requirements Extraction (Completed):** Provider-abstracted extraction via Google Gemini Flash (`gemini-3.8-flash`) + `MockAIProvider`, strict Zod v4 JSON Schema validation, async queue execution (`prd-analysis-queue`), `@forge/kvs` persistence (`storage:app`), backend egress to `generativelanguage.googleapis.com`, and stale-version detection.
- **Phase 4 — Requirements Intelligence Engine (Completed):** Identifies missing requirements, ambiguities, conflicts, incomplete acceptance criteria, unanswered questions, and risks with evidence validation, deduplication, versioned history, triage actions (`Accept`, `Dismiss`, `Resolve`), and requirement-jump navigation.
- **Phase 5 — Engineering Lens Specification (Completed):** Generates evidence-classified, traceable Engineering Specifications with inline human editing, recommendation accept/reject decisions, clarifications, manual approval governance, and versioned `@forge/kvs` persistence.
- **Phase 6 — Confluence Publishing (Completed):** Validates approval and freshness, renders approved specs to Atlassian Document Format (`atlas_doc_format`), creates/updates dedicated child pages (`[PRD Lenses] <Lens> Specification — {Original PRD Title}`), prevents duplicate pages, handles version conflicts, and tracks publication history.
- **Phase 6.5 — Hybrid Confluence Architecture (Completed):** Full-page `confluence:globalPage` workspace (`route: prd-lenses`) with persistent left navigation and PRD selector, plus a compact `confluence:contentAction` contextual launcher (`viewportSize: medium`) passing page context via `router.navigate()` and `view.createHistory()`.
- **Phase 7 — Design & QA Lenses + Cross-Lens Intelligence (Completed):** Adds **Design Lens** (UX/journeys/screens/states/accessibility) and **QA Lens** (Given/When/Then acceptance criteria, functional/edge/negative/regression test scenarios, coverage gaps) with cross-lens linking back to Engineering items and full Confluence child-page publishing.
- **Phase 8 — Jira Delivery Integration & Deterministic Project Creation (Completed):** Discovers accessible Jira Cloud sites/projects, supports deterministic new Jira project creation (8 templates, lead search, key availability, post-creation setup retry), synthesizes approved Engineering/Design/QA specs into a review-first hierarchical Delivery Plan, idempotently creates approved Jira Epics/Stories/Tasks/Sub-tasks with links, tracks many-to-many traceability and live issue statuses, and provides manual conflict-safe change-impact sync.
- **PRD Execution Map (Completed):** Interactive 6-stage `@xyflow/react` traceability graph connecting Source PRD → Extracted Requirements → Intelligence Findings → Team Specifications (Engineering, Design, QA) → Confluence Publications → Jira Delivery Plan & Issues, with filtering, search, node inspector, and deep-link navigation.
- **Phase 9 — Native Forge Rovo Agent: PRD Lenses Coordinator (Completed):** Adds `rovo:agent` (`prd-lenses-coordinator`), 3 `rovo:skill` modules (`prd-readiness-skill`, `change-impact-analysis-skill`, `jira-delivery-planning-skill`), 5 live-authorized Forge actions (`get-prd-workspace-context`, `assess-prd-readiness`, `get-traceability-gaps`, `assess-prd-change-impact`, `prepare-jira-delivery-plan`), and in-app **Ask Coordinator** / **AI Agent** launch triggers via `@forge/bridge`.
- **Workspace Performance & Auth Hardening:** Single-pass parallel `workspaceBundleService` (guarded by `resolveAuthorizedContext`) and offloaded `:orig:` AI baselines with lazy loading (`useLazyOriginalSpec`) plus explicit bundle failure retry UI.

See [docs/IMPLEMENTATION_PROGRESS.md](docs/IMPLEMENTATION_PROGRESS.md) for the full milestone-by-milestone record and [docs/features.md](docs/features.md) for the complete implemented features reference.

## Judge Testing Instructions

1. **Open PRD Lenses**
   - In Confluence Cloud, go to **Apps → PRD Lenses** (opens `confluence:globalPage`), **or** open any PRD page and select **More actions (`•••`) → PRD Lenses** (`confluence:contentAction` launcher → **Open Full Workspace**).
   - Select a PRD from the selector (or search / paste a Confluence page URL or ID).
2. **Verify Source PRD & AI Analysis**
   - **Current PRD:** Confirm live page title, space, version, freshness indicator, and structured body rendering. Click **Refresh** after editing the page to verify version updates.
   - **Requirements:** Click **Analyse PRD** (async queue job via Gemini Flash, or deterministic `MockAIProvider` if `AI_PROVIDER=mock`). Inspect categorised requirements (`REQ-F-*`, `REQ-NF-*`, etc.) and explicit vs. inferred evidence.
   - **Intelligence:** Click **Analyse Requirements** to surface gaps, ambiguities, conflicts, and risks. Triage a finding (`Accept`, `Dismiss`, or `Resolve`) and click a `REQ-*` badge to jump back to Requirements.
3. **Verify Team Lenses & Publishing**
   - **Team Lenses:** Generate specs for **Engineering**, **Design**, and **QA** lenses. Review cross-lens references, edit an item inline, accept/reject a recommendation, add a clarification, and mark each spec **Approved**.
   - **Publications:** Confirm approved, non-stale specs are eligible and publish/update child pages under the source PRD in Confluence. Open the published child page via the link.
4. **Verify PRD Execution Map**
   - Open **PRD Execution Map** from the sidebar. Expand/collapse stage groups, search or filter nodes, click a node to inspect upstream/downstream traceability in the side panel, and use deep links to jump back into Requirements, Intelligence, Team Lenses, or Jira.
5. **Verify Jira Delivery Integration**
   - Open **Jira → Overview & Connection** to connect an existing Jira project **or** create a new one deterministically from the PRD.
   - Under **Delivery Plan**, generate a unified draft plan from the approved specs, edit/approve work items, and create approved Jira issues.
   - Under **Traceability & Status**, verify requirement-to-Jira coverage (`mapped`, `partially_mapped`, `not_mapped`, `needs_review`) and run **Refresh Statuses**.
   - Under **Change Impact & Sync**, verify manual drift detection and review-first proposal approval (nothing auto-syncs to Jira).
6. **Verify Rovo Coordinator (when Rovo is enabled on the site)**
   - Click **Ask Coordinator** in the top app bar (or **AI Agent** in the sidebar) to launch **PRD Lenses Coordinator** with active PRD context (page title, ID, and version — no raw PRD body sent).
   - Try starters such as *"Is this PRD ready for engineering?"*, *"Which requirements are missing QA coverage?"*, or *"Prepare a Jira delivery plan from the approved specifications."* (Draft-only; never creates Jira issues directly.)

## Project Structure

```text
PRD_lens/
├── manifest.yml                 # Forge app configuration, modules, resources, and scopes
├── package.json                 # Workspace scripts and dependencies
├── tsconfig.json                # Root TypeScript project references
├── tsconfig.backend.json        # Backend & shared TypeScript configuration
├── tsconfig.frontend.json       # Frontend React/Vite TypeScript configuration
├── tsconfig.test.json           # Node test runner TypeScript configuration
├── vite.config.ts               # Vite Custom UI build (base: './', outDir: build/frontend)
├── rovo/prompts/                # Rovo agent system prompt resource
├── skills/                      # Rovo skill definitions (SKILL.md frontmatter + workflows)
├── docs/
│   ├── ATLASSIAN_DOCUMENTATION.md
│   ├── ARCHITECTURE.md
│   ├── DEVELOPMENT_SETUP.md
│   ├── IMPLEMENTATION_PROGRESS.md
│   └── features.md
├── scripts/
│   └── validate-manifest.mjs    # Local manifest and built asset verification
├── src/
│   ├── index.ts                 # Forge handler & Rovo action exports
│   ├── shared/
│   │   └── types.ts             # Shared frontend/backend TypeScript contracts
│   ├── backend/
│   │   ├── index.ts
│   │   ├── ai/                  # Provider abstraction, Gemini/Mock providers, prompts, schemas, services
│   │   ├── resolvers/           # Forge resolver handlers (index, teamLensResolvers, jiraResolvers)
│   │   ├── rovo/                # Rovo auth, consolidated KVS loader, action handlers
│   │   ├── services/            # Confluence, Jira, publishing, graph, bundle, authorization services
│   │   ├── repositories/        # Forge KVS repositories
│   │   ├── workers/             # Async @forge/events consumer worker
│   │   └── types/
│   └── frontend/
│       ├── entries/             # global & launcher entrypoints
│       ├── components/          # Workspace, ADS, Team Lenses, Jira, Execution Map components
│       ├── pages/               # Welcome, Help Centre, Dashboard
│       ├── hooks/               # Data & workflow hooks
│       ├── services/            # @forge/bridge service wrapper
│       ├── routing/             # Workspace URL routing
│       ├── types/
│       └── styles/
└── tests/                       # Node test runner suites
```

## Quick Start

1. **Install project dependencies:**
   ```bash
   npm install
   ```
2. **Type-check, build the Custom UI bundle, and run unit tests:**
   ```bash
   npm run build
   npm test
   npm run validate:manifest
   ```
3. **Deploy and upgrade on your Confluence development site:**
   See [docs/DEVELOPMENT_SETUP.md](docs/DEVELOPMENT_SETUP.md) for Forge CLI setup, `forge deploy`, and `forge install --upgrade --product confluence` instructions for major/scope changes.

## Documentation

- [docs/IMPLEMENTATION_PROGRESS.md](docs/IMPLEMENTATION_PROGRESS.md) — Phased implementation log recording completed milestones, active capabilities, architectural invariants, and upcoming phases.
- [docs/DEVELOPMENT_SETUP.md](docs/DEVELOPMENT_SETUP.md) — Prerequisites, Forge CLI setup, minor vs. major (`--upgrade`) deployment workflows, and Confluence verification steps.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — System architecture, module selection rationale, security boundaries, and future extension points.
- [docs/ATLASSIAN_DOCUMENTATION.md](docs/ATLASSIAN_DOCUMENTATION.md) — Official Atlassian developer documentation URLs, runtime support, module details, and eligibility notes.
