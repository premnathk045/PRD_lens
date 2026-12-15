import React, { useEffect, useId, useMemo, useState } from 'react';
import type { CurrentPageStatus } from '../hooks/useCurrentPage';
import type {
  ConfluencePageData,
  EvidenceClassification,
  ExtractedRequirement,
  ExtractionError,
  ExtractionErrorCode,
  JiraTraceabilitySnapshot,
  RequirementCategory,
  RequirementConfidence,
  RequirementJiraCoverageEntry,
  RequirementPriority,
  StoredPrdAnalysis,
} from '../types';
import { COVERAGE_BADGE } from './JiraTraceabilityPanel';
import { formatTimestamp, formatTokenUsage } from '../utils/statusPresentation';
import {
  AdsButton,
  AdsDisclosure,
  AdsEmptyState,
  AdsHelpHint,
  AdsIcon,
  AdsLozenge,
  AdsMetadataStrip,
  AdsPageHeader,
  AdsSectionMessage,
  AdsSectionSkeleton,
  type AdsLozengeAppearance,
} from './ads';

interface RequirementsExtractionSectionProps {
  pageStatus: CurrentPageStatus;
  page: ConfluencePageData | null;
  analysis: StoredPrdAnalysis | null;
  isLoadingSaved: boolean;
  isAnalysing: boolean;
  isRefreshingPage: boolean;
  reusedCached: boolean;
  error: ExtractionError | null;
  focusedRequirementId?: string | null;
  onClearFocusedRequirement?: () => void;
  onAnalyse: (options?: { forceReanalyse?: boolean }) => void;
  onRefreshSource: () => void;
  onDismissError: () => void;
  onOpenHelpCentre?: () => void;
  jiraTraceability?: JiraTraceabilitySnapshot | null;
  onOpenJiraSection?: () => void;
  onOpenJiraIssueUrl?: (url: string) => void;
}

const ERROR_TITLES: Record<ExtractionErrorCode, string> = {
  MISSING_PAGE_CONTEXT: 'Page Context Unavailable',
  UNSUPPORTED_CONTENT_TYPE: 'Unsupported Content Type',
  CONFLUENCE_FETCH_FAILED: 'Unable to Refresh Source PRD',
  EMPTY_PRD: 'Empty PRD Content',
  MISSING_API_KEY: 'Gemini API Key Not Configured',
  INVALID_API_KEY: 'Invalid Gemini API Key',
  INVALID_MODEL: 'Invalid Gemini Model Configuration',
  RATE_LIMIT_EXCEEDED: 'Gemini Rate Limit Exceeded',
  AI_TIMEOUT: 'Analysis Timed Out',
  AI_UNAVAILABLE: 'AI Service Unavailable',
  MALFORMED_AI_RESPONSE: 'Malformed AI Output',
  SCHEMA_VALIDATION_FAILED: 'Schema Validation Failed',
  EMPTY_AI_RESPONSE: 'Empty AI Response',
  OVERSIZED_PRD: 'PRD Exceeds Processing Limit',
  STORAGE_ERROR: 'Forge Storage Error',
  VERSION_CONFLICT: 'Source PRD Version Changed',
  UNKNOWN_ERROR: 'Analysis Failed',
};

const CATEGORY_LABELS: Record<RequirementCategory, string> = {
  functional: 'Functional',
  non_functional: 'Non-functional',
  business_rule: 'Business Rule',
  technical_constraint: 'Technical Constraint',
  data_requirement: 'Data Requirement',
  integration: 'Integration',
};

const PRIORITY_LABELS: Record<RequirementPriority, string> = {
  critical: 'Critical',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
  unspecified: 'Unspecified',
};

const CONFIDENCE_LABELS: Record<RequirementConfidence, string> = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};

const EVIDENCE_LABELS: Record<EvidenceClassification, string> = {
  explicit: 'Explicit',
  inferred: 'Inferred',
};

