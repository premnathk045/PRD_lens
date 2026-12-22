import React, { useEffect, useId, useMemo, useState } from 'react';
import type { CurrentPageStatus } from '../hooks/useCurrentPage';
import type {
  AnalyseTriggerOptions,
  ExtractionUiJobStatus,
} from '../hooks/useRequirementsExtraction';
import type {
  ConfluencePageData,
  FindingCategory,
  FindingConfidence,
  FindingSeverity,
  FindingStatus,
  IntelligenceError,
  IntelligenceErrorCode,
  IntelligenceFinding,
  IntelligenceHistoryEntry,
  RequirementsIntelligenceDocument,
  StoredPrdAnalysis,
  StoredRequirementsIntelligence,
} from '../types';
import {
  formatTimestamp,
  formatTokenUsage,
  getFindingStatusPresentation,
  getSeverityPresentation,
} from '../utils/statusPresentation';
import {
  AdsAiProcessingPanel,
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
  type AdsAiProcessingStage,
  type AdsLozengeAppearance,
} from './ads';

export const INTELLIGENCE_PROCESSING_STAGES: ReadonlyArray<AdsAiProcessingStage> =
  [
    {
      id: 'review-context',
      label: 'Reviewing extracted requirements and PRD context...',
    },
    {
      id: 'missing-reqs',
      label: 'Detecting missing requirements and critical omissions...',
    },
    {
      id: 'ambiguities',
      label: 'Identifying ambiguous terms and unclear behaviours...',
    },
    {
      id: 'conflicts',
      label: 'Checking for conflicting requirements or constraints...',
    },
    {
      id: 'incomplete-ac',
      label: 'Evaluating acceptance criteria completeness...',
    },
    {
      id: 'risks',
      label: 'Assessing product, operational, and dependency risks...',
    },
    {
      id: 'questions',
      label: 'Formulating actionable questions for the product owner...',
    },
    {
      id: 'verify-quotes',
      label: 'Verifying supporting Confluence source quotes...',
    },
    {
      id: 'prepare-findings',
      label: 'Preparing your intelligence findings overview...',
    },
  ];

interface RequirementsIntelligenceSectionProps {
  pageStatus: CurrentPageStatus;
  page: ConfluencePageData | null;
  extractionAnalysis: StoredPrdAnalysis | null;
  intelligence: StoredRequirementsIntelligence | null;
  history: IntelligenceHistoryEntry[];
  currentExtractionId: string | null;
  isLoadingSaved: boolean;
  isAnalysing: boolean;
  isRetrying?: boolean;
  isPollDegraded?: boolean;
  jobStatus?: ExtractionUiJobStatus;
  jobStartedAt?: string | null;
  isRefreshingPage: boolean;
  updatingFindingId: string | null;
  viewingHistoricalVersion: boolean;
  reusedCached: boolean;
  error: IntelligenceError | null;
  focusedFindingId?: string | null;
  onClearFocusedFinding?: () => void;
  onAnalyse: (options?: AnalyseTriggerOptions) => void;
  onRefreshSource: () => void;
  onUpdateFindingStatus: (params: {
    analysisId: string;
    findingId: string;
    status: FindingStatus;
    note?: string;
  }) => Promise<boolean>;
  onNavigateToRequirement: (requirementId: string) => void;
  onViewVersion: (analysisId: string | null) => void;
  onDismissError: () => void;
  onOpenHelpCentre?: () => void;
  onNotify?: (params: {
    appearance: 'success' | 'info' | 'warning' | 'error';
    title: string;
    description?: string;
  }) => void;
}

const ERROR_TITLES: Record<IntelligenceErrorCode, string> = {
  MISSING_PAGE_CONTEXT: 'Page Context Unavailable',
  UNSUPPORTED_CONTENT_TYPE: 'Unsupported Content Type',
  CONFLUENCE_FETCH_FAILED: 'Unable to Refresh Source PRD',
  EMPTY_PRD: 'Empty PRD Content',
  MISSING_API_KEY: 'Gemini API Key Not Configured',
  INVALID_API_KEY: 'Invalid Gemini API Key',
  INVALID_MODEL: 'Invalid Gemini Model Configuration',
  RATE_LIMIT_EXCEEDED: 'Gemini Rate Limit Exceeded',
  AI_TIMEOUT: 'Intelligence Analysis Timed Out',
  AI_UNAVAILABLE: 'AI Service Unavailable',
  MALFORMED_AI_RESPONSE: 'Malformed AI Output',
  SCHEMA_VALIDATION_FAILED: 'Schema Validation Failed',
  EMPTY_AI_RESPONSE: 'Empty AI Response',
  OVERSIZED_PRD: 'PRD Exceeds Processing Limit',
  STORAGE_ERROR: 'Forge Storage Error',
  VERSION_CONFLICT: 'Source PRD Version Changed',
  EXTRACTION_REQUIRED: 'Requirements Extraction Required',
  STALE_EXTRACTION: 'Phase 3 Extraction Is Stale',
  ANALYSIS_NOT_FOUND: 'Analysis Version Not Found',
  FINDING_NOT_FOUND: 'Finding Not Found',
  INVALID_INPUT: 'Invalid Finding Update',
  UNKNOWN_ERROR: 'Intelligence Analysis Failed',
};

