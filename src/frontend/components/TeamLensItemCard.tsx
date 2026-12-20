import React, { useEffect, useId, useState } from 'react';
import type {
  DesignSpecItemBase,
  LensEvidenceClassification,
  QaSpecItemBase,
  RecommendationDecisionStatus,
} from '../types';
import { getClassificationPresentation } from '../utils/statusPresentation';
import { AdsButton, AdsLozenge, AdsSectionMessage } from './ads';

export interface TeamLensItemEditRecord {
  itemId: string;
  sectionKey: string;
  originalTitle: string;
  originalDescription: string;
  originalRationale?: string;
  editedTitle: string;
  editedDescription: string;
  editedRationale?: string;
  updatedAt: string;
}

export interface TeamLensRecommendationDecisionRecord {
  itemId: string;
  sectionKey: string;
  status: RecommendationDecisionStatus;
  note?: string;
  decidedAt: string;
}

export interface TeamLensItemCardProps {
  sectionKey: string;
  item: DesignSpecItemBase | QaSpecItemBase;
  specificationId: string;
  isRecommendationEligible: boolean;
  isOpenQuestion?: boolean;
  isResolvedQuestion?: boolean;
  resolutionNote?: string;
  editRecord?: TeamLensItemEditRecord;
  decisionRecord?: TeamLensRecommendationDecisionRecord;
  isReadOnly: boolean;
  isSavingMutation: boolean;
  detailsRenderer?: () => React.ReactNode;
  onNavigateToRequirement: (requirementId: string) => void;
  onNavigateToFinding: (findingId: string) => void;
  onSwitchToEngineering?: () => void;
  onEditItem: (params: {
    specificationId: string;
    sectionKey: string;
    itemId: string;
    title: string;
    description: string;
    rationale?: string;
    resetToOriginal?: boolean;
  }) => Promise<boolean>;
  onDecideRecommendation: (params: {
    specificationId: string;
    sectionKey: string;
    itemId: string;
    status: RecommendationDecisionStatus;
    note?: string;
  }) => Promise<boolean>;
  onResolveOpenQuestion?: (params: {
    specificationId: string;
    itemId: string;
    resolved: boolean;
    resolutionNote?: string;
  }) => Promise<boolean>;
  onEditingStateChange?: (itemId: string, isEditing: boolean) => void;
  onNotify?: (params: {
    appearance: 'success' | 'info' | 'warning' | 'error';
    title: string;
    description?: string;
  }) => void;
}

export function getClassificationLabel(
  classification: LensEvidenceClassification,
): string {
  return getClassificationPresentation(classification).label;
}

