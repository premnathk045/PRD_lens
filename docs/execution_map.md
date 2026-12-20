# PRD Execution Map — Architecture & Maintainer Guide

The **PRD Execution Map** (`Insights → PRD Execution Map`, route `?pageId=<id>&section=execution-map`) is a canvas-first, left-to-right requirement traceability graph built on top of existing PRD Lenses persisted records in `@forge/kvs`.

> **Core invariant:** Every node, edge, status, and coverage warning is assembled deterministically from persisted application data—never via Gemini/AI inference, never from a separate graph database, and without adding new KVS records.

---

## 1. Tech Stack

- **Graph canvas:** `@xyflow/react` (`^13.1.0`, React 19 compatible, CSS imported only in `src/frontend/entries/global/main.tsx` so the launcher bundle and Node CJS tests stay clean).
- **Layout engine:** Custom zero-dependency deterministic 6-stage layered column layout (`src/frontend/utils/executionMapLayout.ts`) — chosen over `@dagrejs/dagre`/`elkjs` to keep Stages 1–6 rigidly aligned left-to-right, indent Jira hierarchies inside Stage 6, and avoid bundle bloat.
- **View model:** Pure TypeScript (`src/frontend/utils/executionMapViewModel.ts`) with zero React/CSS/`@xyflow/react` imports so it can be unit-tested directly with `node --test`.
- **Styling & theming:** Atlassian Design System semantic tokens (`--ds-*`) in `src/frontend/styles/app.css` overriding React Flow v13 `--xy-*` custom properties for seamless light/dark theme support.
- **Backend & validation:** Node.js Forge resolver (`makeResolver`), `zod` payload validation, `resolveAuthorizedContext` server-side Confluence permission check, and existing `@forge/kvs` repositories.

---

## 2. File Map

| Layer | File | Responsibility |
| :--- | :--- | :--- |
| **Shared contracts** | `src/shared/types.ts` | `'execution-map'` in `WorkspaceSectionId`, `PrdExecutionGraph`, node/edge/group/summary types, `getPrdExecutionGraph` in `PrdLensesResolverDefs`. |
| **Backend service** | `src/backend/services/PrdExecutionGraphService.ts` | `assemblePrdExecutionGraph()` (pure assembler) + `createPrdExecutionGraphService()` (12-read parallel KVS loader using `Promise.allSettled`). |
| **Resolver** | `src/backend/resolvers/index.ts` | `resolveGetPrdExecutionGraph` (Zod validation + `resolveAuthorizedContext` + live Confluence page access check) wired as `getPrdExecutionGraph`. |
| **Bridge client** | `src/frontend/services/forgeBridgeService.ts` | `fetchPrdExecutionGraph({ pageId })`. |
| **Data hook** | `src/frontend/hooks/usePrdExecutionGraph.ts` | Lazy load on first open, preserves `graph` on refresh/error, single debounced (250 ms) auto-refresh when upstream workspace state changes while active. |
| **View model** | `src/frontend/utils/executionMapViewModel.ts` | Group collapse/expand projection, aggregated edge counting, bidirectional BFS path highlighting, ranked search, non-destructive filters. |
| **Layout engine** | `src/frontend/utils/executionMapLayout.ts` | Fixed 6-stage X columns, 2-pass barycenter vertical ordering, Jira `parent_of` tree indentation, stage headers, expanded group backdrops. |
| **UI components** | `src/frontend/components/execution-map/PrdExecutionMapSection.tsx` | Slim header bar, lifecycle banners, `<ReactFlowProvider>` canvas, floating top-left toolbar, top-right overlay inspector chip/drawer, bottom-left zoom/fit/reset/legend dock, compact `MiniMap`. |
| | `src/frontend/components/execution-map/ExecutionMapNodes.tsx` | Custom nodes: `PrdNode`, `GroupNode`, `ItemNode`, `StageHeaderNode`, `GroupBackdropNode`. |
| | `src/frontend/components/execution-map/ExecutionMapEdge.tsx` | Smoothstep edge styling (solid confirmed, dashed suggested/dependency, warning stroke, aggregated count pill). |
| | `src/frontend/components/execution-map/ExecutionMapToolbar.tsx` | Floating top-left pill: keyboard-accessible search combobox, Filter popover (Escape/outside-click close), smart Expand/Collapse toggle. |
| | `src/frontend/components/execution-map/ExecutionMapDetailPanel.tsx` | Floating top-right overlay inspector reading full descriptions/quotes/evidence from already-loaded workspace state (0 extra KVS reads). |
| **Workspace shell** | `src/frontend/components/GlobalWorkspaceView.tsx` | `Insights` sidebar group, auto-collapse sidebar on entry (restores on leave; manual expand preserved), hides `WorkspacePrdHeader`, adds `.ads-global-shell--canvas`, computes `executionMapRefreshSignature`, wires Jira sub-tab deep-links (`requestedTab`). |
| **Routing & entry** | `src/frontend/routing/workspaceRouting.ts`, `src/frontend/entries/global/main.tsx` | Adds `'execution-map'` to `VALID_WORKSPACE_SECTIONS`; imports `@xyflow/react/dist/style.css` before `app.css`. |
| **Tests** | `tests/prdExecutionGraphService.test.ts`, `tests/executionMapViewModel.test.ts`, `tests/hybridArchitecture.test.ts` | Backend assembly, staleness, partial failure, 12-read budget, resolver auth, view-model, layout overlap checks, and routing tests. |

