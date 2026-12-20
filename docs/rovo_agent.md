# PRD Lenses Coordinator — Rovo Agent Architecture & Maintainer Guide

The **PRD Lenses Coordinator** (`rovo:agent`, key: `prd-lenses-coordinator`) is a native Atlassian Forge Rovo Agent integrated directly into **PRD Lenses**. It lets users converse with an AI teammate grounded in real persisted PRD Lenses records (`@forge/kvs`), coordinate readiness checks, inspect requirement/QA/Jira traceability gaps, investigate PRD change impact, and queue draft Jira delivery plans—without replacing Gemini, adding scopes, duplicating business logic, or bypassing permissions and human approvals.

> **Core invariant:** Rovo handles conversation, skill selection, action orchestration, and explanation. Existing PRD Lenses services and `@forge/kvs` remain the single source of truth, and **Google Gemini** (`GeminiProvider`) continues handling structured generation (extraction, intelligence, team specs, and delivery plans).

---

## 1. Architecture Overview

```mermaid
flowchart LR
  subgraph Entry["User Entry Points"]
    RovoChat["Native Rovo Chat<br/>(Confluence)"]
    AppBar["GlobalAppBar<br/>Ask Coordinator<br/>(auto-submit prompt)"]
    Sidebar["WorkspaceSidebar<br/>Insights -> AI Agent<br/>(open-only, no prompt)"]
  end

  subgraph Bridge["@forge/bridge (rovo API)"]
    RovoOpen["rovo.isEnabled() / rovo.open()"]
  end

  subgraph Manifest["Forge Manifest Modules"]
    Agent["rovo:agent<br/>prd-lenses-coordinator<br/>+ rovo-prompts resource"]
    Skills["3 rovo:skill modules (Preview)<br/>prd-readiness<br/>change-impact-analysis<br/>jira-delivery-planning"]
    Actions["5 action modules<br/>(4 GET, 1 CREATE)"]
  end

  subgraph Backend["Forge Backend (src/backend/rovo/)"]
    Auth["rovoAuth.ts<br/>Live api.asUser() page check"]
    Loader["rovoDataLoader.ts<br/>Single-pass parallel KVS read<br/>(12 core / 18 with jobs)"]
    Handlers["rovoActionHandlers.ts<br/>Action A-E handlers"]
  end

  subgraph Existing["Reused PRD Lenses Core"]
    Graph["PrdExecutionGraphService<br/>TraceabilityService"]
    Impact["ChangeImpactService<br/>DeliveryPlanGenerator"]
    Plan["DeliveryPlanService<br/>+ jiraService.getProject()"]
    KVS["Forge KVS<br/>(@forge/kvs)"]
    Queue["prd-analysis-queue<br/>(Gemini Worker, 300s)"]
  end

  AppBar -->|"mode: auto-submit"| RovoOpen
  Sidebar -->|"mode: open-only"| RovoOpen
  RovoOpen --> Agent
  RovoChat --> Agent
  Agent --> Skills
  Agent --> Actions
  Skills -.->|"dependencies.tools"| Actions
  Actions --> Handlers
  Handlers --> Auth
  Auth -->|"401/403/404 -> 0 KVS reads"| Loader
  Loader --> KVS
  Handlers --> Graph
  Handlers --> Impact
  Handlers --> Plan
  Plan --> Queue
```

---

## 2. Tech Stack & Dependencies

