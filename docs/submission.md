# Codegeist 2026 Submission & Forge Distribution Runbook (`PRD Lenses`)

This document is the single source of truth for preparing, publishing, and updating the **PRD Lenses** Atlassian Forge installation link for **Codegeist 2026** judging. It is structured so **AI agents** can safely execute initial production deployment, subsequent updates, and verification checks while clearly marking the exact steps that require **human action** (secret entry, Developer Console UI toggles, and Devpost form submission).

> **Sources**
> - Codegeist 2026 Devpost Overview: https://codegeist2026.devpost.com/
> - Codegeist 2026 Official Rules: https://codegeist2026.devpost.com/rules
> - Codegeist 2026 Resources: https://codegeist2026.devpost.com/resources
> - Atlassian Forge Distribution Guide: https://developer.atlassian.com/platform/forge/distribute-your-apps/#start-sharing-your-app/

---

## 1. Key Dates & Codegeist 2026 Requirements

| Milestone | Date / Time |
| --- | --- |
| Registration & Submission Period | Oct 27, 2026 (9:00 am PT) – **Dec 22, 2026 (12:00 pm PT)** |
| Local Deadline (IST / GMT+5:30) | **Dec 23, 2026 @ 1:30 am GMT+5:30** |
| Judging Period | Jan 5, 2027 (1:00 pm PT) – Feb 3, 2027 (5:00 pm PT) |
| Winners Announced | On or around Feb 15, 2027 (9:00 am PT) |

### Required Submission Deliverables
1. **Installation Link (Access)**: Provide a working Forge installation link created via **Start sharing your app** (`Sharing` status — **not** `Sharing within organization`). Judges must be able to install the app into their own test environment.
2. **Configuration & Testing Instructions**: Provide detailed instructions covering all setup steps and integrations required to run the app properly in a judge's environment (specifically installing on **both Confluence and Jira** on the same site, plus Rovo usage if applicable).
3. **Demo Video**: Public YouTube video **under 5 minutes** demonstrating the app working end-to-end and any bonus prize specifics. (No unpermitted copyrighted music/trademarks.)
4. **Category & Bonus Prizes**: Identify one main category (**Apps for Software Teams** recommended for PRD Lenses, or *Apps for Business Teams* / *Apps for Specialized Industries*) and any applicable bonus prizes:
   - **Best Agents – Rovo/Assignable agents** ($1,500): **PRD Lenses already qualifies** because [manifest.yml](../manifest.yml) declares `app.rovo`, `rovo:agent` (`prd-lenses-coordinator`), preview `rovo:skill` modules, and `action` modules.
   - *(Optional)* **Best app with Atlassian MCP** ($1,500): Requires `rovo:mcp` module.
   - *(Optional)* **Best apps with Teamwork Graph integration** ($1,500): Requires TWG API integration.
   - *(Optional)* **Best Marketplace published app** ($1,500): Requires Marketplace listing or review ticket link. *(Note: submitting to Marketplace disables installation-link sharing — see Section 6!)*
5. **Text & Technology Explanation**: Describe features, functionality, and how the project uses Atlassian Forge.
6. **Language**: All submission materials (video, description, testing instructions) must be in **English** (or include English translations).
7. **Post-Deadline Lock**: Once the Submission Period ends, **no changes or alterations** can be made to the Devpost submission form.

> **Note on Source Repo & Test Credentials:** Neither the Devpost Overview nor the Official Rules lists a public source repository or pre-seeded test site credentials as required. Judging relies on the **installation link** + **configuration instructions**.
> **Note on Forge LLMs:** Forge LLMs are optional and not subsidized by Codegeist. PRD Lenses uses Google Gemini via backend egress (`generativelanguage.googleapis.com`).

### Judging Criteria (Stage 2 — 20% Each)
1. **Technological Implementation (20%)** — Genuine, working, non-trivial implementation when tested.
2. **Design (20%)** — Complete, coherent product experience, not just a PoC.
3. **Potential Impact (20%)** — Credible case for solving a real problem for a real audience.
4. **Innovation / Idea (20%)** — Creative, novel concept distinct from existing tools.
5. **Presentation (20%)** — Clear demo video (< 5 min) explaining problem, audience, and end-to-end flow.

---

## 2. PRD Lenses App Metadata (Verified from Repo)