export const TeamLensItemCard: React.FC<TeamLensItemCardProps> = ({
  sectionKey,
  item,
  specificationId,
  isRecommendationEligible,
  isOpenQuestion = false,
  isResolvedQuestion = false,
  resolutionNote,
  editRecord,
  decisionRecord,
  isReadOnly,
  isSavingMutation,
  detailsRenderer,
  onNavigateToRequirement,
  onNavigateToFinding,
  onSwitchToEngineering,
  onEditItem,
  onDecideRecommendation,
  onResolveOpenQuestion,
  onEditingStateChange,
  onNotify,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [showOriginalDiff, setShowOriginalDiff] = useState(false);
  const [showEvidence, setShowEvidence] = useState(false);
  const [pendingDecision, setPendingDecision] = useState<
    RecommendationDecisionStatus | null
  >(null);
  const [draftTitle, setDraftTitle] = useState(item.title);
  const [draftDescription, setDraftDescription] = useState(item.description);
  const [draftRationale, setDraftRationale] = useState(item.rationale ?? '');
  const [decisionNote, setDecisionNote] = useState(decisionRecord?.note ?? '');
  const [resolveNoteDraft, setResolveNoteDraft] = useState(
    resolutionNote ?? '',
  );
  const [showResolveInput, setShowResolveInput] = useState(false);

  const titleInputId = useId();
  const descInputId = useId();
  const rationaleInputId = useId();
  const noteInputId = useId();
  const resolveNoteInputId = useId();

  useEffect(() => {
    setDraftTitle(item.title);
    setDraftDescription(item.description);
    setDraftRationale(item.rationale ?? '');
  }, [item.description, item.rationale, item.title]);

  useEffect(() => {
    setDecisionNote(decisionRecord?.note ?? '');
  }, [decisionRecord?.note]);

  useEffect(() => {
    setResolveNoteDraft(resolutionNote ?? '');
  }, [resolutionNote]);

  useEffect(() => {
    onEditingStateChange?.(item.id, isEditing);
    return () => {
      onEditingStateChange?.(item.id, false);
    };
  }, [isEditing, item.id, onEditingStateChange]);

  const clsMeta = getClassificationPresentation(item.evidenceClassification);

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await onEditItem({
      specificationId,
      sectionKey,
      itemId: item.id,
      title: draftTitle,
      description: draftDescription,
      rationale: draftRationale || undefined,
    });
    if (ok) {
      setIsEditing(false);
      onNotify?.({ appearance: 'success', title: `Updated ${item.id}` });
    }
  };

  const handleResetEdit = async () => {
    const ok = await onEditItem({
      specificationId,
      sectionKey,
      itemId: item.id,
      title: editRecord?.originalTitle ?? item.title,
      description: editRecord?.originalDescription ?? item.description,
      rationale: editRecord?.originalRationale,
      resetToOriginal: true,
    });
    if (ok) {
      setIsEditing(false);
      setShowOriginalDiff(false);
      onNotify?.({
        appearance: 'info',
        title: `Reset ${item.id} to AI baseline`,
      });
    }
  };

  const handleDecision = async (status: RecommendationDecisionStatus) => {
    const ok = await onDecideRecommendation({
      specificationId,
      sectionKey,
      itemId: item.id,
      status,
      note: decisionNote || undefined,
    });
    if (ok) {
      setPendingDecision(null);
      onNotify?.({
        appearance: 'success',
        title:
          status === 'accepted'
            ? `Accepted ${item.id}`
            : status === 'rejected'
              ? `Dismissed ${item.id}`
              : `Reopened ${item.id}`,
      });
    }
  };

  const handleResolveToggle = async (resolved: boolean) => {
    if (!onResolveOpenQuestion) return;
    const ok = await onResolveOpenQuestion({
      specificationId,
      itemId: item.id,
      resolved,
      resolutionNote: resolved ? resolveNoteDraft || undefined : undefined,
    });
    if (ok) {
      setShowResolveInput(false);
      onNotify?.({
        appearance: 'success',
        title: resolved ? `Resolved ${item.id}` : `Reopened ${item.id}`,
      });
    }
  };

  return (
    <article
      className={`ads-spec-card ads-spec-card--${item.evidenceClassification} ads-tl-item`}
      aria-labelledby={`item-title-${item.id}`}
    >
      <div className="ads-spec-card__header">
        <div className="ads-spec-card__title-group">
          <code className="ads-item-id">{item.id}</code>
          <h4 id={`item-title-${item.id}`} className="ads-spec-card__title">
            {item.title}
          </h4>
        </div>

        <div className="ads-spec-card__badges">
          <AdsLozenge appearance={clsMeta.appearance} icon={clsMeta.icon}>
            {clsMeta.label}
          </AdsLozenge>
          {editRecord && <AdsLozenge appearance="moved">Edited</AdsLozenge>}
          {decisionRecord && decisionRecord.status !== 'pending' && (
            <AdsLozenge
              appearance={
                decisionRecord.status === 'accepted' ? 'success' : 'removed'
              }
            >
              {decisionRecord.status === 'accepted' ? 'Accepted' : 'Dismissed'}
            </AdsLozenge>
          )}
          {isOpenQuestion && (
            <AdsLozenge
              appearance={isResolvedQuestion ? 'success' : 'moved'}
              icon={isResolvedQuestion ? 'check-circle' : 'warning'}
            >
              {isResolvedQuestion ? 'Resolved' : 'Unresolved'}
            </AdsLozenge>
          )}
        </div>
      </div>

      {!isEditing ? (
        <div className="ads-spec-card__body">
          <p className="ads-spec-card__description">{item.description}</p>

          {item.rationale && (
            <p className="ads-text-subtle">
              <strong>Rationale:</strong> {item.rationale}
            </p>
          )}

          {detailsRenderer?.()}

          {isOpenQuestion && isResolvedQuestion && resolutionNote && (
            <AdsSectionMessage appearance="success" title="Resolution Note">
              {resolutionNote}
            </AdsSectionMessage>
          )}

          {item.validationNotes && item.validationNotes.length > 0 && (
            <div className="ads-text-subtle">
              {item.validationNotes.map((note, idx) => (
                <p key={idx}>Note: {note}</p>
              ))}
            </div>
          )}

          {decisionRecord?.note && (
            <div className="ads-decision-note">
              <p>
                <strong>Decision note:</strong> {decisionRecord.note}
              </p>
            </div>
          )}

          {/* Traceability & Cross-Lens Links + Collapsible Evidence Toggle */}
          {(item.relatedRequirementIds.length > 0 ||
            item.relatedFindingIds.length > 0 ||
            (item.relatedEngineeringItemIds &&
              item.relatedEngineeringItemIds.length > 0) ||
            item.sourceEvidence.length > 0 ||
            editRecord) && (
            <div className="ads-spec-card__traceability">
              <div className="ads-trace-links">
                {item.relatedRequirementIds.length > 0 && (
                  <span className="ads-trace-links__group">
                    <span className="ads-trace-links__label">Requirements:</span>
                    {item.relatedRequirementIds.map((reqId) => (
                      <button
                        key={reqId}
                        type="button"
                        className="ads-ref-chip"
                        onClick={() => onNavigateToRequirement(reqId)}
                      >
                        {reqId} ↗
                      </button>
                    ))}
                  </span>
                )}
                {item.relatedFindingIds.length > 0 && (
                  <span className="ads-trace-links__group">
                    <span className="ads-trace-links__label">Findings:</span>
                    {item.relatedFindingIds.map((fid) => (
                      <button
                        key={fid}
                        type="button"
                        className="ads-ref-chip ads-ref-chip--finding"
                        onClick={() => onNavigateToFinding(fid)}
                      >
                        {fid} ↗
                      </button>
                    ))}
                  </span>
                )}
                {item.relatedEngineeringItemIds &&
                  item.relatedEngineeringItemIds.length > 0 && (
                    <span className="ads-trace-links__group">
                      <span className="ads-trace-links__label">
                        Engineering:
                      </span>
                      {item.relatedEngineeringItemIds.map((engId) =>
                        onSwitchToEngineering ? (
                          <button
                            key={engId}
                            type="button"
                            className="ads-link-chip"
                            onClick={onSwitchToEngineering}
                          >
                            {engId}
                          </button>
                        ) : (
                          <code key={engId}>{engId}</code>
                        ),
                      )}
                    </span>
                  )}
              </div>

              <div className="ads-spec-card__utility">
                {item.sourceEvidence.length > 0 && (
                  <AdsButton
                    appearance="subtle"
                    spacing="compact"
                    iconBefore={showEvidence ? 'chevron-down' : 'chevron-right'}
                    aria-expanded={showEvidence}
                    onClick={() => setShowEvidence((p) => !p)}
                  >
                    {showEvidence
                      ? 'Hide evidence'
                      : `Source evidence (${item.sourceEvidence.length})`}
                  </AdsButton>
                )}
                {editRecord && (
                  <AdsButton
                    appearance="subtle"
                    spacing="compact"
                    onClick={() => setShowOriginalDiff((p) => !p)}
                  >
                    {showOriginalDiff
                      ? 'Hide original AI'
                      : 'Compare original AI'}
                  </AdsButton>
                )}
              </div>
            </div>
          )}

          {/* Collapsible Source Evidence Quotes */}
          {showEvidence && item.sourceEvidence.length > 0 && (
            <div className="ads-evidence-quotes">
              {item.sourceEvidence.map((ev, idx) => (
                <div key={idx} className="ads-evidence-box">
                  <div className="ads-evidence-box__meta">
                    <span className="ads-evidence-box__label">Source quote</span>
                    {ev.section && (
                      <span className="ads-evidence-box__section">
                        Section: <code>{ev.section}</code>
                      </span>
                    )}
                  </div>
                  <blockquote className="ads-evidence-box__quote">
                    &ldquo;{ev.quote}&rdquo;
                  </blockquote>
                </div>
              ))}
            </div>
          )}

          {showOriginalDiff && editRecord && (
            <div className="ads-baseline-compare">
              <strong>Original AI Baseline (Preserved)</strong>
              <p>
                <em>Title:</em> {editRecord.originalTitle}
              </p>
              <p>
                <em>Description:</em> {editRecord.originalDescription}
              </p>
            </div>
          )}
        </div>
      ) : (
        <form onSubmit={(e) => void handleSaveEdit(e)} className="ads-edit-form">
          <div className="ads-field">
            <label htmlFor={titleInputId} className="ads-field__label">
              Title
            </label>
            <input
              id={titleInputId}
              className="ads-input"
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              required
              maxLength={300}
            />
          </div>
          <div className="ads-field">
            <label htmlFor={descInputId} className="ads-field__label">
              Description
            </label>
            <textarea
              id={descInputId}
              className="ads-textarea"
              rows={3}
              value={draftDescription}
              onChange={(e) => setDraftDescription(e.target.value)}
              required
              maxLength={4000}
            />
          </div>
          <div className="ads-field">
            <label htmlFor={rationaleInputId} className="ads-field__label">
              Rationale (optional)
            </label>
            <input
              id={rationaleInputId}
              className="ads-input"
              value={draftRationale}
              onChange={(e) => setDraftRationale(e.target.value)}
              maxLength={2000}
            />
          </div>
          <div className="ads-button-row">
            <AdsButton
              type="submit"
              appearance="primary"
              spacing="compact"
              isLoading={isSavingMutation}
            >
              Save Edit
            </AdsButton>
            <AdsButton
              appearance="default"
              spacing="compact"
              disabled={isSavingMutation}
              onClick={() => setIsEditing(false)}
            >
              Cancel
            </AdsButton>
            {editRecord && (
              <AdsButton
                appearance="subtle"
                spacing="compact"
                disabled={isSavingMutation}
                onClick={() => void handleResetEdit()}
              >
                Reset to Original
              </AdsButton>
            )}
          </div>
        </form>
      )}

      {!isReadOnly && !isEditing && (
        <div className="ads-spec-card__actions ads-tl-item__actions">
          <AdsButton
            appearance="subtle"
            spacing="compact"
            iconBefore="edit"
            onClick={() => setIsEditing(true)}
            disabled={isSavingMutation}
          >
            Edit
          </AdsButton>

          {isRecommendationEligible && (
            <div className="ads-tl-item__decision-btns">
              <AdsButton
                appearance="subtle"
                spacing="compact"
                isSelected={
                  pendingDecision === 'accepted' ||
                  decisionRecord?.status === 'accepted'
                }
                disabled={isSavingMutation}
                onClick={() => {
                  setPendingDecision((prev) =>
                    prev === 'accepted' ? null : 'accepted',
                  );
                  setDecisionNote(decisionRecord?.note ?? '');
                }}
              >
                {decisionRecord?.status === 'accepted' ? 'Accepted ✓' : 'Accept'}
              </AdsButton>
              <AdsButton
                appearance="subtle"
                spacing="compact"
                isSelected={
                  pendingDecision === 'rejected' ||
                  decisionRecord?.status === 'rejected'
                }
                disabled={isSavingMutation}
                onClick={() => {
                  setPendingDecision((prev) =>
                    prev === 'rejected' ? null : 'rejected',
                  );
                  setDecisionNote(decisionRecord?.note ?? '');
                }}
              >
                {decisionRecord?.status === 'rejected' ? 'Dismissed ✕' : 'Dismiss'}
              </AdsButton>
              {decisionRecord && decisionRecord.status !== 'pending' && (
                <AdsButton
                  appearance="link"
                  spacing="compact"
                  disabled={isSavingMutation}
                  onClick={() => void handleDecision('pending')}
                >
                  Clear
                </AdsButton>
              )}
            </div>
          )}

          {isOpenQuestion && onResolveOpenQuestion && (
            <div className="ads-tl-item__decision-btns">
              {!isResolvedQuestion ? (
                <AdsButton
                  appearance="subtle"
                  spacing="compact"
                  isSelected={showResolveInput}
                  disabled={isSavingMutation}
                  onClick={() => setShowResolveInput((prev) => !prev)}
                >
                  Mark resolved
                </AdsButton>
              ) : (
                <AdsButton
                  appearance="subtle"
                  spacing="compact"
                  disabled={isSavingMutation}
                  onClick={() => void handleResolveToggle(false)}
                >
                  Reopen question
                </AdsButton>
              )}
            </div>
          )}
        </div>
      )}

      {!isReadOnly && !isEditing && pendingDecision && isRecommendationEligible && (
        <div className="ads-inline-form">
          <div className="ads-field">
            <label htmlFor={noteInputId} className="ads-field__label">
              {pendingDecision === 'accepted'
                ? 'Optional acceptance note'
                : 'Optional dismissal reason'}
            </label>
            <input
              id={noteInputId}
              className="ads-input"
              placeholder={
                pendingDecision === 'accepted'
                  ? 'e.g., Approved in design/QA review'
                  : 'e.g., Defer to Phase 2'
              }
              value={decisionNote}
              onChange={(e) => setDecisionNote(e.target.value)}
              maxLength={1000}
            />
          </div>
          <div className="ads-button-row">
            <AdsButton
              appearance="primary"
              spacing="compact"
              isLoading={isSavingMutation}
              onClick={() => void handleDecision(pendingDecision)}
            >
              {pendingDecision === 'accepted'
                ? 'Confirm Accept'
                : 'Confirm Dismiss'}
            </AdsButton>
            <AdsButton
              appearance="subtle"
              spacing="compact"
              disabled={isSavingMutation}
              onClick={() => setPendingDecision(null)}
            >
              Cancel
            </AdsButton>
          </div>
        </div>
      )}

      {!isReadOnly &&
        !isEditing &&
        isOpenQuestion &&
        onResolveOpenQuestion &&
        !isResolvedQuestion &&
        showResolveInput && (
          <div className="ads-inline-form">
            <div className="ads-field">
              <label htmlFor={resolveNoteInputId} className="ads-field__label">
                Answer or resolution note
              </label>
              <input
                id={resolveNoteInputId}
                className="ads-input"
                placeholder="Enter answer or resolution note..."
                value={resolveNoteDraft}
                onChange={(e) => setResolveNoteDraft(e.target.value)}
                maxLength={2000}
              />
            </div>
            <div className="ads-button-row">
              <AdsButton
                appearance="primary"
                spacing="compact"
                isLoading={isSavingMutation}
                onClick={() => void handleResolveToggle(true)}
              >
                Save Resolution
              </AdsButton>
              <AdsButton
                appearance="subtle"
                spacing="compact"
                disabled={isSavingMutation}
                onClick={() => setShowResolveInput(false)}
              >
                Cancel
              </AdsButton>
            </div>
          </div>
        )}
    </article>
  );
};
