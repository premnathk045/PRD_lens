import React from 'react';

export interface AdsSpinnerProps {
  size?: 'xsmall' | 'small' | 'medium' | 'large';
  label?: string;
  className?: string;
}

const SIZE_MAP: Record<NonNullable<AdsSpinnerProps['size']>, number> = {
  xsmall: 12,
  small: 16,
  medium: 24,
  large: 36,
};

export const AdsSpinner: React.FC<AdsSpinnerProps> = ({
  size = 'small',
  label = 'Loading',
  className = '',
}) => {
  const px = SIZE_MAP[size];
  return (
    <span
      className={`ads-spinner ${className}`.trim()}
      role="status"
      aria-label={label}
    >
      <svg
        width={px}
        height={px}
        viewBox="0 0 24 24"
        fill="none"
        className="ads-spinner__svg"
        aria-hidden="true"
      >
        <circle
          cx="12"
          cy="12"
          r="9"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeDasharray="42 20"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
};
