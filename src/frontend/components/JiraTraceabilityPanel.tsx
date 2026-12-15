import React, { useState } from 'react';
import type {
  JiraTraceabilitySnapshot,
  RequirementJiraCoverageState,
} from '../types';
import { formatTimestamp } from '../utils/statusPresentation';
import {
  AdsButton,
  AdsEmptyState,
  AdsLozenge,
  AdsSectionMessage,
  AdsSectionSkeleton,
  type AdsLozengeAppearance,
} from './ads';

export interface JiraTraceabilityPanelProps {
  traceability: JiraTraceabilitySnapshot | null;
  isLoading: boolean;
  isRefreshingStatuses: boolean;
  statusRefreshWarnings: string[];
  onRefreshStatuses: () => void;
  onNavigateToRequirement?: (requirementId: string) => void;
  onOpenExternalUrl?: (url: string) => void;
  onOpenDeliveryPlanTab?: () => void;
}

export const COVERAGE_BADGE: Record<
  RequirementJiraCoverageState,
  { label: string; appearance: AdsLozengeAppearance }
> = {
  mapped: { label: 'Mapped to Jira', appearance: 'success' },
  partially_mapped: { label: 'Partially mapped', appearance: 'inprogress' },
  not_mapped: { label: 'Not mapped', appearance: 'default' },
  needs_review: { label: 'Needs review', appearance: 'moved' },
};