| Property | Value |
| --- | --- |
| App Name | `PRD Lenses` |
| App ID (`manifest.yml`) | `ari:cloud:ecosystem::app/35701115-04c3-46ca-a446-3d0f48433fad` |
| Runtime | `nodejs24.x` |
| Developer Console URL | https://developer.atlassian.com/console/myapps/ |
| Required Atlassian Apps | **Confluence** AND **Jira** (same site) |
| External Backend Egress | `generativelanguage.googleapis.com` |
| Rovo Modules | `app.rovo` (`tag: prdlens`), `rovo:agent` (`prd-lenses-coordinator`), 3 `rovo:skill` modules, 5 `action` modules |
| Production Env Vars Required | `GEMINI_API_KEY` (encrypted), `AI_PROVIDER` (`gemini`), `GEMINI_MODEL` (`gemini-3.8-flash`) |

> **Critical Multi-App Warning from Atlassian Docs:**
> When you select **both Confluence and Jira** in the Developer Console distribution settings, users can **only** install PRD Lenses on sites running **both** Confluence and Jira. You must explicitly instruct judges to install it on **both** apps so Confluence pages and Jira REST API v3 calls work as expected.

---

## 3. AI Agent Operating Rules & Guardrails

When an AI agent runs any workflow in this file, it **must** follow these rules:
- **Never** commit, log, echo, or write API keys / Atlassian API tokens into repo files or `docs/submission.md`.
- **Never** assume `development` Forge variables exist in `production` — always check `forge variables list -e production`.
- **Never** run `Generate new link` in the Developer Console unless explicitly instructed by the user (regenerating the link **permanently disables** the previous link and breaks any already-submitted Devpost URL).
- **Pause and hand off to the human** for:
  1. `forge login` (if not authenticated)
  2. Setting encrypted secret `forge variables set --encrypt GEMINI_API_KEY -e production` (interactive prompt)
  3. Clicking UI controls in Atlassian Developer Console (`Distribution` → `Edit` → `Sharing` → `Save changes` → copy link)
  4. Submitting/editing the Devpost form and uploading the YouTube demo video.
- **Record non-secret results** (production version deployed, date, distribution status, installation link) in **Section 8 (Submission Tracking Record)**.

---

## 4. Workflow A: Initial Production Deployment & Installation Link Generation

Use this workflow the **first time** you prepare PRD Lenses for external judges.

### Phase 1 — Automated Pre-Flight Checks (AI Agent)
Run from the repository root (`c:\premnath\PRD_lens`):

```powershell
# 1. Verify build, tests, and local manifest validator
npm run build
npm test
npm run validate:manifest

# 2. Check Forge CLI authentication and lint
forge --version
forge whoami
forge lint
```

**Gate:**
- `npm run build`, `npm test`, and `npm run validate:manifest` must pass with exit code `0`.
- `forge lint` must report **0 errors**. *(If `forge lint` reports `0 errors, 0 warnings, 1 approval` for `MAJOR_VERSION_RULE`, that is expected only on scope/egress changes.)*
- If `forge whoami` fails, **stop** and ask the human to run `forge login`.

### Phase 2 — Configure Production Environment Variables (AI Agent check + Human secret)
Forge stores environment variables **separately per environment**. Check what is currently configured in `production`:

```powershell
forge variables list -e production
```

Verify that all three keys exist in `production`:
- `GEMINI_API_KEY` *(encrypted — value is hidden by Forge CLI)*
- `AI_PROVIDER`
- `GEMINI_MODEL`

If any are missing:
- **Human action (secret):** Run interactively:
  ```powershell
  forge variables set --encrypt GEMINI_API_KEY -e production
  ```
- **AI Agent or Human (non-secret):**
  ```powershell
  forge variables set AI_PROVIDER gemini -e production
  forge variables set GEMINI_MODEL gemini-3.8-flash -e production
  ```
  *(Alternative lower-cost model: `gemini-3.5-flash-lite`. Do **not** leave `AI_PROVIDER=mock` in production for judges unless explicitly intended as a fallback.)*

### Phase 3 — Deploy to Production (AI Agent)
> **Requirement:** Atlassian requires an app to be deployed to the **`production`** environment before sharing via installation link.

```powershell
forge deploy -e production --non-interactive
```

*(If deploying changes that introduce new scopes/egress and the CLI prompts for major version confirmation, inspect `forge lint` output carefully and confirm with the user before proceeding.)*

Verify deployment succeeded and note the deployed **version number** and **timestamp** in Section 8.

### Phase 4 — Enable Sharing & Generate Installation Link (Human in Developer Console)
*(Atlassian Developer Console UI steps — no CLI equivalent exists on the distribution doc.)*