const RequirementRowCard: React.FC<{
  requirement: ExtractedRequirement;
  isExpanded: boolean;
  isHighlighted?: boolean;
  jiraCoverage?: RequirementJiraCoverageEntry;
  onToggleExpand: () => void;
  onClearHighlight?: () => void;
  onOpenJiraSection?: () => void;
  onOpenJiraIssueUrl?: (url: string) => void;
}> = ({
  requirement,
  isExpanded,
  isHighlighted = false,
  jiraCoverage,
  onToggleExpand,
  onClearHighlight,
  onOpenJiraSection,
  onOpenJiraIssueUrl,
}) => {
    const isInferred = requirement.evidenceClassification === 'inferred';
    const isHighPriority =
      requirement.priority === 'critical' || requirement.priority === 'high';

    return (
      <article
        id={`req-${requirement.id}`}
        className={`ads-item-row ${isInferred ? 'ads-item-row--inferred' : ''} ${isHighlighted ? 'ads-item-row--highlighted' : ''
          }`}
      >
        <div className="ads-item-row__header">
          <div className="ads-item-row__title-group">
            <code className="ads-id-tag">{requirement.id}</code>
            <h4 className="ads-item-row__title">{requirement.title}</h4>
            {isHighlighted && (
              <AdsLozenge appearance="inprogress">Linked from finding</AdsLozenge>
            )}
          </div>

          <div className="ads-item-row__status-group">
            {isHighlighted && onClearHighlight && (
              <AdsButton
                appearance="link"
                spacing="compact"
                onClick={onClearHighlight}
              >
                Clear highlight
              </AdsButton>
            )}
            <AdsLozenge appearance="default">
              {CATEGORY_LABELS[requirement.type]}
            </AdsLozenge>
            <AdsLozenge
              appearance={isInferred ? 'moved' : 'success'}
              icon={isInferred ? 'warning' : 'check-circle'}
            >
              {EVIDENCE_LABELS[requirement.evidenceClassification]}
            </AdsLozenge>
            {jiraCoverage && (
              <AdsLozenge appearance={COVERAGE_BADGE[jiraCoverage.coverageState].appearance}>
                {`Jira: ${COVERAGE_BADGE[jiraCoverage.coverageState].label}`}
              </AdsLozenge>
            )}
          </div>
        </div>

        <div className="ads-item-row__meta-line">
          <span className={isHighPriority ? 'ads-text-emphasis-danger' : ''}>
            Priority: {PRIORITY_LABELS[requirement.priority]}
          </span>
          <span aria-hidden="true">·</span>
          <span>Confidence: {CONFIDENCE_LABELS[requirement.confidence]}</span>
          {requirement.sourceEvidence.section && (
            <>
              <span aria-hidden="true">·</span>
              <span>
                Section: <code>{requirement.sourceEvidence.section}</code>
              </span>
            </>
          )}
        </div>

        <p className="ads-item-row__description">{requirement.description}</p>

        {jiraCoverage && jiraCoverage.linkedWorkItems.length > 0 && (
          <div className="ads-jira-req-coverage">
            <span className="ads-text-subtle">
              <strong>Jira Delivery:</strong>
            </span>
            {jiraCoverage.linkedWorkItems.map((wi) => (
              <span key={wi.workItemId} className="ads-inline-meta">
                {wi.jiraIssueKey && wi.jiraIssueUrl && onOpenJiraIssueUrl ? (
                  <AdsButton
                    appearance="link"
                    spacing="compact"
                    iconAfter="external-link"
                    onClick={() => onOpenJiraIssueUrl(wi.jiraIssueUrl!)}
                  >
                    {wi.jiraIssueKey}
                  </AdsButton>
                ) : (
                  <code>{wi.jiraIssueKey ?? wi.workItemId}</code>
                )}
                <span>{wi.summary}</span>
                <AdsLozenge appearance="default">{wi.issueTypeName}</AdsLozenge>
                <AdsLozenge appearance="inprogress">
                  {wi.responsibleTeam}
                </AdsLozenge>
                {wi.jiraStatus && (
                  <AdsLozenge appearance="new">{wi.jiraStatus}</AdsLozenge>
                )}
              </span>
            ))}
            {onOpenJiraSection && (
              <AdsButton
                appearance="link"
                spacing="compact"
                onClick={onOpenJiraSection}
              >
                Inspect in Jira tab
              </AdsButton>
            )}
          </div>
        )}

        <div className="ads-item-row__footer-toggle">
          <AdsButton
            appearance="link"
            spacing="compact"
            iconBefore={isExpanded ? 'chevron-down' : 'chevron-right'}
            aria-expanded={isExpanded}
            onClick={onToggleExpand}
          >
            {isExpanded ? 'Hide source evidence' : 'Inspect source evidence'}
          </AdsButton>
        </div>

        {isExpanded && (
          <div className="ads-evidence-box">
            <div className="ads-evidence-box__meta">
              <span className="ads-evidence-box__label">Source evidence</span>
              {requirement.sourceEvidence.section && (
                <span className="ads-evidence-box__section">
                  Section: <code>{requirement.sourceEvidence.section}</code>
                </span>
              )}
            </div>
            <blockquote className="ads-evidence-box__quote">
              “{requirement.sourceEvidence.quote}”
            </blockquote>
          </div>
        )}
      </article>
    );
  };

const StringListBlock: React.FC<{
  items: string[];
  emptyMessage: string;
}> = ({ items, emptyMessage }) => {
  if (items.length === 0) {
    return <p className="ads-muted-empty">{emptyMessage}</p>;
  }
  return (
    <ul className="ads-bullet-list">
      {items.map((item, index) => (
        <li key={`${index}-${item.slice(0, 24)}`}>{item}</li>
      ))}
    </ul>
  );
};

