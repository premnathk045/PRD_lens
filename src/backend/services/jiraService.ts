/**
 * Placeholder Jira service module.
 *
 * Future milestone:
 * - Use `@forge/api` (`asUser()` + `requestJira`) against Jira Cloud Platform
 *   REST API v3 (`/rest/api/3/issue`, ADF-formatted descriptions) to create and
 *   link work items traced back to PRD requirements.
 * - Requires adding minimal Jira scopes (e.g., `read:jira-work`,
 *   `write:jira-work`) in `manifest.yml` when implemented.
 */
export interface JiraService {
  getModuleStatus(): { configured: boolean; apiTarget: string };
}

export const jiraService: JiraService = {
  getModuleStatus() {
    return {
      configured: false,
      apiTarget: 'Jira Cloud Platform REST API v3 (placeholder)',
    };
  },
};
