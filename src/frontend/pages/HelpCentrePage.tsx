import React, { useState } from 'react';
import type { WorkspaceSectionId } from '../types';
import {
  AdsButton,
  AdsDisclosure,
  AdsIcon,
  AdsLozenge,
  AdsPageHeader,
  AdsSectionMessage,
  AdsTabs,
  type AdsIconName,
  type AdsLozengeAppearance,
  type AdsTabItem,
} from '../components/ads';
import {
  IllustratedFeatureBlock,
  PrdIllustration,
} from '../components/illustrations';

export type HelpCentreTabId =
  | 'getting-started'
  | 'workflow'
  | 'team-lenses'
  | 'publishing'
  | 'jira'
  | 'ai-assistance'
  | 'troubleshooting';

export interface HelpCentrePageProps {
  hasActivePrd?: boolean;
  defaultTab?: HelpCentreTabId;
  canOpenRovoCoordinator?: boolean;
  isOpeningRovoCoordinator?: boolean;
  onOpenWorkspace: () => void;
  onOpenWelcome: () => void;
  onNavigateToSection?: (section: WorkspaceSectionId) => void;
  onOpenRovoCoordinator?: () => void;
  onOpenAiAgent?: () => void;
}

type FaqCategory = 'all' | 'analysis' | 'specs' | 'publishing' | 'jira';

const HELP_TABS: ReadonlyArray<AdsTabItem<HelpCentreTabId>> = [
  { id: 'getting-started', label: 'Getting started' },
  { id: 'workflow', label: 'Workflow' },
  { id: 'team-lenses', label: 'Team Lenses' },
  { id: 'publishing', label: 'Publishing' },
  { id: 'jira', label: 'Jira integration' },
  { id: 'ai-assistance', label: 'AI assistance' },
  { id: 'troubleshooting', label: 'Troubleshooting' },
];

const JOURNEY_STEPS: ReadonlyArray<{
  step: number;
  label: string;
  caption: string;
  tab: HelpCentreTabId;
}> = [
  {
    step: 1,
    label: 'Open PRD',
    caption: 'Search or paste URL',
    tab: 'getting-started',
  },
  {
    step: 2,
    label: 'Extract',
    caption: 'Structured requirements',
    tab: 'workflow',
  },
  {
    step: 3,
    label: 'Intelligence',
    caption: 'Gaps, risks & questions',
    tab: 'workflow',
  },
  {
    step: 4,
    label: 'Team Lenses',
    caption: 'Eng, Design & QA specs',
    tab: 'team-lenses',
  },
  {
    step: 5,
    label: 'Publish',
    caption: 'Confluence child pages',
    tab: 'publishing',
  },
  {
    step: 6,
    label: 'Jira delivery',
    caption: 'Plan, create & sync',
    tab: 'jira',
  },
  {
    step: 7,
    label: 'Map & AI',
    caption: 'Trace & coordinate',
    tab: 'ai-assistance',
  },
];

const SIDEBAR_MAP: ReadonlyArray<{
  group: string;
  items: ReadonlyArray<{
    name: string;
    icon: AdsIconName;
    note: string;
    section?: WorkspaceSectionId;
  }>;
}> = [
  {
    group: 'Workspace',
    items: [
      {
        name: 'Overview',
        icon: 'overview',
        note: 'Stage readiness & next actions',
        section: 'overview',
      },
      {
        name: 'Current PRD',
        icon: 'page',
        note: 'Live Confluence source & version',
        section: 'current-prd',
      },
      {
        name: 'Requirements',
        icon: 'list',
        note: 'Extracted items & source quotes',
        section: 'requirements',
      },
      {
        name: 'Intelligence',
        icon: 'discovery',
        note: 'Findings, risks & triage status',
        section: 'intelligence',
      },
    ],
  },
  {
    group: 'Insights',
    items: [
      {
        name: 'PRD Execution Map',
        icon: 'network',
        note: '6-stage interactive trace graph',
        section: 'execution-map',
      },
      {
        name: 'AI Agent',
        icon: 'sparkle',
        note: 'Open Coordinator in Rovo chat',
      },
    ],
  },
  {
    group: 'Specification',
    items: [
      {
        name: 'Team Lenses',
        icon: 'layers',
        note: 'Engineering, Design & QA specs',
        section: 'team-lenses',
      },
    ],
  },
  {
    group: 'Output',
    items: [
      {
        name: 'Publications',
        icon: 'publish',
        note: 'Confluence child pages & updates',
        section: 'publications',
      },
      {
        name: 'Jira',
        icon: 'layers',
        note: 'Connect, plan, trace & sync',
        section: 'jira',
      },
    ],
  },
];

const REQUIREMENT_CATEGORIES = [
  'Functional',
  'Non-functional',
  'Business Rule',
  'Technical Constraint',
  'Data Requirement',
  'Integration',
] as const;

const FINDING_CATEGORIES = [
  'Missing Requirement',
  'Ambiguity',
  'Conflict',
  'Incomplete AC',
  'Unanswered Question',
  'Risk',
] as const;

const TEAM_LENS_CARDS: ReadonlyArray<{
  id: 'engineering' | 'design' | 'qa';
  title: string;
  icon: AdsIconName;
  tagline: string;
  outputs: ReadonlyArray<string>;
}> = [
  {
    id: 'engineering',
    title: 'Engineering Lens',
    icon: 'code',
    tagline: 'Implementation-ready technical specification',
    outputs: [
      'Functional, non-functional & business logic items',
      'Components, architecture & implementation guidance',
      'APIs, data, security, performance & error handling',
      'Integrations, risks, assumptions & acceptance criteria',
    ],
  },
  {
    id: 'design',
    title: 'Design Lens',
    icon: 'sparkle',
    tagline: 'Structured UX, UI and interaction specification',
    outputs: [
      'User journeys & screen requirements',
      'UI states & interaction behaviors',
      'UX & accessibility considerations',
      'Design dependencies & open design questions',
    ],
  },
  {
    id: 'qa',
    title: 'QA Lens',
    icon: 'shield',
    tagline: 'Traceable verification and test coverage plan',
    outputs: [
      'Acceptance criteria & functional test scenarios',
      'Edge cases & negative tests',
      'Validation, error handling & non-functional testing',
      'Regression testing & open QA questions',
    ],
  },
];

