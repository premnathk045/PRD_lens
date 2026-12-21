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
    illustrationTitle: 'Analyzing a Confluence PRD to extract structured requirements',
    title: 'Analyze your PRD',
    description: (
      <p>
        Extract and structure product requirements from a Confluence page.
        Understand the product scope, users, features, acceptance criteria and
        key requirements.
      </p>
    ),
  },
  {
    stepNumber: 2,
    illustration: 'find-gaps' as const,
    illustrationTitle: 'Identifying gaps, ambiguities, and risks across requirements',
    title: 'Find gaps and risks',
    description: (
      <p>
        Identify ambiguities, missing information, conflicting requirements,
        incomplete acceptance criteria and unresolved questions. Review findings
        with supporting evidence and recommendations.
      </p>
    ),
  },
  {
    stepNumber: 3,
    illustration: 'team-specs' as const,
    illustrationTitle: 'Cross-functional teams collaborating on Engineering, Design and QA specifications',
    title: 'Generate team specifications',
    description: (
      <>
        <p>
          Transform analyzed requirements into structured specifications for
          different teams:
        </p>
        <ul className="ads-illus-block__list">
          <li>
            <strong>Engineering Lens</strong> — Technical requirements,
            architecture considerations, implementation guidance and engineering
            acceptance criteria.
          </li>
          <li>
            <strong>Design Lens</strong> — UX/UI requirements, user flows,
            interaction considerations, design states and accessibility
            considerations.
          </li>
          <li>
            <strong>QA Lens</strong> — Test scenarios, edge cases, validation
            requirements, regression considerations and quality coverage.
          </li>
        </ul>
        <p>
          Each specification maintains traceability to the original requirements
          and relevant intelligence findings.
        </p>
      </>
    ),
  },
  {
    stepNumber: 4,
    illustration: 'publish-confluence' as const,
    illustrationTitle: 'Reviewing, approving and publishing specifications to Confluence',
    title: 'Review and publish',
    description: (
      <p>
        Review, edit and approve generated specifications before publishing them
        as structured child pages under the original Confluence PRD. Keep team
        documentation connected to its source.
      </p>
    ),
  },
  {
    stepNumber: 5,
    illustration: 'jira-execution' as const,
    illustrationTitle: 'Planning and tracking approved delivery items on a Jira board',
    title: 'Plan and track Jira execution',
    description: (
      <>
        <p>
          Bring approved Engineering, Design and QA specifications together into
          a unified delivery plan. Review and refine proposed Jira work items,
          approve what should be created, and create traceable Jira issues in
          your selected project.
        </p>
        <p>
          Monitor requirement coverage and manually review potential changes and
          their impact before approving Jira updates.
        </p>
      </>
    ),
  },
  {
    stepNumber: 6,
    illustration: 'engineering-spec' as const,
    illustrationTitle: 'Exploring an interactive end-to-end traceability map from PRD to Jira execution',
    title: 'Visualize end-to-end traceability',
    description: (
      <>
        <p>
          Open the interactive <strong>PRD Execution Map</strong> to view a
          six-stage traceability graph connecting your source PRD, extracted
          requirements, intelligence findings, team specifications, Confluence
          publications and Jira issues.
        </p>
        <p>
          Highlight upstream and downstream dependencies, filter by coverage or
          status, and jump directly to any specification, published page or Jira
          work item.
        </p>
      </>
    ),
  },
  {
    stepNumber: 7,
    illustration: 'review-approval' as const,
    illustrationTitle: 'Consulting the PRD Lenses Coordinator Rovo agent for readiness and change impact',
    title: 'Coordinate with the PRD Lenses Coordinator',
    description: (
      <>
        <p>
          Use <strong>Ask Coordinator</strong> or <strong>AI Agent</strong> to
          consult the <strong>PRD Lenses Coordinator</strong> (Rovo Agent),
          grounded in your workspace&apos;s persisted requirements, findings,
          specifications and Jira mappings.
        </p>
        <p>
          Ask whether a PRD is ready for engineering, uncover missing QA or Jira
          coverage, inspect the potential impact of PRD updates, or queue a
          draft Jira delivery plan for team review.
        </p>
      </>
    ),
  },
] as const;

