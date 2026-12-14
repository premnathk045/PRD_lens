# Official Atlassian Documentation Reference

This document records the official Atlassian developer documentation consulted while scaffolding **PRD Lenses** (verified December 2026).

## 1. Platform & Getting Started

- **Forge Overview:** https://developer.atlassian.com/platform/forge/
- **Getting Started:** https://developer.atlassian.com/platform/forge/getting-started/
  - **Node.js prerequisite for Forge CLI:** Supported LTS releases `22.x` (`22.23.4` or later) or `24.x` (`24.22.1` or later).
  - **Forge CLI installation:** `npm install -g @forge/cli` (verify with `forge --version`). Do not install using `root`/`sudo`.
  - **Authentication (`forge login`):** Uses an Atlassian account email and an **Atlassian API scoped token** generated at https://id.atlassian.com/manage-profile/security/api-tokens (*Create API token with scopes* -> select **Forge**). Supports `FORGE_EMAIL` and `FORGE_API_TOKEN` environment variables for CI/automation.
  - **Registration & Deployment:** `forge register` creates an Atlassian-owned App ARI in `manifest.yml`; `forge deploy` uploads the built app; `forge install` (or `forge install --demo-site` for a 90-day seeded development site) installs it to a Confluence Cloud site.

## 2. Runtime & Manifest Reference

- **Forge Runtime Reference:** https://developer.atlassian.com/platform/forge/runtime-reference/
- **Node.js Runtime:** https://developer.atlassian.com/platform/forge/function-reference/nodejs-runtime/
  - **Supported `app.runtime.name` values:** `nodejs26.x` (recommended), `nodejs24.x`, `nodejs22.x`.
  - **Deprecations:** Node.js 20 reached end-of-life on April 30, 2026. The legacy JavaScript `sandbox` runtime is deprecated and ceased functioning on February 28, 2025.
  - **PRD Lenses choice:** `nodejs24.x` (matches local Node.js `v24.14.1` LTS; upgradeable to `nodejs26.x` without a major app version bump).
- **Manifest Reference:** https://developer.atlassian.com/platform/forge/manifest-reference/
  - **Required top-level keys:** `app`, `permissions`, `modules`.
  - **Manifest size limit:** Maximum `200 KB`.
- **Function Module (`modules.function`):** https://developer.atlassian.com/platform/forge/manifest-reference/modules/function/
  - `handler` uses the `<file>.<export>` syntax relative to `src/` (e.g., `index.handler` resolves to `src/index.ts` exporting `handler`).

## 3. Confluence Modules & Extension Points

- **Modules Index:** https://developer.atlassian.com/platform/forge/manifest-reference/modules/
- **Confluence Modules Index:** https://developer.atlassian.com/platform/forge/manifest-reference/modules/index-confluence/
- **Confluence Content Action (`confluence:contentAction`):** https://developer.atlassian.com/platform/forge/manifest-reference/modules/confluence-content-action/
  - Adds a menu item to the **More actions (`•••`)** menu on Confluence pages and blog posts, rendering inside a modal dialog (`viewportSize: 'small' | 'medium' | 'large' | 'xlarge' | 'max'`).
  - Extension context provides `content.id`, `content.subtype`, `space.id`, `space.key`, and `location`.
- **Other Confluence modules noted for future expansion:**
  - `confluence:contentBylineItem`: https://developer.atlassian.com/platform/forge/manifest-reference/modules/confluence-content-byline-item/
  - `confluence:contextMenu`: https://developer.atlassian.com/platform/forge/manifest-reference/modules/confluence-context-menu/
  - `confluence:pageBanner`: https://developer.atlassian.com/platform/forge/manifest-reference/modules/confluence-page-banner/
  - `confluence:spacePage`: https://developer.atlassian.com/platform/forge/manifest-reference/modules/confluence-space-page/
  - `confluence:globalPage`: https://developer.atlassian.com/platform/forge/manifest-reference/modules/confluence-global-page/
  - `macro`: https://developer.atlassian.com/platform/forge/manifest-reference/modules/macro/

## 4. Custom UI, UI Kit, Resolvers & Storage

- **Custom UI / Extend UI:** https://developer.atlassian.com/platform/forge/extend-ui-with-custom-options/
  - Static assets (HTML/CSS/JS built with Vite/React) declared under `resources[].path` and hosted in a sandboxed Forge iframe.
  - Relative asset paths (`base: './'` in Vite) are required so assets resolve properly once deployed.
  - External or cross-page navigation inside Custom UI iframes must use `router.navigate` from `@forge/bridge`.
- **UI Kit:** https://developer.atlassian.com/platform/forge/ui-kit/ (`@forge/react` with `render: 'native'`).
- **Forge Resolver:** https://developer.atlassian.com/platform/forge/runtime-reference/forge-resolver/ (`@forge/resolver` on backend, `invoke` from `@forge/bridge` on frontend).
- **Forge Storage (KVS):** https://developer.atlassian.com/platform/forge/storage-reference/kvs/
  - **Migration note:** https://developer.atlassian.com/platform/forge/storage-reference/kvs-migration-from-legacy/
  - As of March 17, 2025, `@forge/api`'s legacy `storage` module no longer receives feature updates. New apps should use `@forge/kvs` (requires `storage:app` scope).

## 5. Permissions & Product REST APIs

- **Permissions Reference:** https://developer.atlassian.com/platform/forge/manifest-reference/permissions/
- **Confluence Product Scopes:** https://developer.atlassian.com/platform/forge/manifest-reference/scopes-product-confluence/
  - Atlassian recommends classic scopes where available and granular scopes (such as `read:page:confluence`) when calling Confluence REST API v2 endpoints that require them.
- **Forge Platform Scopes:** https://developer.atlassian.com/platform/forge/manifest-reference/scopes-forge/
- **Confluence Cloud REST API v2:** https://developer.atlassian.com/cloud/confluence/rest/v2/intro/
  - Dedicated endpoints for pages, blog posts, comments, attachments, and spaces, using cursor-based pagination.
- **Jira Cloud Platform REST API v3:** https://developer.atlassian.com/cloud/jira/platform/rest/v3/intro/
  - Uses Atlassian Document Format (ADF) for rich-text issue descriptions and comments.

## 6. Rovo AI Capabilities & Eligibility Caveats

- **Rovo Modules Index:** https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-index/
- **Rovo Agent (`rovo:agent`):** https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-agent/
- **Action (`action`):** https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-action/
- **Important caveats documented by Atlassian:**
  - Rovo Agents and AI features must comply with the Atlassian Acceptable Use Policy and undergo Atlassian safety screening; Atlassian may restrict deployment or API access at its discretion.
  - `action` payloads/dependencies have a `5 MB` limit.
  - Agents invoked via Automation rules cannot execute actions with `actionVerb` set to `CREATE`, `UPDATE`, `DELETE`, or `TRIGGER`.
  - `rovo:skill` and `rovo:mcp` are currently **Preview** features requiring `app.rovo` manifest metadata.
  - Never rely on LLM-extracted action inputs for authorization; derive user/tenant identity from Forge `context`.

## 7. Package Versions Verified at Scaffold Time

- `@forge/cli`: `16.1.0` (latest on npm registry)
- `@forge/resolver`: `2.0.2`
- `@forge/bridge`: `7.5.0`
- `@forge/api`: `8.6.0` (referenced for future milestones; not yet installed)
- `@forge/kvs`: `2.1.4` (referenced for future milestones; not yet installed)
