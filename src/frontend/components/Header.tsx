import React from 'react';
import { AdsIcon, AdsLozenge } from './ads';

export const Header: React.FC = () => {
  return (
    <header className="ads-app-bar">
      <div className="ads-app-bar__identity">
        <span className="ads-app-mark ads-app-mark--sm" aria-hidden="true">
          <AdsIcon name="layers" size="small" />
        </span>
        <span className="ads-app-bar__name">PRD Lenses</span>
        <span className="ads-app-bar__subtitle">
          Every team sees what matters. Every requirement stays connected.
        </span>
      </div>
      <AdsLozenge appearance="default">v0.1.0</AdsLozenge>
    </header>
  );
};
