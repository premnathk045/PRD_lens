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
      className="ads-spec-card"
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

          {/* Traceability & Cross-Lens Links */}
          {(item.relatedRequirementIds.length > 0 ||
            item.relatedFindingIds.length > 0 ||
            (item.relatedEngineeringItemIds &&
              item.relatedEngineeringItemIds.length > 0)) && (
            <div className="ads-trace-links">
              {item.relatedRequirementIds.length > 0 && (
                <span className="ads-trace-links__group">
                  <span className="ads-trace-links__label">Requirements:</span>
                  {item.relatedRequirementIds.map((reqId) => (
                    <button
                      key={reqId}
                      type="button"
                      className="ads-link-chip"
                      onClick={() => onNavigateToRequirement(reqId)}
                    >
                      {reqId}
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
                      className="ads-link-chip"
                      onClick={() => onNavigateToFinding(fid)}
                    >
                      {fid}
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
          )}

          {/* Source Evidence Quotes */}
          {item.sourceEvidence.length > 0 && (
            <div className="ads-evidence-quotes">
              {item.sourceEvidence.map((ev, idx) => (
                <blockquote key={idx} className="ads-quote-block">
                  &ldquo;{ev.quote}&rdquo;
                  {ev.section && (
                    <footer className="ads-text-subtle">— {ev.section}</footer>
                  )}
                </blockquote>
              ))}
            </div>
          )}

          {editRecord && (
            <div className="ads-inline-meta">
              <AdsButton
                appearance="subtle"
                spacing="compact"
                onClick={() => setShowOriginalDiff((p) => !p)}
              >
                {showOriginalDiff ? 'Hide Original AI Text' : 'Compare Original AI'}
              </AdsButton>
            </div>
          )}

          {showOriginalDiff && editRecord && (
            <AdsSectionMessage appearance="information" title="Original AI Baseline">
              <p>
                <strong>Title:</strong> {editRecord.originalTitle}
              </p>
              <p>
                <strong>Description:</strong> {editRecord.originalDescription}
              </p>
            </AdsSectionMessage>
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
        <div className="ads-spec-card__actions">
          <AdsButton
            appearance="subtle"
            spacing="compact"
            onClick={() => setIsEditing(true)}
            disabled={isSavingMutation}
          >
            Edit
          </AdsButton>

          {isRecommendationEligible && (
            <div className="ads-decision-controls">
              <label htmlFor={noteInputId} className="ads-sr-only">
                Recommendation decision note
              </label>
              <input
                id={noteInputId}
                className="ads-input ads-input--compact"
                placeholder="Optional note..."
                value={decisionNote}
                onChange={(e) => setDecisionNote(e.target.value)}
                maxLength={1000}
              />
              <AdsButton
                appearance={
                  decisionRecord?.status === 'accepted' ? 'primary' : 'default'
                }
                spacing="compact"
                disabled={isSavingMutation}
                onClick={() => void handleDecision('accepted')}
              >
                Accept
              </AdsButton>
              <AdsButton
                appearance={
                  decisionRecord?.status === 'rejected' ? 'danger' : 'default'
                }
                spacing="compact"
                disabled={isSavingMutation}
                onClick={() => void handleDecision('rejected')}
              >
                Dismiss
              </AdsButton>
              {decisionRecord && decisionRecord.status !== 'pending' && (
                <AdsButton
                  appearance="subtle"
                  spacing="compact"
                  disabled={isSavingMutation}
                  onClick={() => void handleDecision('pending')}
                >
                  Reset
                </AdsButton>
              )}
            </div>
          )}

          {isOpenQuestion && onResolveOpenQuestion && (
            <div className="ads-decision-controls">
              {!isResolvedQuestion ? (
                showResolveInput ? (
                  <>
                    <label htmlFor={resolveNoteInputId} className="ads-sr-only">
                      Resolution note
                    </label>
                    <input
                      id={resolveNoteInputId}
                      className="ads-input ads-input--compact"
                      placeholder="Enter answer or resolution note..."
                      value={resolveNoteDraft}
                      onChange={(e) => setResolveNoteDraft(e.target.value)}
                      maxLength={2000}
                    />
                    <AdsButton
                      appearance="primary"
                      spacing="compact"
                      disabled={isSavingMutation}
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
                  </>
                ) : (
                  <AdsButton
                    appearance="default"
                    spacing="compact"
                    disabled={isSavingMutation}
                    onClick={() => setShowResolveInput(true)}
                  >
                    Mark Resolved
                  </AdsButton>
                )
              ) : (
                <AdsButton
                  appearance="subtle"
                  spacing="compact"
                  disabled={isSavingMutation}
                  onClick={() => void handleResolveToggle(false)}
                >
                  Reopen Question
                </AdsButton>
              )}
            </div>
          )}
        </div>
      )}
    </article>
  );
};
