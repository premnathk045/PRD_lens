import React, { useEffect, useId, useRef, useState } from 'react';
import { AdsIcon } from './AdsIcon';

export type ContextualHelpTopic =
  | 'derived-requirements'
  | 'confidence'
  | 'severity'
  | 'unresolved-questions'
  | 'stale-specifications'
  | 'classifications'
  | 'jira-delivery';

const HELP_TOPICS: Record<
  ContextualHelpTopic,
  { title: string; summary: string }
> = {
  'derived-requirements': {
    title: 'Derived requirement',
    summary:
      'Logically implied by stated PRD requirements, integrations, or constraints rather than written verbatim. Review with engineering owners to confirm intent.',
  },
  confidence: {
    title: 'Confidence level',
    summary:
      'Indicates how strongly the source PRD text supports the extracted requirement or intelligence finding (High, Medium, or Low).',
  },
  severity: {
    title: 'Finding severity',
    summary:
      'Measures potential delivery risk if left unresolved (Critical, High, Medium, or Low). Critical and High findings require acknowledgement before generating a specification.',
  },
  'unresolved-questions': {
    title: 'Unresolved questions',
    summary:
      'Missing decisions, open conflicts, or unanswered stakeholder questions preserved in the specification so gaps are not hidden.',
  },
  'stale-specifications': {
    title: 'Stale specification',
    summary:
      'The Confluence PRD or an upstream analysis has updated since this specification was generated. Refresh upstream steps and regenerate before publishing.',
  },
  classifications: {
    title: 'Evidence classifications',
    summary:
      'Every item is classified as Confirmed Requirement, Derived Requirement, Recommended Approach, Assumption, or Unresolved Question based on verified PRD evidence.',
  },
  'jira-delivery': {
    title: 'Jira delivery workflow',
    summary:
      'Connect one primary Jira project per PRD, generate a unified AI delivery plan from approved team lenses, review and edit proposed items, and explicitly approve before creating or updating Jira issues.',
  },
};

export interface AdsHelpHintProps {
  topic: ContextualHelpTopic;
  label?: string;
  onOpenHelpCentre?: () => void;
  className?: string;
}

export const AdsHelpHint: React.FC<AdsHelpHintProps> = ({
  topic,
  label,
  onOpenHelpCentre,
  className = '',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLSpanElement | null>(null);
  const popoverId = useId();
  const content = HELP_TOPICS[topic];

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const handleOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [isOpen]);

  return (
    <span ref={containerRef} className={`ads-help-hint ${className}`.trim()}>
      <button
        type="button"
        className="ads-help-hint__trigger"
        aria-expanded={isOpen}
        aria-controls={popoverId}
        aria-label={label ?? `Learn about ${content.title}`}
        title={content.title}
        onClick={() => setIsOpen((prev) => !prev)}
      >
        <AdsIcon name="info" size="small" />
        {label && <span className="ads-help-hint__label">{label}</span>}
      </button>

      {isOpen && (
        <div
          id={popoverId}
          role="dialog"
          aria-label={content.title}
          className="ads-help-hint__popover"
        >
          <div className="ads-help-hint__popover-head">
            <strong className="ads-help-hint__popover-title">
              {content.title}
            </strong>
            <button
              type="button"
              className="ads-help-hint__close"
              aria-label="Close help tip"
              onClick={() => setIsOpen(false)}
            >
              <AdsIcon name="close" size="small" />
            </button>
          </div>
          <p className="ads-help-hint__popover-body">{content.summary}</p>
          {onOpenHelpCentre && (
            <button
              type="button"
              className="ads-help-hint__link"
              onClick={() => {
                setIsOpen(false);
                onOpenHelpCentre();
              }}
            >
              Open Help Centre guide →
            </button>
          )}
        </div>
      )}
    </span>
  );
};