const RequirementListBlock: React.FC<{
  items: ExtractedRequirement[];
  emptyMessage: string;
  expandedIds: Record<string, boolean>;
  focusedRequirementId?: string | null;
  coverageByReqId?: Map<string, RequirementJiraCoverageEntry>;
  onToggleExpand: (id: string) => void;
  onClearFocusedRequirement?: () => void;
  onOpenJiraSection?: () => void;
  onOpenJiraIssueUrl?: (url: string) => void;
}> = ({
  items,
  emptyMessage,
  expandedIds,
  focusedRequirementId,
  coverageByReqId,
  onToggleExpand,
  onClearFocusedRequirement,
  onOpenJiraSection,
  onOpenJiraIssueUrl,
}) => {
    if (items.length === 0) {
      return <p className="ads-muted-empty">{emptyMessage}</p>;
    }
    return (
      <div className="ads-item-list">
        {items.map((req) => (
          <RequirementRowCard
            key={req.id}
            requirement={req}
            isExpanded={Boolean(expandedIds[req.id]) || focusedRequirementId === req.id}
            isHighlighted={focusedRequirementId === req.id}
            jiraCoverage={coverageByReqId?.get(req.id)}
            onToggleExpand={() => onToggleExpand(req.id)}
            onClearHighlight={onClearFocusedRequirement}
            onOpenJiraSection={onOpenJiraSection}
            onOpenJiraIssueUrl={onOpenJiraIssueUrl}
          />
        ))}
      </div>
    );
  };

export const RequirementsExtractionSection: React.FC<
  RequirementsExtractionSectionProps
