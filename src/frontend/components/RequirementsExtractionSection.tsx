import React, { useEffect, useId, useMemo, useState } from 'react';
import type { CurrentPageStatus } from '../hooks/useCurrentPage';
import type {
  AnalyseTriggerOptions,
  ExtractionUiJobStatus,
} from '../hooks/useRequirementsExtraction';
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
  AdsAiProcessingPanel,
  AdsButton,
  AdsEmptyState,
  AdsHelpHint,
  AdsIcon,
  AdsLozenge,
  AdsMetadataStrip,
  AdsPageHeader,
  AdsSectionMessage,
  AdsSectionSkeleton,
  AdsTabs,
  type AdsAiProcessingStage,
  type AdsLozengeAppearance,
} from './ads';

export const EXTRACTION_PROCESSING_STAGES: ReadonlyArray<AdsAiProcessingStage> = [
  { id: 'scan-prd', label: 'Scanning the Confluence PRD...' },
  { id: 'read-context', label: 'Reading product context and objectives...' },
  {
    id: 'identify-reqs',
    label: 'Identifying functional and non-functional requirements...',
  },
  {
    id: 'business-rules',
    label: 'Capturing business rules and technical constraints...',
  },
  {
    id: 'integrations-data',
    label: 'Extracting integrations and data requirements...',
  },
  {
    id: 'acceptance-metrics',
    label: 'Checking acceptance criteria and success metrics...',
  },
  {
    id: 'assumptions-scope',
    label: 'Noting explicit assumptions and out-of-scope items...',
  },
  {
    id: 'match-quotes',
    label: 'Matching verbatim Confluence source quotes...',
  },
  {
    id: 'prepare-overview',
    label: 'Preparing your requirements overview...',
  },
];

interface RequirementsExtractionSectionProps {
  pageStatus: CurrentPageStatus;
  page: ConfluencePageData | null;
  analysis: StoredPrdAnalysis | null;
  isLoadingSaved: boolean;
  isAnalysing: boolean;
  isRetrying?: boolean;
  isPollDegraded?: boolean;
  jobStatus?: ExtractionUiJobStatus;
  jobStartedAt?: string | null;
  isRefreshingPage: boolean;
  reusedCached: boolean;
  error: ExtractionError | null;
  focusedRequirementId?: string | null;
  onClearFocusedRequirement?: () => void;
  onAnalyse: (options?: AnalyseTriggerOptions) => void;
  onRefreshSource: () => void;
  onDismissError: () => void;
  onOpenHelpCentre?: () => void;
  jiraTraceability?: JiraTraceabilitySnapshot | null;
  onOpenJiraSection?: () => void;
  onOpenJiraIssueUrl?: (url: string) => void;
}

type RequirementsSubTab = 'requirements' | 'brief';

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
  UNKNOWN_ERROR: 'Extraction Failed',
};

const ERROR_GUIDANCE: Partial<Record<ExtractionErrorCode, string>> = {
  MISSING_API_KEY:
    'Ask an app administrator to configure GEMINI_API_KEY in Forge encrypted environment variables.',
  INVALID_API_KEY:
    'Verify GEMINI_API_KEY in Forge encrypted environment variables and try again once updated.',
  INVALID_MODEL:
    'Verify GEMINI_MODEL in Forge backend configuration before re-running extraction.',
  RATE_LIMIT_EXCEEDED:
    'The Gemini API quota or rate limit was hit temporarily. Wait a few seconds and retry extraction.',
  AI_TIMEOUT:
    'The extraction run took longer than expected. You can retry now — very large PRDs may need to be split into smaller pages.',
  AI_UNAVAILABLE:
    'The AI service or Forge background queue was temporarily unavailable. Wait a moment and retry extraction.',
  MALFORMED_AI_RESPONSE:
    'The AI response could not be parsed cleanly as structured JSON. Retrying usually resolves this.',
  SCHEMA_VALIDATION_FAILED:
    'The AI output did not match the required structure. Retry extraction to generate a fresh validated response.',
  EMPTY_AI_RESPONSE:
    'The AI service returned an empty extraction response. Retry extraction to run a fresh pass.',
  EMPTY_PRD:
    'Add requirements content to the Confluence page, then click Refresh source PRD.',
  OVERSIZED_PRD:
    'Split this PRD into smaller linked Confluence pages before extracting requirements.',
};

