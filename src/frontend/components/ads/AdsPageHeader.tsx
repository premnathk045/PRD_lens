import React from 'react';

export interface AdsBreadcrumbItem {
  label: string;
  onClick?: () => void;
}

export interface AdsPageHeaderProps {
  breadcrumbs?: AdsBreadcrumbItem[];
  title: string;
  titleId?: string;
  lozenges?: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  bottomBar?: React.ReactNode;
  className?: string;
}

export const AdsPageHeader: React.FC<AdsPageHeaderProps> = ({
  breadcrumbs,
  title,
  titleId,
  lozenges,
  subtitle,
  actions,
  bottomBar,
  className = '',
}) => {
  return (
    <header className={`ads-page-header ${className}`.trim()}>
      {breadcrumbs && breadcrumbs.length > 0 && (
        <nav className="ads-breadcrumbs" aria-label="Breadcrumb">
          <ol className="ads-breadcrumbs__list">
            {breadcrumbs.map((crumb, idx) => (
              <li key={`${crumb.label}-${idx}`} className="ads-breadcrumbs__item">
                {idx > 0 && (
                  <span className="ads-breadcrumbs__sep" aria-hidden="true">
                    /
                  </span>
                )}
                {crumb.onClick ? (
                  <button
                    type="button"
                    className="ads-breadcrumbs__link"
                    onClick={crumb.onClick}
                  >
                    {crumb.label}
                  </button>
                ) : (
                  <span className="ads-breadcrumbs__current">{crumb.label}</span>
                )}
              </li>
            ))}
          </ol>
        </nav>
      )}

      <div className="ads-page-header__row">
        <div className="ads-page-header__title-wrap">
          <div className="ads-page-header__title-line">
            <h2 id={titleId} className="ads-page-header__title">
              {title}
            </h2>
            {lozenges && (
              <div className="ads-page-header__lozenges">{lozenges}</div>
            )}
          </div>
          {subtitle && <div className="ads-page-header__subtitle">{subtitle}</div>}
        </div>

        {actions && <div className="ads-page-header__actions">{actions}</div>}
      </div>

      {bottomBar && <div className="ads-page-header__bottom">{bottomBar}</div>}
    </header>
  );
};