> = ({
  pageStatus,
  page,
  analysis,
  isLoadingSaved,
  isAnalysing,
  isRefreshingPage,
  reusedCached,
  error,
  focusedRequirementId = null,
  onClearFocusedRequirement,
  onAnalyse,
  onRefreshSource,
  onDismissError,
  onOpenHelpCentre,
  jiraTraceability = null,
  onOpenJiraSection,
  onOpenJiraIssueUrl,
}) => {
    const coverageByReqId = useMemo(() => {
      if (!jiraTraceability) return undefined;
      return new Map(
        jiraTraceability.requirementCoverage.map((e) => [e.requirementId, e]),
      );
    }, [jiraTraceability]);
    const [showRawJson, setShowRawJson] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [categoryFilter, setCategoryFilter] = useState<'all' | RequirementCategory>(
      'all',
    );
    const [priorityFilter, setPriorityFilter] = useState<'all' | RequirementPriority>(
      'all',
    );
    const [evidenceFilter, setEvidenceFilter] = useState<
      'all' | EvidenceClassification
    >('all');
    const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

    const searchInputId = useId();
    const categorySelectId = useId();
    const prioritySelectId = useId();
    const evidenceSelectId = useId();

    useEffect(() => {
      if (!focusedRequirementId) {
        return;
      }
      setSearchQuery('');
      setCategoryFilter('all');
      setPriorityFilter('all');
      setEvidenceFilter('all');
      setExpandedIds((prev) => ({ ...prev, [focusedRequirementId]: true }));
      const timer = setTimeout(() => {
        const targetEl = document.getElementById(`req-${focusedRequirementId}`);
        if (targetEl) {
          targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 60);
      return () => clearTimeout(timer);
    }, [focusedRequirementId]);

    const allRequirements = analysis?.extraction.requirements ?? [];

    const filteredRequirements = useMemo(() => {
      const needle = searchQuery.trim().toLowerCase();
      return allRequirements.filter((req) => {
        if (categoryFilter !== 'all' && req.type !== categoryFilter) {
          return false;
        }
        if (priorityFilter !== 'all' && req.priority !== priorityFilter) {
          return false;
        }
        if (
          evidenceFilter !== 'all' &&
          req.evidenceClassification !== evidenceFilter
        ) {
          return false;
        }
        if (needle) {
          const hay = `${req.id} ${req.title} ${req.description} ${req.sourceEvidence.quote} ${req.sourceEvidence.section ?? ''}`.toLowerCase();
          if (!hay.includes(needle)) {
            return false;
          }
        }
        return true;
      });
    }, [
      allRequirements,
      categoryFilter,
      evidenceFilter,
      priorityFilter,
      searchQuery,
    ]);

    const hasActiveFilters =
      Boolean(searchQuery.trim()) ||
      categoryFilter !== 'all' ||
      priorityFilter !== 'all' ||
      evidenceFilter !== 'all';

    const resetFilters = () => {
      setSearchQuery('');
      setCategoryFilter('all');
      setPriorityFilter('all');
      setEvidenceFilter('all');
    };

    const groupedRequirements = useMemo(() => {
      const groups: Record<RequirementCategory, ExtractedRequirement[]> = {
        functional: [],
        non_functional: [],
        business_rule: [],
        technical_constraint: [],
        data_requirement: [],
        integration: [],
      };
      for (const req of filteredRequirements) {
        groups[req.type].push(req);
      }
      return groups;
    }, [filteredRequirements]);

    const explicitCount = useMemo(
      () =>
        allRequirements.filter((r) => r.evidenceClassification === 'explicit')
          .length,
      [allRequirements],
    );
    const inferredCount = allRequirements.length - explicitCount;

    const isStale = Boolean(
      page && analysis && page.version.number !== analysis.pageVersion,
    );
    const canAnalyse =
      !isAnalysing &&
      !isRefreshingPage &&
      pageStatus === 'success' &&
      Boolean(page && !page.body.isEmpty);

    const analyzedAtLabel = formatTimestamp(analysis?.analyzedAt);
    const tokenSummary = formatTokenUsage(analysis?.usage);
    const totalRequirements = allRequirements.length;

    let statusLabel = 'Not started';
    let statusAppearance: AdsLozengeAppearance = 'default';
    if (isAnalysing) {
      statusLabel = 'In progress';
      statusAppearance = 'inprogress';
    } else if (isLoadingSaved) {
      statusLabel = 'Loading';
      statusAppearance = 'inprogress';
    } else if (analysis && isStale) {
      statusLabel = `Stale · v${analysis.pageVersion}`;
      statusAppearance = 'moved';
    } else if (analysis) {
      statusLabel = `${totalRequirements} Requirements · v${analysis.pageVersion}`;
      statusAppearance = 'success';
    }

    const toggleExpand = (id: string) => {
      setExpandedIds((prev) => ({
        ...prev,
        [id]: !prev[id],
      }));
    };

    const setAllEvidenceExpanded = (expanded: boolean) => {
      const next: Record<string, boolean> = {};
      for (const req of filteredRequirements) {
        next[req.id] = expanded;
      }
      setExpandedIds(next);
    };

    return (
      <section
        className="ads-workspace-section"
        aria-labelledby="section-requirements-extraction"
        aria-busy={isAnalysing || isLoadingSaved}
      >
        <AdsPageHeader
          title="Requirements Extraction"
          titleId="section-requirements-extraction"
          lozenges={
            <>
              <AdsLozenge appearance={statusAppearance}>{statusLabel}</AdsLozenge>
              {analysis?.isMock && (
                <AdsLozenge appearance="moved">Mock AI Output</AdsLozenge>
              )}
            </>
          }
          subtitle={
            <span className="ads-inline-meta">
              <span>
                Structured functional, non-functional, business rule, constraint,
                data, and integration requirements grounded in PRD evidence.
              </span>
              <AdsHelpHint
                topic="confidence"
                label="Confidence"
                onOpenHelpCentre={onOpenHelpCentre}
              />
            </span>
          }
          actions={
            <>
              <AdsButton
                appearance="default"
                spacing="compact"
                iconBefore="refresh"
                onClick={onRefreshSource}
                isLoading={isRefreshingPage}
                disabled={isAnalysing || isRefreshingPage || pageStatus === 'loading'}
              >
                {isRefreshingPage ? 'Refreshing PRD...' : 'Refresh source PRD'}
              </AdsButton>

              {analysis ? (
                <>
                  <AdsButton
                    appearance="default"
                    spacing="compact"
                    iconBefore="code"
                    onClick={() => setShowRawJson((prev) => !prev)}
                    disabled={isAnalysing}
                  >
                    {showRawJson ? 'Hide raw JSON' : 'View raw JSON'}
                  </AdsButton>

                  <AdsButton
                    appearance="primary"
                    spacing="compact"
                    iconBefore="sparkle"
                    isLoading={isAnalysing}
                    onClick={() => onAnalyse({ forceReanalyse: true })}
                    disabled={!canAnalyse}
                  >
                    {isAnalysing
                      ? 'Extracting...'
                      : isStale && page
                        ? `Re-extract PRD (v${page.version.number})`
                        : 'Re-extract requirements'}
                  </AdsButton>
                </>
              ) : (
                <AdsButton
                  appearance="primary"
                  spacing="compact"
                  iconBefore="sparkle"
                  isLoading={isAnalysing}
                  onClick={() => onAnalyse({ forceReanalyse: false })}
                  disabled={!canAnalyse}
                >
                  {isAnalysing ? 'Extracting...' : 'Extract requirements'}
                </AdsButton>
              )}
            </>
          }
        />

        {isAnalysing && (
          <>
            <AdsSectionMessage
              appearance="information"
              title="Extracting structured requirements from your PRD..."
            >
              Analysing the Confluence PRD in the background, validating the
              output schema, and capturing verbatim source quotes.
            </AdsSectionMessage>
            <AdsSectionSkeleton label="Extracting structured requirements" rows={3} />
          </>
        )}

        {error && (
          <AdsSectionMessage
            appearance="error"
            title={ERROR_TITLES[error.code]}
            onDismiss={onDismissError}
          >
            <p>{error.message}</p>
            {typeof error.httpStatus === 'number' && (
              <p>
                <AdsLozenge appearance="removed">HTTP {error.httpStatus}</AdsLozenge>
              </p>
            )}
          </AdsSectionMessage>
        )}

        {!isAnalysing && isLoadingSaved && !analysis && (
          <AdsSectionSkeleton
            label="Checking saved requirements..."
            description="Looking up previously extracted requirements in Forge storage."
            rows={3}
          />
        )}

        {!isAnalysing && !isLoadingSaved && !analysis && (
          <AdsEmptyState
            illustration="analyze-prd"
            heading={
              pageStatus === 'empty'
                ? 'Source PRD has no content yet'
                : 'No requirements extracted yet'
            }
            description={
              pageStatus === 'empty'
                ? 'Add PRD sections to Confluence and click Refresh source PRD before running requirements extraction.'
                : 'Run Requirements Extraction to organize product scope, personas, acceptance criteria, and categorized requirements with verbatim Confluence source quotes.'
            }
            meta={
              page && (
                <div className="ads-inline-meta">
                  <span>
                    <strong>Target PRD:</strong> {page.title}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    <strong>Source version:</strong>{' '}
                    <code>v{page.version.number}</code>
                  </span>
                </div>
              )
            }
            primaryAction={
              pageStatus !== 'empty' ? (
                <AdsButton
                  appearance="primary"
                  iconBefore="sparkle"
                  onClick={() => onAnalyse({ forceReanalyse: false })}
                  disabled={!canAnalyse}
                >
                  Extract requirements
                </AdsButton>
              ) : (
                <AdsButton
                  appearance="default"
                  iconBefore="refresh"
                  onClick={onRefreshSource}
                  isLoading={isRefreshingPage}
                >
                  Refresh source PRD
                </AdsButton>
              )
            }
          />
        )}

        {analysis && (
          <div className="ads-stack-lg">
            {isStale && page && (
              <AdsSectionMessage
                appearance="warning"
                title="Source PRD has updated since extraction"
                actions={
                  <AdsButton
                    appearance="primary"
                    spacing="compact"
                    onClick={() => onAnalyse({ forceReanalyse: true })}
                    disabled={!canAnalyse}
                  >
                    Re-extract PRD (v{page.version.number})
                  </AdsButton>
                }
              >
                This saved extraction was generated from Confluence page{' '}
                <strong>v{analysis.pageVersion}</strong>, whereas the live PRD is{' '}
                <strong>v{page.version.number}</strong>. Your previous results
                remain preserved until re-extracted.
              </AdsSectionMessage>
            )}

            {/* Compact summary counts */}
            <div className="ads-overview-facts" aria-label="Extraction summary">
              <div className="ads-overview-fact">
                <span className="ads-overview-fact__label">
                  Total requirements
                </span>
                <span className="ads-overview-fact__value">
                  {totalRequirements}
                </span>
              </div>
              <div className="ads-overview-fact">
                <span className="ads-overview-fact__label">
                  Explicitly stated
                </span>
                <span className="ads-overview-fact__value">{explicitCount}</span>
              </div>
              <div className="ads-overview-fact">
                <span className="ads-overview-fact__label">
                  Inferred from PRD
                </span>
                <span className="ads-overview-fact__value">{inferredCount}</span>
              </div>
              <div className="ads-overview-fact">
                <span className="ads-overview-fact__label">
                  Acceptance criteria
                </span>
                <span className="ads-overview-fact__value">
                  {analysis.extraction.acceptanceCriteria.length}
                </span>
              </div>
            </div>

            <AdsMetadataStrip
              collapsible={true}
              summaryLabel="Extraction metadata"
              defaultExpanded={false}
              items={[
                { label: 'Provider', value: analysis.provider, isCode: true },
                { label: 'Model', value: analysis.model, isCode: true },
                {
                  label: 'Source Version',
                  value: `v${analysis.pageVersion}`,
                  isCode: true,
                },
                {
                  label: 'Schema',
                  value: `v${analysis.schemaVersion}`,
                  isCode: true,
                },
                ...(analyzedAtLabel
                  ? [{ label: 'Extracted', value: analyzedAtLabel }]
                  : []),
                ...(reusedCached
                  ? [{ label: 'Source', value: 'Saved Forge storage' }]
                  : []),
                ...(tokenSummary ? [{ label: 'Tokens', value: tokenSummary }] : []),
              ]}
            />

            {showRawJson && (
              <div className="ads-raw-panel">
                <div className="ads-raw-panel__head">
                  <strong>Raw Validated Extraction JSON</strong>
                  <span className="ads-text-subtle">
                    Schema v{analysis.extraction.schemaVersion}
                  </span>
                </div>
                <pre className="ads-code-block">
                  <code>{JSON.stringify(analysis.extraction, null, 2)}</code>
                </pre>
              </div>
            )}

            {/* Explorer Search & Filter Toolbar */}
            {allRequirements.length > 0 && (
              <div
                className="ads-filter-bar"
                aria-label="Search and filter extracted requirements"
              >
                <div className="ads-field ads-filter-bar__search">
                  <label htmlFor={searchInputId} className="ads-field__label">
                    Search requirements
                  </label>
                  <div className="ads-input-with-icon">
                    <span
                      className="ads-input-with-icon__icon"
                      aria-hidden="true"
                    >
                      <AdsIcon name="search" size="small" />
                    </span>
                    <input
                      id={searchInputId}
                      type="text"
                      className="ads-input ads-input--with-icon"
                      placeholder="Filter by ID, title, or quote..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                    />
                  </div>
                </div>

                <div className="ads-field ads-filter-bar__field">
                  <label htmlFor={categorySelectId} className="ads-field__label">
                    Category
                  </label>
                  <select
                    id={categorySelectId}
                    className="ads-select"
                    value={categoryFilter}
                    onChange={(e) =>
                      setCategoryFilter(
                        e.target.value as 'all' | RequirementCategory,
                      )
                    }
                  >
                    <option value="all">All categories</option>
                    <option value="functional">Functional</option>
                    <option value="non_functional">Non-functional</option>
                    <option value="business_rule">Business Rule</option>
                    <option value="technical_constraint">
                      Technical Constraint
                    </option>
                    <option value="data_requirement">Data Requirement</option>
                    <option value="integration">Integration</option>
                  </select>
                </div>

                <div className="ads-field ads-filter-bar__field">
                  <label htmlFor={prioritySelectId} className="ads-field__label">
                    Priority
                  </label>
                  <select
                    id={prioritySelectId}
                    className="ads-select"
                    value={priorityFilter}
                    onChange={(e) =>
                      setPriorityFilter(
                        e.target.value as 'all' | RequirementPriority,
                      )
                    }
                  >
                    <option value="all">All priorities</option>
                    <option value="critical">Critical</option>
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                    <option value="unspecified">Unspecified</option>
                  </select>
                </div>

                <div className="ads-field ads-filter-bar__field">
                  <label htmlFor={evidenceSelectId} className="ads-field__label">
                    Evidence basis
                  </label>
                  <select
                    id={evidenceSelectId}
                    className="ads-select"
                    value={evidenceFilter}
                    onChange={(e) =>
                      setEvidenceFilter(
                        e.target.value as 'all' | EvidenceClassification,
                      )
                    }
                  >
                    <option value="all">All bases</option>
                    <option value="explicit">Explicit</option>
                    <option value="inferred">Inferred</option>
                  </select>
                </div>

                <div className="ads-filter-bar__summary">
                  <span>
                    Showing <strong>{filteredRequirements.length}</strong> of{' '}
                    <strong>{allRequirements.length}</strong>
                  </span>
                  <AdsButton
                    appearance="subtle"
                    spacing="compact"
                    onClick={() => setAllEvidenceExpanded(true)}
                  >
                    Expand evidence
                  </AdsButton>
                  <AdsButton
                    appearance="subtle"
                    spacing="compact"
                    onClick={() => setAllEvidenceExpanded(false)}
                  >
                    Collapse evidence
                  </AdsButton>
                  {hasActiveFilters && (
                    <AdsButton
                      appearance="subtle"
                      spacing="compact"
                      onClick={resetFilters}
                    >
                      Reset filters
                    </AdsButton>
                  )}
                </div>
              </div>
            )}

            {hasActiveFilters && filteredRequirements.length === 0 ? (
              <AdsEmptyState
                icon="filter"
                heading="No requirements match the current filters"
                description={`Adjust or clear your filters to view all ${allRequirements.length} extracted requirements.`}
                primaryAction={
                  <AdsButton appearance="default" onClick={resetFilters}>
                    Reset filters
                  </AdsButton>
                }
              />
            ) : (
              <div className="ads-disclosure-stack">
                {!hasActiveFilters && (
                  <>
                    <AdsDisclosure title="Executive Summary" defaultOpen={true}>
                      <p className="ads-prose">
                        {analysis.extraction.executiveSummary ||
                          'No executive summary found in the source PRD.'}
                      </p>
                    </AdsDisclosure>

                    <AdsDisclosure title="Problem Statement" defaultOpen={true}>
                      <p className="ads-prose">
                        {analysis.extraction.problemStatement ||
                          'No explicit problem statement found in the source PRD.'}
                      </p>
                    </AdsDisclosure>

                    <AdsDisclosure
                      title="Product Objectives"
                      badge={analysis.extraction.objectives.length}
                      defaultOpen={analysis.extraction.objectives.length > 0}
                    >
                      <StringListBlock
                        items={analysis.extraction.objectives}
                        emptyMessage="No explicit product objectives identified in the source PRD."
                      />
                    </AdsDisclosure>

                    <AdsDisclosure
                      title="User Personas"
                      badge={analysis.extraction.personas.length}
                      defaultOpen={analysis.extraction.personas.length > 0}
                    >
                      <StringListBlock
                        items={analysis.extraction.personas}
                        emptyMessage="No user personas identified in the source PRD."
                      />
                    </AdsDisclosure>
                  </>
                )}

                {(categoryFilter === 'all' || categoryFilter === 'functional') && (
                  <AdsDisclosure
                    title="Functional Requirements"
                    badge={groupedRequirements.functional.length}
                    defaultOpen={true}
                    forceOpen={
                      hasActiveFilters ||
                      groupedRequirements.functional.some(
                        (r) => r.id === focusedRequirementId,
                      )
                    }
                  >
                      <RequirementListBlock
                        items={groupedRequirements.functional}
                        emptyMessage="No functional requirements extracted."
                        expandedIds={expandedIds}
                        focusedRequirementId={focusedRequirementId}
                        coverageByReqId={coverageByReqId}
                        onToggleExpand={toggleExpand}
                        onClearFocusedRequirement={onClearFocusedRequirement}
                        onOpenJiraSection={onOpenJiraSection}
                        onOpenJiraIssueUrl={onOpenJiraIssueUrl}
                      />
                  </AdsDisclosure>
                )}

                {(categoryFilter === 'all' ||
                  categoryFilter === 'non_functional') && (
                    <AdsDisclosure
                      title="Non-functional Requirements"
                      badge={groupedRequirements.non_functional.length}
                      defaultOpen={groupedRequirements.non_functional.length > 0}
                      forceOpen={
                        (hasActiveFilters &&
                          groupedRequirements.non_functional.length > 0) ||
                        groupedRequirements.non_functional.some(
                          (r) => r.id === focusedRequirementId,
                        )
                      }
                    >
                      <RequirementListBlock
                        items={groupedRequirements.non_functional}
                        emptyMessage="No non-functional requirements extracted."
                        expandedIds={expandedIds}
                        focusedRequirementId={focusedRequirementId}
                        coverageByReqId={coverageByReqId}
                        onToggleExpand={toggleExpand}
                        onClearFocusedRequirement={onClearFocusedRequirement}
                        onOpenJiraSection={onOpenJiraSection}
                        onOpenJiraIssueUrl={onOpenJiraIssueUrl}
                      />
                    </AdsDisclosure>
                  )}

                {(categoryFilter === 'all' ||
                  categoryFilter === 'business_rule') && (
                    <AdsDisclosure
                      title="Business Rules"
                      badge={groupedRequirements.business_rule.length}
                      defaultOpen={groupedRequirements.business_rule.length > 0}
                      forceOpen={
                        (hasActiveFilters &&
                          groupedRequirements.business_rule.length > 0) ||
                        groupedRequirements.business_rule.some(
                          (r) => r.id === focusedRequirementId,
                        )
                      }
                    >
                      <RequirementListBlock
                        items={groupedRequirements.business_rule}
                        emptyMessage="No business rules extracted."
                        expandedIds={expandedIds}
                        focusedRequirementId={focusedRequirementId}
                        coverageByReqId={coverageByReqId}
                        onToggleExpand={toggleExpand}
                        onClearFocusedRequirement={onClearFocusedRequirement}
                        onOpenJiraSection={onOpenJiraSection}
                        onOpenJiraIssueUrl={onOpenJiraIssueUrl}
                      />
                    </AdsDisclosure>
                  )}

                {(categoryFilter === 'all' ||
                  categoryFilter === 'technical_constraint') && (
                    <AdsDisclosure
                      title="Technical Constraints"
                      badge={
                        groupedRequirements.technical_constraint.length +
                        (hasActiveFilters ? 0 : analysis.extraction.constraints.length)
                      }
                      defaultOpen={
                        groupedRequirements.technical_constraint.length > 0 ||
                        analysis.extraction.constraints.length > 0
                      }
                      forceOpen={
                        (hasActiveFilters &&
                          groupedRequirements.technical_constraint.length > 0) ||
                        groupedRequirements.technical_constraint.some(
                          (r) => r.id === focusedRequirementId,
                        )
                      }
                    >
                      {groupedRequirements.technical_constraint.length > 0 && (
                        <RequirementListBlock
                          items={groupedRequirements.technical_constraint}
                          emptyMessage=""
                          expandedIds={expandedIds}
                          focusedRequirementId={focusedRequirementId}
                          coverageByReqId={coverageByReqId}
                          onToggleExpand={toggleExpand}
                          onClearFocusedRequirement={onClearFocusedRequirement}
                          onOpenJiraSection={onOpenJiraSection}
                          onOpenJiraIssueUrl={onOpenJiraIssueUrl}
                        />
                      )}
                      {!hasActiveFilters &&
                        analysis.extraction.constraints.length > 0 && (
                          <StringListBlock
                            items={analysis.extraction.constraints}
                            emptyMessage=""
                          />
                        )}
                      {groupedRequirements.technical_constraint.length === 0 &&
                        (hasActiveFilters ||
                          analysis.extraction.constraints.length === 0) && (
                          <p className="ads-muted-empty">
                            No technical constraints identified in the source PRD.
                          </p>
                        )}
                    </AdsDisclosure>
                  )}

                {(categoryFilter === 'all' ||
                  categoryFilter === 'data_requirement') && (
                    <AdsDisclosure
                      title="Data Requirements"
                      badge={groupedRequirements.data_requirement.length}
                      defaultOpen={groupedRequirements.data_requirement.length > 0}
                      forceOpen={
                        (hasActiveFilters &&
                          groupedRequirements.data_requirement.length > 0) ||
                        groupedRequirements.data_requirement.some(
                          (r) => r.id === focusedRequirementId,
                        )
                      }
                    >
                      <RequirementListBlock
                        items={groupedRequirements.data_requirement}
                        emptyMessage="No data requirements extracted."
                        expandedIds={expandedIds}
                        focusedRequirementId={focusedRequirementId}
                        coverageByReqId={coverageByReqId}
                        onToggleExpand={toggleExpand}
                        onClearFocusedRequirement={onClearFocusedRequirement}
                        onOpenJiraSection={onOpenJiraSection}
                        onOpenJiraIssueUrl={onOpenJiraIssueUrl}
                      />
                    </AdsDisclosure>
                  )}

                {(categoryFilter === 'all' ||
                  categoryFilter === 'integration') && (
                    <AdsDisclosure
                      title="Integrations"
                      badge={
                        groupedRequirements.integration.length +
                        (hasActiveFilters
                          ? 0
                          : analysis.extraction.integrations.length)
                      }
                      defaultOpen={
                        groupedRequirements.integration.length > 0 ||
                        analysis.extraction.integrations.length > 0
                      }
                      forceOpen={
                        (hasActiveFilters &&
                          groupedRequirements.integration.length > 0) ||
                        groupedRequirements.integration.some(
                          (r) => r.id === focusedRequirementId,
                        )
                      }
                    >
                      {groupedRequirements.integration.length > 0 && (
                        <RequirementListBlock
                          items={groupedRequirements.integration}
                          emptyMessage=""
                          expandedIds={expandedIds}
                          focusedRequirementId={focusedRequirementId}
                          coverageByReqId={coverageByReqId}
                          onToggleExpand={toggleExpand}
                          onClearFocusedRequirement={onClearFocusedRequirement}
                          onOpenJiraSection={onOpenJiraSection}
                          onOpenJiraIssueUrl={onOpenJiraIssueUrl}
                        />
                      )}
                      {!hasActiveFilters &&
                        analysis.extraction.integrations.length > 0 && (
                          <StringListBlock
                            items={analysis.extraction.integrations}
                            emptyMessage=""
                          />
                        )}
                      {groupedRequirements.integration.length === 0 &&
                        (hasActiveFilters ||
                          analysis.extraction.integrations.length === 0) && (
                          <p className="ads-muted-empty">
                            No integrations identified in the source PRD.
                          </p>
                        )}
                    </AdsDisclosure>
                  )}

                {!hasActiveFilters && (
                  <>
                    <AdsDisclosure
                      title="Assumptions"
                      badge={analysis.extraction.assumptions.length}
                      defaultOpen={analysis.extraction.assumptions.length > 0}
                    >
                      <StringListBlock
                        items={analysis.extraction.assumptions}
                        emptyMessage="No explicit assumptions listed in the source PRD."
                      />
                    </AdsDisclosure>

                    <AdsDisclosure
                      title="Success Metrics"
                      badge={analysis.extraction.successMetrics.length}
                      defaultOpen={analysis.extraction.successMetrics.length > 0}
                    >
                      <StringListBlock
                        items={analysis.extraction.successMetrics}
                        emptyMessage="No success metrics listed in the source PRD."
                      />
                    </AdsDisclosure>

                    <AdsDisclosure
                      title="Acceptance Criteria"
                      badge={analysis.extraction.acceptanceCriteria.length}
                      defaultOpen={
                        analysis.extraction.acceptanceCriteria.length > 0
                      }
                    >
                      <StringListBlock
                        items={analysis.extraction.acceptanceCriteria}
                        emptyMessage="No acceptance criteria listed in the source PRD."
                      />
                    </AdsDisclosure>

                    <AdsDisclosure
                      title="Out of Scope"
                      badge={analysis.extraction.outOfScope.length}
                      defaultOpen={analysis.extraction.outOfScope.length > 0}
                    >
                      <StringListBlock
                        items={analysis.extraction.outOfScope}
                        emptyMessage="No out-of-scope items listed in the source PRD."
                      />
                    </AdsDisclosure>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </section>
    );
  };
