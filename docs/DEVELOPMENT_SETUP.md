# Development Setup Guide

This guide covers installing prerequisites, configuring the Atlassian Forge CLI, validating locally, and deploying **PRD Lenses** updates (including major version upgrades) to a development Confluence Cloud site.

## 1. Prerequisites

Ensure the following tools are installed locally:
- **Node.js:** Supported LTS release `22.x` (`22.23.4+`) or `24.x` (`24.22.1+`) — verified locally on `v24.14.1`
- **npm:** Bundled with Node.js — verified locally on `11.11.0`
- **Git**

## 2. Install Project Dependencies

From the project root (`PRD_lens/`):

```bash
npm install
```

## 3. Install & Authenticate Atlassian Forge CLI

> **Note:** Follow official Atlassian instructions below to install `@forge/cli` globally when ready to register and deploy. Do not store API tokens or passwords in repository files.

1. **Install Forge CLI globally** (do not run as `root`/`sudo`):
   ```bash
   npm install -g @forge/cli
   forge --version
   ```
   *(Windows troubleshooting: if you encounter `Error: spawn ts-node ENOENT`, clear `NODE_ENV` before reinstalling.)*

2. **Create an Atlassian API scoped token:**
   - Visit https://id.atlassian.com/manage-profile/security/api-tokens
   - Click **Create API token with scopes**
   - Select **Forge** as the application

3. **Log in to the Forge CLI:**
   ```bash
   forge login
   ```
   Enter your Atlassian account email and paste the scoped API token when prompted.

## 4. Initial Register, Build, and Validate (First-Time Setup)

1. **Build, test, and validate the TypeScript + React application:**
   ```bash
   npm run build
   npm test
   npm run validate:manifest
   ```

2. **Register the Forge app** (replaces a placeholder `app.id` in `manifest.yml` with your real Atlassian-issued App ARI — skip if the app is already registered):
   ```bash
   forge register "PRD Lenses"
   ```

3. **Run official Forge manifest & code linting:**
   ```bash
   forge lint
   ```

4. **First-time deploy and install onto a Confluence Cloud site:**
   ```bash
   forge deploy
   forge install --product confluence
   # Or, to use an Atlassian-provisioned 90-day demo site:
   forge install --demo-site
   ```

---

## 5. Configure, View & Update Gemini AI Environment Variables (Phase 3)

Forge stores app environment variables **per environment** (`development`, `staging`, `production`) outside the repository. Never commit API keys or add them to `manifest.yml`, React frontend code, or browser storage.

### A. Initial Setup

Run from the project root (`PRD_lens/`):

```bash
forge variables set --encrypt GEMINI_API_KEY
forge variables set AI_PROVIDER gemini
forge variables set GEMINI_MODEL gemini-3.8-flash
```

To target a specific environment instead of your default (`development`), append `-e <environment>`:

```bash
forge variables set --encrypt GEMINI_API_KEY -e production
forge variables set AI_PROVIDER gemini -e production
forge variables set GEMINI_MODEL gemini-3.8-flash -e production
```

*(Optional)* Lower-cost / faster model or offline mock mode:
- **Flash-Lite (lower cost, faster median latency):** `forge variables set GEMINI_MODEL gemini-3.5-flash-lite`
- **Deterministic mock provider (no external Gemini API calls):** `forge variables set AI_PROVIDER mock`

### B. Where to View Currently Set Variables

List all configured variables for the default environment:

```bash
forge variables list
```

List variables for a specific environment:

```bash
forge variables list -e staging
forge variables list -e production
```

> **Note:** For security, Forge **hides the values** of variables set with `--encrypt` (such as `GEMINI_API_KEY`) when running `forge variables list`. Only the variable name is shown; you cannot read back an encrypted secret value from the CLI.

### C. How to Change, Rotate, or Remove Variables Later

1. **Rotate the Gemini API key:**
   Re-run `forge variables set --encrypt GEMINI_API_KEY` (you will be prompted interactively for the new secret value, overwriting the previous one).
2. **Switch the AI model or provider:**
   Re-run `forge variables set` with the new value, e.g.:
   ```bash
   forge variables set GEMINI_MODEL gemini-3.5-flash-lite
   # or
   forge variables set AI_PROVIDER mock
   ```
3. **Remove a variable** (falls back to the code default where one exists):
   ```bash
   forge variables unset GEMINI_MODEL
   ```
4. **Apply changes (required):**
   ```bash
   forge deploy
   ```
   Environment variable changes **do not take effect** on a deployed environment until you run `forge deploy` (or `forge deploy -e <environment>`). No `forge install --upgrade` is needed for variable-only changes.

### D. Where to Update Defaults & Config in the Codebase

| What to Change | File | Details |
| --- | --- | --- |
| Env variable reading & provider selection (`AI_PROVIDER`, `GEMINI_MODEL`, `GEMINI_API_KEY`) | `src/backend/ai/services/AIProviderFactory.ts` | Backend-only factory; add new LLM providers here |
| Default Gemini model (`DEFAULT_GEMINI_MODEL`), Flash-Lite constant, API endpoint, timeout (`120_000` ms), retries | `src/backend/ai/providers/GeminiProvider.ts` | Calls `generativelanguage.googleapis.com/v1beta/models` |
| External egress domain, `storage:app` scope, async queue consumer & `timeoutSeconds: 300` | `manifest.yml` | Any scope/egress change requires `forge deploy --approve MAJOR_VERSION_RULE` and `forge install --upgrade --product confluence` |
| Extraction JSON schema (`schemaVersion: "1.0"`) & Zod validation | `src/backend/ai/schemas/requirementsSchema.ts` | Auto-generates `EXTRACTION_JSON_SCHEMA` via `z.toJSONSchema()` |
| Extraction prompt instructions | `src/backend/ai/prompts/requirementsExtractionPrompt.ts` | System & user prompt templates |
| Chunking limits (`maxSinglePassChars`, `maxChunkChars`, `maxTotalChars`, `maxChunks`) | `src/backend/ai/services/RequirementsExtractionService.ts` | Guards large PRDs and Forge KVS limits |
| Async queue worker & polling resolvers | `src/backend/workers/analysisConsumer.ts`, `src/backend/resolvers/index.ts` | Queue key: `prd-analysis-queue` |