---

## 3. Graph Structure (6 Horizontal Stages)

1. **Stage 1 — Source PRD (`prd:<pageId>`):** Original Confluence page, version, freshness, extracted requirement count, external link.
2. **Stage 2 — Requirements (`req:<id>`):** Phase 3 extracted requirements with evidence classification, finding/spec/Jira counts, and Jira coverage state.
3. **Stage 3 — Intelligence & Clarifications (`finding:<id>`, `clr:<lens>:<id>`):** Phase 4 findings (severity kept distinct from workflow status) and Phase 5/7 clarifications.
4. **Stage 4 — Team Specifications (`spec:<lens>:<id>`):** Separate collapsible groups for **Engineering**, **Design**, and **QA** lenses covering all persisted typed section keys (19 Eng, 6 Design, 7 QA).
5. **Stage 5 — Confluence Publications (`pub:<lens>`):** Published child pages per team lens; anchored to `group:spec-<lens>` because publications are persisted at the spec level, not per item.
6. **Stage 6 — Jira Execution (`jira:<deliveryPlanId>:<workItemId>`):** Created Jira issues (including superseded historical plan mappings flagged `isHistoricalPlanMapping: true`). Uncreated/failed plan items are hidden by default and toggled via **Filter → Show planned Jira items**.

### Edge Semantics
- **Solid (`confirmed`):** `extracted_from`, `identified_by`, `clarified_by` (approved), `specified_by` (confirmed/derived), `validates_ac`, `published_as`, `implemented_by` (created Jira issues), `parent_of`.
- **Dashed (`suggested` / `dependency`):** `clarified_by` (pending), `specified_by` (recommended/assumption/unresolved), `related_eng_item` (Design/QA → Engineering), `implemented_by` (planned or suggested classification), `depends_on`.
- **Warning stroke:** Edges touching stale specs, open high/critical findings, `update_available`/failed publications, or source-changed/review-required items.
- When groups are collapsed, item-level edges project deterministically onto `group:<groupId>` nodes as a single aggregated edge with the exact underlying count.

---

## 4. Backend Data Assembly & KVS Read Budget

`prdExecutionGraphService.getGraph(page)` executes **exactly 12 parallel KVS reads** using `Promise.allSettled`:

1. `prd:analysis:<pageId>`
2. `prd:intelligence:latest:<pageId>`
3. `prd:eng-spec:latest:<pageId>` (`{ includeOriginal: false }`)
4. `prd:design-spec:latest:<pageId>` (`{ includeOriginal: false }`)
5. `prd:qa-spec:latest:<pageId>` (`{ includeOriginal: false }`)
6. `prd:pub:latest:<pageId>:engineering`
7. `prd:pub:latest:<pageId>:design`
8. `prd:pub:latest:<pageId>:qa`
9. `prd:jira:project:<pageId>`
10. `prd:jira:plan:latest:<pageId>`
11. `prd:jira:mappings:<pageId>`
12. `prd:jira:impact:<pageId>`

**Optimization guarantees:**
- **0 extra KVS reads on workspace bootstrap:** Graph loads lazily when the user opens the tab.
- **0 `:orig:` reads, 0 `history` reads, 0 `job`/`job-input` reads, 0 `pub:lock` reads, 0 `sync-history` reads, and 0 Confluence child-page discovery REST searches.**
- **0 per-node resolver calls:** `ExecutionMapDetailPanel` reads full descriptions, PRD quotes, evidence, rationale, and change-impact proposals directly from live state already held by `GlobalWorkspaceView`.
- **Reused domain logic:** Directly calls `deriveExtractionId`, `computeTraceabilitySnapshot` (`not_mapped` / `partially_mapped` / `mapped` / `needs_review`), `detectSourceChangesAgainstPlan`, and `isJiraIssueActiveOrTerminal`.
- **Partial-failure honesty:** Any rejected KVS promise populates `unavailableStages[]`, sets `isPartial = true` and `stageHealth[stage] = 'unavailable'`, and suppresses false `"missing coverage"` warnings for that stage.

---

## 5. Core UI Interactions