1. Open the Developer Console: https://developer.atlassian.com/console/myapps/
2. Select **PRD Lenses** (`ari:cloud:ecosystem::app/35701115-04c3-46ca-a446-3d0f48433fad`).
3. In the left menu, select **Distribution**.
4. Under **Distribution controls**, select **Edit**.
5. Choose **`Sharing`** *(allows **anyone** with the link to install — do **not** pick `Sharing within organization`, which blocks judges outside your org)*.
6. Fill in the required **app details** (including the hosted **Privacy policy URL** — see [policy.html](../policy.html) for a standalone page ready to deploy on Netlify or GitHub Pages; remember to replace the dummy email `privacy@example.com` before publishing) and select **Save changes**.
7. Select the Atlassian apps for installation: **Confluence** and **Jira**.
8. Copy the generated **installation link**.
9. Paste the installation link into **Section 8 (Submission Tracking Record)** of this file (it is safe to record; it is intended for judges).

### Phase 5 — Smoke-Test the Installation Link (Human + optional AI Agent log check)
Test the exact judge experience on a **clean or separate test site** (ideally a site not owned by the app contributor, or at minimum confirm the install screen loads cleanly):
1. Open the copied installation link in a browser while signed in as a **site admin**.
2. Confirm the screen lists PRD Lenses, requested permissions, and prompts to install onto **both Confluence and Jira**.
3. After installing, verify:
   - Confluence: **Apps → PRD Lenses** opens cleanly; **More actions (`•••`) → PRD Lenses** launches the content action.
   - AI Health: Backend reports AI active (not `placeholder`) and **Analyse PRD** completes using `production` Gemini credentials.
   - Jira: **Jira → Overview & Connection** connects successfully without scope errors.
   - Rovo (on Rovo-enabled site): **Ask Coordinator** opens `PRD Lenses Coordinator`.
4. *(Optional AI Agent log check)*:
   ```powershell
   forge logs -e production
   ```

---

## 5. Workflow B: Subsequent App Updates (After Initial Link Exists)

When you fix bugs, refine UI, update prompts, or rotate environment variables **after** the installation link has already been generated, pick the matching path below.

### Determine Minor vs. Major Change First (AI Agent)
Check `git diff` on `manifest.yml`:
- **Minor update (no scope/egress/licensing changes):** Code, React UI, backend resolvers, Rovo prompts, or environment variables only.
- **Major update (scope, external egress, or licensing changes):** Changes to `permissions.scopes` or `permissions.external.fetch.backend`.

### Path B1 — Minor Update (Code, UI, or Env Var Changes Only)
```powershell
# 1. Validate locally
npm run build
npm test
npm run validate:manifest
forge lint

# 2. (If AI config changed) verify production variables
forge variables list -e production

# 3. Deploy updated minor version to production
forge deploy -e production --non-interactive
```

**What happens to the installation link & existing installs:**
- The existing **installation link stays the same** — do **not** click `Generate new link`.
- Existing site installations receive minor updates automatically without site admin permission re-approval.
- If your app uses **Rolling releases**, a human must open **Developer Console → Rollouts** to start/monitor the rollout.

### Path B2 — Major Update (New Scopes, Egress, or Privilege Changes)
```powershell
# 1. Validate locally
npm run build
npm test
npm run validate:manifest
forge lint
```

**Expected `forge lint` behavior:** May exit with code `1` reporting `0 errors, 0 warnings, 1 approval` (`MAJOR_VERSION_RULE`). Confirm **0 errors** before deploying.

```powershell
# 2. Deploy new major version to production
forge deploy -e production
```

**What happens to the installation link & existing installs:**
- The **installation link itself remains valid** for new installations (it installs the latest version).
- **Existing installations** must approve new permissions:
  - **Privilege escalation** (e.g., new scopes or new external fetch domains): Site admins **must manually upgrade** via the **Connected apps** page (or re-opening the installation link). Until approved, the app keeps running its previously approved permission set.
  - **Eligible non-escalating major updates** (e.g., removing scopes, adding eligible Forge OAuth2 scopes inherited from an already-accepted Connect scope, or adding `sql` module, with unchanged licensing): You can batch-upgrade existing installations without site admin approval via:
    ```powershell
    forge version bulk-upgrade
    ```
  - *(Note: If you changed scopes **before** the judging period starts and any judge already installed an older version, mention the upgrade path in your Devpost testing instructions.)*

### Path B3 — Post-Update Verification Checklist (AI Agent + Human)
1. Confirm `forge deploy -e production` succeeded and record the new version/date in **Section 8**.
2. Check production logs for runtime errors:
   ```powershell
   forge logs -e production
   ```
