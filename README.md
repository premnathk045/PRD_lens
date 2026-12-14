# PRD Lenses

> **Every team sees what matters. Every requirement stays connected.**

**PRD Lenses** is an Atlassian Forge application for Confluence designed to transform high-level Product Requirement Documents (PRDs) into structured, team-specific specifications using Confluence, Jira, and Rovo AI capabilities.

## Current Implementation Status

- **Phase 1 — Foundation Scaffold (Completed):** `confluence:contentAction` entry point, React + TypeScript + Vite Custom UI, Forge Resolver wiring (`healthCheck`, `getWorkspaceOverview`), and validation/test setup.
- **Phase 2, Milestone 1 — Confluence Page Integration (Completed):** Authoritative Forge context extraction, Confluence Cloud REST API v2 page & space retrieval via `@forge/api` (`read:page:confluence`, `read:space:confluence`), structured `storage`/`view`/`atlas_doc_format` body parsing, and the **"Current PRD"** workspace view with Refresh and error handling.
- **Phase 3 — AI-Powered Requirements Extraction (Completed):** Provider-abstracted requirements extraction using Google Gemini Flash (`gemini-3.8-flash`) + `MockAIProvider`, strict Zod v4 JSON Schema validation, `@forge/kvs` persistence (`storage:app`), backend egress to `generativelanguage.googleapis.com`, and the **"Requirements Extraction"** workspace section with stale-version detection and Raw JSON view.
- **Phase 4 — Requirements Intelligence Engine (Completed):** Reuses the Gemini Flash / `MockAIProvider` abstraction to evaluate extracted requirements across missing requirements, ambiguities, conflicts, incomplete acceptance criteria, unanswered questions, and risks with evidence validation, deduplication, separate versioned `@forge/kvs` persistence, finding triage actions (`Accept`, `Dismiss`, `Resolve`), and requirement-jump navigation.
- **Phase 5 — Engineering Lens Specification (Completed):** Transforms the Master PRD, Phase 3 requirements, Phase 4 findings, and engineering clarifications into a structured, evidence-classified (`confirmed_requirement`, `derived_requirement`, `recommended_approach`, `assumption`, `unresolved_question`), traceable Engineering Specification with inline human editing, recommendation accept/reject decisions, manual approval governance, and versioned `@forge/kvs` persistence under **Team Lenses → Engineering Lens** (Design & QA lenses marked planned).
- **Phase 6 — Confluence Publishing for Engineering Lens (Completed):** Validates approval and freshness, renders approved Engineering Specifications to Atlassian Document Format (`atlas_doc_format`), creates/updates dedicated child pages (`[PRD Lenses] Engineering Specification — {Original PRD Title}`) via Confluence REST API v2 (`write:page:confluence`), prevents duplicate child pages and arbitrary page overwrites, handles Confluence version conflicts safely, and persists publication history in `ConfluencePublicationRepository`.
- **Phase 6.5 — Hybrid Confluence Architecture (Completed):** Adds a full-page `confluence:globalPage` workspace (`route: prd-lenses`) under Confluence Apps navigation with persistent left navigation (`Overview`, `Current PRD`, `Requirements`, `Intelligence`, `Team Lenses`, `Publications`) and PRD selector, while converting `confluence:contentAction` into a compact contextual launcher (`viewportSize: medium`) that passes page context to the global page via `router.navigate()` and `view.createHistory()` with strict server-side Confluence permission enforcement and zero backend duplication.

See [docs/IMPLEMENTATION_PROGRESS.md](docs/IMPLEMENTATION_PROGRESS.md) for the full milestone-by-milestone record and upcoming roadmap.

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
├── docs/
│   ├── ATLASSIAN_DOCUMENTATION.md
│   ├── ARCHITECTURE.md
│   ├── DEVELOPMENT_SETUP.md
│   └── IMPLEMENTATION_PROGRESS.md
├── scripts/
│   └── validate-manifest.mjs    # Local manifest and built asset verification
├── src/
│   ├── index.ts                 # Forge handler entry point (`index.handler`)
│   ├── shared/
│   │   └── types.ts             # Shared frontend/backend TypeScript contracts
│   ├── backend/
│   │   ├── index.ts
│   │   ├── resolvers/
│   │   ├── services/
│   │   ├── repositories/
│   │   └── types/
│   └── frontend/
│       ├── App.tsx
│       ├── main.tsx
│       ├── index.html
│       ├── components/
│       ├── pages/
│       ├── hooks/
│       ├── services/
│       ├── types/
│       └── styles/
└── tests/
    ├── confluenceService.test.ts
    └── resolver.test.ts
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