const AI_CLASSIFICATIONS: ReadonlyArray<{
  label: string;
  appearance: AdsLozengeAppearance;
  summary: string;
  detail: string;
}> = [
  {
    label: 'Confirmed Requirement',
    appearance: 'success',
    summary: 'Explicitly stated in the PRD.',
    detail:
      'Backed directly by the Confluence PRD text or an explicitly approved clarification.',
  },
  {
    label: 'Derived Requirement',
    appearance: 'inprogress',
    summary: 'Inferred from requirements.',
    detail:
      'Logically implied by stated scope, integrations, or constraints. Review to confirm intent.',
  },
  {
    label: 'Recommended Approach',
    appearance: 'new',
    summary: 'Suggested option to decide.',
    detail:
      'Proposed technical, UX, or test approach. Requires an explicit Accept or Reject decision.',
  },
  {
    label: 'Assumption',
    appearance: 'moved',
    summary: 'Unconfirmed premise.',
    detail:
      'Surfaced where the PRD is silent. Validate with owners before treating as committed scope.',
  },
  {
    label: 'Unresolved Question',
    appearance: 'removed',
    summary: 'Needs stakeholder input.',
    detail:
      'Open decision, conflict, or high-severity finding preserved so gaps stay visible.',
  },
];

const CHILD_PAGE_TITLES: ReadonlyArray<{
  lens: string;
  icon: AdsIconName;
  pattern: string;
}> = [
  {
    lens: 'Engineering',
    icon: 'code',
    pattern: '[PRD Lenses] Engineering Specification — <PRD Title>',
  },
  {
    lens: 'Design',
    icon: 'sparkle',
    pattern: '[PRD Lenses] Design Specification — <PRD Title>',
  },
  {
    lens: 'QA',
    icon: 'shield',
    pattern: '[PRD Lenses] QA Specification — <PRD Title>',
  },
];

const PUBLICATION_STATUSES: ReadonlyArray<{
  label: string;
  appearance: AdsLozengeAppearance;
  icon?: AdsIconName;
  meaning: string;
}> = [
  {
    label: 'Not started',
    appearance: 'default',
    meaning: 'No child page yet. Approve the latest non-stale spec to publish.',
  },
  {
    label: 'In progress',
    appearance: 'inprogress',
    icon: 'clock',
    meaning: 'Creating or updating the Confluence child page right now.',
  },
  {
    label: 'Published',
    appearance: 'success',
    icon: 'check-circle',
    meaning: 'Child page matches the latest approved specification.',
  },
  {
    label: 'Update available',
    appearance: 'moved',
    icon: 'warning',
    meaning: 'A newer approved spec revision is ready to update in place.',
  },
  {
    label: 'Failed',
    appearance: 'removed',
    icon: 'error',
    meaning: 'Last attempt did not finish. Review the error details and retry.',
  },
];

const JIRA_TRACE_STATES: ReadonlyArray<{
  label: string;
  appearance: AdsLozengeAppearance;
  description: string;
}> = [
  {
    label: 'Mapped to Jira',
    appearance: 'success',
    description: 'Linked to created Jira issue(s).',
  },
  {
    label: 'Partially mapped',
    appearance: 'inprogress',
    description: 'Covered by some planned or created items.',
  },
  {
    label: 'Not mapped',
    appearance: 'default',
    description: 'No linked Jira work item yet.',
  },
  {
    label: 'Needs review',
    appearance: 'moved',
    description: 'Upstream PRD or spec changed after mapping.',
  },
];

const ROVO_STARTERS = [
  'Is this PRD ready for engineering?',
  'What are the biggest unresolved requirements and risks?',
  'Which requirements are missing QA coverage?',
  'Show me cross-team dependencies for this PRD.',
  'What could be affected by the latest PRD changes?',
  'Which requirements are not mapped to Jira work items?',
  'Prepare a Jira delivery plan from the approved specifications.',
] as const;

const FAQ_FILTER_PILLS: ReadonlyArray<{ id: FaqCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'analysis', label: 'Analysis' },
  { id: 'specs', label: 'Specs & review' },
  { id: 'publishing', label: 'Publishing' },
  { id: 'jira', label: 'Jira' },
];

