import React, { useEffect, useId, useState } from 'react';
import type {
  DecideEngineeringRecommendationRequest,
  EditEngineeringSpecItemRequest,
  EngineeringAcceptanceCriterionItem,
  EngineeringApiRequirementItem,
  EngineeringArchitectureConsiderationItem,
  EngineeringBusinessLogicItem,
  EngineeringDataRequirementItem,
  EngineeringDependencyItem,
  EngineeringErrorHandlingItem,
  EngineeringEvidenceClassification,
  EngineeringFunctionalRequirementItem,
  EngineeringImplementationConsiderationItem,
  EngineeringIntegrationRequirementItem,
  EngineeringItemEdit,
  EngineeringNonFunctionalRequirementItem,
  EngineeringOpenQuestionItem,
  EngineeringPerformanceRequirementItem,
  EngineeringRecommendationDecision,
  EngineeringRiskItem,
  EngineeringSecurityRequirementItem,
  EngineeringSpecItemBase,
  EngineeringSpecSectionKey,
  EngineeringSystemComponentItem,
  EngineeringTechnicalConstraintItem,
  RecommendationDecisionStatus,
} from '../types';
import { getClassificationPresentation } from '../utils/statusPresentation';
import { AdsButton, AdsLozenge, AdsSectionMessage } from './ads';

export const EVIDENCE_CLASSIFICATION_LABELS: Record<
  EngineeringEvidenceClassification,
  string
> = {
  confirmed_requirement: 'Confirmed Requirement',
  derived_requirement: 'Derived Requirement',
  recommended_approach: 'Recommended Approach',
  assumption: 'Assumption',
  unresolved_question: 'Unresolved Question',
};

export function getEvidenceClassificationPillClass(
  classification: EngineeringEvidenceClassification,
): string {
  switch (classification) {
    case 'confirmed_requirement':
      return 'status-pill--success';
    case 'derived_requirement':
      return 'status-pill--scaffold';
    case 'recommended_approach':
      return 'status-pill--recommended';
    case 'assumption':
      return 'status-pill--warning';
    case 'unresolved_question':
      return 'status-pill--danger';
  }
}

export function isRecommendationEligible(
  sectionKey: EngineeringSpecSectionKey,
  item: EngineeringSpecItemBase,
): boolean {
  if (item.evidenceClassification === 'recommended_approach') {
    return true;
  }
  if (
    sectionKey === 'engineeringAcceptanceCriteria' &&
    (item as EngineeringAcceptanceCriterionItem).approvalStatus ===
      'candidate_requires_approval'
  ) {
    return true;
  }
  if (
    sectionKey === 'systemComponents' &&
    (item as EngineeringSystemComponentItem).componentStatus === 'proposed'
  ) {
    return true;
  }
  if (
    sectionKey === 'apiRequirements' &&
    (item as EngineeringApiRequirementItem).contractStatus ===
      'requires_api_design'
  ) {
    return true;
  }
  if (
    sectionKey === 'dataRequirements' &&
    (item as EngineeringDataRequirementItem).modellingStatus ===
      'proposed_modelling'
  ) {
    return true;
  }
  return false;
}

interface EngineeringSpecItemCardProps {
  sectionKey: EngineeringSpecSectionKey;
  item: EngineeringSpecItemBase;
  specificationId: string;
  editRecord?: EngineeringItemEdit;
  decisionRecord?: EngineeringRecommendationDecision;
  isReadOnly: boolean;
  isSavingMutation: boolean;
  onNavigateToRequirement: (requirementId: string) => void;
  onNavigateToFinding: (findingId: string) => void;
  onEditItem: (request: EditEngineeringSpecItemRequest) => Promise<boolean>;
  onDecideRecommendation: (
    request: DecideEngineeringRecommendationRequest,
  ) => Promise<boolean>;
  onEditingStateChange?: (itemId: string, isEditing: boolean) => void;
  onNotify?: (params: {
    appearance: 'success' | 'info' | 'warning' | 'error';
    title: string;
    description?: string;
  }) => void;
}

