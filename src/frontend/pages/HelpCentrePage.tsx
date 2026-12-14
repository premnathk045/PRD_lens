import React, { useRef } from 'react';
import {
  AdsButton,
  AdsDisclosure,
  AdsLozenge,
  AdsPageHeader,
  AdsSectionMessage,
} from '../components/ads';
import { IllustratedFeatureBlock } from '../components/illustrations';

export interface HelpCentrePageProps {
  hasActivePrd?: boolean;
  onOpenWorkspace: () => void;
  onOpenWelcome: () => void;
}

const WORKFLOW_GUIDE_STEPS = [
  {
    stepNumber: 1,
    illustration: 'analyze-prd' as const,
    badge: <AdsLozenge appearance="inprogress">Phase 1–3</AdsLozenge>,
    title: 'PRD context and requirement extraction',
    description: (
      <>
        <p>
          PRD Lenses fetches the live Confluence page via your user permissions
          (Storage or Atlassian Document Format), displays the structured PRD in{' '}
          <strong>Current PRD</strong>, and extracts product objectives,
          personas, categorized requirements, constraints, integrations,
          assumptions, success metrics, and acceptance criteria.
        </p>
        <p>
          Every extracted requirement includes a verbatim source quote, section
          reference, priority, confidence level, and an{' '}
          <AdsLozenge appearance="success">Explicit</AdsLozenge> or{' '}
          <AdsLozenge appearance="moved">Inferred</AdsLozenge> tag.
        </p>
      </>
    ),
  },
  {
    stepNumber: 2,
    illustration: 'find-gaps' as const,
    badge: <AdsLozenge appearance="inprogress">Phase 4</AdsLozenge>,
    title: 'Requirements Intelligence — findings, severity, evidence and recommendations',
    description: (
      <>
        <p>
          Requirements Intelligence cross-checks extracted requirements against
          the source PRD to surface six finding categories:{' '}
          <em>Missing Requirement</em>, <em>Ambiguity</em>, <em>Conflict</em>,{' '}
          <em>Incomplete Acceptance Criteria</em>, <em>Unanswered Question</em>,
          and <em>Potential Risk</em>.
        </p>
        <p>
          Each finding shows severity (Critical, High, Medium, Low), verified
          source evidence, linked requirement IDs, and a recommended resolution
          or stakeholder question. You can mark findings as <strong>Open</strong>,{' '}
          <strong>Accepted</strong>, <strong>Resolved</strong>, or{' '}
          <strong>Dismissed</strong> with notes and inspect previous runs.
        </p>
      </>
    ),
  },
  {
    stepNumber: 3,
    illustration: 'engineering-spec' as const,
    badge: <AdsLozenge appearance="inprogress">Phase 5</AdsLozenge>,
    title: 'Engineering Lens — generated specifications and requirement classifications',
    description: (
      <>
        <p>
          Under <strong>Team Lenses → Engineering Lens</strong>, PRD Lenses
          synthesizes the PRD, latest extraction, and latest Requirements
          Intelligence into a structured Engineering Specification covering
          functional/non-functional items, components, APIs, data, security,
          performance, error handling, integrations, risks, open questions, and
          traceability coverage.
        </p>
        <p>
          Every item carries an evidence classification so engineers can
          distinguish confirmed facts from inferred details, recommendations,
          assumptions, and open questions. Design Lens and QA Lens appear as
          planned future capabilities.
        </p>
      </>
    ),
  },
  {
    stepNumber: 4,
    illustration: 'review-approval' as const,
    badge: <AdsLozenge appearance="moved">Human Gate</AdsLozenge>,
    title: 'Review and approval',
    description: (
      <>
        <p>
          Generated specifications start in <strong>Draft</strong> and never
          publish automatically. Teams can edit the Executive Summary and
          individual items (or reset edits back to the original AI baseline),{' '}
          <strong>Accept</strong> or <strong>Reject</strong> recommended
          approaches, and add <strong>Engineering Clarifications</strong>.
        </p>
        <p>
          When review is complete, a team member explicitly advances the status
          from <strong>Draft</strong> → <strong>In Review</strong> →{' '}
          <strong>Approved</strong>.
        </p>
      </>
    ),
  },
  {
    stepNumber: 5,
    illustration: 'publish-confluence' as const,
    badge: <AdsLozenge appearance="success">Phase 6</AdsLozenge>,
    title: 'Confluence publishing',
    description: (
      <>
        <p>
          Once an Engineering Specification is <strong>Approved</strong> and
          synchronized with the latest PRD, extraction, and intelligence, you can
          publish it from Engineering Lens or <strong>Publications</strong>.
        </p>
        <p>
          PRD Lenses creates a new Confluence child page under the original PRD
          titled{' '}
          <code>[PRD Lenses] Engineering Specification — &lt;PRD Title&gt;</code>{' '}
          with full traceability tables and metadata—leaving the source PRD
          untouched.
        </p>
      </>
    ),
  },
] as const;