| Layer | Technology / Version | Role |
| :--- | :--- | :--- |
| **Platform** | Atlassian Forge (`nodejs24.x`) | Serverless hosting, runtime auth context, manifest modules |
| **Rovo Modules** | `rovo:agent`, `rovo:skill` *(Preview)*, `action` | Native conversational agent, reusable workflow skills, callable backend tools |
| **Frontend Bridge** | `@forge/bridge` (`^7.5.0`) | `rovo.isEnabled()` and `rovo.open()` (`ForgeAgentPayload`) |
| **Backend APIs** | `@forge/api` (`^8.6.0`) | `api.asUser().requestConfluence(...)` and `api.asUser().requestJira(...)` |
| **Persistence** | `@forge/kvs` (`^2.1.4`) | Existing PRD Lenses repositories (`includeOriginal: false`, zero new storage keys) |
| **Async Execution** | `@forge/events` (`^3.0.12`) | Existing `prd-analysis-queue` → `analysisConsumerHandler` (300s timeout) for Action E |
| **Validation** | `zod` (`^4.6.7`) | Action input schemas (`pageId`, optional `sourceVersion`) |
| **Frontend UI** | React 19, TypeScript 5.8, Vite 8, ADS tokens | App bar **Ask Coordinator** button (animated Gemini-inspired gradient border) + **AI Agent** sidebar item |
| **AI Generation** | Google Gemini (`GeminiProvider`) | Unchanged; continues performing structured generation in existing workers |
| **Testing** | Node built-in test runner (`node --test`) | Unit tests for actions, auth, KVS read budget, manifest/skill rules, and UI markup |
| **CLI / Bundler** | `@forge/cli` (`16.1.0`; `16.2.0` available), `@forge/manifest` (`13.10.0`) | Schema validation, webpack/`ts-loader` bundling, linting, deployment |

**No new npm packages, scopes, or databases were added for the Rovo agent.**

---

## 3. Complete File Map