const ERROR_GUIDANCE: Partial<Record<IntelligenceErrorCode, string>> = {
  MISSING_API_KEY:
    'Ask an app administrator to configure GEMINI_API_KEY in Forge encrypted environment variables.',
  INVALID_API_KEY:
    'Verify GEMINI_API_KEY in Forge encrypted environment variables before re-running Requirements Intelligence.',
  INVALID_MODEL:
    'Verify GEMINI_MODEL in Forge backend configuration before re-running Requirements Intelligence.',
  RATE_LIMIT_EXCEEDED:
    'The Gemini API rate limit was reached temporarily. Wait a few seconds and retry the analysis.',
  AI_TIMEOUT:
    'Requirements Intelligence took longer than expected. Retry the run — very large PRDs may need to be split into smaller pages.',
  AI_UNAVAILABLE:
    'The AI service or Forge background queue was temporarily unavailable. Wait a moment and retry.',
  MALFORMED_AI_RESPONSE:
    'The AI output could not be parsed cleanly as structured JSON. Retrying usually resolves this.',
  SCHEMA_VALIDATION_FAILED:
    'The AI output did not match the expected findings schema. Retry analysis to generate a fresh validated response.',
  EMPTY_AI_RESPONSE:
    'The AI service returned an empty intelligence response. Retry analysis to run a fresh pass.',
  EMPTY_PRD:
    'Add requirements content to the Confluence page, refresh the source PRD, and re-extract requirements first.',
  OVERSIZED_PRD:
    'The combined PRD and extracted requirements exceed the processing limit. Split the PRD into smaller pages.',
};

function canRetryIntelligenceError(error: IntelligenceError): boolean {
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
    error.code !== 'UNSUPPORTED_CONTENT_TYPE' &&
    error.code !== 'EXTRACTION_REQUIRED' &&
    error.code !== 'INVALID_INPUT' &&
    error.code !== 'ANALYSIS_NOT_FOUND' &&
    error.code !== 'FINDING_NOT_FOUND'
  );
}

const CATEGORY_LABELS: Record<FindingCategory, string> = {
  missing_requirement: 'Missing Requirement',
  ambiguity: 'Ambiguity',
  conflict: 'Conflict',
  incomplete_acceptance_criteria: 'Incomplete AC',
  unanswered_question: 'Unanswered Question',
  risk: 'Risk',
};

const CONFIDENCE_LABELS: Record<FindingConfidence, string> = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};

const STATUS_LABELS: Record<FindingStatus, string> = {
  open: 'Open',
  accepted: 'Accepted',
  dismissed: 'Dismissed',
  resolved: 'Resolved',
};

function toRawDocumentJson(
  stored: StoredRequirementsIntelligence,
): RequirementsIntelligenceDocument {
  return {
    schemaVersion: stored.schemaVersion,
    source: stored.source,
    analysisSummary: stored.analysisSummary,
    findings: stored.findings,
    categorySummary: stored.categorySummary,
    generatedAt: stored.generatedAt,
    provider: stored.provider,
    model: stored.model,
  };
}

interface FindingCardProps {
  finding: IntelligenceFinding;
  analysisId: string;
  isExpanded: boolean;
  isHighlighted?: boolean;
  isUpdating: boolean;
  isReadOnly: boolean;
  onClearHighlight?: () => void;
  onToggleExpand: () => void;
  onNavigateToRequirement: (requirementId: string) => void;
  onUpdateStatus: (params: {
    analysisId: string;
    findingId: string;
    status: FindingStatus;
    note?: string;
  }) => Promise<boolean>;
  onNotify?: RequirementsIntelligenceSectionProps['onNotify'];
}