function canRetryExtractionError(error: ExtractionError): boolean {
  if (!error.retryable) {
    return false;
  }
  return (
    error.code !== 'EMPTY_PRD' &&
    error.code !== 'OVERSIZED_PRD' &&
    error.code !== 'MISSING_API_KEY' &&
    error.code !== 'INVALID_API_KEY' &&
    error.code !== 'INVALID_MODEL' &&
    error.code !== 'MISSING_PAGE_CONTEXT' &&
    error.code !== 'UNSUPPORTED_CONTENT_TYPE'
  );
}

const CATEGORY_ORDER: ReadonlyArray<RequirementCategory> = [
  'functional',
  'non_functional',
  'business_rule',
  'technical_constraint',
  'data_requirement',
  'integration',
];

const CATEGORY_LABELS: Record<RequirementCategory, string> = {
  functional: 'Functional',
  non_functional: 'Non-functional',
  business_rule: 'Business Rule',
  technical_constraint: 'Technical Constraint',
  data_requirement: 'Data Requirement',
  integration: 'Integration',
};

const CATEGORY_GROUP_TITLES: Record<RequirementCategory, string> = {
  functional: 'Functional Requirements',
  non_functional: 'Non-functional Requirements',
  business_rule: 'Business Rules',
  technical_constraint: 'Technical Constraints',
  data_requirement: 'Data Requirements',
  integration: 'Integrations',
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

const RequirementRowItem: React.FC<{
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
      className={`ads-req-row ${isInferred ? 'ads-req-row--inferred' : ''} ${
        isHighlighted ? 'ads-req-row--highlighted' : ''
      }`}
    >
      <div className="ads-req-row__head">
        <div className="ads-req-row__title-group">
          <code className="ads-id-tag">{requirement.id}</code>
          <h4 className="ads-req-row__title">{requirement.title}</h4>
          {isHighlighted && (
            <AdsLozenge appearance="inprogress">Linked from finding</AdsLozenge>
          )}
        </div>

        <div className="ads-req-row__badges">
          {isHighlighted && onClearHighlight && (
            <AdsButton
              appearance="link"
              spacing="compact"
              onClick={onClearHighlight}
            >
              Clear highlight
            </AdsButton>
          )}
          <AdsLozenge
            appearance={isInferred ? 'moved' : 'success'}
            icon={isInferred ? 'warning' : 'check-circle'}
          >
            {EVIDENCE_LABELS[requirement.evidenceClassification]}
          </AdsLozenge>
          {jiraCoverage && (
            <AdsLozenge
              appearance={COVERAGE_BADGE[jiraCoverage.coverageState].appearance}
            >
              {`Jira: ${COVERAGE_BADGE[jiraCoverage.coverageState].label}`}
            </AdsLozenge>
          )}
        </div>
      </div>

      <div className="ads-req-row__meta">
        <span className={isHighPriority ? 'ads-text-emphasis-danger' : undefined}>
          {PRIORITY_LABELS[requirement.priority]} priority
        </span>
        <span aria-hidden="true">·</span>
        <span>{CONFIDENCE_LABELS[requirement.confidence]} confidence</span>
        {requirement.sourceEvidence.section && (
          <>
            <span aria-hidden="true">·</span>
            <span className="ads-req-row__section">
              § {requirement.sourceEvidence.section}
            </span>
          </>
        )}
      </div>

      <p className="ads-req-row__desc">{requirement.description}</p>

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

      <div className="ads-req-row__footer">
        <AdsButton
          appearance="subtle"
          spacing="compact"
          iconBefore={isExpanded ? 'chevron-down' : 'chevron-right'}
          aria-expanded={isExpanded}
          onClick={onToggleExpand}
        >
          {isExpanded ? 'Hide source evidence' : 'Source evidence'}
        </AdsButton>
      </div>

      {isExpanded && (
        <div className="ads-evidence-box ads-req-row__evidence">
          <div className="ads-evidence-box__meta">
            <span className="ads-evidence-box__label">Verbatim PRD quote</span>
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

export const RequirementsExtractionSection: React.FC<
  RequirementsExtractionSectionProps
> = ({
  pageStatus,
  page,
  analysis,
  isLoadingSaved,
  isAnalysing,
  isRetrying = false,
  isPollDegraded = false,
  jobStatus = 'idle',
  jobStartedAt = null,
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

  const [activeTab, setActiveTab] =
    useState<RequirementsSubTab>('requirements');
  const [showRawJson, setShowRawJson] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<
    'all' | RequirementCategory
  >('all');
  const [priorityFilter, setPriorityFilter] = useState<
    'all' | RequirementPriority
  >('all');
  const [evidenceFilter, setEvidenceFilter] = useState<
    'all' | EvidenceClassification
  >('all');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const searchInputId = useId();
  const prioritySelectId = useId();
  const evidenceSelectId = useId();

  useEffect(() => {
    if (!focusedRequirementId) {
      return;
    }
    setActiveTab('requirements');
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

  const categoryCounts = useMemo(() => {
    const counts: Record<RequirementCategory, number> = {
      functional: 0,
      non_functional: 0,
      business_rule: 0,
      technical_constraint: 0,
      data_requirement: 0,
      integration: 0,
    };
    for (const req of allRequirements) {
      counts[req.type] += 1;
    }
    return counts;
  }, [allRequirements]);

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

  const briefPopulatedCount = analysis
    ? [
        analysis.extraction.executiveSummary,
        analysis.extraction.problemStatement,
        analysis.extraction.objectives.length > 0,
        analysis.extraction.personas.length > 0,
        analysis.extraction.constraints.length > 0,
        analysis.extraction.integrations.length > 0,
        analysis.extraction.assumptions.length > 0,
        analysis.extraction.successMetrics.length > 0,
        analysis.extraction.acceptanceCriteria.length > 0,
        analysis.extraction.outOfScope.length > 0,
      ].filter(Boolean).length
    : 0;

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

  const visibleCategories = CATEGORY_ORDER.filter((cat) => {
    if (categoryFilter !== 'all') {
      return cat === categoryFilter;
    }
    return groupedRequirements[cat].length > 0;
  });

  return (
    <section
      className="ads-workspace-section ads-req-section"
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
              Structured requirements grounded in verbatim Confluence PRD
              evidence.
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
            {analysis && (
              <AdsButton
                appearance="subtle"
                spacing="compact"
                iconBefore="code"
                onClick={() => setShowRawJson((prev) => !prev)}
                disabled={isAnalysing}
              >
                {showRawJson ? 'Hide JSON' : 'Raw JSON'}
              </AdsButton>
            )}

            <AdsButton
              appearance="default"
              spacing="compact"
              iconBefore="refresh"
              onClick={onRefreshSource}
              isLoading={isRefreshingPage}
              disabled={isAnalysing || isRefreshingPage || pageStatus === 'loading'}
            >
              {isRefreshingPage ? 'Refreshing...' : 'Refresh source PRD'}
            </AdsButton>

            {analysis ? (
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
                    : 'Re-extract'}
              </AdsButton>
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
        <AdsAiProcessingPanel
          title={
            isRetrying
              ? 'Retrying requirements extraction'
              : analysis
                ? 'Refreshing requirements extraction'
                : 'Extracting requirements from your PRD'
          }
          subtitle="Structured extraction runs asynchronously in Forge and captures verbatim Confluence evidence."
          backendStatus={
            jobStatus === 'idle' ? 'running' : jobStatus
          }
          stages={EXTRACTION_PROCESSING_STAGES}
          startedAt={jobStartedAt}
          isRetrying={isRetrying}
          isPollDegraded={isPollDegraded}
          preservedNote={
            analysis
              ? `Your previously extracted requirements (v${analysis.pageVersion}) remain saved and visible below until this run completes.`
              : undefined
          }
          contextMeta={
            page && (
              <>
                <span>
                  <strong>Target PRD:</strong> {page.title}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  <strong>Version:</strong> <code>v{page.version.number}</code>
                </span>
              </>
            )
          }
        />
      )}

      {error && (
        <AdsSectionMessage
          appearance="error"
          title={ERROR_TITLES[error.code]}
          onDismiss={onDismissError}
          actions={
            <>
              {canRetryExtractionError(error) && (
                <AdsButton
                  appearance="primary"
                  spacing="compact"
                  iconBefore="refresh"
                  isLoading={isAnalysing}
                  disabled={!canAnalyse}
                  onClick={() =>
                    onAnalyse({
                      forceReanalyse: Boolean(analysis),
                      isRetry: true,
                    })
                  }
                >
                  {isAnalysing ? 'Retrying...' : 'Retry Extraction'}
                </AdsButton>
              )}
              {(error.code === 'CONFLUENCE_FETCH_FAILED' ||
                error.code === 'VERSION_CONFLICT' ||
                error.code === 'EMPTY_PRD') && (
                <AdsButton
                  appearance="default"
                  spacing="compact"
                  iconBefore="refresh"
                  isLoading={isRefreshingPage}
                  disabled={isAnalysing || isRefreshingPage}
                  onClick={onRefreshSource}
                >
                  Refresh source PRD
                </AdsButton>
              )}
            </>
          }
        >
          <p>{error.message}</p>
          {ERROR_GUIDANCE[error.code] && (
            <p className="ads-text-subtle">{ERROR_GUIDANCE[error.code]}</p>
          )}
          {analysis && (
            <p className="ads-text-subtle">
              Your previously saved requirements (v{analysis.pageVersion}) remain preserved.
            </p>
          )}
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
        <div
          className={`ads-req-body ${isAnalysing ? 'ads-req-preserved-wrap' : ''}`.trim()}
        >
          {isAnalysing && (
            <div className="ads-req-preserved-header">
              <span>
                <strong>Previous extraction preserved</strong> · Showing saved results from Confluence{' '}
                <code>v{analysis.pageVersion}</code> while the new run completes.
              </span>
              <AdsLozenge appearance="default">Saved snapshot</AdsLozenge>
            </div>
          )}
          <div
            className={`ads-req-body ${isAnalysing ? 'ads-req-preserved-body' : ''}`.trim()}
          >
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

          {/* Interactive KPI Stat Tiles */}
          <div className="ads-ov-stats" aria-label="Extraction summary">
            <button
              type="button"
              className={`ads-ov-stat ${
                activeTab === 'requirements' && !hasActiveFilters
                  ? 'ads-req-stat--active'
                  : ''
              }`}
              onClick={() => {
                setActiveTab('requirements');
                resetFilters();
              }}
            >
              <span className="ads-ov-stat__top">
                <span className="ads-ov-stat__label">Total requirements</span>
                <AdsIcon
                  name="list"
                  size="small"
                  className="ads-ov-stat__icon"
                />
              </span>
              <span className="ads-ov-stat__value">{totalRequirements}</span>
              <span className="ads-ov-stat__caption">
                Show all categories
              </span>
            </button>

            <button
              type="button"
              className={`ads-ov-stat ${
                activeTab === 'requirements' && evidenceFilter === 'explicit'
                  ? 'ads-req-stat--active'
                  : ''
              }`}
              onClick={() => {
                setActiveTab('requirements');
                setEvidenceFilter((prev) =>
                  prev === 'explicit' ? 'all' : 'explicit',
                );
              }}
            >
              <span className="ads-ov-stat__top">
                <span className="ads-ov-stat__label">Explicitly stated</span>
                <AdsIcon
                  name="check-circle"
                  size="small"
                  className="ads-ov-stat__icon"
                />
              </span>
              <span className="ads-ov-stat__value">{explicitCount}</span>
              <span className="ads-ov-stat__caption">
                {evidenceFilter === 'explicit'
                  ? 'Filtered · click to clear'
                  : 'Directly quoted from PRD'}
              </span>
            </button>

            <button
              type="button"
              className={`ads-ov-stat ${
                activeTab === 'requirements' && evidenceFilter === 'inferred'
                  ? 'ads-req-stat--active'
                  : ''
              }`}
              onClick={() => {
                setActiveTab('requirements');
                setEvidenceFilter((prev) =>
                  prev === 'inferred' ? 'all' : 'inferred',
                );
              }}
            >
              <span className="ads-ov-stat__top">
                <span className="ads-ov-stat__label">Inferred from PRD</span>
                <AdsIcon
                  name="warning"
                  size="small"
                  className="ads-ov-stat__icon"
                />
              </span>
              <span className="ads-ov-stat__value">{inferredCount}</span>
              <span
                className={`ads-ov-stat__caption ${
                  inferredCount > 0 ? 'ads-ov-stat__caption--warn' : ''
                }`}
              >
                {evidenceFilter === 'inferred'
                  ? 'Filtered · click to clear'
                  : inferredCount > 0
                    ? 'Review recommended'
                    : 'None inferred'}
              </span>
            </button>

            <button
              type="button"
              className={`ads-ov-stat ${
                activeTab === 'brief' ? 'ads-req-stat--active' : ''
              }`}
              onClick={() => setActiveTab('brief')}
            >
              <span className="ads-ov-stat__top">
                <span className="ads-ov-stat__label">Acceptance criteria</span>
                <AdsIcon
                  name="page"
                  size="small"
                  className="ads-ov-stat__icon"
                />
              </span>
              <span className="ads-ov-stat__value">
                {analysis.extraction.acceptanceCriteria.length}
              </span>
              <span className="ads-ov-stat__caption">
                Open PRD Brief & Context
              </span>
            </button>
          </div>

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

          {/* Clean Sub-tab Navigation */}
          <AdsTabs<RequirementsSubTab>
            ariaLabel="Requirements view tabs"
            className="ads-req-tabs"
            selectedId={activeTab}
            onSelect={setActiveTab}
            tabs={[
              {
                id: 'requirements',
                label: 'Requirements',
                badge: totalRequirements,
              },
              {
                id: 'brief',
                label: 'PRD Brief & Context',
                badge: briefPopulatedCount,
              },
            ]}
          />

          {activeTab === 'requirements' && (
            <div className="ads-req-tabpanel" role="tabpanel">
              {/* Category Quick-filter Pills */}
              {allRequirements.length > 0 && (
                <div
                  className="ads-tab-pills"
                  role="group"
                  aria-label="Filter requirements by category"
                >
                  <button
                    type="button"
                    aria-pressed={categoryFilter === 'all'}
                    className={`ads-tab-pill ${
                      categoryFilter === 'all' ? 'ads-tab-pill--active' : ''
                    }`}
                    onClick={() => setCategoryFilter('all')}
                  >
                    <span>All</span>
                    <span className="ads-tab-pill__count">
                      {allRequirements.length}
                    </span>
                  </button>
                  {CATEGORY_ORDER.map((cat) => {
                    const count = categoryCounts[cat];
                    const isSelected = categoryFilter === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        aria-pressed={isSelected}
                        className={`ads-tab-pill ${
                          isSelected ? 'ads-tab-pill--active' : ''
                        } ${count === 0 ? 'ads-tab-pill--zero' : ''}`}
                        onClick={() =>
                          setCategoryFilter((prev) =>
                            prev === cat ? 'all' : cat,
                          )
                        }
                      >
                        <span>{CATEGORY_LABELS[cat]}</span>
                        <span className="ads-tab-pill__count">{count}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Compact Single-row Filter Bar */}
              {allRequirements.length > 0 && (
                <div
                  className="ads-inline-toolbar"
                  aria-label="Search and filter extracted requirements"
                >
                  <div className="ads-input-with-icon ads-inline-toolbar__search">
                    <span
                      className="ads-input-with-icon__icon"
                      aria-hidden="true"
                    >
                      <AdsIcon name="search" size="small" />
                    </span>
                    <label htmlFor={searchInputId} className="ads-sr-only">
                      Search requirements
                    </label>
                    <input
                      id={searchInputId}
                      type="text"
                      className="ads-input ads-input--with-icon ads-inline-toolbar__input"
                      placeholder="Search ID, title, or quote..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                    />
                  </div>

                  <label htmlFor={prioritySelectId} className="ads-sr-only">
                    Filter by priority
                  </label>
                  <select
                    id={prioritySelectId}
                    className="ads-select ads-inline-toolbar__select"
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

                  <label htmlFor={evidenceSelectId} className="ads-sr-only">
                    Filter by evidence basis
                  </label>
                  <select
                    id={evidenceSelectId}
                    className="ads-select ads-inline-toolbar__select"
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

                  <div className="ads-inline-toolbar__right">
                    <span className="ads-inline-toolbar__count">
                      {filteredRequirements.length}/{allRequirements.length}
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
                      Collapse
                    </AdsButton>
                    {hasActiveFilters && (
                      <AdsButton
                        appearance="link"
                        spacing="compact"
                        onClick={resetFilters}
                      >
                        Reset
                      </AdsButton>
                    )}
                  </div>
                </div>
              )}

              {allRequirements.length === 0 ? (
                <AdsEmptyState
                  icon="list"
                  heading="No categorized requirements extracted"
                  description="Switch to PRD Brief & Context to inspect summaries, constraints, and acceptance criteria extracted from this PRD."
                  primaryAction={
                    <AdsButton
                      appearance="default"
                      onClick={() => setActiveTab('brief')}
                    >
                      Open PRD Brief & Context
                    </AdsButton>
                  }
                />
              ) : filteredRequirements.length === 0 ? (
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
                <div className="ads-req-groups">
                  {visibleCategories.map((cat) => {
                    const items = groupedRequirements[cat];
                    return (
                      <section
                        key={cat}
                        className="ads-req-group"
                        aria-label={CATEGORY_GROUP_TITLES[cat]}
                      >
                        <div className="ads-req-group__head">
                          <h3 className="ads-req-group__title">
                            {CATEGORY_GROUP_TITLES[cat]}
                          </h3>
                          <span className="ads-req-group__count">
                            {items.length}
                          </span>
                        </div>

                        <div className="ads-req-list">
                          {items.map((req) => (
                            <RequirementRowItem
                              key={req.id}
                              requirement={req}
                              isExpanded={
                                Boolean(expandedIds[req.id]) ||
                                focusedRequirementId === req.id
                              }
                              isHighlighted={focusedRequirementId === req.id}
                              jiraCoverage={coverageByReqId?.get(req.id)}
                              onToggleExpand={() => toggleExpand(req.id)}
                              onClearHighlight={onClearFocusedRequirement}
                              onOpenJiraSection={onOpenJiraSection}
                              onOpenJiraIssueUrl={onOpenJiraIssueUrl}
                            />
                          ))}
                        </div>
                      </section>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeTab === 'brief' && (
            <div className="ads-req-brief-grid" role="tabpanel">
              <section className="ads-req-brief-card ads-req-brief-card--wide">
                <h3 className="ads-req-brief-card__title">Executive Summary</h3>
                <p className="ads-prose">
                  {analysis.extraction.executiveSummary ||
                    'No executive summary found in the source PRD.'}
                </p>
              </section>

              <section className="ads-req-brief-card ads-req-brief-card--wide">
                <h3 className="ads-req-brief-card__title">Problem Statement</h3>
                <p className="ads-prose">
                  {analysis.extraction.problemStatement ||
                    'No explicit problem statement found in the source PRD.'}
                </p>
              </section>

              <section className="ads-req-brief-card">
                <div className="ads-req-brief-card__head">
                  <h3 className="ads-req-brief-card__title">
                    Product Objectives
                  </h3>
                  <span className="ads-req-group__count">
                    {analysis.extraction.objectives.length}
                  </span>
                </div>
                <StringListBlock
                  items={analysis.extraction.objectives}
                  emptyMessage="No explicit product objectives identified in the source PRD."
                />
              </section>

              <section className="ads-req-brief-card">
                <div className="ads-req-brief-card__head">
                  <h3 className="ads-req-brief-card__title">User Personas</h3>
                  <span className="ads-req-group__count">
                    {analysis.extraction.personas.length}
                  </span>
                </div>
                <StringListBlock
                  items={analysis.extraction.personas}
                  emptyMessage="No user personas identified in the source PRD."
                />
              </section>

              <section className="ads-req-brief-card">
                <div className="ads-req-brief-card__head">
                  <h3 className="ads-req-brief-card__title">
                    Acceptance Criteria
                  </h3>
                  <span className="ads-req-group__count">
                    {analysis.extraction.acceptanceCriteria.length}
                  </span>
                </div>
                <StringListBlock
                  items={analysis.extraction.acceptanceCriteria}
                  emptyMessage="No acceptance criteria listed in the source PRD."
                />
              </section>

              <section className="ads-req-brief-card">
                <div className="ads-req-brief-card__head">
                  <h3 className="ads-req-brief-card__title">Success Metrics</h3>
                  <span className="ads-req-group__count">
                    {analysis.extraction.successMetrics.length}
                  </span>
                </div>
                <StringListBlock
                  items={analysis.extraction.successMetrics}
                  emptyMessage="No success metrics listed in the source PRD."
                />
              </section>

              <section className="ads-req-brief-card">
                <div className="ads-req-brief-card__head">
                  <h3 className="ads-req-brief-card__title">Constraints</h3>
                  <span className="ads-req-group__count">
                    {analysis.extraction.constraints.length}
                  </span>
                </div>
                <StringListBlock
                  items={analysis.extraction.constraints}
                  emptyMessage="No additional constraint notes listed."
                />
              </section>

              <section className="ads-req-brief-card">
                <div className="ads-req-brief-card__head">
                  <h3 className="ads-req-brief-card__title">Integrations</h3>
                  <span className="ads-req-group__count">
                    {analysis.extraction.integrations.length}
                  </span>
                </div>
                <StringListBlock
                  items={analysis.extraction.integrations}
                  emptyMessage="No additional integration notes listed."
                />
              </section>

              <section className="ads-req-brief-card">
                <div className="ads-req-brief-card__head">
                  <h3 className="ads-req-brief-card__title">Assumptions</h3>
                  <span className="ads-req-group__count">
                    {analysis.extraction.assumptions.length}
                  </span>
                </div>
                <StringListBlock
                  items={analysis.extraction.assumptions}
                  emptyMessage="No explicit assumptions listed in the source PRD."
                />
              </section>

              <section className="ads-req-brief-card">
                <div className="ads-req-brief-card__head">
                  <h3 className="ads-req-brief-card__title">Out of Scope</h3>
                  <span className="ads-req-group__count">
                    {analysis.extraction.outOfScope.length}
                  </span>
                </div>
                <StringListBlock
                  items={analysis.extraction.outOfScope}
                  emptyMessage="No out-of-scope items listed in the source PRD."
                />
              </section>
            </div>
          )}

          {/* Discreet footer metadata */}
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
          </div>
        </div>
      )}
    </section>
  );
};