const AI_CLASSIFICATIONS = [
  {
    label: 'Confirmed Requirement',
    appearance: 'success' as const,
    summary: 'Explicitly stated in the source PRD.',
    detail:
      'Backed directly by explicit statements in the Confluence PRD (or by an explicitly approved Engineering Clarification) with verified source quotes.',
  },
  {
    label: 'Derived Requirement',
    appearance: 'inprogress' as const,
    summary: 'Inferred from available requirements.',
    detail:
      'Logically implied by stated PRD requirements, integrations, or constraints rather than written verbatim. Review to confirm engineering intent.',
  },
  {
    label: 'Recommended Approach',
    appearance: 'new' as const,
    summary: 'Suggested approaches requiring consideration.',
    detail:
      'Proposed technical approaches, components, API contracts, data models, or candidate acceptance criteria. Requires an explicit Accept or Reject decision.',
  },
  {
    label: 'Assumption',
    appearance: 'moved' as const,
    summary: 'Details that have not been confirmed.',
    detail:
      'Baseline premises surfaced where the PRD is silent or implicit. Validate with product and architecture owners before treating as committed scope.',
  },
  {
    label: 'Unresolved Question',
    appearance: 'removed' as const,
    summary: 'Items requiring stakeholder clarification.',
    detail:
      'Missing decisions, unresolved conflicts, or open high-severity intelligence findings that require stakeholder answers before finalizing implementation.',
  },
] as const;