function renderSectionDetails(
  sectionKey: EngineeringSpecSectionKey,
  item: EngineeringSpecItemBase,
): React.ReactNode {
  switch (sectionKey) {
    case 'functionalRequirements': {
      const fr = item as EngineeringFunctionalRequirementItem;
      return (
        <div className="ads-detail-columns">
          <div className="ads-detail-block">
            <div className="ads-detail-block__label">
              Expected System Behaviour
            </div>
            <p className="ads-detail-block__text">{fr.expectedBehaviour}</p>
          </div>
          {fr.implementationNotes && (
            <div className="ads-detail-block">
              <div className="ads-detail-block__label">Implementation Notes</div>
              <p className="ads-detail-block__text">{fr.implementationNotes}</p>
            </div>
          )}
        </div>
      );
    }
    case 'nonFunctionalRequirements': {
      const nfr = item as EngineeringNonFunctionalRequirementItem;
      return (
        <div className="ads-detail-columns">
          <div className="ads-detail-block">
            <div className="ads-detail-block__label">Category</div>
            <p className="ads-detail-block__text">
              {nfr.category.replace(/_/g, ' ')}
            </p>
          </div>
          {nfr.targetMetric && (
            <div className="ads-detail-block">
              <div className="ads-detail-block__label">Confirmed Target</div>
              <p className="ads-detail-block__text">{nfr.targetMetric}</p>
            </div>
          )}
          {nfr.missingTargetQuestion && (
            <div className="ads-detail-block ads-detail-block--highlight">
              <div className="ads-detail-block__label">
                Missing Target Clarification
              </div>
              <p className="ads-detail-block__text">
                {nfr.missingTargetQuestion}
              </p>
            </div>
          )}
        </div>
      );
    }
    case 'systemComponents': {
      const comp = item as EngineeringSystemComponentItem;
      return (
        <div className="ads-detail-columns">
          <div className="ads-detail-block">
            <div className="ads-detail-block__label">Component Status</div>
            <p className="ads-detail-block__text">
              {comp.componentStatus === 'proposed'
                ? 'Proposed (Recommendation — Not Yet Confirmed)'
                : 'Existing Component'}
            </p>
          </div>
          <div className="ads-detail-block">
            <div className="ads-detail-block__label">Responsibility</div>
            <p className="ads-detail-block__text">{comp.responsibility}</p>
          </div>
        </div>
      );
    }
    case 'architectureConsiderations': {
      const arch = item as EngineeringArchitectureConsiderationItem;
      return (
        <div className="ads-detail-columns">
          <div className="ads-detail-block">
            <div className="ads-detail-block__label">Architecture Area</div>
            <p className="ads-detail-block__text">
              {arch.area.replace(/_/g, ' ')}
            </p>
          </div>
          {arch.confirmedConstraint && (
            <div className="ads-detail-block">
              <div className="ads-detail-block__label">
                Confirmed Constraint
              </div>
              <p className="ads-detail-block__text">
                {arch.confirmedConstraint}
              </p>
            </div>
          )}
          {arch.recommendedApproach && (
            <div className="ads-detail-block">
              <div className="ads-detail-block__label">
                Recommended Approach
              </div>
              <p className="ads-detail-block__text">
                {arch.recommendedApproach}
              </p>
            </div>
          )}
        </div>
      );
    }
    case 'apiRequirements': {
      const api = item as EngineeringApiRequirementItem;
      return (
        <div className="ads-detail-columns">
          <div className="ads-detail-block">
            <div className="ads-detail-block__label">
              Operation &amp; Resource
            </div>
            <p className="ads-detail-block__text">
              {api.operation} · <code>{api.resourceOrEntity}</code>
            </p>
            <p className="ads-text-subtle">
              Status:{' '}
              {api.contractStatus === 'confirmed_in_prd'
                ? 'Confirmed in PRD'
                : 'Requires API Design'}
            </p>
          </div>
          <div className="ads-detail-block">
            <div className="ads-detail-block__label">Purpose</div>
            <p className="ads-detail-block__text">{api.purpose}</p>
          </div>
          {api.inputConsiderations && (
            <div className="ads-detail-block">
              <div className="ads-detail-block__label">Input Considerations</div>
              <p className="ads-detail-block__text">
                {api.inputConsiderations}
              </p>
            </div>
          )}
          {api.outputConsiderations && (
            <div className="ads-detail-block">
              <div className="ads-detail-block__label">
                Output Considerations
              </div>
              <p className="ads-detail-block__text">
                {api.outputConsiderations}
              </p>
            </div>
          )}
          {api.authRequirements && (
            <div className="ads-detail-block">
              <div className="ads-detail-block__label">
                Auth &amp; Authorisation
              </div>
              <p className="ads-detail-block__text">{api.authRequirements}</p>
            </div>
          )}
          {api.errorScenarios.length > 0 && (
            <div className="ads-detail-block">
              <div className="ads-detail-block__label">Error Scenarios</div>
              <ul className="ads-bullet-list">
                {api.errorScenarios.map((err, i) => (
                  <li key={`${i}-${err.slice(0, 16)}`}>{err}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      );
    }
    case 'dataRequirements': {
      const data = item as EngineeringDataRequirementItem;
      return (
        <div className="ads-detail-columns">
          <div className="ads-detail-block">
            <div className="ads-detail-block__label">
              Entity &amp; Modelling Status
            </div>
            <p className="ads-detail-block__text">
              <code>{data.entityName}</code> ·{' '}
              {data.modellingStatus === 'source_supported'
                ? 'Source-supported data requirement'
                : 'Proposed data modelling suggestion'}
            </p>
          </div>
          {data.dataOwnership && (
            <div className="ads-detail-block">
              <div className="ads-detail-block__label">Data Ownership</div>
              <p className="ads-detail-block__text">{data.dataOwnership}</p>
            </div>
          )}
          {data.importantAttributes.length > 0 && (
            <div className="ads-detail-block">
              <div className="ads-detail-block__label">Important Attributes</div>
              <ul className="ads-bullet-list">
                {data.importantAttributes.map((attr, i) => (
                  <li key={`${i}-${attr.slice(0, 16)}`}>{attr}</li>
                ))}
              </ul>
            </div>
          )}
          {data.relationships.length > 0 && (
            <div className="ads-detail-block">
              <div className="ads-detail-block__label">Relationships</div>
              <ul className="ads-bullet-list">
                {data.relationships.map((rel, i) => (
                  <li key={`${i}-${rel.slice(0, 16)}`}>{rel}</li>
                ))}
              </ul>
            </div>
          )}
          {data.validationRequirements.length > 0 && (
            <div className="ads-detail-block">
              <div className="ads-detail-block__label">
                Validation Requirements
              </div>
              <ul className="ads-bullet-list">
                {data.validationRequirements.map((val, i) => (
                  <li key={`${i}-${val.slice(0, 16)}`}>{val}</li>
                ))}
              </ul>
            </div>
          )}
          {data.lifecycleConsiderations && (
            <div className="ads-detail-block">
              <div className="ads-detail-block__label">
                Lifecycle Considerations
              </div>
              <p className="ads-detail-block__text">
                {data.lifecycleConsiderations}
              </p>
            </div>
          )}
          {data.retentionAndDeletion && (
            <div className="ads-detail-block">
              <div className="ads-detail-block__label">
                Retention &amp; Deletion
              </div>
              <p className="ads-detail-block__text">
                {data.retentionAndDeletion}
              </p>
            </div>
          )}
          {data.sensitiveDataConsiderations && (
            <div className="ads-detail-block">
              <div className="ads-detail-block__label">
                Sensitive Data Considerations
              </div>
              <p className="ads-detail-block__text">
                {data.sensitiveDataConsiderations}
              </p>
            </div>
          )}
        </div>
      );
    }
    case 'businessLogic': {
      const bl = item as EngineeringBusinessLogicItem;
      return (
        <div className="ads-detail-columns">
          {bl.triggerOrCondition && (
            <div className="ads-detail-block">
              <div className="ads-detail-block__label">Trigger / Condition</div>
              <p className="ads-detail-block__text">{bl.triggerOrCondition}</p>
            </div>
          )}
          <div className="ads-detail-block">
            <div className="ads-detail-block__label">Expected Outcome</div>
            <p className="ads-detail-block__text">{bl.expectedOutcome}</p>
          </div>
        </div>
      );
    }
    case 'securityRequirements': {
      const sec = item as EngineeringSecurityRequirementItem;
      return (
        <div className="ads-detail-columns">
          <div className="ads-detail-block">
            <div className="ads-detail-block__label">Security Domain</div>
            <p className="ads-detail-block__text">
              {sec.domain.replace(/_/g, ' ')}
            </p>
          </div>
          {sec.unresolvedDecision && (
            <div className="ads-detail-block ads-detail-block--highlight">
              <div className="ads-detail-block__label">
                Unresolved Security Decision
              </div>
              <p className="ads-detail-block__text">{sec.unresolvedDecision}</p>
            </div>
          )}
        </div>
      );
    }
    case 'performanceRequirements': {
      const perf = item as EngineeringPerformanceRequirementItem;
      return (
        <div className="ads-detail-columns">
          <div className="ads-detail-block">
            <div className="ads-detail-block__label">Metric Type</div>
            <p className="ads-detail-block__text">
              {perf.metricType.replace(/_/g, ' ')}
            </p>
          </div>
          {perf.confirmedTarget && (
            <div className="ads-detail-block">
              <div className="ads-detail-block__label">Confirmed Target</div>
              <p className="ads-detail-block__text">{perf.confirmedTarget}</p>
            </div>
          )}
          {perf.missingTargetNote && (
            <div className="ads-detail-block ads-detail-block--highlight">
              <div className="ads-detail-block__label">Missing Target</div>
              <p className="ads-detail-block__text">{perf.missingTargetNote}</p>
            </div>
          )}
        </div>
      );
    }
    case 'errorHandling': {
      const err = item as EngineeringErrorHandlingItem;
      return (
        <div className="ads-detail-columns">
          <div className="ads-detail-block">
            <div className="ads-detail-block__label">Scenario Type</div>
            <p className="ads-detail-block__text">
              {err.scenarioType.replace(/_/g, ' ')}
            </p>
          </div>
          <div className="ads-detail-block">
            <div className="ads-detail-block__label">Expected Behaviour</div>
            <p className="ads-detail-block__text">{err.expectedBehaviour}</p>
          </div>
          {err.recoveryStrategy && (
            <div className="ads-detail-block">
              <div className="ads-detail-block__label">
                Recovery / Retry Strategy
              </div>
              <p className="ads-detail-block__text">{err.recoveryStrategy}</p>
            </div>
          )}
        </div>
      );
    }
    case 'integrationRequirements': {
      const intg = item as EngineeringIntegrationRequirementItem;
      return (
        <div className="ads-detail-columns">
          <div className="ads-detail-block">
            <div className="ads-detail-block__label">
              External System &amp; Direction
            </div>
            <p className="ads-detail-block__text">
              <code>{intg.systemName}</code> · {intg.communicationDirection}
            </p>
          </div>
          <div className="ads-detail-block">
            <div className="ads-detail-block__label">Purpose</div>
            <p className="ads-detail-block__text">{intg.purpose}</p>
          </div>
          {intg.informationExchanged && (
            <div className="ads-detail-block">
              <div className="ads-detail-block__label">
                Information Exchanged
              </div>
              <p className="ads-detail-block__text">
                {intg.informationExchanged}
              </p>
            </div>
          )}
          {intg.knownConstraints.length > 0 && (
            <div className="ads-detail-block">
              <div className="ads-detail-block__label">Known Constraints</div>
              <ul className="ads-bullet-list">
                {intg.knownConstraints.map((c, i) => (
                  <li key={`${i}-${c.slice(0, 16)}`}>{c}</li>
                ))}
              </ul>
            </div>
          )}
          {intg.unresolvedQuestions.length > 0 && (
            <div className="ads-detail-block ads-detail-block--highlight">
              <div className="ads-detail-block__label">
                Unresolved Integration Questions
              </div>
              <ul className="ads-bullet-list">
                {intg.unresolvedQuestions.map((q, i) => (
                  <li key={`${i}-${q.slice(0, 16)}`}>{q}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      );
    }
    case 'technicalConstraints': {
      const tc = item as EngineeringTechnicalConstraintItem;
      return (
        <div className="ads-detail-columns">
          <div className="ads-detail-block">
            <div className="ads-detail-block__label">Constraint Category</div>
            <p className="ads-detail-block__text">
              {tc.constraintCategory.replace(/_/g, ' ')}
            </p>
          </div>
        </div>
      );
    }
    case 'dependencies': {
      const dep = item as EngineeringDependencyItem;
      return (
        <div className="ads-detail-columns">
          <div className="ads-detail-block">
            <div className="ads-detail-block__label">
              Dependency Type &amp; Target
            </div>
            <p className="ads-detail-block__text">
              {dep.dependencyType} → <code>{dep.target}</code>
            </p>
          </div>
        </div>
      );
    }
    case 'engineeringRisks': {
      const risk = item as EngineeringRiskItem;
      return (
        <div className="ads-detail-columns">
          <div className="ads-detail-block">
            <div className="ads-detail-block__label">Severity</div>
            <p className="ads-detail-block__text">
              {risk.severity.toUpperCase()}
            </p>
          </div>
          <div className="ads-detail-block">
            <div className="ads-detail-block__label">
              Technical Consequence
            </div>
            <p className="ads-detail-block__text">
              {risk.technicalConsequence}
            </p>
          </div>
          <div className="ads-detail-block">
            <div className="ads-detail-block__label">Suggested Mitigation</div>
            <p className="ads-detail-block__text">
              {risk.suggestedMitigation}
            </p>
          </div>
        </div>
      );
    }
    case 'openQuestions': {
      const q = item as EngineeringOpenQuestionItem;
      return (
        <div className="ads-detail-columns">
          <div className="ads-detail-block ads-detail-block--highlight">
            <div className="ads-detail-block__label">
              Question ({q.priority.toUpperCase()} Priority)
            </div>
            <p className="ads-detail-block__text">{q.question}</p>
          </div>
          <div className="ads-detail-block">
            <div className="ads-detail-block__label">Why It Matters</div>
            <p className="ads-detail-block__text">{q.whyItMatters}</p>
          </div>
          <div className="ads-detail-block">
            <div className="ads-detail-block__label">Implementation Impact</div>
            <p className="ads-detail-block__text">
              {q.blocksImplementation
                ? 'Blocks implementation until clarified'
                : 'Non-blocking (clarify during planning)'}
            </p>
          </div>
        </div>
      );
    }
    case 'engineeringAcceptanceCriteria': {
      const ac = item as EngineeringAcceptanceCriterionItem;
      return (
        <div className="ads-detail-columns">
          <div className="ads-detail-block">
            <div className="ads-detail-block__label">Criterion Status</div>
            <p className="ads-detail-block__text">
              {ac.approvalStatus === 'grounded_in_source'
                ? 'Grounded in PRD / Approved Clarification'
                : 'AI-Proposed Candidate (Requires Approval)'}
            </p>
          </div>
          {ac.gapIdentified && (
            <div className="ads-detail-block ads-detail-block--highlight">
              <div className="ads-detail-block__label">Gap Identified</div>
              <p className="ads-detail-block__text">{ac.gapIdentified}</p>
            </div>
          )}
        </div>
      );
    }
    case 'implementationConsiderations': {
      const imp = item as EngineeringImplementationConsiderationItem;
      return (
        <div className="ads-detail-columns">
          <div className="ads-detail-block">
            <div className="ads-detail-block__label">Consideration Type</div>
            <p className="ads-detail-block__text">
              {imp.considerationType.replace(/_/g, ' ')}
            </p>
          </div>
        </div>
      );
    }
    default:
      return null;
  }
}

export const EngineeringSpecItemCard: React.FC<
  EngineeringSpecItemCardProps
> = ({
  sectionKey,
  item,
  specificationId,
  editRecord,
  decisionRecord,
  isReadOnly,
  isSavingMutation,
  onNavigateToRequirement,
  onNavigateToFinding,
  onEditItem,
  onDecideRecommendation,
  onEditingStateChange,
  onNotify,
}) => {
  const [isEditing, setIsEditing] = useState(false);

  useEffect(() => {
    onEditingStateChange?.(item.id, isEditing);
    return () => {
      onEditingStateChange?.(item.id, false);
    };
  }, [isEditing, item.id, onEditingStateChange]);

  const [draftTitle, setDraftTitle] = useState(item.title);
  const [draftDescription, setDraftDescription] = useState(item.description);
  const [draftRationale, setDraftRationale] = useState(item.rationale ?? '');
  const [showOriginalDiff, setShowOriginalDiff] = useState(false);
  const [showEvidence, setShowEvidence] = useState(false);

  const [pendingDecision, setPendingDecision] = useState<
    RecommendationDecisionStatus | null
  >(null);
  const [decisionNote, setDecisionNote] = useState(decisionRecord?.note ?? '');

  const titleInputId = useId();
  const descInputId = useId();
  const rationaleInputId = useId();
  const decisionInputId = useId();

  const recommendationEligible = isRecommendationEligible(sectionKey, item);
  const classificationMeta = getClassificationPresentation(
    item.evidenceClassification,
  );

  const handleSaveEdit = async (event: React.FormEvent) => {
    event.preventDefault();
    const ok = await onEditItem({
      specificationId,
      sectionKey,
      itemId: item.id,
      title: draftTitle,
      description: draftDescription,
      rationale: draftRationale,
    });
    if (ok) {
      setIsEditing(false);
      onNotify?.({
        appearance: 'success',
        title: `Saved edits to ${item.id}`,
      });
    }
  };

  const handleResetToOriginal = async () => {
    if (!editRecord) {
      return;
    }
    const ok = await onEditItem({
      specificationId,
      sectionKey,
      itemId: item.id,
      title: editRecord.originalTitle,
      description: editRecord.originalDescription,
      rationale: editRecord.originalRationale,
      resetToOriginal: true,
    });
    if (ok) {
      setDraftTitle(editRecord.originalTitle);
      setDraftDescription(editRecord.originalDescription);
      setDraftRationale(editRecord.originalRationale ?? '');
      setIsEditing(false);
      setShowOriginalDiff(false);
      onNotify?.({
        appearance: 'info',
        title: `Reset ${item.id} to original AI baseline`,
      });
    }
  };

  const handleSaveDecision = async (status: RecommendationDecisionStatus) => {
    const ok = await onDecideRecommendation({
      specificationId,
      sectionKey,
      itemId: item.id,
      status,
      ...(decisionNote.trim() ? { note: decisionNote.trim() } : {}),
    });
    if (ok) {
      setPendingDecision(null);
      onNotify?.({
        appearance: 'success',
        title:
          status === 'accepted'
            ? `Accepted recommendation ${item.id}`
            : status === 'rejected'
              ? `Rejected recommendation ${item.id}`
              : `Cleared recommendation decision on ${item.id}`,
      });
    }
  };

  return (
    <article
      id={`eng-item-${item.id}`}
      className={`ads-spec-card ads-spec-card--${item.evidenceClassification} ads-tl-item`}
    >
      <div className="ads-item-row__header">
        <div className="ads-item-row__title-group">
          <code className="ads-id-tag">{item.id}</code>
          <h4 className="ads-item-row__title">{item.title}</h4>
          {editRecord && <AdsLozenge appearance="inprogress">Edited</AdsLozenge>}
        </div>

        <div className="ads-item-row__status-group">
          <AdsLozenge appearance={classificationMeta.appearance}>
            {classificationMeta.label}
          </AdsLozenge>

          {decisionRecord && decisionRecord.status !== 'pending' && (
            <AdsLozenge
              appearance={
                decisionRecord.status === 'accepted' ? 'success' : 'removed'
              }
              icon={decisionRecord.status === 'accepted' ? 'check-circle' : 'close'}
            >
              {decisionRecord.status === 'accepted'
                ? 'Recommendation Accepted'
                : 'Recommendation Rejected'}
            </AdsLozenge>
          )}
        </div>
      </div>

      {isEditing ? (
        <form className="ads-edit-form" onSubmit={(e) => void handleSaveEdit(e)}>
          <div className="ads-field">
            <label htmlFor={titleInputId} className="ads-field__label">
              Title
            </label>
            <input
              id={titleInputId}
              type="text"
              className="ads-input"
              required
              maxLength={300}
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
            />
          </div>
          <div className="ads-field">
            <label htmlFor={descInputId} className="ads-field__label">
              Description
            </label>
            <textarea
              id={descInputId}
              className="ads-textarea"
              required
              rows={3}
              maxLength={4000}
              value={draftDescription}
              onChange={(e) => setDraftDescription(e.target.value)}
            />
          </div>
          <div className="ads-field">
            <label htmlFor={rationaleInputId} className="ads-field__label">
              Engineering Rationale / Notes (Optional)
            </label>
            <textarea
              id={rationaleInputId}
              className="ads-textarea"
              rows={2}
              maxLength={2000}
              value={draftRationale}
              onChange={(e) => setDraftRationale(e.target.value)}
            />
          </div>
          <div className="ads-button-row">
            <AdsButton
              type="submit"
              appearance="primary"
              spacing="compact"
              isLoading={isSavingMutation}
            >
              {isSavingMutation ? 'Saving...' : 'Save Edit'}
            </AdsButton>
            {editRecord && (
              <AdsButton
                appearance="default"
                spacing="compact"
                disabled={isSavingMutation}
                onClick={() => void handleResetToOriginal()}
              >
                Reset to Original AI
              </AdsButton>
            )}
            <AdsButton
              appearance="subtle"
              spacing="compact"
              disabled={isSavingMutation}
              onClick={() => {
                setDraftTitle(item.title);
                setDraftDescription(item.description);
                setDraftRationale(item.rationale ?? '');
                setIsEditing(false);
              }}
            >
              Cancel
            </AdsButton>
          </div>
        </form>
      ) : (
        <>
          <p className="ads-item-row__description">{item.description}</p>
          {item.rationale && (
            <p className="ads-spec-card__rationale">
              <strong>Rationale:</strong> {item.rationale}
            </p>
          )}
        </>
      )}

      {renderSectionDetails(sectionKey, item)}

      {editRecord && showOriginalDiff && (
        <div className="ads-baseline-compare">
          <strong>Original AI-Generated Baseline (Preserved)</strong>
          <p>
            <em>Title:</em> {editRecord.originalTitle}
          </p>
          <p>
            <em>Description:</em> {editRecord.originalDescription}
          </p>
          {editRecord.originalRationale && (
            <p>
              <em>Rationale:</em> {editRecord.originalRationale}
            </p>
          )}
        </div>
      )}

      {decisionRecord?.note && (
        <div className="ads-decision-note">
          <p>
            <strong>Recommendation Decision Note:</strong> {decisionRecord.note}
          </p>
        </div>
      )}

      <div className="ads-spec-card__traceability">
        <div className="ads-spec-card__links">
          {item.relatedRequirementIds.length > 0 && (
            <span className="ads-chip-group">
              <span className="ads-chip-group__label">Requirements:</span>
              {item.relatedRequirementIds.map((reqId) => (
                <button
                  key={reqId}
                  type="button"
                  className="ads-ref-chip"
                  onClick={() => onNavigateToRequirement(reqId)}
                  title={`Open ${reqId} in Requirements Extraction`}
                >
                  {reqId} ↗
                </button>
              ))}
            </span>
          )}

          {item.relatedFindingIds.length > 0 && (
            <span className="ads-chip-group">
              <span className="ads-chip-group__label">Findings:</span>
              {item.relatedFindingIds.map((findId) => (
                <button
                  key={findId}
                  type="button"
                  className="ads-ref-chip ads-ref-chip--finding"
                  onClick={() => onNavigateToFinding(findId)}
                  title={`Open ${findId} in Requirements Intelligence`}
                >
                  {findId} ↗
                </button>
              ))}
            </span>
          )}

          {item.clarificationIds && item.clarificationIds.length > 0 && (
            <span className="ads-chip-group">
              <span className="ads-chip-group__label">Clarifications:</span>
              {item.clarificationIds.map((clrId) => (
                <code key={clrId} className="ads-id-tag">
                  {clrId}
                </code>
              ))}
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
              onClick={() => setShowEvidence((prev) => !prev)}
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
              onClick={() => setShowOriginalDiff((prev) => !prev)}
            >
              {showOriginalDiff ? 'Hide original AI' : 'Compare original AI'}
            </AdsButton>
          )}
        </div>
      </div>

      {showEvidence && item.sourceEvidence.length > 0 && (
        <div className="ads-stack-sm">
          {item.sourceEvidence.map((ev, idx) => (
            <div
              key={`${idx}-${ev.quote.slice(0, 18)}`}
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
                    <span className="ads-evidence-box__label">Source Quote</span>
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
      )}

      {item.validationNotes && item.validationNotes.length > 0 && (
        <AdsSectionMessage appearance="warning">
          <strong>Guardrail Note:</strong> {item.validationNotes.join(' ')}
        </AdsSectionMessage>
      )}

      {!isReadOnly && (
        <div className="ads-spec-card__actions ads-tl-item__actions">
          {!isEditing && (
            <AdsButton
              appearance="subtle"
              spacing="compact"
              iconBefore="edit"
              disabled={isSavingMutation}
              onClick={() => {
                setDraftTitle(item.title);
                setDraftDescription(item.description);
                setDraftRationale(item.rationale ?? '');
                setIsEditing(true);
              }}
            >
              Edit
            </AdsButton>
          )}

          {recommendationEligible && (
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
                {decisionRecord?.status === 'rejected' ? 'Rejected ✕' : 'Reject'}
              </AdsButton>
              {decisionRecord && decisionRecord.status !== 'pending' && (
                <AdsButton
                  appearance="link"
                  spacing="compact"
                  disabled={isSavingMutation}
                  onClick={() => void handleSaveDecision('pending')}
                >
                  Clear
                </AdsButton>
              )}
            </div>
          )}
        </div>
      )}

      {pendingDecision && !isReadOnly && (
        <div className="ads-inline-form">
          <div className="ads-field">
            <label htmlFor={decisionInputId} className="ads-field__label">
              {pendingDecision === 'accepted'
                ? 'Optional acceptance rationale / engineering decision note'
                : 'Optional rejection reason'}
            </label>
            <input
              id={decisionInputId}
              type="text"
              className="ads-input"
              maxLength={1000}
              value={decisionNote}
              placeholder={
                pendingDecision === 'accepted'
                  ? 'e.g., Approved by Eng Lead in architecture review'
                  : 'e.g., Defer to Phase 2 or use existing service'
              }
              onChange={(e) => setDecisionNote(e.target.value)}
            />
          </div>
          <div className="ads-button-row">
            <AdsButton
              appearance="primary"
              spacing="compact"
              isLoading={isSavingMutation}
              onClick={() => void handleSaveDecision(pendingDecision)}
            >
              {isSavingMutation
                ? 'Saving...'
                : pendingDecision === 'accepted'
                  ? 'Confirm Accept'
                  : 'Confirm Reject'}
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
    </article>
  );
};
