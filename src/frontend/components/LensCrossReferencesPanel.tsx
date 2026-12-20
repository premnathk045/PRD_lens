import React from 'react';
import type {
  StoredDesignSpecification,
  StoredEngineeringSpecification,
  StoredQaSpecification,
  TeamLensId,
} from '../types';
import { getReviewStatusPresentation } from '../utils/statusPresentation';
import { AdsButton, AdsDisclosure, AdsLozenge } from './ads';

export interface LensCrossReferencesPanelProps {
  currentLens: TeamLensId;
  engineeringSpec: StoredEngineeringSpecification | null;
  designSpec: StoredDesignSpecification | null;
  qaSpec: StoredQaSpecification | null;
  onSwitchLens?: (lens: TeamLensId) => void;
  onNavigateToRequirement?: (requirementId: string) => void;
  onNavigateToFinding?: (findingId: string) => void;
}

export const LensCrossReferencesPanel: React.FC<
  LensCrossReferencesPanelProps
> = ({
  currentLens,
  engineeringSpec,
  designSpec,
  qaSpec,
  onSwitchLens,
  onNavigateToRequirement,
  onNavigateToFinding,
}) => {
  const engDoc = engineeringSpec?.editedSpecification;
  const designDoc = designSpec?.editedSpecification;
  const qaDoc = qaSpec?.editedSpecification;

  const engOpenQuestions = engDoc?.openQuestions ?? [];
  const designOpenQuestions =
    designDoc?.openDesignQuestions.filter((q) => !q.resolved) ?? [];
  const qaOpenQuestions =
    qaDoc?.openQaQuestions.filter((q) => !q.resolved) ?? [];

  const designEngDeps =
    designDoc?.designDependencies.filter(
      (d) =>
        d.dependencyCategory === 'engineering' ||
        (d.relatedEngineeringItemIds?.length ?? 0) > 0,
    ) ?? [];

  const qaEngineeringTestabilityGaps = [
    ...(engDoc?.apiRequirements
      .filter((a) => a.contractStatus === 'requires_api_design')
      .map((a) => ({
        id: a.id,
        label: `API contract pending design: ${a.title}`,
        reqs: a.relatedRequirementIds,
      })) ?? []),
    ...(engDoc?.performanceRequirements
      .filter((p) => Boolean(p.missingTargetNote))
      .map((p) => ({
        id: p.id,
        label: `Missing performance target: ${p.title} — ${p.missingTargetNote}`,
        reqs: p.relatedRequirementIds,
      })) ?? []),
    ...(qaDoc?.openQaQuestions
      .filter((q) => !q.resolved && (q.relatedEngineeringItemIds?.length ?? 0) > 0)
      .map((q) => ({
        id: q.id,
        label: `${q.title} (links: ${q.relatedEngineeringItemIds?.join(', ')})`,
        reqs: q.relatedRequirementIds,
      })) ?? []),
  ];

  const lenses: Array<{
    id: TeamLensId;
    label: string;
    spec:
      | StoredEngineeringSpecification
      | StoredDesignSpecification
      | StoredQaSpecification
      | null;
  }> = [
    { id: 'engineering', label: 'Engineering Lens', spec: engineeringSpec },
    { id: 'design', label: 'Design Lens', spec: designSpec },
    { id: 'qa', label: 'QA Lens', spec: qaSpec },
  ];

  return (
    <AdsDisclosure
      title="Cross-Lens Intelligence & Dependencies"
      badge={
        designEngDeps.length +
          qaEngineeringTestabilityGaps.length +
          engOpenQuestions.length +
          designOpenQuestions.length +
          qaOpenQuestions.length || undefined
      }
      defaultOpen={false}
    >
      <div className="ads-stack-md">
        <p className="ads-text-subtle">
          Read-only alignment across Engineering, Design, and QA specifications.
          Each team reviews and approves its own specification independently.
        </p>

        <div className="ads-tl-cross-grid">
          {lenses.map((entry) => {
            const reviewMeta = entry.spec
              ? getReviewStatusPresentation(entry.spec.review.status)
              : null;
            const openQ =
              entry.id === 'engineering'
                ? engOpenQuestions.length
                : entry.id === 'design'
                  ? designOpenQuestions.length
                  : qaOpenQuestions.length;

            return (
              <div
                key={entry.id}
                className={`ads-tl-cross-card ${
                  entry.id === currentLens ? 'ads-tl-cross-card--current' : ''
                }`}
              >
                <div className="ads-tl-cross-card__head">
                  <span className="ads-tl-cross-card__title">
                    {entry.label}
                  </span>
                  {reviewMeta ? (
                    <AdsLozenge
                      appearance={reviewMeta.appearance}
                      icon={reviewMeta.icon}
                    >
                      {reviewMeta.label}
                    </AdsLozenge>
                  ) : (
                    <AdsLozenge appearance="default">Not generated</AdsLozenge>
                  )}
                </div>
                <div className="ads-tl-cross-card__foot">
                  <span className="ads-text-subtlest">
                    {entry.spec
                      ? `${openQ} open question${openQ === 1 ? '' : 's'}`
                      : 'Not started yet'}
                  </span>
                  {entry.id !== currentLens && onSwitchLens && (
                    <AdsButton
                      appearance="subtle"
                      spacing="compact"
                      onClick={() => onSwitchLens(entry.id)}
                    >
                      Open
                    </AdsButton>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {designEngDeps.length > 0 && (
          <div className="ads-detail-block">
            <div className="ads-detail-block__label">
              Design Dependencies on Engineering ({designEngDeps.length})
            </div>
            <ul className="ads-bullet-list">
              {designEngDeps.slice(0, 6).map((dep) => (
                <li key={dep.id}>
                  <code>{dep.id}</code> — {dep.title} ({dep.target})
                  {dep.relatedEngineeringItemIds &&
                    dep.relatedEngineeringItemIds.length > 0 && (
                      <span>
                        {' '}
                        · Links:{' '}
                        {dep.relatedEngineeringItemIds.map((id, idx) => (
                          <React.Fragment key={id}>
                            {idx > 0 && ', '}
                            <code>{id}</code>
                          </React.Fragment>
                        ))}
                      </span>
                    )}
                </li>
              ))}
            </ul>
          </div>
        )}

        {qaEngineeringTestabilityGaps.length > 0 && (
          <div className="ads-detail-block">
            <div className="ads-detail-block__label">
              QA Testability &amp; Engineering Specification Gaps (
              {qaEngineeringTestabilityGaps.length})
            </div>
            <ul className="ads-bullet-list">
              {qaEngineeringTestabilityGaps.slice(0, 6).map((gap) => (
                <li key={gap.id}>
                  <code>{gap.id}</code> — {gap.label}
                  {gap.reqs.length > 0 && onNavigateToRequirement && (
                    <span>
                      {' '}
                      ·{' '}
                      {gap.reqs.map((reqId) => (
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
                </li>
              ))}
            </ul>
          </div>
        )}

        {(engOpenQuestions.length > 0 ||
          designOpenQuestions.length > 0 ||
          qaOpenQuestions.length > 0) && (
          <div className="ads-detail-block">
            <div className="ads-detail-block__label">
              Unresolved Questions Across Lenses (Eng: {engOpenQuestions.length}{' '}
              · Design: {designOpenQuestions.length} · QA:{' '}
              {qaOpenQuestions.length})
            </div>
            <ul className="ads-bullet-list">
              {engOpenQuestions.slice(0, 3).map((q) => (
                <li key={`eng-${q.id}`}>
                  <AdsLozenge appearance="default">Engineering</AdsLozenge>{' '}
                  <code>{q.id}</code>: {q.question}
                  {q.relatedFindingIds.length > 0 && onNavigateToFinding && (
                    <span>
                      {' '}
                      (
                      {q.relatedFindingIds.map((fid, i) => (
                        <React.Fragment key={fid}>
                          {i > 0 && ', '}
                          <button
                            type="button"
                            className="ads-link-chip"
                            onClick={() => onNavigateToFinding(fid)}
                          >
                            {fid}
                          </button>
                        </React.Fragment>
                      ))}
                      )
                    </span>
                  )}
                </li>
              ))}
              {designOpenQuestions.slice(0, 3).map((q) => (
                <li key={`des-${q.id}`}>
                  <AdsLozenge appearance="default">Design</AdsLozenge>{' '}
                  <code>{q.id}</code>: {q.question}
                </li>
              ))}
              {qaOpenQuestions.slice(0, 3).map((q) => (
                <li key={`qa-${q.id}`}>
                  <AdsLozenge appearance="default">QA</AdsLozenge>{' '}
                  <code>{q.id}</code>: {q.question}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </AdsDisclosure>
  );
};
