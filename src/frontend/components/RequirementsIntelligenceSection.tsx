import React, { useEffect, useId, useMemo, useState } from 'react';
import type { CurrentPageStatus } from '../hooks/useCurrentPage';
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

interface RequirementsIntelligenceSectionProps {
  pageStatus: CurrentPageStatus;
  page: ConfluencePageData | null;
  extractionAnalysis: StoredPrdAnalysis | null;
  intelligence: StoredRequirementsIntelligence | null;
  history: IntelligenceHistoryEntry[];
  currentExtractionId: string | null;
  isLoadingSaved: boolean;
  isAnalysing: boolean;
  isRefreshingPage: boolean;
  updatingFindingId: string | null;
  viewingHistoricalVersion: boolean;
  reusedCached: boolean;
  error: IntelligenceError | null;
  focusedFindingId?: string | null;
  onClearFocusedFinding?: () => void;
  onAnalyse: (options?: { forceReanalyse?: boolean }) => void;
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

const CATEGORY_LABELS: Record<FindingCategory, string> = {
  missing_requirement: 'Missing Requirement',
  ambiguity: 'Ambiguity',
  conflict: 'Conflict',
  incomplete_acceptance_criteria: 'Incomplete Acceptance Criteria',
  unanswered_question: 'Unanswered Question',
  risk: 'Potential Risk',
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
      className={`ads-finding-card ads-finding-card--sev-${finding.severity} ads-finding-card--status-${finding.status} ${isHighlighted ? 'ads-item-row--highlighted' : ''
        }`}
    >
      <div className="ads-item-row__header">
        <div className="ads-item-row__title-group">
          <code className="ads-id-tag">{finding.id}</code>
          <h4 className="ads-item-row__title">{finding.title}</h4>
          {isHighlighted && (
            <AdsLozenge appearance="inprogress">
              Linked from Team Lens
            </AdsLozenge>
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
          <AdsLozenge
            appearance={severityMeta.appearance}
            isBold={severityMeta.isBold}
            icon={severityMeta.icon}
          >
            {severityMeta.label} severity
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

      <div className="ads-item-row__meta-line">
        <span>{CATEGORY_LABELS[finding.category]}</span>
        <span aria-hidden="true">·</span>
        <span>Confidence: {CONFIDENCE_LABELS[finding.confidence]}</span>
      </div>

      <p className="ads-item-row__description">{finding.description}</p>

      <div className="ads-finding-card__meta-row">
        <div className="ads-chip-group">
          <span className="ads-chip-group__label">Related Requirements:</span>
          {finding.relatedRequirementIds.length > 0 ? (
            finding.relatedRequirementIds.map((reqId) => (
              <button
                key={reqId}
                type="button"
                className="ads-ref-chip"
                onClick={() => onNavigateToRequirement(reqId)}
                title={`Jump to ${reqId} in Requirements Extraction`}
              >
                {reqId} ↗
              </button>
            ))
          ) : (
            <span className="ads-muted-empty">Document-level observation</span>
          )}
        </div>

        <AdsButton
          appearance="link"
          spacing="compact"
          iconAfter={isExpanded ? 'chevron-down' : 'chevron-right'}
          aria-expanded={isExpanded}
          onClick={onToggleExpand}
        >
          {isExpanded ? 'Hide Details' : 'Inspect Evidence & Guidance'}
        </AdsButton>
      </div>

      {isExpanded && (
        <div className="ads-finding-card__details">
          <div className="ads-detail-columns">
            <div className="ads-detail-block">
              <div className="ads-detail-block__label">Why It Matters</div>
              <p className="ads-detail-block__text">{finding.whyItMatters}</p>
            </div>
            <div className="ads-detail-block">
              <div className="ads-detail-block__label">Potential Impact</div>
              <p className="ads-detail-block__text">{finding.impact}</p>
            </div>
            <div className="ads-detail-block">
              <div className="ads-detail-block__label">Recommended Action</div>
              <p className="ads-detail-block__text">{finding.recommendation}</p>
            </div>
            <div className="ads-detail-block ads-detail-block--highlight">
              <div className="ads-detail-block__label">
                Clarification Question for Product Owner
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
                  Possible Interpretations
                </strong>
                <ul className="ads-bullet-list">
                  {finding.possibleInterpretations.map((interp, idx) => (
                    <li key={`${idx}-${interp.slice(0, 20)}`}>{interp}</li>
                  ))}
                </ul>
              </div>
            )}

          <div className="ads-subblock">
            <strong className="ads-subblock__label">Source Evidence</strong>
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
              <strong>Validation Notes:</strong>{' '}
              {finding.validationNotes.join(' ')}
            </AdsSectionMessage>
          )}

          {(finding.dismissalReason ||
            finding.resolutionNote ||
            finding.previousDecision) && (
              <div className="ads-decision-note">
                {finding.dismissalReason && (
                  <p>
                    <strong>Dismissal Reason:</strong> {finding.dismissalReason}
                  </p>
                )}
                {finding.resolutionNote && (
                  <p>
                    <strong>Resolution Note:</strong> {finding.resolutionNote}
                  </p>
                )}
                {finding.previousDecision && (
                  <p className="ads-text-subtle">
                    <strong>
                      Prior Decision (v{finding.previousDecision.pageVersion}):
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

      {!isReadOnly && (
        <div className="ads-finding-card__actions">
          <div className="ads-button-row">
            <AdsButton
              appearance="default"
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
              appearance="default"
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
              appearance="default"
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
              Mark as Resolved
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

          {pendingAction && (
            <div className="ads-inline-form">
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
    const catSelectId = useId();
    const sevSelectId = useId();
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
            label: 'Incomplete Acceptance Criteria',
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
        className="ads-workspace-section"
        aria-labelledby="section-requirements-intelligence-heading"
        aria-busy={isAnalysing || isLoadingSaved}
      >
        <AdsPageHeader
          title="Requirements Intelligence"
          titleId="section-requirements-intelligence-heading"
          subtitle={
            <span className="ads-inline-meta">
              <span>
                Cross-checks extracted requirements against the source PRD to
                surface gaps, ambiguities, conflicts, and risks.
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
              <AdsButton
                appearance="default"
                spacing="compact"
                iconBefore="refresh"
                onClick={onRefreshSource}
                isLoading={isRefreshingPage}
                disabled={isAnalysing || isRefreshingPage || pageStatus === 'loading'}
              >
                {isRefreshingPage ? 'Refreshing PRD...' : 'Refresh Source PRD'}
              </AdsButton>

              {intelligence ? (
                <>
                  <AdsButton
                    appearance="default"
                    spacing="compact"
                    iconBefore="code"
                    onClick={() => setShowRawJson((prev) => !prev)}
                    disabled={isAnalysing}
                  >
                    {showRawJson
                      ? 'Hide Raw Analysis JSON'
                      : 'View Raw Analysis JSON'}
                  </AdsButton>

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
                  {isAnalysing ? 'Analysing...' : 'Analyse Requirements'}
                </AdsButton>
              )}
            </>
          }
        />

        {isAnalysing && (
          <>
            <AdsSectionMessage
              appearance="information"
              title="Analysing extracted requirements and source PRD context..."
            >
              Evaluating missing requirements, ambiguities, conflicts, incomplete
              acceptance criteria, unanswered product questions, and risks with
              evidence validation.
            </AdsSectionMessage>
            <AdsSectionSkeleton label="Running intelligence analysis" rows={3} />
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
          <div className="ads-stack-lg">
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

            <AdsSectionMessage appearance="information">
              <strong>Advisory Principle:</strong> Findings distinguish AI
              observations and clarification opportunities from confirmed PRD
              defects. Accepting a finding acknowledges it for review and never
              modifies your Confluence PRD automatically.
            </AdsSectionMessage>

            <AdsMetadataStrip
              collapsible={true}
              summaryLabel="Analysis & Model Metadata"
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

            {/* Severity Overview */}
            <div className="ads-intel-summary">
              <p className="ads-prose">{intelligence.analysisSummary.overview}</p>
              <div
                className="ads-kpi-strip"
                aria-label="Intelligence severity summary"
              >
                <div className="ads-kpi">
                  <span className="ads-kpi__value">
                    {intelligence.analysisSummary.totalFindings}
                  </span>
                  <span className="ads-kpi__label">Total Findings</span>
                </div>
                <div className="ads-kpi ads-kpi--danger">
                  <span className="ads-kpi__value">
                    {intelligence.analysisSummary.criticalFindings}
                  </span>
                  <span className="ads-kpi__label">Critical</span>
                </div>
                <div className="ads-kpi ads-kpi--high">
                  <span className="ads-kpi__value">
                    {intelligence.analysisSummary.highFindings}
                  </span>
                  <span className="ads-kpi__label">High</span>
                </div>
                <div className="ads-kpi ads-kpi--warning">
                  <span className="ads-kpi__value">
                    {intelligence.analysisSummary.mediumFindings}
                  </span>
                  <span className="ads-kpi__label">Medium</span>
                </div>
                <div className="ads-kpi">
                  <span className="ads-kpi__value">
                    {intelligence.analysisSummary.lowFindings}
                  </span>
                  <span className="ads-kpi__label">Low</span>
                </div>
              </div>
            </div>

            {/* Category Breakdown */}
            <div
              className="ads-category-strip"
              aria-label="Intelligence category breakdown"
            >
              {categoryCards.map((cat) => {
                const isSelected = categoryFilter === cat.key;
                return (
                  <button
                    key={cat.key}
                    type="button"
                    aria-pressed={isSelected}
                    className={`ads-category-chip ${isSelected ? 'ads-category-chip--selected' : ''
                      }`}
                    onClick={() =>
                      setCategoryFilter((prev) =>
                        prev === cat.key ? 'all' : cat.key,
                      )
                    }
                  >
                    <span className="ads-category-chip__count">{cat.count}</span>
                    <span className="ads-category-chip__label">{cat.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Filter Toolbar */}
            <div className="ads-filter-bar" aria-label="Filter intelligence findings">
              <div className="ads-field ads-filter-bar__search">
                <label htmlFor={searchInputId} className="ads-field__label">
                  Search findings
                </label>
                <div className="ads-input-with-icon">
                  <span className="ads-input-with-icon__icon" aria-hidden="true">
                    <AdsIcon name="search" size="small" />
                  </span>
                  <input
                    id={searchInputId}
                    type="text"
                    className="ads-input ads-input--with-icon"
                    placeholder="Filter by ID, title, or guidance..."
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                  />
                </div>
              </div>

              <div className="ads-field ads-filter-bar__field">
                <label htmlFor={catSelectId} className="ads-field__label">
                  Category
                </label>
                <select
                  id={catSelectId}
                  className="ads-select"
                  value={categoryFilter}
                  onChange={(event) =>
                    setCategoryFilter(
                      event.target.value as 'all' | FindingCategory,
                    )
                  }
                >
                  <option value="all">All Categories</option>
                  <option value="missing_requirement">Missing Requirements</option>
                  <option value="ambiguity">Ambiguities</option>
                  <option value="conflict">Conflicts</option>
                  <option value="incomplete_acceptance_criteria">
                    Incomplete Acceptance Criteria
                  </option>
                  <option value="unanswered_question">Unanswered Questions</option>
                  <option value="risk">Potential Risks</option>
                </select>
              </div>

              <div className="ads-field ads-filter-bar__field">
                <label htmlFor={sevSelectId} className="ads-field__label">
                  Severity
                </label>
                <select
                  id={sevSelectId}
                  className="ads-select"
                  value={severityFilter}
                  onChange={(event) =>
                    setSeverityFilter(
                      event.target.value as 'all' | FindingSeverity,
                    )
                  }
                >
                  <option value="all">All Severities</option>
                  <option value="critical">Critical</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </div>

              <div className="ads-field ads-filter-bar__field">
                <label htmlFor={confSelectId} className="ads-field__label">
                  Confidence
                </label>
                <select
                  id={confSelectId}
                  className="ads-select"
                  value={confidenceFilter}
                  onChange={(event) =>
                    setConfidenceFilter(
                      event.target.value as 'all' | FindingConfidence,
                    )
                  }
                >
                  <option value="all">All Confidence Levels</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </div>

              <div className="ads-field ads-filter-bar__field">
                <label htmlFor={statusSelectId} className="ads-field__label">
                  Status
                </label>
                <select
                  id={statusSelectId}
                  className="ads-select"
                  value={statusFilter}
                  onChange={(event) =>
                    setStatusFilter(event.target.value as 'all' | FindingStatus)
                  }
                >
                  <option value="all">All Statuses</option>
                  <option value="open">Open</option>
                  <option value="accepted">Accepted</option>
                  <option value="dismissed">Dismissed</option>
                  <option value="resolved">Resolved</option>
                </select>
              </div>

              <div className="ads-filter-bar__summary">
                <span>
                  Showing <strong>{filteredFindings.length}</strong> of{' '}
                  <strong>{intelligence.findings.length}</strong>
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
                  Collapse all
                </AdsButton>
                {hasActiveFilters && (
                  <AdsButton
                    appearance="subtle"
                    spacing="compact"
                    onClick={resetFilters}
                  >
                    Reset Filters
                  </AdsButton>
                )}
              </div>
            </div>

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
                    Reset Filters
                  </AdsButton>
                }
              />
            ) : (
              <div className="ads-item-list">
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

            {/* Version History */}
            {history.length > 0 && (
              <AdsDisclosure
                title={`Intelligence Analysis History (${history.length} saved ${history.length === 1 ? 'version' : 'versions'
                  })`}
              >
                <div className="ads-history-list">
                  {history.map((entry) => {
                    const isCurrentViewed =
                      entry.analysisId === intelligence.analysisId;
                    return (
                      <div
                        key={entry.analysisId}
                        className="ads-history-row"
                      >
                        <div className="ads-history-row__meta">
                          <code>{entry.analysisId}</code>
                          <AdsLozenge appearance="default">
                            v{entry.pageVersion}
                          </AdsLozenge>
                          <span>{formatTimestamp(entry.generatedAt)}</span>
                          <span className="ads-text-subtle">
                            {entry.totalFindings} findings ({entry.openCount}{' '}
                            open, {entry.acceptedCount} accepted,{' '}
                            {entry.dismissedCount} dismissed,{' '}
                            {entry.resolvedCount} resolved)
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
        )}
      </section>
    );
  };