---

## 6. Deploy & Test Instructions for Your Confluence Development Site

Use the appropriate workflow below whenever code or `manifest.yml` changes are made.

### A. Minor / Code-Only Changes (No Permission or Egress Changes)

For frontend UI updates, backend resolver logic changes, or bug fixes that do **not** modify `permissions.scopes` or external egress rules:

1. **Build, test, and validate locally:**
   ```bash
   npm run build
   npm test
   npm run validate:manifest
   forge lint
   ```
2. **Deploy to your development environment:**
   ```bash
   forge deploy
   ```
3. **Optional live-reloading during active development:**
   ```bash
   forge tunnel
   ```

*(Minor updates take effect automatically on existing installations without re-running `forge install`.)*

### B. Major Changes (Manifest Scopes, Permissions, or Breaking Module Changes)

Whenever a milestone adds or modifies `permissions.scopes` (for example, adding `read:page:confluence` / `read:space:confluence` in Phase 2 Milestone 1, or adding future write/storage/Jira/Rovo scopes), Forge treats the deployment as a **major version upgrade** (`MAJOR_VERSION_RULE`). Existing site installations must explicitly approve the new permissions.

1. **Build, test, and validate locally:**
   ```bash
   npm run build
   npm test
   npm run validate:manifest
   ```
2. **Run `forge lint`:**
   ```bash
   forge lint
   ```
   > **Expected `forge lint` behavior on scope changes:** `forge lint` may exit with code `1` and report `0 errors, 0 warnings, 1 approval` citing `MAJOR_VERSION_RULE` (`Change due to scope modification`). Confirm there are **0 errors** before deploying.
3. **Deploy the new major version to your Forge development environment:**
   ```bash
   forge deploy
   ```
4. **Upgrade existing Confluence installation and install on Jira** (required when scopes change, e.g. Phase 8 adding `read:jira-work` and `write:jira-work`):
   ```bash
   forge install --upgrade --product confluence --confirm-scopes
   # Also install on Jira on the same site so api.asUser().requestJira(...) can access Jira REST API v3:
   forge install --product jira --confirm-scopes
   ```
   Follow the interactive prompts (or pass `-s <site>.atlassian.net -e development --non-interactive`) to select your target environment (`development`) and Atlassian Cloud site, and accept the updated permissions.

   > **Tip:** To inspect current installations or verify deployment versions, run:
   > ```bash
   > forge install list
   > ```
   > To stream backend logs while testing in Confluence, run:
   > ```bash
   > forge logs
   > ```

---

## 7. End-to-End Verification Checklist

### Confluence
- [ ] Open a Confluence **page** via **Apps → PRD Lenses** (`confluence:globalPage`) and via **More actions (`•••`) → PRD Lenses** (`confluence:contentAction` launcher → **Open Full Workspace**).
- [ ] Confirm **Current PRD** displays live title, space, version, freshness indicator, and structured body; edit the page and click **Refresh** to confirm version updates.
- [ ] Confirm empty pages show the empty-body state and blog posts show **Unsupported Content Type**.
- [ ] Approve Engineering, Design, and/or QA specs and confirm **Publications** creates/updates child pages under the source PRD without duplicates.

### Gemini Environment Variables
- [ ] Run `forge variables list` and verify `GEMINI_API_KEY` (encrypted), `AI_PROVIDER` (`gemini` or `mock`), and `GEMINI_MODEL` (default `gemini-3.8-flash`) are set in the target environment.
- [ ] Confirm the backend health check reports `ai: 'active'` when `GEMINI_API_KEY` is configured (or `AI_PROVIDER=mock`), and `ai: 'placeholder'` when unset.
- [ ] Run **Requirements → Analyse PRD** and **Intelligence → Analyse Requirements**; verify results persist across reload and surface clean errors if credentials are invalid.

### Jira
- [ ] Verify the app is installed on **Jira** on the same site (`forge install list` shows both `confluence` and `jira`).
- [ ] Open **Jira → Overview & Connection**; confirm project discovery or deterministic project creation succeeds (check key availability, lead search, and template options).
- [ ] Generate a draft **Delivery Plan** from approved specs, edit/approve items, and create Jira issues; verify **Traceability & Status** shows linked keys and **Refresh Statuses** fetches live Jira states.
- [ ] Edit a source PRD or spec and confirm **Change Impact & Sync** detects drift without auto-syncing Jira until manually approved.

### Rovo Coordinator
- [ ] On a Rovo-enabled site, confirm **Ask Coordinator** appears in the global app bar and **AI Agent** appears in the sidebar.
- [ ] Launch the coordinator and verify it opens **PRD Lenses Coordinator** with only sanitized metadata (title, `pageId`, version — no raw PRD body).
- [ ] Test at least one read action (e.g., *"Is this PRD ready for engineering?"* or *"Which requirements are missing QA coverage?"*) and verify `prepare-jira-delivery-plan` queues a draft plan only (never creates Jira issues directly).
- [ ] Run `npm run build`, `npm test`, `npm run validate:manifest`, and `forge lint` before deploying.
