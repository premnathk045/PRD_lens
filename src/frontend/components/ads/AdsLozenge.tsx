import React from 'react';
import { AdsIcon, type AdsIconName } from './AdsIcon';

export type AdsLozengeAppearance =
  | 'default'
  | 'success'
  | 'inprogress'
  | 'moved'
  | 'removed'
  | 'new';

export interface AdsLozengeProps {
  appearance?: AdsLozengeAppearance;
  isBold?: boolean;
  icon?: AdsIconName;
  maxWidth?: number;
  className?: string;
  children: React.ReactNode;
}

export const AdsLozenge: React.FC<AdsLozengeProps> = ({
  appearance = 'default',
  isBold = false,
  icon,
  maxWidth,
  className = '',
  children,
}) => {
  return (
    <span
      className={`ads-lozenge ads-lozenge--${appearance} ${isBold ? 'ads-lozenge--bold' : ''} ${className}`.trim()}
      style={maxWidth ? { maxWidth: `${maxWidth}px` } : undefined}
    >
      {icon && <AdsIcon name={icon} size="small" className="ads-lozenge__icon" />}
      <span className="ads-lozenge__text">{children}</span>
    </span>
  );
};
