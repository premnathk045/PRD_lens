import React from 'react';
import type { PlaceholderSection } from '../types';
import { AdsLozenge } from './ads';

interface SectionCardProps {
  section: PlaceholderSection;
}

export const SectionCard: React.FC<SectionCardProps> = ({ section }) => {
  const isActive = section.status === 'active';

  return (
    <article
      className="ads-stage-card"
      aria-labelledby={`section-${section.id}`}
    >
      <div className="ads-stage-card__top">
        <h2 id={`section-${section.id}`} className="ads-stage-card__title">
          {section.title}
        </h2>
        <AdsLozenge appearance={isActive ? 'success' : 'inprogress'}>
          {isActive ? 'Active' : 'Scaffolded'}
        </AdsLozenge>
      </div>
      <p className="ads-stage-card__metric">{section.subtitle}</p>
      <p className="ads-stage-card__meta">{section.plannedCapability}</p>
    </article>
  );
};