- **Canvas-first shell:** Entering `execution-map` applies `.ads-global-shell--canvas` (removes `1440px` cap), hides `WorkspacePrdHeader`, and auto-collapses the left sidebar. Manual sidebar expansion remains possible while on the map, and the previous sidebar state is restored on navigating away.
- **Floating overlay inspector:** Top-right **Inspect traceability** chip starts collapsed. Clicking any node, group, or search result auto-expands the floating drawer (`344px` wide). Clicking the close icon hides the drawer **without clearing `selectedNodeId`** (the chip updates to `Inspect · <code/title>`). Use **Clear** inside the header or click the canvas pane to unselect.
- **Path highlighting:** Selecting any node runs bidirectional BFS over the raw persisted graph (`graph.edges`), highlights upstream/downstream paths and direct neighbors, dims unrelated items, and surfaces `N linked` badges on collapsed groups containing connected hidden items.
- **Viewport discipline:** `fitView()` runs once on initial mount, on explicit **Fit** / **Reset**, and on search-result jump (`setCenter`). Expanding/collapsing groups or refreshing the map **never resets** the user's pan/zoom.
- **Deep-linking:** Inspector buttons jump directly to Source PRD, Requirements (`focusedRequirementId`), Intelligence (`focusedFindingId`), Team Lenses (`engineering` / `design` / `qa`), Publications, Jira sub-tabs (`delivery-plan` / `traceability` / `change-impact`), published Confluence pages, and Jira issues.

---

## 6. Known Data-Model Boundaries

These relationships are **not persisted** in the current schema and must never be fabricated in the graph (also surfaced in the inspector's **Traceability scope & model notes**):

1. Direct **Design item ↔ QA item** links (only `Design → Engineering` and `QA → Engineering` exist).
2. **Publication ↔ individual requirement / spec item / Jira issue** links (spec-level only).
3. **Clarification ↔ Jira work item** links (plan stores top-level `approvedClarificationIds[]` only).
4. **Jira issue link metadata** (`Blocks`/`Relates` link IDs) and hierarchy/finding links for **superseded** delivery plans (only stored on the latest `DeliveryPlanDocument`).
5. **Change-impact proposal trigger IDs** (only `linkedRequirementIds[]`, not per-finding or per-spec-item IDs).
6. **Stable PRD heading/block anchors** (`sourceEvidence.section` is free text).
7. **Historical extraction diffs** (`prd:analysis:<pageId>` is overwritten in place) and `StoredEngineeringSpecification.specificationVersion`.

---

## 7. Maintainer Gotchas & Invariants

1. **Forge `ts-loader` ES5 / non-strict defaults:** Because root `tsconfig.json` has `files: []` and no `compilerOptions`, `forge tunnel` / `forge deploy` compiles backend code with `target: es5` and `strictNullChecks: false`. In backend files:
   - Narrow `resolveAuthorizedContext` results with `if ('error' in auth)` (not `if (!auth.ok)`).
   - Avoid iterating `Set`/`Map` directly with `for..of` — use `Array.from(set)`.
   - Populate typed `new Map<K, V>()` via loops rather than `new Map(arr.map((x) => [x.id, x]))`.
   - Sanity check: `npx.cmd tsc --noEmit --target es5 --module commonjs --moduleResolution node --skipLibCheck --esModuleInterop --lib es2022 src/index.ts`.
2. **Forge `iframe-resizer` height:** `html, body, #root` stay `height: auto; min-height: 0`. Always keep `.ads-emap-canvas` on an **explicit pixel height** (`760px` desktop, `620px` tablet, `540px` mobile) — never `100%` or `vh`.
3. **Conditional mount on hidden tabs:** `GlobalWorkspaceView` hides inactive tabs with `hidden` (`display: none !important`). Keep `section === 'execution-map'` conditionally mounted so React Flow always measures non-zero dimensions.
4. **Z-index ceiling:** Keep all Execution Map z-indices strictly `< 20` (`.ads-sidebar` is `20`, toggle `25`, tooltips/help-hints `40`, toasts `1000`). Do not wrap `.ads-workspace-layout` in `overflow: hidden` or `WorkspaceSidebar`'s iframe sticky probe breaks.
5. **Node CJS test runner:** `tsconfig.test.json` compiles to CommonJS (`node --test`). Never import CSS or `@xyflow/react` inside `executionMapViewModel.ts` or `executionMapLayout.ts`; keep `@xyflow/react/dist/style.css` imported only in `src/frontend/entries/global/main.tsx`.
6. **Module-level React Flow maps:** Keep `NODE_TYPES` and `EDGE_TYPES` declared outside React components so React Flow never remounts nodes on re-render.
7. **Bundle note:** `@xyflow/react` is statically imported in `GlobalWorkspaceView` (`~749 kB` / `~197 kB` gzip). If initial global-page parse time becomes a priority, lazy-load `PrdExecutionMapSection` with `React.lazy` + `Suspense`.

---

## 8. Verification Commands

```powershell
# Typecheck (backend + frontend) + Vite build
npm.cmd run build

# Manifest & Custom UI structure check
npm.cmd run validate:manifest

# Simulate Forge ts-loader (ES5, non-strict) backend check
npx.cmd tsc --noEmit --target es5 --module commonjs --moduleResolution node --skipLibCheck --esModuleInterop --lib es2022 src/index.ts

# Unit tests (backend graph service, view-model, layout, routing, and full suite)
npm.cmd test
```