const FAQ_ITEMS: ReadonlyArray<{
  id: string;
  category: Exclude<FaqCategory, 'all'>;
  question: string;
  defaultOpen?: boolean;
  answer: React.ReactNode;
}> = [
  {
    id: 'faq-cant-analyze',
    category: 'analysis',
    question: "Why can't I analyze this Confluence page?",
    defaultOpen: true,
    answer: (
      <ul className="ads-bullet-list">
        <li>
          <strong>Permissions:</strong> PRD Lenses reads Confluence using your
          own account (<code>api.asUser()</code>). You need view access to the
          page and its space.
        </li>
        <li>
          <strong>Page status &amp; type:</strong> Only active (
          <code>current</code>) Confluence <code>page</code> items work.
          Archived, trashed, or non-page items are blocked.
        </li>
        <li>
          <strong>Empty or oversized pages:</strong> Empty pages cannot run.
          Pages above <strong>140,000</strong> characters (extraction) or{' '}
          <strong>200,000</strong> combined characters (intelligence &amp;
          lenses) must be split.
        </li>
        <li>
          <strong>Configuration:</strong> AI runs inside the Confluence Forge
          host with a backend Gemini API key.
        </li>
      </ul>
    ),
  },
  {
    id: 'faq-unresolved-findings',
    category: 'analysis',
    question: 'Why are some findings unresolved?',
    answer: (
      <>
        <p>
          Findings start <strong>Open</strong> (or <strong>Accepted</strong>{' '}
          while awaiting follow-up) until someone marks them{' '}
          <strong>Resolved</strong> or <strong>Dismissed</strong>, or updates
          the PRD and re-runs analysis.
        </p>
        <p>
          Unresolved <strong>Critical</strong> or <strong>High</strong> findings
          require explicit acknowledgement before generating an Engineering
          Specification and stay visible as risks and open questions.
        </p>
      </>
    ),
  },
  {
    id: 'faq-prd-changes',
    category: 'analysis',
    question: 'What happens when the source PRD changes?',
    answer: (
      <p>
        Every saved artifact records its source Confluence{' '}
        <code>pageVersion</code> and upstream IDs. When the PRD updates,
        downstream outputs are marked <strong>Stale</strong> or{' '}
        <strong>Update available</strong> without deleting saved work. Re-run
        Extraction, refresh Intelligence, and regenerate affected lenses to
        synchronize.
      </p>
    ),
  },
  {
    id: 'faq-stale-spec',
    category: 'specs',
    question: 'What does a stale specification mean?',
    answer: (
      <p>
        A <strong>Stale</strong> specification was built from an older PRD
        version, extraction, or intelligence run. You can still read it and any
        published child page remains intact, but publishing and updates are
        blocked until you refresh upstream steps, regenerate, and re-approve.
      </p>
    ),
  },
  {
    id: 'faq-edit-specs',
    category: 'specs',
    question: 'Can I edit generated specifications?',
    answer: (
      <p>
        <strong>Yes.</strong> On the latest spec in any lens, edit the summary
        or individual items (or reset to the preserved AI baseline),{' '}
        <strong>Accept</strong> or <strong>Reject</strong> recommendations,
        resolve open questions (Design &amp; QA), and add clarifications. Any
        edit or decision on an <strong>Approved</strong> or{' '}
        <strong>Draft</strong> spec returns it to <strong>In review</strong> so
        changes are re-approved. Historical snapshots are read-only.
      </p>
    ),
  },
  {
    id: 'faq-publish-spec',
    category: 'publishing',
    question: 'What happens when I publish a specification?',
    answer: (
      <p>
        Once the latest non-stale spec is <strong>Approved</strong>, confirming
        publication renders it to Atlassian Document Format (ADF) and creates a
        child page under the source PRD. The source PRD is never modified, and
        publication history is recorded for auditability.
      </p>
    ),
  },
  {
    id: 'faq-update-published',
    category: 'publishing',
    question: 'Can I update an already published specification?',
    answer: (
      <p>
        <strong>Yes.</strong> After regenerating and re-approving a newer
        revision, status shows <strong>Update available</strong>. Clicking{' '}
        <strong>Update Published Page</strong> updates the PRD Lenses child page
        in place—checking provenance and Confluence version numbers first so
        manual edits trigger a conflict confirmation instead of silently
        overwriting.
      </p>
    ),
  },
  {
    id: 'faq-jira-plan-blocked',
    category: 'jira',
    question: 'Why is Jira delivery plan generation blocked?',
    answer: (
      <p>
        By default, generating a unified delivery plan requires a connected Jira
        project and current, <strong>Approved</strong> Engineering, Design, and
        QA specifications. Check <strong>Overview &amp; Connection</strong> to
        confirm project permissions, or explicitly enable partial-spec mode if
        only selected lenses are ready.
      </p>
    ),
  },
  {
    id: 'faq-jira-no-auto-sync',
    category: 'jira',
    question: 'Does PRD Lenses automatically edit my Jira issues?',
    answer: (
      <p>
        <strong>No.</strong> Jira issues are only created when you approve items
        and trigger creation, and PRD changes never auto-sync. Open{' '}
        <strong>Change Impact &amp; Sync</strong> to analyze updates, review
        proposals, and explicitly approve each Jira change.
      </p>
    ),
  },
];

