import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDeterministicJiraProjectConfig,
  DEFAULT_PHASE8_JIRA_LABEL,
  deriveProjectNameFromPrdTitle,
  extractCompatibleConfigFromLegacyBlueprint,
  resolveSupportedTemplate,
} from '../src/shared/jiraProjectConfigBuilder';
import { isValidJiraProjectKey } from '../src/shared/jiraProjectTemplates';

test('derives deterministic project name, key, description, and default Phase 8 label from PRD', () => {
  const result = buildDeterministicJiraProjectConfig({
    prd: {
      pageId: '101',
      pageTitle: 'Merchant Checkout Redesign',
      webUrl: 'https://acme.atlassian.net/wiki/spaces/PRD/pages/101',
      spaceId: '500',
      spaceKey: 'PRD',
      spaceName: 'Product',
    },
    projectTypes: [
      { key: 'software', formattedKey: 'Software' },
      { key: 'business', formattedKey: 'Business' },
    ],
    currentUser: {
      accountId: 'acc-1',
      displayName: 'Alex PM',
    },
    now: '2026-12-21T00:00:00.000Z',
  });

  assert.equal(result.config.projectName, 'Merchant Checkout Redesign');
  assert.equal(isValidJiraProjectKey(result.config.projectKey), true);
  assert.equal(result.config.projectKey, 'MCR');
  assert.match(result.config.description, /Merchant Checkout Redesign/);
  assert.match(
    result.config.description,
    /https:\/\/acme\.atlassian\.net\/wiki\/spaces\/PRD\/pages\/101/,
  );
  // Must not invent components or objectives
  assert.deepEqual(result.config.components, []);
  // Retains Phase 8 default label behavior
  assert.equal(result.config.labels.length, 1);
  assert.equal(result.config.labels[0].label, DEFAULT_PHASE8_JIRA_LABEL);
  assert.equal(result.config.labels[0].accepted, true);
  assert.equal(result.config.projectUrl, 'https://acme.atlassian.net/wiki/spaces/PRD/pages/101');
  assert.equal(result.config.leadAccountId, 'acc-1');
  assert.equal(result.config.leadDisplayName, 'Alex PM');
  assert.deepEqual(result.config.sourcePrdReference, {
    pageId: '101',
    title: 'Merchant Checkout Redesign',
    webUrl: 'https://acme.atlassian.net/wiki/spaces/PRD/pages/101',
    spaceId: '500',
    spaceKey: 'PRD',
    spaceName: 'Product',
  });
});

test('handles special characters, numeric prefixes, long titles, and key collisions', () => {
  const longTitle =
    '2026 Q4 — Super Ultra Mega Enterprise Payment Gateway & Fraud Monitoring Platform v2.0!!!';
  const result = buildDeterministicJiraProjectConfig({
    prd: {
      pageId: '102',
      pageTitle: longTitle,
    },
    existingProjectKeys: ['2QSUME', 'P2'],
  });

  assert.ok(result.config.projectName.length <= 80);
  assert.equal(isValidJiraProjectKey(result.config.projectKey), true);
  assert.match(result.config.projectKey, /^[A-Z]/);

  // Explicit collision test
  const collision = buildDeterministicJiraProjectConfig({
    prd: { pageId: '103', pageTitle: 'Billing Portal' },
    existingProjectKeys: ['BP'],
  });
  assert.equal(collision.config.projectKey, 'BP2');
  assert.equal(collision.keyAdjustedFrom, 'BP');
});

test('handles empty or invalid PRD metadata gracefully without unsafe URLs', () => {
  assert.equal(deriveProjectNameFromPrdTitle(''), 'New Jira Project');
  assert.equal(deriveProjectNameFromPrdTitle('   !   '), 'New Jira Project');

  const result = buildDeterministicJiraProjectConfig({
    prd: {
      pageId: '104',
      pageTitle: ' ',
      webUrl: 'javascript:alert(1)',
    },
  });

  assert.equal(result.config.projectName, 'New Jira Project');
  assert.equal(isValidJiraProjectKey(result.config.projectKey), true);
  assert.equal(result.config.projectUrl, undefined);
  assert.ok(result.config.description.includes('New Jira Project'));
  assert.ok(!result.config.description.includes('javascript:'));
});