3. Re-verify the main Confluence, AI analysis, Jira, and Rovo flows on a test site.
4. **Do not** regenerate the installation link unless the previous link was compromised or accidentally exposed.

---

## 6. Important Restrictions & Troubleshooting

| Issue / Limitation | Rule / Resolution |
| --- | --- |
| **Marketplace listing or license in `manifest.yml`** | Apps with a **license in the manifest** or **submitted for Marketplace listing** **cannot** be shared via installation link. To test/share such apps, you must copy the code to a new, unlicensed Forge app and share that app's link. |
| **Judge gets "cannot install" / access error** | Confirm Developer Console → **Distribution** is set to **`Sharing`** (NOT `Sharing within organization` or `Not sharing`). Confirm the installing judge is a **site admin**. |
| **Judge installs on Confluence only** | Because both Confluence and Jira are required, judges must install PRD Lenses on **both** apps on the same site. Include this explicitly in Devpost testing instructions. |
| **AI features show `placeholder` / missing key** | Forge env vars are per-environment. Check `forge variables list -e production`, set missing vars with `-e production`, and **re-run `forge deploy -e production`**. (Variable changes do not take effect until redeployed.) |
| **Accidentally clicking `Generate new link`** | Permanently disables the old link. If already submitted to Devpost **before** the deadline, immediately update the Devpost form. After the deadline, Devpost locks submissions — **never regenerate the link after submitting!** |
| **Stopping sharing after judging** | Only after winners are announced / judging ends (Feb 2027), you may switch **Distribution controls** back to **`Not sharing`**. *(Stopping sharing can cause existing installations to stop working in some cases.)* |

---

## 7. Ready-to-Paste Testing Instructions for Judges (Devpost Form)

Use and customize the block below in the Devpost **Testing / Configuration Instructions** field:

```text
PRD Lenses Installation & Evaluation Instructions

Prerequisites:
- An Atlassian Cloud test site with BOTH Confluence and Jira enabled (you must be a site admin).
- (Optional, for the Rovo bonus flow) A Rovo-enabled site (e.g. a Codegeist 90-day dev site).

Installation:
1. Open the PRD Lenses installation link provided in this submission.
2. Select your Atlassian Cloud site and install PRD Lenses onto BOTH Confluence and Jira.
   (Both apps are required on the same site so Confluence PRD reading/publishing and Jira delivery planning work together.)
3. Accept the requested permissions and complete installation.

No External API Key Required:
- AI analysis is pre-configured on the app's production Forge environment; no extra setup or API key is needed.

Quick Evaluation Flow:
1. Confluence: Open any Confluence page containing product requirements (or create one with sample PRD text).
   - Launch via Apps -> PRD Lenses (full workspace) OR page More actions (•••) -> PRD Lenses -> Open Full Workspace.
2. Requirements & Intelligence: Run "Analyse PRD" and "Analyse Requirements" to extract requirements, gaps, risks, and clarifications.
3. Team Specs & Publications: Review/approve Engineering, Design, and QA specs, then publish child pages under the source PRD.
4. Jira Delivery Plan: Open Jira -> Overview & Connection to connect/create a Jira project, generate a draft Delivery Plan from approved specs, and create traceable Jira issues.
5. Rovo Coordinator (if Rovo-enabled): Click "Ask Coordinator" in the top bar (or "AI Agent" in the sidebar) and try:
   - "Is this PRD ready for engineering?"
   - "Which requirements are missing QA coverage?"
```

---

## 8. Submission Tracking Record (No Secrets)

Update this table after every production deployment or link change.

| Field | Value |
| --- | --- |
| Distribution Status | `Not yet enabled` *(target: `Sharing`)* |
| Selected Apps in Distribution | `Confluence` + `Jira` |
| Installation Link | `TBD — paste copied link from Developer Console` |
| Latest Production Version | `TBD` |
| Last Production Deploy Date | `TBD` |
| `production` Env Vars Verified | `No` (`GEMINI_API_KEY`, `AI_PROVIDER`, `GEMINI_MODEL`) |
| Main Category | `TBD (recommended: Apps for Software Teams)` |
| Bonus Prizes Selected | `Best Agents - Rovo/Assignable agents` *(confirm others)* |
| Demo Video URL (YouTube, Public, < 5 min) | `TBD` |
| Devpost Submission Status | `Draft` |
| Link Frozen for Judging | `No` *(set to `Yes` before Dec 22, 2026 @ 12:00 pm PT)* |