export const HelpCentrePage: React.FC<HelpCentrePageProps> = ({
  hasActivePrd = false,
  defaultTab = 'getting-started',
  canOpenRovoCoordinator = false,
  isOpeningRovoCoordinator = false,
  onOpenWorkspace,
  onOpenWelcome,
  onNavigateToSection,
  onOpenRovoCoordinator,
  onOpenAiAgent,
}) => {
  const [activeTab, setActiveTab] = useState<HelpCentreTabId>(defaultTab);
  const [faqCategory, setFaqCategory] = useState<FaqCategory>('all');

  const canJumpToSection = Boolean(hasActivePrd && onNavigateToSection);

  const handleGoToSection = (section: WorkspaceSectionId) => {
    if (canJumpToSection && onNavigateToSection) {
      onNavigateToSection(section);
      return;
    }
    onOpenWorkspace();
  };

  const filteredFaqs =
    faqCategory === 'all'
      ? FAQ_ITEMS
      : FAQ_ITEMS.filter((item) => item.category === faqCategory);

  const renderSectionJumpButton = (
    section: WorkspaceSectionId,
    label: string,
    appearance: 'primary' | 'default' = 'primary',
  ) => (
    <AdsButton
      appearance={appearance}
      iconAfter="arrow-right"
      onClick={() => handleGoToSection(section)}
    >
      {canJumpToSection ? label : 'Open workspace to select a PRD'}
    </AdsButton>
  );

  return (
    <div
      className="ads-guide-page ads-help-page"
      aria-labelledby="help-centre-heading"
    >
      <AdsPageHeader
        title="Help Centre"
        titleId="help-centre-heading"
        lozenges={<AdsLozenge appearance="inprogress">Self-Service Guide</AdsLozenge>}
        subtitle="Quick, visual answers for taking a Confluence PRD from extracted requirements to team specifications, published pages, and traceable Jira delivery."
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
          <AdsTabs
            tabs={HELP_TABS}
            selectedId={activeTab}
            onSelect={setActiveTab}
            ariaLabel="Help Centre topics"
          />
        }
      />

      {/* Tab 1: Getting started */}
      {activeTab === 'getting-started' && (
        <div
          role="tabpanel"
          aria-label="Getting started"
          className="ads-help-panel"
        >
          <section className="ads-help-hero">
            <div className="ads-help-hero__content">
              <span className="ads-eyebrow">What can I do here?</span>
              <h2 className="ads-help-hero__title">
                Turn one Confluence PRD into coordinated, traceable delivery.
              </h2>
              <p className="ads-help-hero__desc">
                PRD Lenses reads your Confluence PRD using your account
                permissions, extracts structured requirements, flags gaps and
                risks, drafts Engineering, Design, and QA specifications,
                publishes child pages, and connects approved work to Jira.
              </p>
              <div className="ads-button-row">
                <AdsButton
                  appearance="primary"
                  iconAfter="arrow-right"
                  onClick={onOpenWorkspace}
                >
                  {hasActivePrd ? 'Continue in workspace' : 'Select a PRD'}
                </AdsButton>
                <AdsButton
                  appearance="default"
                  onClick={() => setActiveTab('workflow')}
                >
                  Explore the workflow
                </AdsButton>
              </div>
            </div>
            <div className="ads-help-hero__media">
              <PrdIllustration
                name="hero-analysis"
                title="Overview of analyzing a Confluence PRD"
                className="ads-help-hero__svg"
              />
            </div>
          </section>

          <section
            className="ads-help-block"
            aria-labelledby="help-journey-heading"
          >
            <div className="ads-help-block__head">
              <h3 id="help-journey-heading" className="ads-help-block__title">
                End-to-end journey
              </h3>
              <p className="ads-help-block__hint">
                Select any stage to jump straight to its guide.
              </p>
            </div>
            <ol className="ads-help-journey" aria-label="PRD Lenses workflow stages">
              {JOURNEY_STEPS.map((item) => (
                <li key={item.step} className="ads-help-journey__item">
                  <button
                    type="button"
                    className="ads-help-journey__btn"
                    onClick={() => setActiveTab(item.tab)}
                  >
                    <span className="ads-help-journey__num" aria-hidden="true">
                      {item.step}
                    </span>
                    <span className="ads-help-journey__label">{item.label}</span>
                    <span className="ads-help-journey__caption">
                      {item.caption}
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          </section>

          <div className="ads-help-two-col">
            <article className="ads-help-topic-card">
              <div className="ads-help-topic-card__head">
                <span className="ads-help-card-icon" aria-hidden="true">
                  <AdsIcon name="search" size="small" />
                </span>
                <h3 className="ads-help-topic-card__title">How to open a PRD</h3>
              </div>
              <ol className="ads-help-step-list">
                <li>
                  Open <strong>Workspace</strong> to search Confluence pages or
                  filter by space.
                </li>
                <li>
                  Or paste a Confluence page URL or numeric Page ID directly.
                </li>
                <li>
                  Toggle between <strong>Card view</strong> and{' '}
                  <strong>List view</strong> to scan recently analyzed PRDs.
                </li>
                <li>
                  Tip: Launch straight from any page via{' '}
                  <strong>More actions (•••) → PRD Lenses</strong>.
                </li>
              </ol>
            </article>

            <article className="ads-help-topic-card">
              <div className="ads-help-topic-card__head">
                <span className="ads-help-card-icon" aria-hidden="true">
                  <AdsIcon name="clock" size="small" />
                </span>
                <h3 className="ads-help-topic-card__title">
                  What happens when you open a PRD
                </h3>
              </div>
              <ul className="ads-bullet-list ads-help-compact-list">
                <li>
                  <strong>Saved first:</strong> Previously saved results load
                  immediately with zero automatic AI calls.
                </li>
                <li>
                  <strong>Background processing:</strong> Triggered extraction,
                  intelligence, and lens generation run in Forge queues and
                  update automatically.
                </li>
                <li>
                  <strong>Version-aware:</strong> Every stage tracks the source{' '}
                  <code>pageVersion</code> so stale outputs are flagged without
                  losing prior work.
                </li>
              </ul>
            </article>
          </div>

          <section
            className="ads-help-block"
            aria-labelledby="help-nav-map-heading"
          >
            <div className="ads-help-block__head">
              <h3 id="help-nav-map-heading" className="ads-help-block__title">
                Where to find features in the sidebar
              </h3>
              <p className="ads-help-block__hint">
                {canJumpToSection
                  ? 'Click any section to jump directly into your active PRD.'
                  : 'Once you open a PRD, these four sidebar groups organize the workspace.'}
              </p>
            </div>
            <div className="ads-help-nav-map">
              {SIDEBAR_MAP.map((group) => (
                <div key={group.group} className="ads-help-nav-group">
                  <span className="ads-eyebrow">{group.group}</span>
                  <ul className="ads-help-nav-list">
                    {group.items.map((item) => {
                      const isInteractive = Boolean(
                        item.section && canJumpToSection && onNavigateToSection,
                      );
                      return (
                        <li key={item.name}>
                          {isInteractive ? (
                            <button
                              type="button"
                              className="ads-help-nav-item ads-help-nav-item--link"
                              onClick={() => onNavigateToSection?.(item.section!)}
                            >
                              <span
                                className="ads-help-nav-item__icon"
                                aria-hidden="true"
                              >
                                <AdsIcon name={item.icon} size="small" />
                              </span>
                              <span className="ads-help-nav-item__text">
                                <strong>{item.name}</strong>
                                <span>{item.note}</span>
                              </span>
                            </button>
                          ) : (
                            <div className="ads-help-nav-item">
                              <span
                                className="ads-help-nav-item__icon"
                                aria-hidden="true"
                              >
                                <AdsIcon name={item.icon} size="small" />
                              </span>
                              <span className="ads-help-nav-item__text">
                                <strong>{item.name}</strong>
                                <span>{item.note}</span>
                              </span>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* Tab 2: Workflow */}
      {activeTab === 'workflow' && (
        <div role="tabpanel" aria-label="Workflow" className="ads-help-panel">
          <IllustratedFeatureBlock
            layout="horizontal"
            stepNumber={1}
            badge={<AdsLozenge appearance="inprogress">Requirements</AdsLozenge>}
            illustration="analyze-prd"
            illustrationTitle="Extracting structured requirements from a Confluence PRD"
            title="Extract structured requirements"
            description={
              <>
                <p>
                  Fetches your live Confluence page (Storage or ADF) and
                  organizes objectives, personas, constraints, integrations,
                  assumptions, success metrics, and acceptance criteria.
                </p>
                <div className="ads-help-lozenge-wrap" aria-label="Requirement categories">
                  {REQUIREMENT_CATEGORIES.map((cat) => (
                    <AdsLozenge key={cat} appearance="default">
                      {cat}
                    </AdsLozenge>
                  ))}
                </div>
                <p className="ads-help-inline-note">
                  Each item includes a verbatim PRD quote, section reference,
                  priority, confidence level, and either{' '}
                  <AdsLozenge appearance="success">Explicit</AdsLozenge> or{' '}
                  <AdsLozenge appearance="moved">Inferred</AdsLozenge> evidence.
                </p>
              </>
            }
            actions={renderSectionJumpButton(
              'requirements',
              'Open Requirements',
              'default',
            )}
          />

          <IllustratedFeatureBlock
            layout="horizontal"
            stepNumber={2}
            badge={<AdsLozenge appearance="inprogress">Intelligence</AdsLozenge>}
            illustration="find-gaps"
            illustrationTitle="Identifying gaps, risks, and ambiguities in requirements"
            title="Spot gaps, conflicts, and risks"
            description={
              <>
                <p>
                  Cross-checks extracted requirements against the source PRD to
                  flag issues with severity (<strong>Critical</strong>,{' '}
                  <strong>High</strong>, <strong>Medium</strong>,{' '}
                  <strong>Low</strong>), source evidence, and recommended
                  resolutions.
                </p>
                <div className="ads-help-lozenge-wrap" aria-label="Finding categories">
                  {FINDING_CATEGORIES.map((cat) => (
                    <AdsLozenge key={cat} appearance="moved">
                      {cat}
                    </AdsLozenge>
                  ))}
                </div>
                <div className="ads-help-flow-strip" aria-label="Finding triage statuses">
                  <AdsLozenge appearance="inprogress">Open</AdsLozenge>
                  <span aria-hidden="true">→</span>
                  <AdsLozenge appearance="moved">Accepted</AdsLozenge>
                  <span aria-hidden="true">/</span>
                  <AdsLozenge appearance="success">Resolved</AdsLozenge>
                  <span aria-hidden="true">/</span>
                  <AdsLozenge appearance="default">Dismissed</AdsLozenge>
                </div>
                <p className="ads-help-inline-note">
                  Unresolved Critical or High findings require explicit
                  acknowledgement before generating an Engineering Specification.
                </p>
              </>
            }
            actions={renderSectionJumpButton(
              'intelligence',
              'Open Intelligence',
              'default',
            )}
          />

          <section className="ads-help-callout-card">
            <div className="ads-help-callout-card__content">
              <div className="ads-help-topic-card__head">
                <span className="ads-help-card-icon" aria-hidden="true">
                  <AdsIcon name="network" size="small" />
                </span>
                <h3 className="ads-help-topic-card__title">
                  PRD Execution Map — trace everything visually
                </h3>
                <AdsLozenge appearance="new">Insights</AdsLozenge>
              </div>
              <p className="ads-help-topic-card__body">
                Explore a 6-stage interactive graph connecting your PRD to
                requirements, findings, team specs, published pages, and Jira
                issues. Filter by team, status, or coverage gaps (such as
                missing QA or unmapped Jira items) and click any node to inspect
                details or jump to its section.
              </p>
              <div className="ads-help-pipeline" aria-label="Six stages in PRD Execution Map">
                <span>Source PRD</span>
                <span aria-hidden="true">→</span>
                <span>Requirements</span>
                <span aria-hidden="true">→</span>
                <span>Findings</span>
                <span aria-hidden="true">→</span>
                <span>Team Specs</span>
                <span aria-hidden="true">→</span>
                <span>Publications</span>
                <span aria-hidden="true">→</span>
                <span>Jira Issues</span>
              </div>
            </div>
            <div className="ads-help-callout-card__action">
              {renderSectionJumpButton(
                'execution-map',
                'Open Execution Map',
                'primary',
              )}
            </div>
          </section>

          <AdsSectionMessage
            appearance="information"
            title="When the source PRD changes"
          >
            Downstream stages are flagged <strong>Stale</strong> automatically.
            Re-run Extraction, refresh Intelligence (prior finding decisions
            carry forward as context), and regenerate affected specs. Limits:{' '}
            <strong>140,000</strong> chars for extraction;{' '}
            <strong>200,000</strong> combined chars for intelligence and Team
            Lenses.
          </AdsSectionMessage>
        </div>
      )}

      {/* Tab 3: Team Lenses */}
      {activeTab === 'team-lenses' && (
        <div
          role="tabpanel"
          aria-label="Team Lenses"
          className="ads-help-panel"
        >
          <IllustratedFeatureBlock
            layout="horizontal"
            badge={<AdsLozenge appearance="success">3 Active Lenses</AdsLozenge>}
            illustration="team-specs"
            illustrationTitle="Generating Engineering, Design, and QA specifications from one PRD"
            title="One analyzed PRD, three tailored specifications"
            description={
              <p>
                Under <strong>Team Lenses</strong>, PRD Lenses synthesizes the
                source PRD, latest extraction, and latest intelligence into
                dedicated Engineering, Design, and QA specifications—linked back
                to requirements, findings, and cross-lens references.
              </p>
            }
            actions={renderSectionJumpButton('team-lenses', 'Open Team Lenses')}
          />

          <div className="ads-help-three-col">
            {TEAM_LENS_CARDS.map((lens) => (
              <article key={lens.id} className="ads-help-topic-card">
                <div className="ads-help-topic-card__head">
                  <span className="ads-help-card-icon" aria-hidden="true">
                    <AdsIcon name={lens.icon} size="small" />
                  </span>
                  <h3 className="ads-help-topic-card__title">{lens.title}</h3>
                </div>
                <p className="ads-help-card-tagline">{lens.tagline}</p>
                <ul className="ads-bullet-list ads-help-compact-list">
                  {lens.outputs.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </article>
            ))}
          </div>

          <section
            className="ads-help-block"
            aria-labelledby="help-review-heading"
          >
            <div className="ads-help-block__head">
              <h3 id="help-review-heading" className="ads-help-block__title">
                Human review &amp; approval flow
              </h3>
              <div className="ads-help-flow-strip" aria-label="Specification review lifecycle">
                <AdsLozenge appearance="default">Draft</AdsLozenge>
                <span aria-hidden="true">→</span>
                <AdsLozenge appearance="inprogress" icon="clock">
                  In review
                </AdsLozenge>
                <span aria-hidden="true">→</span>
                <AdsLozenge appearance="success" icon="check-circle">
                  Approved
                </AdsLozenge>
              </div>
            </div>
            <div className="ads-help-two-col">
              <article className="ads-help-topic-card">
                <h4 className="ads-help-topic-card__title">How to review</h4>
                <ol className="ads-help-step-list">
                  <li>
                    Edit the summary or any item directly—you can always reset
                    back to the preserved AI baseline.
                  </li>
                  <li>
                    <strong>Accept</strong> or <strong>Reject</strong>{' '}
                    recommended approaches.
                  </li>
                  <li>
                    Resolve open questions (Design &amp; QA) and add{' '}
                    <strong>Clarifications</strong> when decisions are made.
                  </li>
                  <li>
                    Advance status to <strong>Approved</strong> when ready to
                    publish or plan Jira work.
                  </li>
                </ol>
              </article>

              <article className="ads-help-topic-card">
                <h4 className="ads-help-topic-card__title">Safety checks</h4>
                <ul className="ads-bullet-list ads-help-compact-list">
                  <li>
                    Editing or deciding on an <strong>Approved</strong> or{' '}
                    <strong>Draft</strong> spec returns it to{' '}
                    <strong>In review</strong> for explicit re-approval.
                  </li>
                  <li>
                    Historical specification snapshots are read-only for
                    auditability.
                  </li>
                  <li>
                    Unsaved draft warnings prevent losing open edits when
                    switching PRDs.
                  </li>
                </ul>
              </article>
            </div>
          </section>

          <section
            className="ads-help-block"
            aria-labelledby="help-classifications-heading"
          >
            <div className="ads-help-block__head">
              <h3
                id="help-classifications-heading"
                className="ads-help-block__title"
              >
                Evidence classifications
              </h3>
              <p className="ads-help-block__hint">
                Every spec item shows whether it is verified fact, inference, or
                an open item needing review.
              </p>
            </div>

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
                    <p className="ads-classification-row__detail">
                      {item.detail}
                    </p>
                  </article>
                ))}
              </div>

              <aside className="ads-ai-results-aside">
                <IllustratedFeatureBlock
                  layout="vertical"
                  illustration="checklist"
                  eyebrow="Human gate"
                  title="Verify before approving"
                  description={
                    <p>
                      AI-generated drafts must not automatically be treated as
                      confirmed requirements. Only stated PRD text or approved
                      clarifications carry Confirmed status.
                    </p>
                  }
                />
              </aside>
            </div>
          </section>
        </div>
      )}

      {/* Tab 4: Publishing */}
      {activeTab === 'publishing' && (
        <div
          role="tabpanel"
          aria-label="Publishing"
          className="ads-help-panel"
        >
          <IllustratedFeatureBlock
            layout="horizontal"
            badge={<AdsLozenge appearance="success">Confluence Child Pages</AdsLozenge>}
            illustration="publish-confluence"
            illustrationTitle="Publishing approved specifications as Confluence child pages"
            title="Publish approved specs without touching the source PRD"
            description={
              <>
                <p>
                  Publish from inside any lens or from{' '}
                  <strong>Publications</strong>. PRD Lenses renders approved
                  specs to Atlassian Document Format (ADF) with traceability
                  tables and creates child pages under your source PRD.
                </p>
                <div className="ads-help-checklist" aria-label="Publishing prerequisites">
                  <span>
                    <AdsIcon name="check-circle" size="small" /> Latest revision
                  </span>
                  <span>
                    <AdsIcon name="check-circle" size="small" /> Not stale
                  </span>
                  <span>
                    <AdsIcon name="check-circle" size="small" /> Approved status
                  </span>
                </div>
              </>
            }
            actions={renderSectionJumpButton(
              'publications',
              'Open Publications',
            )}
          />

          <section
            className="ads-help-block"
            aria-labelledby="help-child-pages-heading"
          >
            <div className="ads-help-block__head">
              <h3
                id="help-child-pages-heading"
                className="ads-help-block__title"
              >
                Where published pages appear
              </h3>
              <p className="ads-help-block__hint">
                Each lens publishes to its own child page directly underneath
                the original Confluence PRD.
              </p>
            </div>
            <div className="ads-help-three-col">
              {CHILD_PAGE_TITLES.map((item) => (
                <article key={item.lens} className="ads-help-topic-card">
                  <div className="ads-help-topic-card__head">
                    <span className="ads-help-card-icon" aria-hidden="true">
                      <AdsIcon name={item.icon} size="small" />
                    </span>
                    <h4 className="ads-help-topic-card__title">
                      {item.lens} page
                    </h4>
                  </div>
                  <code className="ads-help-code-block">{item.pattern}</code>
                </article>
              ))}
            </div>
          </section>

          <section
            className="ads-help-block"
            aria-labelledby="help-pub-status-heading"
          >
            <h3 id="help-pub-status-heading" className="ads-help-block__title">
              Publication statuses
            </h3>
            <div className="ads-ai-classification-list">
              {PUBLICATION_STATUSES.map((status) => (
                <div key={status.label} className="ads-help-status-row">
                  <AdsLozenge appearance={status.appearance} icon={status.icon}>
                    {status.label}
                  </AdsLozenge>
                  <span className="ads-help-status-row__desc">
                    {status.meaning}
                  </span>
                </div>
              ))}
            </div>
          </section>

          <AdsSectionMessage
            appearance="warning"
            title="Safe in-place updates & version conflicts"
          >
            Clicking <strong>Update Published Page</strong> checks provenance
            and Confluence version numbers before overwriting. If someone edited
            the generated child page directly in Confluence, you&apos;ll be
            asked to confirm before overwriting—unrelated pages are never
            touched.
          </AdsSectionMessage>
        </div>
      )}

      {/* Tab 5: Jira integration */}
      {activeTab === 'jira' && (
        <div
          role="tabpanel"
          aria-label="Jira integration"
          className="ads-help-panel"
        >
          <IllustratedFeatureBlock
            layout="horizontal"
            badge={<AdsLozenge appearance="inprogress">Jira Delivery</AdsLozenge>}
            illustration="jira-execution"
            illustrationTitle="Turning approved specifications into a traceable Jira delivery plan"
            title="Plan, approve, and track Jira execution"
            description={
              <p>
                Connect one primary Jira project per PRD, synthesize approved
                Engineering, Design, and QA specs into a unified delivery plan,
                and explicitly approve every issue creation or update.
              </p>
            }
            actions={renderSectionJumpButton('jira', 'Open Jira Delivery')}
          />

          <ol className="ads-jira2-stepper" aria-label="Jira delivery lifecycle">
            {[
              {
                num: 1,
                label: 'Connect',
                detail: 'Link one Jira project & map types',
              },
              {
                num: 2,
                label: 'Plan',
                detail: 'Generate unified delivery plan',
              },
              {
                num: 3,
                label: 'Create',
                detail: 'Approve items & create issues',
              },
              {
                num: 4,
                label: 'Track & Sync',
                detail: 'Refresh status & review changes',
              },
            ].map((step, idx, arr) => (
              <li key={step.num} className="ads-jira2-step">
                <div className="ads-jira2-step__btn ads-jira2-step__btn--active">
                  <span
                    className="ads-jira2-step__node ads-jira2-step__node--active"
                    aria-hidden="true"
                  >
                    {step.num}
                  </span>
                  <span className="ads-jira2-step__text">
                    <span className="ads-jira2-step__label">{step.label}</span>
                    <span className="ads-jira2-step__detail">{step.detail}</span>
                  </span>
                </div>
                {idx < arr.length - 1 && (
                  <span
                    className="ads-jira2-step__connector"
                    aria-hidden="true"
                  />
                )}
              </li>
            ))}
          </ol>

          <div className="ads-help-two-col">
            <article className="ads-help-topic-card">
              <div className="ads-help-topic-card__head">
                <span className="ads-help-card-icon" aria-hidden="true">
                  <AdsIcon name="layers" size="small" />
                </span>
                <h3 className="ads-help-topic-card__title">
                  1. Project setup &amp; mapping
                </h3>
              </div>
              <ul className="ads-bullet-list ads-help-compact-list">
                <li>
                  Checks 4 permissions: <strong>Browse projects</strong>,{' '}
                  <strong>Create issues</strong>, <strong>Edit issues</strong>,
                  and <strong>Link issues</strong>.
                </li>
                <li>
                  Map work item kinds (<code>Epic</code>, <code>Story</code>,{' '}
                  <code>Task</code>, <code>Sub-task</code>) to your
                  project&apos;s issue types.
                </li>
                <li>
                  Optional Acceptance Criteria custom field and default labels
                  (defaults to <code>prd-lenses</code>).
                </li>
              </ul>
            </article>

            <article className="ads-help-topic-card">
              <div className="ads-help-topic-card__head">
                <span className="ads-help-card-icon" aria-hidden="true">
                  <AdsIcon name="check-circle" size="small" />
                </span>
                <h3 className="ads-help-topic-card__title">
                  2. Plan review &amp; issue creation
                </h3>
              </div>
              <ul className="ads-bullet-list ads-help-compact-list">
                <li>
                  Requires current, <strong>Approved</strong> Engineering,
                  Design, and QA specs by default (partial mode available when
                  explicitly enabled).
                </li>
                <li>
                  Edit, exclude, or click <strong>Approve all valid items</strong>{' '}
                  before pushing anything to Jira.
                </li>
                <li>
                  Create approved issues explicitly; any failures can be retried
                  with <strong>Retry Failed Issues</strong>.
                </li>
              </ul>
            </article>
          </div>

          <div className="ads-help-two-col">
            <article className="ads-help-topic-card">
              <div className="ads-help-topic-card__head">
                <span className="ads-help-card-icon" aria-hidden="true">
                  <AdsIcon name="refresh" size="small" />
                </span>
                <h3 className="ads-help-topic-card__title">
                  Traceability &amp; status
                </h3>
              </div>
              <p className="ads-help-topic-card__body">
                Shows many-to-many requirement-to-Jira linkage (linkage does not
                imply completion). Use <strong>Refresh Jira Status</strong> to
                pull current Jira statuses on demand.
              </p>
              <div className="ads-help-trace-list">
                {JIRA_TRACE_STATES.map((state) => (
                  <div key={state.label} className="ads-help-trace-item">
                    <AdsLozenge appearance={state.appearance}>
                      {state.label}
                    </AdsLozenge>
                    <span>{state.description}</span>
                  </div>
                ))}
              </div>
            </article>

            <article className="ads-help-topic-card">
              <div className="ads-help-topic-card__head">
                <span className="ads-help-card-icon" aria-hidden="true">
                  <AdsIcon name="warning" size="small" />
                </span>
                <h3 className="ads-help-topic-card__title">
                  Manual change-impact sync
                </h3>
              </div>
              <ol className="ads-help-step-list">
                <li>
                  PRD Lenses detects upstream changes in the PRD, extraction,
                  intelligence, or team specs.
                </li>
                <li>
                  Open <strong>Change Impact &amp; Sync</strong> and run impact
                  analysis.
                </li>
                <li>
                  Approve or reject each proposed update (warnings appear for
                  active/terminal Jira states and concurrent edits).
                </li>
                <li>
                  Apply approved updates explicitly—changes{' '}
                  <strong>never sync automatically</strong>.
                </li>
              </ol>
            </article>
          </div>
        </div>
      )}

      {/* Tab 6: AI assistance */}
      {activeTab === 'ai-assistance' && (
        <div
          role="tabpanel"
          aria-label="AI assistance"
          className="ads-help-panel"
        >
          <IllustratedFeatureBlock
            layout="horizontal"
            badge={<AdsLozenge appearance="new">Rovo Agent</AdsLozenge>}
            illustration="review-approval"
            illustrationTitle="Consulting the PRD Lenses Coordinator Rovo Agent"
            title="PRD Lenses Coordinator"
            description={
              <>
                <p>
                  A native Atlassian Rovo teammate grounded in your
                  workspace&apos;s saved PRD context, requirements, findings,
                  specifications, publications, and Jira mappings.
                </p>
                <ul className="ads-bullet-list ads-help-compact-list">
                  <li>
                    <strong>Ask Coordinator</strong> (top bar): appears when a
                    PRD is open and Rovo is enabled; automatically includes the
                    active PRD context (and a traceability prompt when opened
                    from the Execution Map).
                  </li>
                  <li>
                    <strong>AI Agent</strong> (sidebar under Insights): opens
                    the Coordinator chat without auto-submitting a prompt.
                  </li>
                </ul>
              </>
            }
            actions={
              canOpenRovoCoordinator && (
                <>
                  {hasActivePrd && onOpenRovoCoordinator && (
                    <AdsButton
                      appearance="primary"
                      iconBefore="sparkle"
                      isLoading={isOpeningRovoCoordinator}
                      onClick={onOpenRovoCoordinator}
                    >
                      Ask Coordinator
                    </AdsButton>
                  )}
                  {onOpenAiAgent && (
                    <AdsButton
                      appearance={hasActivePrd ? 'default' : 'primary'}
                      iconBefore="sparkle"
                      isLoading={isOpeningRovoCoordinator}
                      onClick={onOpenAiAgent}
                    >
                      Open AI Agent
                    </AdsButton>
                  )}
                </>
              )
            }
          />

          <section
            className="ads-help-block"
            aria-labelledby="help-rovo-skills-heading"
          >
            <h3 id="help-rovo-skills-heading" className="ads-help-block__title">
              Core capabilities
            </h3>
            <div className="ads-help-three-col">
              <article className="ads-help-topic-card">
                <div className="ads-help-topic-card__head">
                  <span className="ads-help-card-icon" aria-hidden="true">
                    <AdsIcon name="discovery" size="small" />
                  </span>
                  <h4 className="ads-help-topic-card__title">PRD readiness</h4>
                </div>
                <p className="ads-help-topic-card__body">
                  Summarizes blockers, risks, open clarifications, and exact
                  traceability gaps across specs, QA, publications, and Jira.
                </p>
              </article>

              <article className="ads-help-topic-card">
                <div className="ads-help-topic-card__head">
                  <span className="ads-help-card-icon" aria-hidden="true">
                    <AdsIcon name="warning" size="small" />
                  </span>
                  <h4 className="ads-help-topic-card__title">
                    Change-impact analysis
                  </h4>
                </div>
                <p className="ads-help-topic-card__body">
                  Read-only inspection separating confirmed PRD changes from
                  potentially affected requirements, specs, and Jira issues.
                </p>
              </article>

              <article className="ads-help-topic-card">
                <div className="ads-help-topic-card__head">
                  <span className="ads-help-card-icon" aria-hidden="true">
                    <AdsIcon name="layers" size="small" />
                  </span>
                  <h4 className="ads-help-topic-card__title">
                    Jira delivery planning
                  </h4>
                </div>
                <p className="ads-help-topic-card__body">
                  Verifies Jira access and approved specs, then queues or reuses
                  a <strong>draft</strong> delivery plan for review—never
                  creates Jira issues.
                </p>
              </article>
            </div>
          </section>

          <section
            className="ads-help-block"
            aria-labelledby="help-rovo-prompts-heading"
          >
            <div className="ads-help-block__head">
              <h3
                id="help-rovo-prompts-heading"
                className="ads-help-block__title"
              >
                Example questions to ask
              </h3>
              <p className="ads-help-block__hint">
                Works best when you have a Confluence PRD open or include its
                page ID / URL.
              </p>
            </div>
            <div className="ads-help-prompt-grid">
              {ROVO_STARTERS.map((prompt) => (
                <div key={prompt} className="ads-help-prompt-chip">
                  <AdsIcon name="sparkle" size="small" />
                  <span>&ldquo;{prompt}&rdquo;</span>
                </div>
              ))}
            </div>
          </section>

          <AdsSectionMessage
            appearance="information"
            title="Built-in guardrails"
          >
            The Coordinator reads persisted PRD Lenses records under your user
            permissions, separates confirmed facts from recommendations, flags
            missing or stale stages, never assigns numeric readiness scores, and
            never modifies Confluence pages or Jira issues automatically.
          </AdsSectionMessage>
        </div>
      )}

      {/* Tab 7: Troubleshooting */}
      {activeTab === 'troubleshooting' && (
        <div
          role="tabpanel"
          aria-label="Troubleshooting"
          className="ads-help-panel"
        >
          <div className="ads-help-faq-head">
            <div>
              <h2 className="ads-help-block__title">
                Common questions &amp; troubleshooting
              </h2>
              <p className="ads-help-block__hint">
                Filter by area to find quick answers grounded in PRD Lenses&apos;
                actual behavior.
              </p>
            </div>
            <div
              className="ads-tab-pills"
              role="group"
              aria-label="Filter troubleshooting questions"
            >
              {FAQ_FILTER_PILLS.map((pill) => {
                const isSelected = faqCategory === pill.id;
                const count =
                  pill.id === 'all'
                    ? FAQ_ITEMS.length
                    : FAQ_ITEMS.filter((i) => i.category === pill.id).length;
                return (
                  <button
                    key={pill.id}
                    type="button"
                    aria-pressed={isSelected}
                    className={`ads-tab-pill ${
                      isSelected ? 'ads-tab-pill--active' : ''
                    }`}
                    onClick={() => setFaqCategory(pill.id)}
                  >
                    <span>{pill.label}</span>
                    <span className="ads-tab-pill__count">{count}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="ads-disclosure-stack">
            {filteredFaqs.map((item) => (
              <AdsDisclosure
                key={item.id}
                title={item.question}
                defaultOpen={item.defaultOpen}
              >
                <div className="ads-faq-answer">{item.answer}</div>
              </AdsDisclosure>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
