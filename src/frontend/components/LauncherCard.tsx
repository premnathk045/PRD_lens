import React from 'react';
import type {
  ConfluencePageContext,
  ConfluencePageError,
  PrdWorkflowStatusSummary,
  WorkflowFreshnessStatus,
} from '../types';
import {
  formatSpaceName,
  getEngSpecWorkflowPresentation,
  getExtractionStatusPresentation,
  getIntelligenceStatusPresentation,
  getPublicationStatusPresentation,
} from '../utils/statusPresentation';
import {
  AdsButton,
  AdsIcon,
  AdsLauncherSkeleton,
  AdsLozenge,
  AdsSectionMessage,
  type AdsLozengeAppearance,
} from './ads';

export interface LauncherCardProps {
  isLoading: boolean;
  isRefreshing: boolean;
  isNavigating: boolean;
  summary: PrdWorkflowStatusSummary | null;
  viewContext: ConfluencePageContext | null;
  error: ConfluencePageError | null;
  navigationError: string | null;
  onOpenWorkspace: (pageId?: string | null) => void;
  onRefresh: () => void;
}

function getSourceFreshnessBadge(summary: PrdWorkflowStatusSummary): {
  label: string;
  appearance: AdsLozengeAppearance;
  detail: string;
} {
  if (summary.page.isEmpty) {
    return {
      label: 'Empty Page',
      appearance: 'moved',
      detail: 'Add PRD content in Confluence before extracting requirements.',
    };
  }
  if (summary.freshness.hasStaleArtifacts) {
    return {
      label: 'Updates Needed',
      appearance: 'moved',
      detail: `PRD is at v${summary.page.version.number}; one or more downstream artifacts are out of date.`,
    };
  }
  if (!summary.extraction.exists) {
    return {
      label: 'Ready to Analyse',
      appearance: 'inprogress',
      detail: 'No saved requirements extraction yet for this PRD.',
    };
  }
  return {
    label: 'Synchronized',
    appearance: 'success',
    detail: `All saved artifacts match PRD v${summary.page.version.number}.`,
  };
}

export function formatFreshnessLabel(status: WorkflowFreshnessStatus): string {
  switch (status) {
    case 'up_to_date':
      return 'Up to date';
    case 'stale':
      return 'Stale';
    case 'empty_source':
      return 'Empty page';
    case 'not_started':
      return 'Not started';
  }
}