test('preserves user-edited overrides and enforces supported project types/templates', () => {
  const result = buildDeterministicJiraProjectConfig({
    prd: {
      pageId: '105',
      pageTitle: 'Original PRD Title',
    },
    projectTypes: [{ key: 'business', formattedKey: 'Business' }],
    userOverrides: {
      projectName: 'Custom Project Name',
      projectKey: 'custom',
      description: 'User-edited project description.',
      projectTypeKey: 'software', // Not supported on this mock site
      projectTemplateKey: 'com.invalid.template:unknown',
      categoryId: '999',
      categoryName: 'Unknown',
      components: [
        {
          id: 'CMP-1',
          name: 'API Layer',
          description: 'Core APIs',
          rationale: 'User added',
          referencedRequirementIds: [],
          provenance: 'user_configured',
          accepted: true,
        },
      ],
      labels: [
        {
          id: 'LBL-1',
          label: 'Q1 Launch!!',
          rationale: 'User added',
          provenance: 'user_configured',
          accepted: true,
        },
      ],
    },
    categories: [{ id: '10', name: 'Operations' }],
  });

  assert.equal(result.config.projectName, 'Custom Project Name');
  assert.equal(result.config.projectKey, 'CUSTOM');
  assert.equal(result.config.description, 'User-edited project description.');
  // Unsupported software type falls back cleanly to available business type
  assert.equal(result.config.projectTypeKey, 'business');
  // Unknown category stripped when live categories are present
  assert.equal(result.config.categoryId, null);
  assert.equal(result.config.categoryName, null);
  // Team-managed/business template marks components manual_required
  assert.equal(result.config.components[0].provenance, 'manual_required');
  assert.ok(result.config.components[0].manualOnlyReason);
  // Label normalized
  assert.equal(result.config.labels[0].label, 'q1-launch');

  const resolved = resolveSupportedTemplate({
    preferredTypeKey: 'software',
    preferredTemplateKey: 'com.pyxis.greenhopper.jira:gh-simplified-scrum-classic',
    projectTypes: [{ key: 'software' }],
  });
  assert.equal(resolved.projectStyle, 'company-managed');
  assert.equal(resolved.supportsClassicComponents, true);
});

test('extractCompatibleConfigFromLegacyBlueprint reuses old editable settings without AI', () => {
  const legacy = {
    schemaVersion: '1.0',
    identity: {
      suggestedName: 'Legacy Rewards Project',
      suggestedKey: 'LRP',
      description: 'Legacy draft description.',
      projectUrlSuggestion: 'https://acme.atlassian.net/wiki/pages/200',
      suggestedCategoryId: '10',
      suggestedCategoryName: 'Product',
    },
    configuration: {
      recommendedProjectTypeKey: 'software' as const,
      recommendedTemplateKey: 'com.pyxis.greenhopper.jira:gh-simplified-scrum-classic',
      recommendedProjectStyle: 'company-managed' as const,
      recommendedAssigneeType: 'PROJECT_LEAD' as const,
    },
    organization: {
      suggestedComponents: [
        {
          id: 'CMP-1',
          name: 'Ledger',
          description: 'Points balance',
          accepted: true,
        },
      ],
      suggestedLabels: [
        { id: 'LBL-1', label: 'prd-lenses', accepted: true },
        { id: 'LBL-2', label: 'Loyalty Rewards', accepted: true },
      ],
    },
  };

  const extracted = extractCompatibleConfigFromLegacyBlueprint(legacy, {
    prd: { pageId: '200', pageTitle: 'Legacy PRD', spaceId: '100' },
    leadAccountId: 'acc-1',
    leadDisplayName: 'Alex PM',
  });

  assert.ok(extracted);
  assert.equal(extracted.projectName, 'Legacy Rewards Project');
  assert.equal(extracted.projectKey, 'LRP');
  assert.equal(extracted.projectStyle, 'company-managed');
  assert.equal(extracted.categoryId, '10');
  assert.equal(extracted.components[0].name, 'Ledger');
  assert.equal(extracted.labels[1].label, 'loyalty-rewards');
  assert.equal(extracted.leadAccountId, 'acc-1');
});