const FAQ_ITEMS = [
  {
    id: 'faq-cant-analyze',
    question: "Why can't I analyze this Confluence page?",
    defaultOpen: true,
    answer: (
      <>
        <p>
          PRD Lenses enforces Confluence permissions and content checks before
          running AI analysis:
        </p>
        <ul className="ads-bullet-list">
          <li>
            <strong>Permissions:</strong> Confluence data is fetched using your
            active Atlassian account (<code>api.asUser()</code>). You must have
            permission to view the page and its space.
          </li>
          <li>
            <strong>Page status and type:</strong> Only active (
            <code>current</code>) Confluence <code>page</code> items are supported.
            Archived pages, trashed pages, or non-page content types are blocked.
          </li>
          <li>
            <strong>Empty or oversized pages:</strong> Pages with an empty body
            cannot be analysed. Very large PRDs above processing limits
            (140,000 characters for extraction; 200,000 combined characters for
            intelligence and Engineering Specification generation) must be split
            into smaller linked pages.
          </li>
          <li>
            <strong>Environment &amp; configuration:</strong> AI analysis
            requires running inside the Forge Confluence host with a configured
            Gemini API key on the backend.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'faq-unresolved-findings',
    question: 'Why are some findings unresolved?',
    defaultOpen: false,
    answer: (
      <>
        <p>
          Requirements Intelligence findings start as <strong>Open</strong> (or
          can be marked <strong>Accepted</strong> while awaiting follow-up) and
          stay unresolved until a team member marks them{' '}
          <strong>Resolved</strong> or <strong>Dismissed</strong>—or updates the
          source PRD and re-runs analysis.
        </p>
        <p>
          If any <strong>Critical</strong> or <strong>High</strong> severity
          findings remain unresolved when you generate an Engineering
          Specification, PRD Lenses asks you to explicitly acknowledge them and
          preserves those unresolved items as risks and open questions in the
          generated specification rather than hiding them.
        </p>
      </>
    ),
  },
  {
    id: 'faq-prd-changes',
    question: 'What happens when the source PRD changes?',
    defaultOpen: false,
    answer: (
      <>
        <p>
          Each saved extraction, intelligence run, and Engineering Specification
          stores the Confluence <code>pageVersion</code> and upstream artifact
          IDs it was generated from. When the Confluence PRD advances to a newer
          version, PRD Lenses detects the mismatch and marks downstream
          artifacts as <strong>Stale</strong> or{' '}
          <strong>Updates Available</strong> without deleting your saved work.
        </p>
        <p>
          To synchronize, re-run Requirements Extraction on the updated PRD,
          refresh Requirements Intelligence (matching prior finding decisions are
          carried forward as context), and regenerate the Engineering
          Specification.
        </p>
      </>
    ),
  },
  {
    id: 'faq-stale-spec',
    question: 'What does a stale specification mean?',
    defaultOpen: false,
    answer: (
      <>
        <p>
          A <strong>Stale</strong> Engineering Specification means the live
          Confluence PRD has a newer version than the specification, or a newer
          Requirements Extraction or Requirements Intelligence run has been
          saved upstream.
        </p>
        <p>
          You can still view a stale specification and any previously published
          Confluence child page remains intact, but PRD Lenses blocks
          publishing or updating Confluence from a stale specification until you
          refresh upstream stages, regenerate, and re-approve.
        </p>
      </>
    ),
  },
  {
    id: 'faq-edit-specs',
    question: 'Can I edit generated specifications?',
    defaultOpen: false,
    answer: (
      <>
        <p>
          <strong>Yes.</strong> On the latest Engineering Specification, you can
          edit the Executive Summary and any item&apos;s title, description, and
          rationale—or reset any edited item back to the original AI-generated
          baseline, which is always preserved.
        </p>
        <p>
          You can also record <strong>Accept</strong> or <strong>Reject</strong>{' '}
          decisions on recommended approaches and add or update{' '}
          <strong>Engineering Clarifications</strong>. Any edit, recommendation
          decision, or clarification update on an <strong>Approved</strong> (or{' '}
          <strong>Draft</strong>) specification automatically returns its review
          status to <strong>In Review</strong> so changes are explicitly
          re-approved before publishing. Historical snapshots are read-only.
        </p>
      </>
    ),
  },
  {
    id: 'faq-publish-spec',
    question: 'What happens when I publish a specification?',
    defaultOpen: false,
    answer: (
      <>
        <p>
          Publishing requires the latest, non-stale Engineering Specification to
          have review status <strong>Approved</strong>. After you confirm in the
          publish dialog, PRD Lenses renders the approved specification into
          Atlassian Document Format (ADF) and creates a new child page under the
          source PRD titled{' '}
          <code>[PRD Lenses] Engineering Specification — &lt;PRD Title&gt;</code>.
        </p>
        <p>
          The source PRD itself is never modified, and publication history is
          recorded in Forge storage for auditability.
        </p>
      </>
    ),
  },
  {
    id: 'faq-update-published',
    question: 'Can I update an already published specification?',
    defaultOpen: false,
    answer: (
      <>
        <p>
          <strong>Yes.</strong> Once you edit, regenerate, and re-approve a
          newer Engineering Specification revision, the publication status shows{' '}
          <strong>Update Available</strong>. Clicking{' '}
          <strong>Update Published Page</strong> updates the existing PRD
          Lenses-generated child page in place after confirmation.
        </p>
        <p>
          Before updating, PRD Lenses checks page provenance and Confluence
          version numbers. If someone edited the generated child page directly in
          Confluence, PRD Lenses reports a version conflict and requires
          explicit confirmation before overwriting—and it never overwrites
          unrelated Confluence pages.
        </p>
      </>
    ),
  },
] as const;

export const HelpCentrePage: React.FC<HelpCentrePageProps> = ({
  hasActivePrd = false,
  onOpenWorkspace,
  onOpenWelcome,
}) => {
  const gettingStartedRef = useRef<HTMLElement | null>(null);
  const workflowRef = useRef<HTMLElement | null>(null);
  const aiResultsRef = useRef<HTMLElement | null>(null);
  const faqRef = useRef<HTMLElement | null>(null);

  const scrollToSection = (ref: React.RefObject<HTMLElement | null>) => {
    const target = ref.current;
    if (target && typeof target.scrollIntoView === 'function') {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="ads-guide-page" aria-labelledby="help-centre-heading">
      <AdsPageHeader
        title="Help Centre"
        titleId="help-centre-heading"
        lozenges={<AdsLozenge appearance="inprogress">Product Guide</AdsLozenge>}
        subtitle="Understand how PRD Lenses works, how AI-generated findings and classifications are structured, and how to review and publish Engineering Specifications in Confluence."
        actions={
          <>
            <AdsButton appearance="default" onClick={onOpenWelcome}>
              Welcome
            </AdsButton>
            <AdsButton
              appearance="primary"
              iconAfter="arrow-right"
              onClick={onOpenWorkspace}
            >
              {hasActivePrd ? 'Back to workspace' : 'Open your workspace'}
            </AdsButton>
          </>
        }
        bottomBar={
          <nav
            className="ads-help-jump-nav"
            aria-label="Help Centre sections"
          >
            <button
              type="button"
              className="ads-help-jump-link"
              onClick={() => scrollToSection(gettingStartedRef)}
            >
              Getting started
            </button>
            <button
              type="button"
              className="ads-help-jump-link"
              onClick={() => scrollToSection(workflowRef)}
            >
              Understanding the workflow
            </button>
            <button
              type="button"
              className="ads-help-jump-link"
              onClick={() => scrollToSection(aiResultsRef)}
            >
              AI-generated results
            </button>
            <button
              type="button"
              className="ads-help-jump-link"
              onClick={() => scrollToSection(faqRef)}
            >
              Common questions
            </button>
          </nav>
        }
      />

      {/* A. Getting started */}
      <section
        id="help-getting-started"
        ref={gettingStartedRef}
        className="ads-guide-section"
        aria-labelledby="help-getting-started-heading"
      >
        <div className="ads-guide-section__head">
          <span className="ads-eyebrow">Section A</span>
          <h2
            id="help-getting-started-heading"
            className="ads-guide-section__title"
          >
            Getting started
          </h2>
        </div>

        <div className="ads-help-getting-started-grid">
          <article className="ads-help-topic-card">
            <h3 className="ads-help-topic-card__title">What is PRD Lenses?</h3>
            <p className="ads-help-topic-card__body">
              PRD Lenses is an Atlassian Forge application for Confluence that
              turns Product Requirements Documents into structured requirements,
              surfaces ambiguities and risks, and generates reviewable,
              evidence-linked Engineering Specifications ready to publish as
              Confluence child pages.
            </p>
          </article>

          <article className="ads-help-topic-card">
            <h3 className="ads-help-topic-card__title">How to open a PRD</h3>
            <p className="ads-help-topic-card__body">
              Open <strong>Workspace</strong> to search accessible Confluence
              pages, filter by space, or paste a Confluence page URL or numeric
              Page ID. You can also launch PRD Lenses from any Confluence page
              via <strong>More actions (•••) → PRD Lenses</strong>.
            </p>
          </article>

          <article className="ads-help-topic-card">
            <h3 className="ads-help-topic-card__title">
              How the workflow operates
            </h3>
            <p className="ads-help-topic-card__body">
              Work progresses through connected stages:{' '}
              <strong>
                Current PRD → Requirements Extraction → Requirements Intelligence
                → Engineering Lens → Review &amp; Approval → Confluence
                Publishing
              </strong>
              . Every stage tracks the source PRD version so stale outputs are
              immediately visible.
            </p>
          </article>

          <article className="ads-help-topic-card">
            <h3 className="ads-help-topic-card__title">
              What to expect when starting an analysis
            </h3>
            <p className="ads-help-topic-card__body">
              Opening a PRD loads saved results first with zero automatic AI
              calls. When you trigger extraction, intelligence, or specification
              generation, work runs asynchronously in Forge background queues
              and polls automatically until saved—preserving prior results if a
              run fails.
            </p>
          </article>
        </div>
      </section>

      {/* B. Understanding the workflow */}
      <section
        id="help-workflow"
        ref={workflowRef}
        className="ads-guide-section"
        aria-labelledby="help-workflow-heading"
      >
        <div className="ads-guide-section__head">
          <span className="ads-eyebrow">Section B</span>
          <h2 id="help-workflow-heading" className="ads-guide-section__title">
            Understanding the workflow
          </h2>
          <p className="ads-guide-section__subtitle">
            Each stage builds on verified upstream outputs in actual usage order.
          </p>
        </div>

        <div className="ads-workflow-guide-list">
          {WORKFLOW_GUIDE_STEPS.map((step) => (
            <IllustratedFeatureBlock
              key={step.stepNumber}
              layout="horizontal"
              stepNumber={step.stepNumber}
              badge={step.badge}
              illustration={step.illustration}
              title={step.title}
              description={step.description}
            />
          ))}
        </div>
      </section>

      {/* C. Understanding AI-generated results */}
      <section
        id="help-ai-results"
        ref={aiResultsRef}
        className="ads-guide-section"
        aria-labelledby="help-ai-results-heading"
      >
        <div className="ads-guide-section__head">
          <span className="ads-eyebrow">Section C</span>
          <h2 id="help-ai-results-heading" className="ads-guide-section__title">
            Understanding AI-generated results
          </h2>
          <p className="ads-guide-section__subtitle">
            PRD Lenses classifies every Engineering Specification item by its
            evidence basis so teams know what is confirmed and what still needs
            validation.
          </p>
        </div>

        <AdsSectionMessage
          appearance="warning"
          title="Human review is always required"
        >
          AI-generated suggestions, derived requirements, assumptions, and open
          questions are decision-support drafts. They must be reviewed by
          product and engineering owners and must not automatically be treated
          as confirmed requirements.
        </AdsSectionMessage>

        <div className="ads-ai-results-layout">
          <div className="ads-ai-classification-list">
            {AI_CLASSIFICATIONS.map((item) => (
              <article key={item.label} className="ads-classification-row">
                <div className="ads-classification-row__head">
                  <AdsLozenge appearance={item.appearance}>
                    {item.label}
                  </AdsLozenge>
                  <span className="ads-classification-row__summary">
                    {item.summary}
                  </span>
                </div>
                <p className="ads-classification-row__detail">{item.detail}</p>
              </article>
            ))}
          </div>

          <aside className="ads-ai-results-aside" aria-hidden="true">
            <IllustratedFeatureBlock
              layout="vertical"
              illustration="checklist"
              eyebrow="Evidence discipline"
              title="Verify before approving"
              description={
                <p>
                  Only items explicitly stated in the PRD—or explicitly approved
                  in Engineering Clarifications—carry Confirmed Requirement
                  status.
                </p>
              }
            />
          </aside>
        </div>
      </section>

      {/* D. Common questions and troubleshooting */}
      <section
        id="help-faq"
        ref={faqRef}
        className="ads-guide-section"
        aria-labelledby="help-faq-heading"
      >
        <div className="ads-guide-section__head">
          <span className="ads-eyebrow">Section D</span>
          <h2 id="help-faq-heading" className="ads-guide-section__title">
            Common questions and troubleshooting
          </h2>
          <p className="ads-guide-section__subtitle">
            Answers based on PRD Lenses&apos; implemented Confluence, AI,
            review, and publishing behavior.
          </p>
        </div>

        <div className="ads-disclosure-stack">
          {FAQ_ITEMS.map((item) => (
            <AdsDisclosure
              key={item.id}
              title={item.question}
              defaultOpen={item.defaultOpen}
            >
              <div className="ads-faq-answer">{item.answer}</div>
            </AdsDisclosure>
          ))}
        </div>
      </section>
    </div>
  );
};
