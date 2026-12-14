import React from 'react';
import { AdsIcon, type AdsIconName } from './AdsIcon';
import { AdsSpinner } from './AdsSpinner';

export type AdsButtonAppearance =
  | 'default'
  | 'primary'
  | 'subtle'
  | 'link'
  | 'danger'
  | 'warning';

export interface AdsButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  appearance?: AdsButtonAppearance;
  spacing?: 'default' | 'compact';
  iconBefore?: AdsIconName;
  iconAfter?: AdsIconName;
  isLoading?: boolean;
  isSelected?: boolean;
}

export const AdsButton: React.FC<AdsButtonProps> = ({
  appearance = 'default',
  spacing = 'default',
  iconBefore,
  iconAfter,
  isLoading = false,
  isSelected = false,
  disabled,
  className = '',
  children,
  type = 'button',
  ...rest
}) => {
  return (
    <button
      type={type}
      disabled={disabled || isLoading}
      className={`ads-btn ads-btn--${appearance} ads-btn--spacing-${spacing} ${
        isSelected ? 'ads-btn--selected' : ''
      } ${className}`.trim()}
      {...rest}
    >
      {isLoading ? (
        <AdsSpinner size="xsmall" label="Processing" />
      ) : (
        iconBefore && <AdsIcon name={iconBefore} size="small" />
      )}
      <span>{children}</span>
      {!isLoading && iconAfter && <AdsIcon name={iconAfter} size="small" />}
    </button>
  );
};