const BENEFITS = [
  {
    icon: 'list' as const,
    title: 'Better requirement clarity before development',
    description:
      'Structure product scope, personas, acceptance criteria and categorized requirements with evidence taken directly from the source PRD.',
  },
  {
    icon: 'discovery' as const,
    title: 'Visibility into gaps, risks and dependencies',
    description:
      'Surface missing details, ambiguities, conflicts and unanswered stakeholder questions before teams begin implementation.',
  },
  {
    icon: 'overview' as const,
    title: 'Team-specific specifications from one source of truth',
    description:
      'Generate dedicated Engineering, Design and QA specifications from the same analyzed PRD, helping teams work from a consistent understanding of product requirements.',
  },
  {
    icon: 'layers' as const,
    title: 'Traceability from requirements to execution',
    description:
      'Connect generated specification items and recommendations to their source requirements and findings. Carry that traceability forward into Jira work items to understand how requirements translate into delivery.',
  },
  {
    icon: 'check-circle' as const,
    title: 'Human-reviewed AI-generated outputs',
    description:
      'AI-generated content is designed for team review. Edit, validate and approve specifications and Jira delivery plans before publishing or creating work items.',
  },
  {
    icon: 'external-link' as const,
    title: 'Connected Confluence and Jira workflows',
    description:
      'Keep requirements and specifications in Confluence while turning approved delivery plans into actionable Jira work. Review potential changes manually rather than relying on automatic synchronization.',
  },
  {
    icon: 'network' as const,
    title: 'Visual end-to-end execution mapping',
    description:
      'Explore the interactive PRD Execution Map to trace how source requirements flow through findings, Engineering, Design and QA specifications, Confluence publications and Jira issues—and spot coverage gaps at a glance.',
  },
  {
    icon: 'sparkle' as const,
    title: 'Conversational readiness and coverage guidance',
    description:
      'Ask the PRD Lenses Coordinator (Rovo Agent) to assess PRD readiness, highlight missing QA or Jira coverage, inspect change impact and prepare draft Jira delivery plans grounded in your workspace data.',
  },
  {
    icon: 'refresh' as const,
    title: 'Change-impact awareness across the delivery chain',
    description:
      'Detect when a Confluence PRD or upstream specification changes, surface affected requirements and active Jira work items, and review proposed updates before applying changes.',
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
            Turn product requirements into coordinated, execution-ready plans.
          </h1>

          <p className="ads-welcome-hero__desc">
            PRD Lenses transforms Confluence product requirements into
            structured, team-specific specifications. Analyze requirements,
            uncover gaps and risks, generate Engineering, Design and QA
            specifications, and connect approved work to Jira — with evidence,
            traceability and human review at every stage.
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

          <p className="ads-welcome-hero__tagline">
            <em>
              From a high-level product requirements document to cross-functional
              execution.
            </em>
          </p>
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
            Move from a live Confluence PRD to coordinated team specifications
            and Jira execution through seven connected stages.
          </p>
        </div>

        <div className="ads-workflow-guide-list">
          {HOW_IT_WORKS_STEPS.map((step) => (
            <IllustratedFeatureBlock
              key={step.stepNumber}
              layout="horizontal"
              stepNumber={step.stepNumber}
              eyebrow={`Stage ${step.stepNumber}`}
              illustration={step.illustration}
              illustrationTitle={step.illustrationTitle}
              title={step.title}
              description={step.description}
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
            Built for product managers and cross-functional teams working inside
            Confluence and Jira.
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
                ID.
              </p>
              <p>
                Recently analyzed PRDs appear with their analysis status,
                freshness and publication information. Select a PRD to continue
                working with its requirements, intelligence findings, team
                specifications and Jira delivery plan.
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