export const JiraTraceabilityPanel: React.FC<JiraTraceabilityPanelProps> = ({
  traceability,
  isLoading,
  isRefreshingStatuses,
  statusRefreshWarnings,
  onRefreshStatuses,
  onNavigateToRequirement,
  onOpenExternalUrl,
  onOpenDeliveryPlanTab,
}) => {
  const [coverageFilter, setCoverageFilter] = useState<
    'all' | RequirementJiraCoverageState
  >('all');

  if (isLoading && !traceability) {
    return (
      <AdsSectionSkeleton
        label="Loading Jira traceability..."
        description="Building requirement-to-work-item and Jira issue mappings."
      />
    );
  }

  if (!traceability) {
    return (
      <AdsEmptyState
        icon="list"
        heading="No traceability data yet"
        description="Extract PRD requirements and generate a delivery plan to view many-to-many requirement-to-Jira traceability."
        primaryAction={
          onOpenDeliveryPlanTab && (
            <AdsButton appearance="primary" onClick={onOpenDeliveryPlanTab}>
              Open Delivery Plan
            </AdsButton>
          )
        }
      />
    );
  }

  const filteredRequirements = traceability.requirementCoverage.filter((r) =>
    coverageFilter === 'all' ? true : r.coverageState === coverageFilter,
  );

  return (
    <div className="ads-stack-lg">
      <div className="ads-surface ads-stack-md">
        <div className="ads-section-subhead">
          <div>
            <h3 className="ads-section-title">
              Requirement & Jira Traceability
            </h3>
            <p className="ads-section-subhead__desc">
              Traceability shows linkage between source requirements, team
              specifications, delivery work items, and Jira issues (it does not
              imply delivery or testing completion).
            </p>
            <p className="ads-text-subtle">
              Last Jira status refresh:{' '}
              <strong>
                {traceability.lastStatusRefreshAt
                  ? formatTimestamp(traceability.lastStatusRefreshAt) ??
                    traceability.lastStatusRefreshAt
                  : 'Not yet refreshed from Jira'}
              </strong>
            </p>
          </div>
          <AdsButton
            appearance="default"
            spacing="compact"
            iconBefore="refresh"
            isLoading={isRefreshingStatuses}
            disabled={
              isRefreshingStatuses || traceability.summary.createdIssuesCount === 0
            }
            onClick={onRefreshStatuses}
          >
            {isRefreshingStatuses
              ? 'Refreshing Jira Status...'
              : 'Refresh Jira Status'}
          </AdsButton>
        </div>

        <div className="ads-overview-facts">
          <div className="ads-overview-fact">
            <span className="ads-overview-fact__label">Mapped requirements</span>
            <span className="ads-overview-fact__value">
              {traceability.summary.mappedCount} /{' '}
              {traceability.summary.totalRequirements}
            </span>
          </div>
          <div className="ads-overview-fact">
            <span className="ads-overview-fact__label">Partially mapped</span>
            <span className="ads-overview-fact__value">
              {traceability.summary.partiallyMappedCount}
            </span>
          </div>
          <div className="ads-overview-fact">
            <span className="ads-overview-fact__label">
              Not mapped / Needs review
            </span>
            <span className="ads-overview-fact__value">
              {traceability.summary.notMappedCount} /{' '}
              {traceability.summary.needsReviewCount}
            </span>
          </div>
          <div className="ads-overview-fact">
            <span className="ads-overview-fact__label">Created Jira issues</span>
            <span className="ads-overview-fact__value">
              {traceability.summary.createdIssuesCount}
            </span>
          </div>
        </div>
      </div>

      {traceability.isPlanStale && (
        <AdsSectionMessage
          appearance="warning"
          title="Source PRD or team specifications changed"
        >
          <p>
            The current PRD (<code>v{traceability.pageVersion}</code>) or its
            upstream analyses changed since the delivery plan was generated.
            Requirements linked to that plan are marked <strong>Needs review</strong>.
          </p>
        </AdsSectionMessage>
      )}

      {statusRefreshWarnings.length > 0 && (
        <AdsSectionMessage
          appearance="warning"
          title="Jira Status Refresh Notes"
        >
          <ul className="ads-bullet-list">
            {statusRefreshWarnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </AdsSectionMessage>
      )}

      {/* Requirement-to-Jira Coverage Table/Cards */}
      <div className="ads-surface ads-stack-md">
        <div className="ads-section-subhead">
          <h4 className="ads-subsection-title">
            Requirements Coverage ({filteredRequirements.length})
          </h4>
          <label className="ads-filter-control">
            <span>Coverage</span>
            <select
              className="ads-select"
              value={coverageFilter}
              onChange={(e) =>
                setCoverageFilter(
                  e.target.value as 'all' | RequirementJiraCoverageState,
                )
              }
            >
              <option value="all">All states</option>
              <option value="mapped">Mapped</option>
              <option value="partially_mapped">Partially mapped</option>
              <option value="needs_review">Needs review</option>
              <option value="not_mapped">Not mapped</option>
            </select>
          </label>
        </div>

        {filteredRequirements.length === 0 ? (
          <p className="ads-muted-empty">
            No requirements match the selected coverage filter.
          </p>
        ) : (
          <div className="ads-item-list">
            {filteredRequirements.map((entry) => {
              const badge = COVERAGE_BADGE[entry.coverageState];
              return (
                <article key={entry.requirementId} className="ads-item-row">
                  <div className="ads-item-row__header">
                    <div className="ads-item-row__title-group">
                      <AdsButton
                        appearance="link"
                        spacing="compact"
                        onClick={() =>
                          onNavigateToRequirement?.(entry.requirementId)
                        }
                      >
                        {entry.requirementId}
                      </AdsButton>
                      <h4 className="ads-item-row__title">
                        {entry.requirementTitle}
                      </h4>
                    </div>
                    <AdsLozenge appearance={badge.appearance}>
                      {badge.label}
                    </AdsLozenge>
                  </div>
                  <p className="ads-text-subtle">{entry.coverageReason}</p>

                  {entry.linkedWorkItems.length > 0 && (
                    <div className="ads-stack-sm">
                      {entry.linkedWorkItems.map((wi) => (
                        <div
                          key={wi.workItemId}
                          className="ads-inline-meta"
                        >
                          <code>{wi.workItemId}</code>
                          <span>{wi.summary}</span>
                          <AdsLozenge appearance="default">
                            {wi.issueTypeName}
                          </AdsLozenge>
                          <AdsLozenge appearance="inprogress">
                            {wi.responsibleTeam}
                          </AdsLozenge>
                          {wi.jiraIssueKey ? (
                            <>
                              {wi.jiraIssueUrl && onOpenExternalUrl ? (
                                <AdsButton
                                  appearance="link"
                                  spacing="compact"
                                  iconAfter="external-link"
                                  onClick={() =>
                                    onOpenExternalUrl(wi.jiraIssueUrl!)
                                  }
                                >
                                  {wi.jiraIssueKey}
                                </AdsButton>
                              ) : (
                                <code>{wi.jiraIssueKey}</code>
                              )}
                              {wi.jiraStatus && (
                                <AdsLozenge appearance="new">
                                  {wi.jiraStatus}
                                </AdsLozenge>
                              )}
                            </>
                          ) : (
                            <span className="ads-text-subtle">
                              ({wi.reviewStatus}, not created in Jira)
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Created Jira Issues Reverse Traceability */}
      {traceability.jiraIssues.length > 0 && (
        <div className="ads-surface ads-stack-md">
          <h4 className="ads-subsection-title">
            Created Jira Issues & Originating Context (
            {traceability.jiraIssues.length})
          </h4>
          <div className="ads-item-list">
            {traceability.jiraIssues.map((issue) => (
              <article key={`${issue.deliveryPlanId}-${issue.workItemId}`} className="ads-item-row">
                <div className="ads-item-row__header">
                  <div className="ads-item-row__title-group">
                    {issue.jiraIssueUrl && onOpenExternalUrl ? (
                      <AdsButton
                        appearance="link"
                        spacing="compact"
                        iconAfter="external-link"
                        onClick={() => onOpenExternalUrl(issue.jiraIssueUrl)}
                      >
                        {issue.jiraIssueKey}
                      </AdsButton>
                    ) : (
                      <code>{issue.jiraIssueKey}</code>
                    )}
                    <h4 className="ads-item-row__title">{issue.summary}</h4>
                  </div>
                  <div className="ads-item-row__status-group">
                    <AdsLozenge appearance="default">
                      {issue.issueTypeName}
                    </AdsLozenge>
                    <AdsLozenge appearance="inprogress">
                      {issue.responsibleTeam}
                    </AdsLozenge>
                    {issue.jiraStatus && (
                      <AdsLozenge
                        appearance={
                          issue.jiraStatusCategory === 'done'
                            ? 'success'
                            : issue.jiraStatusCategory === 'indeterminate'
                              ? 'inprogress'
                              : 'default'
                        }
                      >
                        {issue.jiraStatus}
                      </AdsLozenge>
                    )}
                  </div>
                </div>

                <div className="ads-item-row__meta-line">
                  <span>
                    Priority: {issue.jiraPriority ?? issue.priority}
                  </span>
                  {issue.jiraAssignee && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>Assignee: {issue.jiraAssignee}</span>
                    </>
                  )}
                  {issue.lastRetrievedAt && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        Status retrieved{' '}
                        {formatTimestamp(issue.lastRetrievedAt) ??
                          issue.lastRetrievedAt}
                      </span>
                    </>
                  )}
                </div>

                <p className="ads-text-subtle">
                  <strong>Originating PRD:</strong> {issue.sourcePrdTitle} ·{' '}
                  <strong>Requirements:</strong>{' '}
                  {issue.sourceRequirementIds.length > 0
                    ? issue.sourceRequirementIds.map((reqId, idx) => (
                        <React.Fragment key={reqId}>
                          {idx > 0 ? ', ' : ''}
                          <AdsButton
                            appearance="link"
                            spacing="compact"
                            onClick={() => onNavigateToRequirement?.(reqId)}
                          >
                            {reqId}
                          </AdsButton>
                        </React.Fragment>
                      ))
                    : 'None'}
                </p>

                {issue.sourceSpecRefs.length > 0 && (
                  <p className="ads-text-subtle">
                    <strong>Team Specs:</strong>{' '}
                    {issue.sourceSpecRefs
                      .map((r) => `${r.lens} (${r.itemIds.join(', ')})`)
                      .join(' · ')}
                  </p>
                )}

                <p className="ads-text-subtle">
                  <strong>Rationale:</strong> {issue.aiRationale}
                </p>
              </article>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