export const LauncherCard: React.FC<LauncherCardProps> = ({
  isLoading,
  isRefreshing,
  isNavigating,
  summary,
  viewContext,
  error,
  navigationError,
  onOpenWorkspace,
  onRefresh,
}) => {
  const freshnessBadge = summary ? getSourceFreshnessBadge(summary) : null;
  const extractionMeta = summary
    ? getExtractionStatusPresentation(summary.extraction.status)
    : null;
  const intelligenceMeta = summary
    ? getIntelligenceStatusPresentation(summary.intelligence.status)
    : null;
  const engSpecMeta = summary
    ? getEngSpecWorkflowPresentation(summary.engineeringSpec.status)
    : null;
  const designSpecMeta =
    summary?.designSpec
      ? getEngSpecWorkflowPresentation(summary.designSpec.status)
      : null;
  const qaSpecMeta =
    summary?.qaSpec
      ? getEngSpecWorkflowPresentation(summary.qaSpec.status)
      : null;
  const pubMeta = summary
    ? getPublicationStatusPresentation(summary.publication.status)
    : null;

  return (
    <div className="ads-launcher">
      <header className="ads-launcher__header">
        <div className="ads-launcher__brand">
          <span className="ads-app-mark" aria-hidden="true">
            <AdsIcon name="layers" size="medium" />
          </span>
          <div>
            <h1 className="ads-launcher__title">PRD Lenses</h1>
            <p className="ads-launcher__tagline">
              Transform product requirements into actionable team specifications.
            </p>
          </div>
        </div>
        {freshnessBadge && (
          <AdsLozenge appearance={freshnessBadge.appearance}>
            {freshnessBadge.label}
          </AdsLozenge>
        )}
      </header>

      {isLoading && <AdsLauncherSkeleton />}

      {!isLoading && error && (
        <div className="ads-launcher__body">
          <AdsSectionMessage
            appearance="error"
            title="Unable to Load Current PRD"
            actions={
              <>
                <AdsButton
                  appearance="primary"
                  isLoading={isNavigating}
                  onClick={() => onOpenWorkspace(null)}
                >
                  {isNavigating ? 'Opening Workspace...' : 'Open Full Workspace'}
                </AdsButton>
                <AdsButton
                  appearance="default"
                  iconBefore="refresh"
                  isLoading={isRefreshing}
                  onClick={onRefresh}
                >
                  {isRefreshing ? 'Refreshing...' : 'Refresh PRD Status'}
                </AdsButton>
              </>
            }
          >
            <p>{error.message}</p>
            {viewContext?.contentId && (
              <p className="ads-launcher__context-note">
                Context page ID: <code>{viewContext.contentId}</code>
                {viewContext.contentType ? ` (${viewContext.contentType})` : ''}
              </p>
            )}
          </AdsSectionMessage>
        </div>
      )}

      {!isLoading && !error && summary && freshnessBadge && (
        <div className="ads-launcher__body">
          <section
            className="ads-launcher__prd-summary"
            aria-labelledby="launcher-current-prd"
          >
            <span id="launcher-current-prd" className="ads-eyebrow">
              Current PRD
            </span>
            <h2 className="ads-launcher__prd-title">{summary.page.title}</h2>
            <dl className="ads-launcher__meta-grid">
              <div>
                <dt>Space</dt>
                <dd>{formatSpaceName(summary.page.space)}</dd>
              </div>
              <div>
                <dt>Source Version</dt>
                <dd>
                  <code>v{summary.page.version.number}</code>
                </dd>
              </div>
              <div>
                <dt>Freshness</dt>
                <dd>{freshnessBadge.detail}</dd>
              </div>
            </dl>
          </section>

          <section
            className="ads-launcher__pipeline"
            aria-labelledby="launcher-workflow-summary"
          >
            <div className="ads-launcher__pipeline-head">
              <span id="launcher-workflow-summary" className="ads-eyebrow">
                Workflow Summary
              </span>
              <span className="ads-launcher__hint">
                Persisted status · No AI calls run here
              </span>
            </div>

            <div className="ads-pipeline-list">
              <div className="ads-pipeline-row">
                <div className="ads-pipeline-row__info">
                  <div className="ads-pipeline-row__name">
                    Requirements Extraction
                  </div>
                  <div className="ads-pipeline-row__detail">
                    {summary.extraction.exists
                      ? `${summary.extraction.requirementCount} requirement${summary.extraction.requirementCount === 1 ? '' : 's'} (PRD v${summary.extraction.pageVersion})`
                      : 'No requirements extracted yet'}
                  </div>
                </div>
                {extractionMeta && (
                  <AdsLozenge
                    appearance={extractionMeta.appearance}
                    icon={extractionMeta.icon}
                  >
                    {extractionMeta.label}
                  </AdsLozenge>
                )}
              </div>

              <div className="ads-pipeline-row">
                <div className="ads-pipeline-row__info">
                  <div className="ads-pipeline-row__name">
                    Requirements Intelligence
                  </div>
                  <div className="ads-pipeline-row__detail">
                    {summary.intelligence.exists
                      ? `${summary.intelligence.totalFindings} finding${summary.intelligence.totalFindings === 1 ? '' : 's'} (${summary.intelligence.openFindings} open)`
                      : 'No intelligence findings yet'}
                  </div>
                </div>
                {intelligenceMeta && (
                  <AdsLozenge
                    appearance={intelligenceMeta.appearance}
                    icon={intelligenceMeta.icon}
                  >
                    {intelligenceMeta.label}
                  </AdsLozenge>
                )}
              </div>

              <div className="ads-pipeline-row">
                <div className="ads-pipeline-row__info">
                  <div className="ads-pipeline-row__name">
                    Engineering Specification
                  </div>
                  <div className="ads-pipeline-row__detail">
                    {summary.engineeringSpec.exists
                      ? `${summary.engineeringSpec.specificationId ?? 'Spec'} (PRD v${summary.engineeringSpec.pageVersion})`
                      : 'Not generated yet'}
                  </div>
                </div>
                {engSpecMeta && (
                  <AdsLozenge
                    appearance={engSpecMeta.appearance}
                    icon={engSpecMeta.icon}
                  >
                    {engSpecMeta.label}
                  </AdsLozenge>
                )}
              </div>

              {summary.designSpec && (
                <div className="ads-pipeline-row">
                  <div className="ads-pipeline-row__info">
                    <div className="ads-pipeline-row__name">
                      Design Specification
                    </div>
                    <div className="ads-pipeline-row__detail">
                      {summary.designSpec.exists
                        ? `${summary.designSpec.specificationId ?? 'Design Spec'} (PRD v${summary.designSpec.pageVersion})`
                        : 'Not generated yet'}
                    </div>
                  </div>
                  {designSpecMeta && (
                    <AdsLozenge
                      appearance={designSpecMeta.appearance}
                      icon={designSpecMeta.icon}
                    >
                      {designSpecMeta.label}
                    </AdsLozenge>
                  )}
                </div>
              )}

              {summary.qaSpec && (
                <div className="ads-pipeline-row">
                  <div className="ads-pipeline-row__info">
                    <div className="ads-pipeline-row__name">
                      QA Specification
                    </div>
                    <div className="ads-pipeline-row__detail">
                      {summary.qaSpec.exists
                        ? `${summary.qaSpec.specificationId ?? 'QA Spec'} (PRD v${summary.qaSpec.pageVersion})`
                        : 'Not generated yet'}
                    </div>
                  </div>
                  {qaSpecMeta && (
                    <AdsLozenge
                      appearance={qaSpecMeta.appearance}
                      icon={qaSpecMeta.icon}
                    >
                      {qaSpecMeta.label}
                    </AdsLozenge>
                  )}
                </div>
              )}

              <div className="ads-pipeline-row">
                <div className="ads-pipeline-row__info">
                  <div className="ads-pipeline-row__name">
                    Confluence Publication
                  </div>
                  <div className="ads-pipeline-row__detail">
                    {summary.publication.publishedPageId
                      ? `Published page v${summary.publication.publishedPageVersion ?? 1}`
                      : summary.publication.eligible
                        ? 'Approved and ready to publish'
                        : 'Not published to Confluence'}
                  </div>
                </div>
                {pubMeta && (
                  <AdsLozenge
                    appearance={pubMeta.appearance}
                    icon={pubMeta.icon}
                  >
                    {pubMeta.label}
                  </AdsLozenge>
                )}
              </div>

              {summary.jira && (
                <div className="ads-pipeline-row">
                  <div className="ads-pipeline-row__info">
                    <div className="ads-pipeline-row__name">Jira Delivery</div>
                    <div className="ads-pipeline-row__detail">
                      {summary.jira.connected
                        ? `${summary.jira.projectKey ?? 'Project'} · ${summary.jira.createdIssueCount} issue${summary.jira.createdIssueCount === 1 ? '' : 's'} created${summary.jira.totalWorkItems > 0 ? ` (${summary.jira.approvedWorkItems}/${summary.jira.totalWorkItems} approved)` : ''}`
                        : 'Not connected to Jira project'}
                    </div>
                  </div>
                  <AdsLozenge
                    appearance={
                      summary.jira.hasSourceChanges
                        ? 'moved'
                        : summary.jira.createdIssueCount > 0
                          ? 'success'
                          : summary.jira.connected
                            ? 'inprogress'
                            : 'default'
                    }
                  >
                    {summary.jira.hasSourceChanges
                      ? 'Changes Detected'
                      : summary.jira.createdIssueCount > 0
                        ? `${summary.jira.createdIssueCount} Created`
                        : summary.jira.connected
                          ? summary.jira.projectKey ?? 'Connected'
                          : 'Not Connected'}
                  </AdsLozenge>
                </div>
              )}
            </div>
          </section>

          {navigationError && (
            <AdsSectionMessage appearance="error" title="Navigation Failed">
              {navigationError}
            </AdsSectionMessage>
          )}

          <footer className="ads-launcher__footer">
            <AdsButton
              appearance="default"
              iconBefore="refresh"
              disabled={isRefreshing || isNavigating}
              isLoading={isRefreshing}
              onClick={onRefresh}
            >
              {isRefreshing ? 'Refreshing Status...' : 'Refresh PRD Status'}
            </AdsButton>
            <AdsButton
              appearance="primary"
              iconAfter="arrow-right"
              disabled={isNavigating || isRefreshing}
              isLoading={isNavigating}
              onClick={() => onOpenWorkspace(summary.page.id)}
              className="ads-launcher__primary-btn"
            >
              {isNavigating ? 'Opening Full Workspace...' : 'Open Full Workspace'}
            </AdsButton>
          </footer>
        </div>
      )}
    </div>
  );
};
