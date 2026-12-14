import React, { useRef } from 'react';
import { AdsButton, AdsIcon, AdsLozenge } from '../components/ads';
import {
  IllustratedFeatureBlock,
  PrdIllustration,
} from '../components/illustrations';

export interface WelcomePageProps {
  hasActivePrd?: boolean;
  onOpenWorkspace: () => void;
  onOpenHelpCentre: () => void;
}

const HOW_IT_WORKS_STEPS = [
  {
    stepNumber: 1,
    illustration: 'analyze-prd' as const,
    title: 'Analyze your PRD',
    description:
      'Extract requirements and understand the product scope from a Confluence page.',
  },
  {
    stepNumber: 2,
    illustration: 'find-gaps' as const,
    title: 'Find gaps and risks',
    description:
      'Identify ambiguities, missing information, conflicting requirements and unresolved questions.',
  },
  {
    stepNumber: 3,
    illustration: 'engineering-spec' as const,
    title: 'Create execution-ready specifications',
    description:
      'Generate structured engineering specifications with evidence and traceability, review and approve them, and publish them to Confluence.',
  },
] as const;

const BENEFITS = [
  {
    icon: 'list' as const,
    title: 'Better requirement clarity before development',
    description:
      'Structure product scope, personas, acceptance criteria, and categorized requirements with verbatim quotes from the source PRD.',
  },
  {
    icon: 'discovery' as const,
    title: 'Visibility into gaps, risks and dependencies',
    description:
      'Surface missing details, ambiguities, conflicts, and unanswered stakeholder questions with severity and evidence before coding begins.',
  },
  {
    icon: 'layers' as const,
    title: 'Traceability between original requirements and generated specifications',
    description:
      'Keep every generated engineering specification item, recommendation decision, and clarification linked to its source requirements and findings.',
  },
] as const;

export const WelcomePage: React.FC<WelcomePageProps> = ({
  hasActivePrd = false,
  onOpenWorkspace,
  onOpenHelpCentre,
}) => {
  const howItWorksRef = useRef<HTMLElement | null>(null);

  const handleLearnHowItWorks = () => {
    const target = howItWorksRef.current;
    if (target && typeof target.scrollIntoView === 'function') {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="ads-guide-page" aria-labelledby="welcome-page-heading">
      {/* A. Hero section */}
      <section className="ads-welcome-hero" aria-labelledby="welcome-page-heading">
        <div className="ads-welcome-hero__content">
          <div className="ads-welcome-hero__brand-row">
            <span className="ads-eyebrow">PRD Lenses</span>
            <AdsLozenge appearance="inprogress">Confluence Forge App</AdsLozenge>
          </div>

          <h1 id="welcome-page-heading" className="ads-welcome-hero__title">
            Turn product requirements into execution-ready plans.
          </h1>

          <p className="ads-welcome-hero__desc">
            PRD Lenses analyzes Confluence product requirements, identifies gaps
            and risks, and generates structured, traceable engineering
            specifications ready for team review and publishing.
          </p>

          <div className="ads-button-row ads-welcome-hero__actions">
            <AdsButton
              appearance="primary"
              iconAfter="arrow-right"
              onClick={onOpenWorkspace}
            >
              Open your workspace
            </AdsButton>
            <AdsButton appearance="default" onClick={handleLearnHowItWorks}>
              Learn how it works
            </AdsButton>
          </div>
        </div>

        <div className="ads-welcome-hero__media">
          <PrdIllustration
            name="hero-analysis"
            title="Structured analysis of a Confluence product requirements document"
            className="ads-welcome-hero__illustration"
          />
        </div>
      </section>

      {/* B. How it works */}
      <section
        id="welcome-how-it-works"
        ref={howItWorksRef}
        className="ads-guide-section"
        aria-labelledby="welcome-how-heading"
      >
        <div className="ads-guide-section__head">
          <h2 id="welcome-how-heading" className="ads-guide-section__title">
            How it works
          </h2>
          <p className="ads-guide-section__subtitle">
            Move from a live Confluence PRD to an approved, published
            Engineering Specification in three connected stages.
          </p>
        </div>

        <div className="ads-how-grid">
          {HOW_IT_WORKS_STEPS.map((step) => (
            <IllustratedFeatureBlock
              key={step.stepNumber}
              layout="vertical"
              stepNumber={step.stepNumber}
              eyebrow={`Step ${step.stepNumber}`}
              illustration={step.illustration}
              title={step.title}
              description={<p>{step.description}</p>}
            />
          ))}
        </div>
      </section>

      {/* C. Why PRD Lenses? */}
      <section
        className="ads-guide-section"
        aria-labelledby="welcome-why-heading"
      >
        <div className="ads-guide-section__head">
          <h2 id="welcome-why-heading" className="ads-guide-section__title">
            Why PRD Lenses?
          </h2>
          <p className="ads-guide-section__subtitle">
            Built for product managers and engineering teams working inside
            Confluence.
          </p>
        </div>

        <div className="ads-benefits-grid">
          {BENEFITS.map((benefit) => (
            <article key={benefit.title} className="ads-benefit-card">
              <div className="ads-benefit-card__icon" aria-hidden="true">
                <AdsIcon name={benefit.icon} size="large" />
              </div>
              <h3 className="ads-benefit-card__title">{benefit.title}</h3>
              <p className="ads-benefit-card__desc">{benefit.description}</p>
            </article>
          ))}
        </div>
      </section>

      {/* D. Getting started */}
      <section
        className="ads-guide-section"
        aria-labelledby="welcome-start-heading"
      >
        <IllustratedFeatureBlock
          layout="horizontal"
          illustration="checklist"
          eyebrow="Getting started"
          title="Open a Confluence PRD and start your analysis"
          description={
            <>
              <p>
                Enter your workspace to search accessible Confluence pages,
                filter by space, or paste a Confluence page URL or numeric Page
                ID. Recently analysed PRDs appear with live freshness and
                publication status.
              </p>
              <p>
                You can also open PRD Lenses directly from any Confluence page
                via <strong>More actions (•••) → PRD Lenses</strong>.
              </p>
            </>
          }
          actions={
            <>
              <AdsButton
                appearance="primary"
                iconAfter="arrow-right"
                onClick={onOpenWorkspace}
              >
                {hasActivePrd ? 'Return to your workspace' : 'Open your workspace'}
              </AdsButton>
              <AdsButton
                appearance="subtle"
                iconBefore="info"
                onClick={onOpenHelpCentre}
              >
                Open Help Centre
              </AdsButton>
            </>
          }
        />
      </section>
    </div>
  );
};