const FindingCard: React.FC<FindingCardProps> = ({
  finding,
  analysisId,
  isExpanded,
  isHighlighted = false,
  isUpdating,
  isReadOnly,
  onClearHighlight,
  onToggleExpand,
  onNavigateToRequirement,
  onUpdateStatus,
  onNotify,
}) => {
  const [pendingAction, setPendingAction] = useState<
    'dismissed' | 'resolved' | null
  >(null);
  const [noteInput, setNoteInput] = useState('');
  const noteInputId = useId();

  const severityMeta = getSeverityPresentation(finding.severity);
  const statusMeta = getFindingStatusPresentation(finding.status);

  const handleConfirmWithNote = async (status: 'dismissed' | 'resolved') => {
    const ok = await onUpdateStatus({
      analysisId,
      findingId: finding.id,
      status,
      ...(noteInput.trim() ? { note: noteInput.trim() } : {}),
    });
    if (ok) {
      setPendingAction(null);
      setNoteInput('');
      onNotify?.({
        appearance: 'success',
        title: `${finding.id} marked as ${STATUS_LABELS[status]}`,
      });
    }
  };

  return (
    <article
      id={`finding-${finding.id}`}
      className={`ads-intel-card ads-intel-card--sev-${finding.severity} ads-intel-card--status-${finding.status} ${
        isHighlighted ? 'ads-intel-card--highlighted' : ''
      }`}
    >
      <div className="ads-intel-card__head">
        <div className="ads-intel-card__title-group">
          <code className="ads-id-tag">{finding.id}</code>
          <h4 className="ads-intel-card__title">{finding.title}</h4>
          {isHighlighted && (
            <AdsLozenge appearance="inprogress">
              Linked from Team Lens
            </AdsLozenge>
          )}
        </div>

        <div className="ads-intel-card__badges">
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
            appearance={severityMeta.appearance}
            isBold={severityMeta.isBold}
            icon={severityMeta.icon}
          >
            {severityMeta.label}
          </AdsLozenge>
          <AdsLozenge
            appearance={statusMeta.appearance}
            icon={statusMeta.icon}
          >
            {statusMeta.label}
          </AdsLozenge>
          {finding.evidenceVerification &&
            finding.evidenceVerification !== 'verified' && (
              <AdsLozenge appearance="moved" icon="warning">
                {finding.evidenceVerification === 'partial'
                  ? 'Partial Evidence'
                  : 'Unverified Quote'}
              </AdsLozenge>
            )}
        </div>
      </div>

      {/* Merged single-line metadata + requirement chips */}
      <div className="ads-intel-card__meta">
        <span>{CATEGORY_LABELS[finding.category]}</span>
        <span aria-hidden="true">·</span>
        <span>{CONFIDENCE_LABELS[finding.confidence]} confidence</span>
        {finding.relatedRequirementIds.length > 0 ? (
          <>
            <span aria-hidden="true">·</span>
            <span className="ads-intel-card__chips">
              {finding.relatedRequirementIds.map((reqId) => (
                <button
                  key={reqId}
                  type="button"
                  className="ads-ref-chip"
                  onClick={() => onNavigateToRequirement(reqId)}
                  title={`Jump to ${reqId} in Requirements Extraction`}
                >
                  {reqId} ↗
                </button>
              ))}
            </span>
          </>
        ) : (
          <>
            <span aria-hidden="true">·</span>
            <span className="ads-text-subtlest">Document-level</span>
          </>
        )}
      </div>

      <p className="ads-intel-card__desc">{finding.description}</p>

      {isExpanded && (
        <div className="ads-intel-card__details">
          <div className="ads-intel-detail-grid">
            <div className="ads-detail-block">
              <div className="ads-detail-block__label">Why it matters</div>
              <p className="ads-detail-block__text">{finding.whyItMatters}</p>
            </div>
            <div className="ads-detail-block">
              <div className="ads-detail-block__label">Potential impact</div>
              <p className="ads-detail-block__text">{finding.impact}</p>
            </div>
            <div className="ads-detail-block">
              <div className="ads-detail-block__label">Recommended action</div>
              <p className="ads-detail-block__text">{finding.recommendation}</p>
            </div>
            <div className="ads-intel-question">
              <div className="ads-detail-block__label">
                Question for Product Owner
              </div>
              <p className="ads-detail-block__text">
                {finding.clarificationQuestion}
              </p>
            </div>
          </div>

          {finding.possibleInterpretations &&
            finding.possibleInterpretations.length > 0 && (
              <div className="ads-subblock">
                <strong className="ads-subblock__label">
                  Possible interpretations
                </strong>
                <ul className="ads-bullet-list">
                  {finding.possibleInterpretations.map((interp, idx) => (
                    <li key={`${idx}-${interp.slice(0, 20)}`}>{interp}</li>
                  ))}
                </ul>
              </div>
            )}

          <div className="ads-subblock">
            <strong className="ads-subblock__label">Source evidence</strong>
            {finding.sourceEvidence.length > 0 ? (
              <div className="ads-stack-sm">
                {finding.sourceEvidence.map((ev, idx) => (
                  <div
                    key={`${idx}-${ev.quote.slice(0, 20)}`}
                    className="ads-evidence-box"
                  >
                    <div className="ads-evidence-box__meta">
                      <span>
                        {ev.requirementId ? (
                          <button
                            type="button"
                            className="ads-ref-chip"
                            onClick={() =>
                              onNavigateToRequirement(ev.requirementId!)
                            }
                          >
                            {ev.requirementId} ↗
                          </button>
                        ) : (
                          <span className="ads-evidence-box__label">
                            Source Quote
                          </span>
                        )}
                      </span>
                      {ev.section && (
                        <span className="ads-evidence-box__section">
                          Section: <code>{ev.section}</code>
                        </span>
                      )}
                    </div>
                    <blockquote className="ads-evidence-box__quote">
                      “{ev.quote}”
                    </blockquote>
                  </div>
                ))}
              </div>
            ) : (
              <p className="ads-muted-empty">
                No verbatim quote verified; finding is anchored by related
                requirement ID only.
              </p>
            )}
          </div>

          {finding.validationNotes && finding.validationNotes.length > 0 && (
            <AdsSectionMessage appearance="warning">
              <strong>Validation notes:</strong>{' '}
              {finding.validationNotes.join(' ')}
            </AdsSectionMessage>
          )}

          {(finding.dismissalReason ||
            finding.resolutionNote ||
            finding.previousDecision) && (
            <div className="ads-decision-note">
              {finding.dismissalReason && (
                <p>
                  <strong>Dismissal reason:</strong> {finding.dismissalReason}
                </p>
              )}
              {finding.resolutionNote && (
                <p>
                  <strong>Resolution note:</strong> {finding.resolutionNote}
                </p>
              )}
              {finding.previousDecision && (
                <p className="ads-text-subtle">
                  <strong>
                    Prior decision (v{finding.previousDecision.pageVersion}):
                  </strong>{' '}
                  {STATUS_LABELS[finding.previousDecision.status]}
                  {finding.previousDecision.dismissalReason
                    ? ` — "${finding.previousDecision.dismissalReason}"`
                    : finding.previousDecision.resolutionNote
                      ? ` — "${finding.previousDecision.resolutionNote}"`
                      : ''}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* Quiet single-row footer: details toggle + ghost triage actions */}
      <div className="ads-intel-card__footer">
        <AdsButton
          appearance="subtle"
          spacing="compact"
          iconBefore={isExpanded ? 'chevron-down' : 'chevron-right'}
          aria-expanded={isExpanded}
          onClick={onToggleExpand}
        >
          {isExpanded ? 'Hide details' : 'Evidence & guidance'}
        </AdsButton>

        {!isReadOnly && (
          <div className="ads-intel-card__actions">
            <AdsButton
              appearance="subtle"
              spacing="compact"
              disabled={isUpdating || finding.status === 'accepted'}
              title="Acknowledge this finding for follow-up without automatically modifying the PRD"
              onClick={() =>
                void onUpdateStatus({
                  analysisId,
                  findingId: finding.id,
                  status: 'accepted',
                }).then((ok) => {
                  if (ok) {
                    onNotify?.({
                      appearance: 'success',
                      title: `${finding.id} marked as Accepted`,
                    });
                  }
                })
              }
            >
              {finding.status === 'accepted' ? 'Accepted' : 'Accept'}
            </AdsButton>

            <AdsButton
              appearance="subtle"
              spacing="compact"
              isSelected={pendingAction === 'dismissed'}
              disabled={isUpdating}
              onClick={() => {
                setPendingAction((prev) =>
                  prev === 'dismissed' ? null : 'dismissed',
                );
                setNoteInput(finding.dismissalReason ?? '');
              }}
            >
              Dismiss
            </AdsButton>

            <AdsButton
              appearance="subtle"
              spacing="compact"
              isSelected={pendingAction === 'resolved'}
              disabled={isUpdating}
              onClick={() => {
                setPendingAction((prev) =>
                  prev === 'resolved' ? null : 'resolved',
                );
                setNoteInput(finding.resolutionNote ?? '');
              }}
            >
              Mark resolved
            </AdsButton>

            {finding.status !== 'open' && (
              <AdsButton
                appearance="link"
                spacing="compact"
                disabled={isUpdating}
                onClick={() => {
                  setPendingAction(null);
                  void onUpdateStatus({
                    analysisId,
                    findingId: finding.id,
                    status: 'open',
                  }).then((ok) => {
                    if (ok) {
                      onNotify?.({
                        appearance: 'info',
                        title: `${finding.id} reopened`,
                      });
                    }
                  });
                }}
              >
                Reopen
              </AdsButton>
            )}
          </div>
        )}
      </div>

      {!isReadOnly && pendingAction && (
        <div className="ads-inline-form ads-intel-card__note-form">
          <div className="ads-field">
            <label htmlFor={noteInputId} className="ads-field__label">
              {pendingAction === 'dismissed'
                ? 'Optional dismissal reason'
                : 'Optional resolution note'}
            </label>
            <input
              id={noteInputId}
              type="text"
              className="ads-input"
              maxLength={1000}
              value={noteInput}
              placeholder={
                pendingAction === 'dismissed'
                  ? 'e.g., Out of scope for MVP'
                  : 'e.g., Clarified with PM in Confluence v4'
              }
              onChange={(event) => setNoteInput(event.target.value)}
            />
          </div>
          <div className="ads-button-row">
            <AdsButton
              appearance="primary"
              spacing="compact"
              isLoading={isUpdating}
              onClick={() => void handleConfirmWithNote(pendingAction)}
            >
              {isUpdating
                ? 'Saving...'
                : pendingAction === 'dismissed'
                  ? 'Confirm Dismiss'
                  : 'Confirm Resolved'}
            </AdsButton>
            <AdsButton
              appearance="subtle"
              spacing="compact"
              disabled={isUpdating}
              onClick={() => {
                setPendingAction(null);
                setNoteInput('');
              }}
            >
              Cancel
            </AdsButton>
          </div>
        </div>
      )}
    </article>
  );
};

export const RequirementsIntelligenceSection: React.FC<
  RequirementsIntelligenceSectionProps
> = ({
  pageStatus,
  page,
  extractionAnalysis,
  intelligence,
  history,
  currentExtractionId,
  isLoadingSaved,
  isAnalysing,
  isRetrying = false,
  isPollDegraded = false,
  jobStatus = 'idle',
  jobStartedAt = null,
  isRefreshingPage,
  updatingFindingId,
  viewingHistoricalVersion,
  reusedCached,
  error,
  focusedFindingId = null,
  onClearFocusedFinding,
  onAnalyse,
  onRefreshSource,
  onUpdateFindingStatus,
  onNavigateToRequirement,
  onViewVersion,
  onDismissError,
  onOpenHelpCentre,
  onNotify,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | FindingCategory>(
    'all',
  );
  const [severityFilter, setSeverityFilter] = useState<'all' | FindingSeverity>(
    'all',
  );
  const [confidenceFilter, setConfidenceFilter] = useState<
    'all' | FindingConfidence
  >('all');
  const [statusFilter, setStatusFilter] = useState<'all' | FindingStatus>(
    'all',
  );
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [showRawJson, setShowRawJson] = useState(false);

  const searchInputId = useId();
  const confSelectId = useId();
  const statusSelectId = useId();

  useEffect(() => {
    if (!focusedFindingId) {
      return;
    }
    setSearchQuery('');
    setCategoryFilter('all');
    setSeverityFilter('all');
    setConfidenceFilter('all');
    setStatusFilter('all');
    setExpandedIds((prev) => ({
      ...prev,
      [focusedFindingId]: true,
    }));
    const timer = setTimeout(() => {
      const targetEl = document.getElementById(`finding-${focusedFindingId}`);
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 60);
    return () => clearTimeout(timer);
  }, [focusedFindingId]);

  const hasExtraction = Boolean(extractionAnalysis);
  const isExtractionStale = Boolean(
    page &&
      extractionAnalysis &&
      page.version.number !== extractionAnalysis.pageVersion,
  );
  const isIntelligenceStale = Boolean(
    intelligence &&
      !viewingHistoricalVersion &&
      ((page && intelligence.source.pageVersion !== page.version.number) ||
        (currentExtractionId &&
          intelligence.source.extractionId !== currentExtractionId)),
  );

  const canAnalyse =
    !isAnalysing &&
    !isRefreshingPage &&
    pageStatus === 'success' &&
    Boolean(page && !page.body.isEmpty) &&
    hasExtraction &&
    !isExtractionStale;

  const filteredFindings = useMemo(() => {
    if (!intelligence) {
      return [];
    }
    const needle = searchQuery.trim().toLowerCase();
    return intelligence.findings.filter((finding) => {
      if (categoryFilter !== 'all' && finding.category !== categoryFilter) {
        return false;
      }
      if (severityFilter !== 'all' && finding.severity !== severityFilter) {
        return false;
      }
      if (
        confidenceFilter !== 'all' &&
        finding.confidence !== confidenceFilter
      ) {
        return false;
      }
      if (statusFilter !== 'all' && finding.status !== statusFilter) {
        return false;
      }
      if (needle) {
        const hay = `${finding.id} ${finding.title} ${finding.description} ${finding.recommendation}`.toLowerCase();
        if (!hay.includes(needle)) {
          return false;
        }
      }
      return true;
    });
  }, [
    categoryFilter,
    confidenceFilter,
    intelligence,
    searchQuery,
    severityFilter,
    statusFilter,
  ]);

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    categoryFilter !== 'all' ||
    severityFilter !== 'all' ||
    confidenceFilter !== 'all' ||
    statusFilter !== 'all';

  const resetFilters = () => {
    setSearchQuery('');
    setCategoryFilter('all');
    setSeverityFilter('all');
    setConfidenceFilter('all');
    setStatusFilter('all');
  };

  const setAllFindingsExpanded = (expanded: boolean) => {
    if (!intelligence) {
      return;
    }
    const next: Record<string, boolean> = {};
    for (const f of intelligence.findings) {
      next[f.id] = expanded;
    }
    setExpandedIds(next);
  };

  const toggleExpand = (findingId: string) => {
    setExpandedIds((prev) => ({
      ...prev,
      [findingId]: !prev[findingId],
    }));
  };

  let statusLabel = 'Not started';
  let statusAppearance: AdsLozengeAppearance = 'default';
  if (isAnalysing) {
    statusLabel = 'In progress';
    statusAppearance = 'inprogress';
  } else if (isLoadingSaved) {
    statusLabel = 'Loading';
    statusAppearance = 'inprogress';
  } else if (!hasExtraction) {
    statusLabel = 'Extraction required';
    statusAppearance = 'default';
  } else if (isExtractionStale) {
    statusLabel = 'Extraction stale';
    statusAppearance = 'moved';
  } else if (intelligence && isIntelligenceStale) {
    statusLabel = `Stale · v${intelligence.source.pageVersion}`;
    statusAppearance = 'moved';
  } else if (intelligence) {
    statusLabel = `${intelligence.analysisSummary.totalFindings} Findings · v${intelligence.source.pageVersion}`;
    statusAppearance = 'success';
  }

  const generatedAtLabel = formatTimestamp(intelligence?.generatedAt);
  const tokenSummary = formatTokenUsage(intelligence?.usage);

  const totalFindingsCount = intelligence?.findings.length ?? 0;
  const addressedCount = intelligence
    ? intelligence.findings.filter((f) => f.status !== 'open').length
    : 0;
  const triagePct =
    totalFindingsCount > 0
      ? Math.round((addressedCount / totalFindingsCount) * 100)
      : 0;

  const categoryCards: Array<{
    key: FindingCategory;
    label: string;
    count: number;
  }> = intelligence
    ? [
        {
          key: 'missing_requirement',
          label: 'Missing Requirements',
          count: intelligence.categorySummary.missing_requirements,
        },
        {
          key: 'ambiguity',
          label: 'Ambiguities',
          count: intelligence.categorySummary.ambiguities,
        },
        {
          key: 'conflict',
          label: 'Conflicts',
          count: intelligence.categorySummary.conflicts,
        },
        {
          key: 'incomplete_acceptance_criteria',
          label: 'Incomplete AC',
          count: intelligence.categorySummary.incomplete_acceptance_criteria,
        },
        {
          key: 'unanswered_question',
          label: 'Unanswered Questions',
          count: intelligence.categorySummary.unanswered_questions,
        },
        {
          key: 'risk',
          label: 'Potential Risks',
          count: intelligence.categorySummary.risks,
        },
      ]
    : [];

  return (
    <section
      id="section-panel-requirements-intelligence"
      className="ads-workspace-section ads-intel-section"
      aria-labelledby="section-requirements-intelligence-heading"
      aria-busy={isAnalysing || isLoadingSaved}
    >
      <AdsPageHeader
        title="Requirements Intelligence"
        titleId="section-requirements-intelligence-heading"
        subtitle={
          <span className="ads-inline-meta">
            <span>
              Advisory observations cross-checked against extracted requirements
              and PRD evidence.
            </span>
            <AdsHelpHint
              topic="severity"
              label="Severity"
              onOpenHelpCentre={onOpenHelpCentre}
            />
            <AdsHelpHint
              topic="confidence"
              label="Confidence"
              onOpenHelpCentre={onOpenHelpCentre}
            />
          </span>
        }
        lozenges={
          <>
            <AdsLozenge appearance={statusAppearance}>{statusLabel}</AdsLozenge>
            {intelligence?.isMock && (
              <AdsLozenge appearance="moved">Mock AI Output</AdsLozenge>
            )}
            {viewingHistoricalVersion && (
              <AdsLozenge appearance="inprogress">
                Historical Snapshot
              </AdsLozenge>
            )}
          </>
        }
        actions={
          <>
            {intelligence && (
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
              {isRefreshingPage ? 'Refreshing...' : 'Refresh Source PRD'}
            </AdsButton>

            {intelligence ? (
              <AdsButton
                appearance="primary"
                spacing="compact"
                iconBefore="sparkle"
                isLoading={isAnalysing}
                onClick={() => onAnalyse({ forceReanalyse: true })}
                disabled={!canAnalyse}
              >
                {isAnalysing ? 'Analysing...' : 'Re-analyse'}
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
                {isAnalysing ? 'Analysing...' : 'Analyse Requirements'}
              </AdsButton>
            )}
          </>
        }
      />

      {isAnalysing && (
        <AdsAiProcessingPanel
          title={
            isRetrying
              ? 'Retrying requirements intelligence'
              : intelligence
                ? 'Refreshing requirements intelligence'
                : 'Analysing requirements intelligence'
          }
          subtitle="Cross-checking extracted requirements against the PRD in Forge background processing with source evidence verification."
          backendStatus={jobStatus === 'idle' ? 'running' : jobStatus}
          stages={INTELLIGENCE_PROCESSING_STAGES}
          startedAt={jobStartedAt}
          isRetrying={isRetrying}
          isPollDegraded={isPollDegraded}
          preservedNote={
            intelligence
              ? `Your previously saved findings (v${intelligence.source.pageVersion}) and triage decisions remain preserved below until this run completes.`
              : undefined
          }
          contextMeta={
            (page || extractionAnalysis) && (
              <>
                <span>
                  <strong>Target PRD:</strong>{' '}
                  {page?.title ?? extractionAnalysis?.pageTitle}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  <strong>Requirements:</strong>{' '}
                  {extractionAnalysis?.extraction.requirements.length ?? 0}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  <strong>Version:</strong>{' '}
                  <code>
                    v{page?.version.number ?? extractionAnalysis?.pageVersion}
                  </code>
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
              {canRetryIntelligenceError(error) && (
                <AdsButton
                  appearance="primary"
                  spacing="compact"
                  iconBefore="refresh"
                  isLoading={isAnalysing}
                  disabled={!canAnalyse}
                  onClick={() =>
                    onAnalyse({
                      forceReanalyse: Boolean(intelligence),
                      isRetry: true,
                    })
                  }
                >
                  {isAnalysing ? 'Retrying...' : 'Retry Analysis'}
                </AdsButton>
              )}
              {(error.code === 'CONFLUENCE_FETCH_FAILED' ||
                error.code === 'VERSION_CONFLICT' ||
                error.code === 'STALE_EXTRACTION' ||
                error.code === 'EMPTY_PRD') && (
                <AdsButton
                  appearance="default"
                  spacing="compact"
                  iconBefore="refresh"
                  isLoading={isRefreshingPage}
                  disabled={isAnalysing || isRefreshingPage}
                  onClick={onRefreshSource}
                >
                  Refresh Source PRD
                </AdsButton>
              )}
            </>
          }
        >
          <p>{error.message}</p>
          {ERROR_GUIDANCE[error.code] && (
            <p className="ads-text-subtle">{ERROR_GUIDANCE[error.code]}</p>
          )}
          {intelligence && (
            <p className="ads-text-subtle">
              Your previously saved intelligence findings (v
              {intelligence.source.pageVersion}) remain preserved.
            </p>
          )}
          {typeof error.httpStatus === 'number' && (
            <p>
              <AdsLozenge appearance="removed">HTTP {error.httpStatus}</AdsLozenge>
            </p>
          )}
        </AdsSectionMessage>
      )}

      {!isAnalysing && !hasExtraction && (
        <AdsEmptyState
          icon="list"
          heading="Extract Requirements First"
          description={
            <>
              The PRD must be analysed in the{' '}
              <strong>Requirements Extraction</strong> section before
              Requirements Intelligence can evaluate gaps, ambiguities,
              conflicts, and risks.
            </>
          }
        />
      )}

      {!isAnalysing && isExtractionStale && page && extractionAnalysis && (
        <AdsSectionMessage
          appearance="warning"
          title="Stale Phase 3 Extraction Warning"
        >
          Your saved requirements extraction is from page{' '}
          <strong>v{extractionAnalysis.pageVersion}</strong>, whereas the
          current Confluence PRD is <strong>v{page.version.number}</strong>.
          Refresh and re-extract requirements in{' '}
          <strong>Requirements Extraction</strong> before running a new
          intelligence analysis.
        </AdsSectionMessage>
      )}

      {!isAnalysing && isLoadingSaved && !intelligence && (
        <AdsSectionSkeleton
          label="Checking saved requirements intelligence..."
          description="Looking up previously persisted intelligence findings and triage decisions in Forge storage."
          rows={2}
        />
      )}

      {!isAnalysing &&
        !isLoadingSaved &&
        !intelligence &&
        hasExtraction &&
        !isExtractionStale && (
          <AdsEmptyState
            illustration="find-gaps"
            heading="Ready to run Requirements Intelligence"
            description="Identify missing requirements, ambiguous statements, contradictions, incomplete acceptance criteria, unanswered product questions, and evidence-backed risks before Engineering, Design, and QA handoff."
            meta={
              <div className="ads-inline-meta">
                <span>
                  <strong>Target PRD:</strong>{' '}
                  {page?.title ?? extractionAnalysis?.pageTitle}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  <strong>Extracted Requirements:</strong>{' '}
                  {extractionAnalysis?.extraction.requirements.length ?? 0}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  <strong>Source Version:</strong>{' '}
                  <code>v{extractionAnalysis?.pageVersion}</code>
                </span>
              </div>
            }
            primaryAction={
              <AdsButton
                appearance="primary"
                iconBefore="sparkle"
                onClick={() => onAnalyse({ forceReanalyse: false })}
                disabled={!canAnalyse}
              >
                Analyse Requirements
              </AdsButton>
            }
          />
        )}

      {intelligence && (
        <div
          className={`ads-intel-body ${isAnalysing ? 'ads-req-preserved-wrap' : ''}`.trim()}
        >
          {isAnalysing && (
            <div className="ads-req-preserved-header">
              <span>
                <strong>Previous intelligence preserved</strong> · Showing saved
                findings from Confluence{' '}
                <code>v{intelligence.source.pageVersion}</code> while the new
                run completes.
              </span>
              <AdsLozenge appearance="default">Saved snapshot</AdsLozenge>
            </div>
          )}
          <div
            className={
              isAnalysing
                ? 'ads-intel-body ads-req-preserved-body'
                : 'ads-intel-body'
            }
          >
          {viewingHistoricalVersion && (
            <AdsSectionMessage
              appearance="information"
              title={`Viewing Archived Analysis Snapshot (${intelligence.analysisId})`}
              actions={
                <AdsButton
                  appearance="default"
                  spacing="compact"
                  onClick={() => onViewVersion(null)}
                >
                  Return to Latest Analysis
                </AdsButton>
              }
            >
              Historical snapshots are preserved read-only alongside their
              recorded triage decisions.
            </AdsSectionMessage>
          )}

          {isIntelligenceStale && !isExtractionStale && (
            <AdsSectionMessage
              appearance="warning"
              title="Requirements Extraction Updated"
              actions={
                <AdsButton
                  appearance="primary"
                  spacing="compact"
                  onClick={() => onAnalyse({ forceReanalyse: true })}
                  disabled={!canAnalyse}
                >
                  Re-analyse
                </AdsButton>
              }
            >
              These findings were generated from an earlier extraction (
              <code>v{intelligence.source.pageVersion}</code>). Click{' '}
              <strong>Re-analyse</strong> to generate updated findings for the
              current requirements while preserving your decision history.
            </AdsSectionMessage>
          )}

          {showRawJson && (
            <div className="ads-raw-panel">
              <div className="ads-raw-panel__head">
                <strong>Raw Validated Intelligence JSON</strong>
                <span className="ads-text-subtle">
                  Schema v{intelligence.schemaVersion} · Analysis{' '}
                  {intelligence.analysisId}
                </span>
              </div>
              <pre className="ads-code-block">
                <code>
                  {JSON.stringify(toRawDocumentJson(intelligence), null, 2)}
                </code>
              </pre>
            </div>
          )}

          {/* Compact Overview + Triage Progress */}
          <div className="ads-intel-overview-card">
            <p className="ads-intel-overview-card__text">
              {intelligence.analysisSummary.overview}
            </p>
            <div className="ads-intel-overview-card__footer">
              <span className="ads-intel-advisory">
                <AdsIcon name="info" size="small" />
                <span>
                  Findings are advisory observations and never edit your
                  Confluence PRD automatically.
                </span>
              </span>
              {totalFindingsCount > 0 && (
                <div className="ads-ov-progress-summary">
                  <span className="ads-intel-triage-label">
                    {addressedCount}/{totalFindingsCount} triaged ({triagePct}%)
                  </span>
                  <progress
                    className={`ads-ov-progress-bar ${
                      addressedCount === totalFindingsCount
                        ? 'ads-ov-progress-bar--complete'
                        : ''
                    }`}
                    value={addressedCount}
                    max={totalFindingsCount}
                    aria-label="Finding triage progress"
                    aria-valuetext={`${addressedCount} of ${totalFindingsCount} findings triaged`}
                  />
                </div>
              )}
            </div>
          </div>

          {/* Clickable Severity KPI Tiles */}
          <div
            className="ads-intel-stats"
            aria-label="Intelligence severity summary"
          >
            <button
              type="button"
              aria-pressed={severityFilter === 'all'}
              className={`ads-ov-stat ${
                severityFilter === 'all' ? 'ads-req-stat--active' : ''
              }`}
              onClick={() => setSeverityFilter('all')}
            >
              <span className="ads-ov-stat__label">Total findings</span>
              <span className="ads-ov-stat__value">
                {intelligence.analysisSummary.totalFindings}
              </span>
              <span className="ads-ov-stat__caption">All severities</span>
            </button>

            <button
              type="button"
              aria-pressed={severityFilter === 'critical'}
              className={`ads-ov-stat ads-intel-stat--critical ${
                severityFilter === 'critical' ? 'ads-intel-stat--selected' : ''
              }`}
              onClick={() =>
                setSeverityFilter((prev) =>
                  prev === 'critical' ? 'all' : 'critical',
                )
              }
            >
              <span className="ads-ov-stat__label">Critical</span>
              <span className="ads-ov-stat__value ads-intel-val--danger">
                {intelligence.analysisSummary.criticalFindings}
              </span>
              <span className="ads-ov-stat__caption">Immediate review</span>
            </button>

            <button
              type="button"
              aria-pressed={severityFilter === 'high'}
              className={`ads-ov-stat ads-intel-stat--high ${
                severityFilter === 'high' ? 'ads-intel-stat--selected' : ''
              }`}
              onClick={() =>
                setSeverityFilter((prev) => (prev === 'high' ? 'all' : 'high'))
              }
            >
              <span className="ads-ov-stat__label">High</span>
              <span className="ads-ov-stat__value ads-intel-val--warning">
                {intelligence.analysisSummary.highFindings}
              </span>
              <span className="ads-ov-stat__caption">High priority</span>
            </button>

            <button
              type="button"
              aria-pressed={severityFilter === 'medium'}
              className={`ads-ov-stat ${
                severityFilter === 'medium' ? 'ads-intel-stat--selected' : ''
              }`}
              onClick={() =>
                setSeverityFilter((prev) =>
                  prev === 'medium' ? 'all' : 'medium',
                )
              }
            >
              <span className="ads-ov-stat__label">Medium</span>
              <span className="ads-ov-stat__value">
                {intelligence.analysisSummary.mediumFindings}
              </span>
              <span className="ads-ov-stat__caption">Clarify soon</span>
            </button>

            <button
              type="button"
              aria-pressed={severityFilter === 'low'}
              className={`ads-ov-stat ${
                severityFilter === 'low' ? 'ads-intel-stat--selected' : ''
              }`}
              onClick={() =>
                setSeverityFilter((prev) => (prev === 'low' ? 'all' : 'low'))
              }
            >
              <span className="ads-ov-stat__label">Low</span>
              <span className="ads-ov-stat__value">
                {intelligence.analysisSummary.lowFindings}
              </span>
              <span className="ads-ov-stat__caption">Minor polish</span>
            </button>
          </div>

          {/* Compact Category Pill Row */}
          <div
            className="ads-tab-pills"
            role="group"
            aria-label="Intelligence category breakdown"
          >
            <button
              type="button"
              aria-pressed={categoryFilter === 'all'}
              className={`ads-tab-pill ${
                categoryFilter === 'all' ? 'ads-tab-pill--active' : ''
              }`}
              onClick={() => setCategoryFilter('all')}
            >
              <span>All categories</span>
              <span className="ads-tab-pill__count">
                {intelligence.analysisSummary.totalFindings}
              </span>
            </button>
            {categoryCards.map((cat) => {
              const isSelected = categoryFilter === cat.key;
              return (
                <button
                  key={cat.key}
                  type="button"
                  aria-pressed={isSelected}
                  className={`ads-tab-pill ${
                    isSelected ? 'ads-tab-pill--active' : ''
                  } ${cat.count === 0 ? 'ads-tab-pill--zero' : ''}`}
                  onClick={() =>
                    setCategoryFilter((prev) =>
                      prev === cat.key ? 'all' : cat.key,
                    )
                  }
                >
                  <span>{cat.label}</span>
                  <span className="ads-tab-pill__count">{cat.count}</span>
                </button>
              );
            })}
          </div>

          {/* Sleek Single-row Filter Bar */}
          {intelligence.findings.length > 0 && (
            <div
              className="ads-inline-toolbar"
              aria-label="Filter intelligence findings"
            >
              <div className="ads-input-with-icon ads-inline-toolbar__search">
                <span className="ads-input-with-icon__icon" aria-hidden="true">
                  <AdsIcon name="search" size="small" />
                </span>
                <label htmlFor={searchInputId} className="ads-sr-only">
                  Search findings
                </label>
                <input
                  id={searchInputId}
                  type="text"
                  className="ads-input ads-input--with-icon ads-inline-toolbar__input"
                  placeholder="Search ID, title, or guidance..."
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                />
              </div>

              <label htmlFor={confSelectId} className="ads-sr-only">
                Confidence
              </label>
              <select
                id={confSelectId}
                className="ads-select ads-inline-toolbar__select"
                value={confidenceFilter}
                onChange={(event) =>
                  setConfidenceFilter(
                    event.target.value as 'all' | FindingConfidence,
                  )
                }
              >
                <option value="all">All confidence</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>

              <label htmlFor={statusSelectId} className="ads-sr-only">
                Status
              </label>
              <select
                id={statusSelectId}
                className="ads-select ads-inline-toolbar__select"
                value={statusFilter}
                onChange={(event) =>
                  setStatusFilter(event.target.value as 'all' | FindingStatus)
                }
              >
                <option value="all">All statuses</option>
                <option value="open">Open</option>
                <option value="accepted">Accepted</option>
                <option value="dismissed">Dismissed</option>
                <option value="resolved">Resolved</option>
              </select>

              <div className="ads-inline-toolbar__right">
                <span className="ads-inline-toolbar__count">
                  {filteredFindings.length}/{intelligence.findings.length}
                </span>
                <AdsButton
                  appearance="subtle"
                  spacing="compact"
                  onClick={() => setAllFindingsExpanded(true)}
                >
                  Expand all
                </AdsButton>
                <AdsButton
                  appearance="subtle"
                  spacing="compact"
                  onClick={() => setAllFindingsExpanded(false)}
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

          {/* Findings List */}
          {intelligence.findings.length === 0 ? (
            <AdsEmptyState
              icon="check-circle"
              heading="No Intelligence Findings Raised"
              description="The intelligence engine did not detect grounded gaps, ambiguities, conflicts, or risks for this extraction."
            />
          ) : filteredFindings.length === 0 ? (
            <AdsEmptyState
              icon="filter"
              heading="No findings match the current filters"
              description={`Clear or adjust your filters to view all ${intelligence.findings.length} findings.`}
              primaryAction={
                <AdsButton appearance="default" onClick={resetFilters}>
                  Reset filters
                </AdsButton>
              }
            />
          ) : (
            <div className="ads-intel-list">
              {filteredFindings.map((finding) => (
                <FindingCard
                  key={finding.id}
                  finding={finding}
                  analysisId={intelligence.analysisId}
                  isExpanded={Boolean(expandedIds[finding.id])}
                  isHighlighted={focusedFindingId === finding.id}
                  isUpdating={updatingFindingId === finding.id}
                  isReadOnly={viewingHistoricalVersion}
                  onClearHighlight={onClearFocusedFinding}
                  onToggleExpand={() => toggleExpand(finding.id)}
                  onNavigateToRequirement={onNavigateToRequirement}
                  onUpdateStatus={onUpdateFindingStatus}
                  onNotify={onNotify}
                />
              ))}
            </div>
          )}

          {/* Discreet footer metadata & history */}
          <div className="ads-intel-footer-meta">
            <AdsMetadataStrip
              collapsible={true}
              summaryLabel="Analysis & model metadata"
              defaultExpanded={false}
              items={[
                { label: 'Provider', value: intelligence.provider, isCode: true },
                { label: 'Model', value: intelligence.model, isCode: true },
                {
                  label: 'Source Version',
                  value: `v${intelligence.source.pageVersion}`,
                  isCode: true,
                },
                {
                  label: 'Extraction',
                  value: intelligence.source.extractionId,
                  isCode: true,
                },
                {
                  label: 'Schema',
                  value: `v${intelligence.schemaVersion}`,
                  isCode: true,
                },
                ...(generatedAtLabel
                  ? [{ label: 'Generated', value: generatedAtLabel }]
                  : []),
                ...(reusedCached && !viewingHistoricalVersion
                  ? [{ label: 'Source', value: 'Saved Forge storage' }]
                  : []),
                ...(tokenSummary ? [{ label: 'Tokens', value: tokenSummary }] : []),
              ]}
            />

            {history.length > 0 && (
              <AdsDisclosure
                title={`Analysis history (${history.length} saved ${
                  history.length === 1 ? 'version' : 'versions'
                })`}
              >
                <div className="ads-intel-history">
                  {history.map((entry) => {
                    const isCurrentViewed =
                      entry.analysisId === intelligence.analysisId;
                    return (
                      <div
                        key={entry.analysisId}
                        className="ads-intel-history__row"
                      >
                        <div className="ads-intel-history__meta">
                          <code>{entry.analysisId}</code>
                          <AdsLozenge appearance="default">
                            v{entry.pageVersion}
                          </AdsLozenge>
                          <span>{formatTimestamp(entry.generatedAt)}</span>
                          <span className="ads-text-subtle">
                            {entry.totalFindings} findings · {entry.openCount}{' '}
                            open · {entry.resolvedCount} resolved
                          </span>
                        </div>
                        <AdsButton
                          appearance={isCurrentViewed ? 'subtle' : 'link'}
                          spacing="compact"
                          disabled={isCurrentViewed}
                          onClick={() => onViewVersion(entry.analysisId)}
                        >
                          {isCurrentViewed ? 'Viewing' : 'View Snapshot'}
                        </AdsButton>
                      </div>
                    );
                  })}
                </div>
              </AdsDisclosure>
            )}
          </div>
          </div>
        </div>
      )}
    </section>
  );
};
