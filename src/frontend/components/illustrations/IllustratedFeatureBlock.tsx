import React from 'react';
import {
  PrdIllustration,
  type PrdIllustrationName,
} from './UndrawIllustrations';

export interface IllustratedFeatureBlockProps {
  illustration: PrdIllustrationName;
  illustrationTitle?: string;
  stepNumber?: number;
  eyebrow?: string;
  badge?: React.ReactNode;
  title: string;
  description: React.ReactNode;
  actions?: React.ReactNode;
  layout?: 'vertical' | 'horizontal';
  className?: string;
}

export const IllustratedFeatureBlock: React.FC<
  IllustratedFeatureBlockProps
> = ({
  illustration,
  illustrationTitle,
  stepNumber,
  eyebrow,
  badge,
  title,
  description,
  actions,
  layout = 'vertical',
  className = '',
}) => {
  return (
    <article
      className={`ads-illus-block ads-illus-block--${layout} ${className}`.trim()}
    >
      <div className="ads-illus-block__media">
        <PrdIllustration
          name={illustration}
          title={illustrationTitle}
          className="ads-illus-block__svg"
        />
      </div>

      <div className="ads-illus-block__body">
        {(typeof stepNumber === 'number' || eyebrow || badge) && (
          <div className="ads-illus-block__header-meta">
            {typeof stepNumber === 'number' && (
              <span className="ads-illus-block__step-num" aria-hidden="true">
                {stepNumber}
              </span>
            )}
            {eyebrow && <span className="ads-eyebrow">{eyebrow}</span>}
            {badge && <span className="ads-illus-block__badge">{badge}</span>}
          </div>
        )}

        <h3 className="ads-illus-block__title">{title}</h3>
        <div className="ads-illus-block__desc">{description}</div>

        {actions && <div className="ads-illus-block__actions">{actions}</div>}
      </div>
    </article>
  );
};