| Layer | File | Responsibility |
| :--- | :--- | :--- |
| **Manifest** | [manifest.yml](file:///c:/premnath/PRD_lens/manifest.yml) | Declares `rovo:agent`, 3 `rovo:skill`, 5 `action`, 5 `function`, and `rovo-prompts` resource |
| **Agent Prompt** | [coordinator-prompt.md](file:///c:/premnath/PRD_lens/rovo/prompts/coordinator-prompt.md) | System instructions loaded via `prompt: resource:rovo-prompts;coordinator-prompt.md` |
| **Skill 1** | [skills/prd-readiness/SKILL.md](file:///c:/premnath/PRD_lens/skills/prd-readiness/SKILL.md) | Step-by-step readiness evaluation workflow |
| **Skill 2** | [skills/change-impact-analysis/SKILL.md](file:///c:/premnath/PRD_lens/skills/change-impact-analysis/SKILL.md) | Read-only PRD change-impact investigation workflow |
| **Skill 3** | [skills/jira-delivery-planning/SKILL.md](file:///c:/premnath/PRD_lens/skills/jira-delivery-planning/SKILL.md) | Approval-gated Jira delivery-plan workflow |
| **Shared Constants** | [src/shared/types.ts](file:///c:/premnath/PRD_lens/src/shared/types.ts) | `ROVO_AGENT_KEY` (`prd-lenses-coordinator`) and `ROVO_AGENT_NAME` (`PRD Lenses Coordinator`) |
| **Entrypoints** | [src/index.ts](file:///c:/premnath/PRD_lens/src/index.ts), [src/backend/index.ts](file:///c:/premnath/PRD_lens/src/backend/index.ts) | Re-exports all 5 `rovo*` Forge handler functions |
| **Action DTOs** | [rovoTypes.ts](file:///c:/premnath/PRD_lens/src/backend/rovo/rovoTypes.ts) | Zod input schemas, compact success/error types, truncation constants |
| **Auth Guard** | [rovoAuth.ts](file:///c:/premnath/PRD_lens/src/backend/rovo/rovoAuth.ts) | `resolveRovoCandidatePageId()`, `authorizeRovoPrdAccess()` (live Confluence check before KVS), safe error mapping |
| **KVS Loader** | [rovoDataLoader.ts](file:///c:/premnath/PRD_lens/src/backend/rovo/rovoDataLoader.ts) | Single parallel KVS loader (`12` core or `18` with job keys; `Promise.allSettled` partial failure tracking) |
| **Action Handlers** | [rovoActionHandlers.ts](file:///c:/premnath/PRD_lens/src/backend/rovo/rovoActionHandlers.ts) | Injectable pure handlers for Actions A–E + safe Forge runtime wrappers |
| **Bridge Client** | [forgeBridgeService.ts](file:///c:/premnath/PRD_lens/src/frontend/services/forgeBridgeService.ts) | `isRovoCoordinatorEnabled()`, `buildRovoCoordinatorPrompt()`, `openRovoCoordinator()` (`auto-submit` & `open-only`) |
| **App Bar UI** | [GlobalAppBar.tsx](file:///c:/premnath/PRD_lens/src/frontend/components/GlobalAppBar.tsx) | Prominent animated **Ask Coordinator** button immediately before Health Status |
| **Sidebar UI** | [WorkspaceSidebar.tsx](file:///c:/premnath/PRD_lens/src/frontend/components/WorkspaceSidebar.tsx) | Optional `onClick` / `disabled` action items (hosts **AI Agent** under `Insights`) |
| **Workspace Shell** | [GlobalWorkspaceView.tsx](file:///c:/premnath/PRD_lens/src/frontend/components/GlobalWorkspaceView.tsx) | Tracks `activePrdMeta`, `canOpenRovo`, `isOpeningRovo`; wires both launch modes |
| **Styling** | [app.css](file:///c:/premnath/PRD_lens/src/frontend/styles/app.css) | `.ads-coordinator-btn` Gemini-inspired animated gradient border, light/dark tokens, reduced-motion opt-in |
| **Local Validator** | [validate-manifest.mjs](file:///c:/premnath/PRD_lens/scripts/validate-manifest.mjs) | Checks Rovo modules, `rovo-prompts`, and `SKILL.md` frontmatter presence |
| **Tests** | [rovoActions.test.ts](file:///c:/premnath/PRD_lens/tests/rovoActions.test.ts), [rovoManifestAndSkills.test.ts](file:///c:/premnath/PRD_lens/tests/rovoManifestAndSkills.test.ts) | Auth, KVS budgets, 5 action behaviors, manifest/skill rules, UI button ordering, and dual launch modes |

---

## 4. Core Functionality

### 4.1 Agent Definition & Conversation Starters
- **Module key:** `prd-lenses-coordinator`
- **Display name:** `PRD Lenses Coordinator` *(22 chars — see `maxLength: 30` constraint in §7)*
- **Prompt resource:** `rovo/prompts/coordinator-prompt.md` (interpolated at deploy/lint time by Forge's `StringResourceInterpolator`; `text/markdown` is supported).
- **Conversation starters** (all ≤ 85 chars per Forge schema):
  1. `Is this PRD ready for engineering?`
  2. `What are the biggest unresolved requirements and risks?`
  3. `Which requirements are missing QA coverage?`
  4. `Show me cross-team dependencies for this PRD.`
  5. `What could be affected by the latest PRD changes?`
  6. `Which requirements are not mapped to Jira work items?`
  7. `Prepare a Jira delivery plan from the approved specifications.`

### 4.2 Five Backend Actions & KVS Read Budget

| Action Key | Verb | Function Key (≤ 23 chars) | Handler Export | Reused Services / Logic | KVS Reads |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `get-prd-workspace-context` | `GET` | `rovo-context-fn` | `rovoGetPrdWorkspaceContext` | `deriveExtractionId`, `assemblePrdExecutionGraph`, `detectSourceChangesAgainstPlan` | **12** |
| `assess-prd-readiness` | `GET` | `rovo-readiness-fn` | `rovoAssessPrdReadiness` | `evaluateLensSourceReadiness`, `getUnresolvedHighSeverityFindings`, `assemblePrdExecutionGraph` | **18** *(12 + 6 job keys)* |
| `get-traceability-gaps` | `GET` | `rovo-gaps-fn` | `rovoGetTraceabilityGaps` | `assemblePrdExecutionGraph`, `computeTraceabilitySnapshot` | **12** |
| `assess-prd-change-impact` | `GET` | `rovo-change-impact-fn` | `rovoAssessPrdChangeImpact` | `detectSourceChangesAgainstPlan`, `isJiraIssueActiveOrTerminal`, `StoredJiraChangeImpactSnapshot` | **12** |
| `prepare-jira-delivery-plan` | `CREATE` | `rovo-prepare-plan-fn` | `rovoPrepareJiraDeliveryPlan` | `jiraProjectRepository.getByPageId`, `jiraService.getProject`, `deliveryPlanService.generatePlan` | Delegated |

**Key design guarantees across actions:**
- **Auth before storage:** Every action calls `authorizeRovoPrdAccess(...)` → `confluenceService.getCurrentPage(...)` (`api.asUser()`) **before any KVS read**. Missing, invalid, `403`, or `404` responses trigger **0 KVS reads**.
- **Read-volume discipline:** All team lens reads pass `{ includeOriginal: false }` (zero `:orig:` companion keys, zero history arrays, zero `pub:lock`, zero sync history). List results are capped at `ROVO_MAX_EXAMPLE_ITEMS = 15` with `totalCount` and `truncated: boolean`.
- **Evidence vs assessment:** Action B returns categorical readiness (`ready` | `conditionally_ready` | `blocked` | `insufficient_data`), strictly separates `persistedFacts` from `assessment`, and **never** invents a numerical readiness score.
- **Exact traceability fidelity:** Action C preserves `not_mapped`, `partially_mapped`, `mapped`, and `needs_review` verbatim, and surfaces `unavailableStages` from `Promise.allSettled` so failed reads are never misreported as confirmed zero coverage.
- **Read-only change impact:** Action D never modifies specs, Confluence pages, or Jira issues, flags active/done Jira issues via `isJiraIssueActiveOrTerminal`, and explicitly discloses `historicalDiffAvailable: false` when a requested `sourceVersion` cannot be diffed against persisted baselines.
- **Human-approval gate:** Action E enforces live Jira project access (`jiraService.getProject`), passes `allowPartialSpecs: false`, queues/reuses a **draft** plan through the existing async `prd-analysis-queue` Gemini worker (`status: 'queued' | 'existing_ready' | 'blocked'`), and always returns `reviewRequired: true` and `jiraIssuesCreated: false`.

### 4.3 Three Reusable Rovo Skills *(Preview)*

| Skill Module Key | Directory | Declared Tools (`dependencies.tools`) | Purpose |
| :--- | :--- | :--- | :--- |
| `prd-readiness-skill` | `skills/prd-readiness/` | `get-prd-workspace-context`, `assess-prd-readiness`, `get-traceability-gaps` | Structured readiness report separating facts from assessment |
| `change-impact-analysis-skill` | `skills/change-impact-analysis/` | `get-prd-workspace-context`, `assess-prd-change-impact`, `get-traceability-gaps` | Controlled, read-only investigation of PRD version deltas |
| `jira-delivery-planning-skill` | `skills/jira-delivery-planning/` | `get-prd-workspace-context`, `assess-prd-readiness`, `prepare-jira-delivery-plan` | Prerequisite checks, draft plan queuing, and approval reminders |

### 4.4 Dual In-App Launch Options (`@forge/bridge`)

Why two options exist: `@forge/bridge`'s `rovo.open()` only accepts `{ type: 'forge', agentKey, agentName, prompt? }`. There is **no** `autoSubmit: false` or prefill-only parameter—passing `prompt` causes Confluence's Rovo host to **immediately submit** it.

| Entry Point | Location | Mode | Behavior |
| :--- | :--- | :--- | :--- |
| **Ask Coordinator** | `GlobalAppBar` (immediately before Health Status; visible when Rovo is enabled and a PRD is loaded) | `auto-submit` | Opens `PRD Lenses Coordinator` and submits `PRD: "<title>" (pageId: <id>, v<N>). <focus>` (uses traceability focus hint on `execution-map`). |
| **AI Agent** | `WorkspaceSidebar` under **Insights** (below **PRD Execution Map**) | `open-only` | Opens `PRD Lenses Coordinator` with **no `prompt` and no auto-submit**, leaving full input control and conversation starters to the user. |

Prompts are sanitized via `sanitizeRovoPromptText(...)` (strips control chars, truncates title to 120 chars and focus to 180 chars) and intentionally exclude raw PRD bodies and any sensitive configuration.

---

## 5. Security, Permissions & Cross-Product Compatibility

- **Scopes unchanged:** Existing `read:page:confluence`, `write:page:confluence`, `read:space:confluence`, `read:jira-work`, `write:jira-work`, `storage:app`, and egress to `generativelanguage.googleapis.com`. **`read:chat:rovo` is not needed** for a native agent + actions/skills defined in the same app.
- **`app.compatibility` unchanged:** Keeps the single-product Confluence manifest + dual-site installation pattern documented in Phase 8 of [IMPLEMENTATION_PROGRESS.md](file:///c:/premnath/PRD_lens/docs/IMPLEMENTATION_PROGRESS.md#L292) (`forge install --product confluence` + `forge install --product jira --confirm-scopes` on the same site). Migrating to multi-app compatibility is a separate architectural decision because it affects install lifecycles, consent, reversion, and Marketplace listing rules.
- **No secret/content leakage:** Handlers never return `GEMINI_API_KEY`, Forge env vars, stack traces, internal KVS keys, or raw PRD body content. Structured `console.info` logs emit only `{ component: 'rovo-action', action, outcome, ...counts }`.
- **Input handling:** `resolveRovoCandidatePageId` accepts either a numeric `pageId` or a Confluence URL containing the ID (reusing `extractConfluencePageIdFromInput`), falling back to `payload.context.contentId` / `payload.context.confluence.contentId` / `context.extension.content.id`.

---

## 6. Styling & Accessibility (`.ads-coordinator-btn`)

- Implemented in [app.css](file:///c:/premnath/PRD_lens/src/frontend/styles/app.css) using a layered pill structure:
  - `.ads-coordinator-btn__border` (`overflow: hidden`) clips the rotating Gemini-palette `conic-gradient` (`.ads-coordinator-btn__spinner`).
  - `.ads-coordinator-btn__halo` provides a restrained outer blur glow tuned separately for light (`0.24` / `0.42` hover) and dark (`0.34` / `0.54` hover) themes.
  - `.ads-coordinator-btn__content` uses ADS surface/text tokens (`--ds-surface` / `--ds-text` light, `--ds-surface-raised` / `--ds-text` dark) to guarantee high contrast.
  - Focus ring (`outline: 2px solid var(--ds-border-focused)`) lives on the unclipped outer `<button>` so it is never cut off.
  - Animation uses compositor-only `transform: rotate(...)` (`8s linear infinite`) and defaults to a **static** gradient border unless `@media (prefers-reduced-motion: no-preference)` matches.

---

## 7. Critical Forge Gotchas for Future Maintainers

1. **Non-strict `ts-loader` in Forge bundler:** The repo root [tsconfig.json](file:///c:/premnath/PRD_lens/tsconfig.json) has `"files": []` (strictness lives in `tsconfig.backend.json`). Forge's webpack `ts-loader` therefore compiles **without `strictNullChecks`**, so `!result.ok` does **not** narrow discriminated unions! Always narrow with property checks (`'result' in auth`, `'error' in projectCheck`, `'error' in genResult`, `'code' in candidate`).
2. **Function key length limit (`≤ 23` chars):** `forge lint` rejects function keys longer than 23 characters. Use concise keys (`rovo-context-fn`, `rovo-readiness-fn`, `rovo-gaps-fn`, `rovo-change-impact-fn`, `rovo-prepare-plan-fn`). Guarded by [rovoManifestAndSkills.test.ts](file:///c:/premnath/PRD_lens/tests/rovoManifestAndSkills.test.ts).
3. **Agent name length limit (`≤ 30` chars):** Both `@forge/manifest` (`rovo:agent.name`) and `@forge/bridge` (`open.js` `MAX_AGENT_LENGTH = 30`) enforce a 30-character cap. **`PRD Lenses Coordinator`** (22 chars) fits; `"PRD Lenses Delivery Coordinator"` (31 chars) fails validation.
4. **Action `actionVerb` rules:** Automation-triggered Rovo agents cannot execute `CREATE`/`UPDATE`/`DELETE`/`TRIGGER` verbs—keep read-only actions as `GET`. Only `prepare-jira-delivery-plan` uses `CREATE`.
5. **`rovo:skill` & `SKILL.md` validator rules (`@forge/manifest@13.10.0`):**
   - Only `key`, `source: { dir }`, and `dependencies: { tools }` belong in `manifest.yml` (`name`/`description` are populated internally from `SKILL.md`).
   - Allowed frontmatter fields: `name`, `description`, `compatibility`, `metadata`, `license`, `allowed-tools`.
   - `name` must match `/^[a-z0-9]+(?:-[a-z0-9]+)*$/`, be `≤ 55` chars (reserves room for app tag prefix), and **match the parent directory name**.
   - `description` must be `50–1024` chars.
   - `allowed-tools` must be space-delimited and match `dependencies.tools`, and each tool key should appear in the Markdown body (`≤ 500` lines).
6. **`app.rovo` deadline (January 5, 2027):** Official docs and `forge lint` warn that `app.rovo` metadata (`tag` ≤ 8 chars, `description` ≤ 100 chars, `keywords` combined ≤ 50 chars) will be mandatory for `rovo:skill` starting **5 Jan 2027**. However, `@forge/cli@16.1.0` (`@forge/manifest@13.10.0`) sets `app.additionalProperties: false` and rejects `app.rovo` locally. **Before 5 Jan 2027**, upgrade `@forge/cli` (e.g., `16.2.0+`), confirm its schema accepts `app.rovo`, and add it to [manifest.yml](file:///c:/premnath/PRD_lens/manifest.yml).
7. **`forge tunnel` does not reload manifest changes:** Whenever editing `manifest.yml` (agent, skills, actions, functions, or prompt resources), stop `forge tunnel`, run `forge deploy`, and then restart `forge tunnel`. Action definition changes can also take up to ~20 minutes to propagate in platform caching.
8. **Payload limit:** Rovo `action` payloads/dependencies have a `5 MB` cap; keep responses compact and summarized.

---

## 8. Adding or Updating an Action / Skill (Checklist)

1. Define/update Zod input & compact DTO types in [rovoTypes.ts](file:///c:/premnath/PRD_lens/src/backend/rovo/rovoTypes.ts).
2. Implement handler in [rovoActionHandlers.ts](file:///c:/premnath/PRD_lens/src/backend/rovo/rovoActionHandlers.ts) using `authorizeRovoPrdAccess(...)`, `loadRovoPrdSnapshot(...)`, and `'error' in` / `'result' in` narrowing.
3. Re-export the handler in [src/backend/index.ts](file:///c:/premnath/PRD_lens/src/backend/index.ts) and [src/index.ts](file:///c:/premnath/PRD_lens/src/index.ts).
4. Register `function` (key `≤ 23` chars), `action` (`description ≤ 255` chars), reference under `rovo:agent.actions`, and add to any `rovo:skill.dependencies.tools`.
5. Mirror any tool additions in the matching `skills/<name>/SKILL.md` frontmatter `allowed-tools` and body text.
6. Add/update unit tests in [rovoActions.test.ts](file:///c:/premnath/PRD_lens/tests/rovoActions.test.ts) and [rovoManifestAndSkills.test.ts](file:///c:/premnath/PRD_lens/tests/rovoManifestAndSkills.test.ts).
7. Run verification:
   ```bat
   npm run build
   npm test
   npm run validate:manifest
   forge lint
   forge deploy
   ```
   *(If updating a running tunnel session, stop `forge tunnel` before `forge deploy`, then restart it.)*
   *(If `forge.ps1` / `npm.ps1` are blocked by Windows PowerShell execution policy, run via `cmd.exe` or call `node` directly.)*

---

## 9. Related Documentation

- [docs/ARCHITECTURE.md](file:///c:/premnath/PRD_lens/docs/ARCHITECTURE.md) — overall PRD Lenses architecture
- [docs/execution_map.md](file:///c:/premnath/PRD_lens/docs/execution_map.md) — PRD Execution Map reused by Actions A/B/C/D
- [docs/OPTIMIZATION.md](file:///c:/premnath/PRD_lens/docs/OPTIMIZATION.md) — Forge KVS read optimization and `:orig:` offload invariants
- [docs/IMPLEMENTATION_PROGRESS.md](file:///c:/premnath/PRD_lens/docs/IMPLEMENTATION_PROGRESS.md) — phased milestone log (Phase 9 covers Rovo Coordinator)
- Official Forge docs:
  - Rovo Agent module: https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-agent/
  - Rovo Modules index: https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-index/
  - `@forge/bridge` `rovo` API: https://developer.atlassian.com/platform/forge/apis-reference/ui-api-bridge/rovo/
  - Adding skills to Rovo agents: https://support.atlassian.com/rovo/docs/add-skills-to-rovo-agents/
