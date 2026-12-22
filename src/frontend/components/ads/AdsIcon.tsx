import React from 'react';

export type AdsIconName =
  | 'arrow-left'
  | 'arrow-right'
  | 'check-circle'
  | 'chevron-down'
  | 'chevron-left'
  | 'chevron-right'
  | 'clock'
  | 'close'
  | 'code'
  | 'discovery'
  | 'edit'
  | 'error'
  | 'external-link'
  | 'filter'
  | 'fit-screen'
  | 'history'
  | 'home'
  | 'info'
  | 'layers'
  | 'list'
  | 'list-rows'
  | 'minus'
  | 'network'
  | 'overview'
  | 'page'
  | 'plus'
  | 'publish'
  | 'refresh'
  | 'search'
  | 'settings'
  | 'shield'
  | 'sparkle'
  | 'warning';

export interface AdsIconProps {
  name: AdsIconName;
  size?: 'small' | 'medium' | 'large';
  label?: string;
  className?: string;
}

const SIZE_PX: Record<'small' | 'medium' | 'large', number> = {
  small: 14,
  medium: 16,
  large: 20,
};

export const AdsIcon: React.FC<AdsIconProps> = ({
  name,
  size = 'medium',
  label,
  className = '',
}) => {
  const px = SIZE_PX[size];
  const decorative = !label;

  const renderPaths = () => {
    switch (name) {
      case 'check-circle':
        return (
          <>
            <circle cx="8" cy="8" r="6.25" stroke="currentColor" strokeWidth="1.5" />
            <path
              d="M5.25 8.2L7.1 10.05L10.85 6.1"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        );
      case 'warning':
        return (
          <>
            <path
              d="M8 2.1L14.3 13.25H1.7L8 2.1Z"
              stroke="currentColor"
              strokeWidth="1.45"
              strokeLinejoin="round"
            />
            <path
              d="M8 6.1V9.3"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
            <circle cx="8" cy="11.4" r="0.8" fill="currentColor" />
          </>
        );
      case 'error':
        return (
          <>
            <circle cx="8" cy="8" r="6.25" stroke="currentColor" strokeWidth="1.5" />
            <path
              d="M8 4.8V8.5"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
            <circle cx="8" cy="11" r="0.85" fill="currentColor" />
          </>
        );
      case 'home':
        return (
          <>
            <path
              d="M2.25 7.25L8 2.5L13.75 7.25"
              stroke="currentColor"
              strokeWidth="1.45"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M3.75 6.5V12.75A0.75 0.75 0 0 0 4.5 13.5H11.5A0.75 0.75 0 0 0 12.25 12.75V6.5"
              stroke="currentColor"
              strokeWidth="1.45"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M6.5 13.5V9.75H9.5V13.5"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
          </>
        );
      case 'info':
        return (
          <>
            <circle cx="8" cy="8" r="6.25" stroke="currentColor" strokeWidth="1.5" />
            <path
              d="M8 7.3V11.2"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
            <circle cx="8" cy="5.1" r="0.85" fill="currentColor" />
          </>
        );
      case 'discovery':
        return (
          <>
            <circle cx="8" cy="8" r="6.25" stroke="currentColor" strokeWidth="1.5" />
            <path
              d="M6.3 6.4C6.3 5.45 7.05 4.8 8.05 4.8C9 4.8 9.65 5.35 9.65 6.15C9.65 6.9 9.15 7.25 8.55 7.65C8.1 7.95 7.95 8.2 7.95 8.8"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
            />
            <circle cx="8" cy="11" r="0.85" fill="currentColor" />
          </>
        );
      case 'refresh':
        return (
          <>
            <path
              d="M13.25 8A5.25 5.25 0 1 1 11.7 4.28L13.5 5.75"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M13.5 2.75V5.75H10.5"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        );
      case 'external-link':
        return (
          <>
            <path
              d="M9.5 2.5H13.5V6.5"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M13.25 2.75L7.5 8.5"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
            <path
              d="M12.5 9.25V12.25A1.25 1.25 0 0 1 11.25 13.5H3.75A1.25 1.25 0 0 1 2.5 12.25V4.75A1.25 1.25 0 0 1 3.75 3.5H6.75"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </>
        );
      case 'chevron-down':
        return (
          <path
            d="M4.25 6.25L8 10L11.75 6.25"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        );
      case 'chevron-left':
        return (
          <path
            d="M9.75 4.25L6 8L9.75 11.75"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        );
      case 'chevron-right':
        return (
          <path
            d="M6.25 4.25L10 8L6.25 11.75"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        );
      case 'arrow-left':
        return (
          <path
            d="M12.75 8H3.25M7 4.25L3.25 8L7 11.75"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        );
      case 'arrow-right':
        return (
          <path
            d="M3.25 8H12.75M9 4.25L12.75 8L9 11.75"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        );
      case 'search':
        return (
          <>
            <circle cx="7.1" cy="7.1" r="4.6" stroke="currentColor" strokeWidth="1.5" />
            <path
              d="M10.5 10.5L13.5 13.5"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </>
        );
      case 'page':
        return (
          <>
            <path
              d="M4.25 2.25H9.6L12.5 5.15V13.25A0.75 0.75 0 0 1 11.75 14H4.25A0.75 0.75 0 0 1 3.5 13.25V3A0.75 0.75 0 0 1 4.25 2.25Z"
              stroke="currentColor"
              strokeWidth="1.45"
              strokeLinejoin="round"
            />
            <path
              d="M5.75 8H10.25M5.75 10.5H9"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
            />
          </>
        );
      case 'sparkle':
        return (
          <path
            d="M8 2L9.35 6.1L13.5 7.5L9.35 8.9L8 13L6.65 8.9L2.5 7.5L6.65 6.1L8 2Z"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
        );
      case 'layers':
        return (
          <>
            <path
              d="M8 2.25L13.5 5.25L8 8.25L2.5 5.25L8 2.25Z"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
            <path
              d="M2.5 8L8 11L13.5 8M2.5 10.75L8 13.75L13.5 10.75"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        );
      case 'shield':
        return (
          <path
            d="M8 2.1L13 4.1V7.9C13 11.05 10.85 13.25 8 14.1C5.15 13.25 3 11.05 3 7.9V4.1L8 2.1Z"
            stroke="currentColor"
            strokeWidth="1.45"
            strokeLinejoin="round"
          />
        );
      case 'publish':
        return (
          <>
            <path
              d="M8 10.75V2.75M4.75 5.75L8 2.5L11.25 5.75"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M2.75 10.5V12.5A1 1 0 0 0 3.75 13.5H12.25A1 1 0 0 0 13.25 12.5V10.5"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </>
        );
      case 'edit':
        return (
          <path
            d="M11.1 2.75L13.25 4.9L5.6 12.55L2.75 13.25L3.45 10.4L11.1 2.75Z"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
        );
      case 'history':
        return (
          <>
            <path
              d="M3.1 6.7A5.25 5.25 0 1 1 4.25 11.75"
              stroke="currentColor"
              strokeWidth="1.45"
              strokeLinecap="round"
            />
            <path
              d="M2.75 3.75V6.75H5.75"
              stroke="currentColor"
              strokeWidth="1.45"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M8 5.25V8.25L10 9.5"
              stroke="currentColor"
              strokeWidth="1.45"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        );
      case 'code':
        return (
          <>
            <path
              d="M5.5 5L2.5 8L5.5 11M10.5 5L13.5 8L10.5 11"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M9 3.75L7 12.25"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
            />
          </>
        );
      case 'close':
        return (
          <path
            d="M4.25 4.25L11.75 11.75M11.75 4.25L4.25 11.75"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        );
      case 'filter':
        return (
          <path
            d="M2.5 3.5H13.5L9.4 8.3V12.5L6.6 13.5V8.3L2.5 3.5Z"
            stroke="currentColor"
            strokeWidth="1.45"
            strokeLinejoin="round"
          />
        );
      case 'clock':
        return (
          <>
            <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.45" />
            <path
              d="M8 4.75V8.1L10.35 9.5"
              stroke="currentColor"
              strokeWidth="1.45"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        );
      case 'list':
        return (
          <path
            d="M5.5 4.25H13.25M5.5 8H13.25M5.5 11.75H13.25M2.75 4.25H3.25M2.75 8H3.25M2.75 11.75H3.25"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        );
      case 'list-rows':
        return (
          <>
            <rect
              x="2.25"
              y="2.75"
              width="11.5"
              height="10.5"
              rx="1.5"
              stroke="currentColor"
              strokeWidth="1.4"
            />
            <path
              d="M2.25 6.25H13.75M2.25 9.75H13.75"
              stroke="currentColor"
              strokeWidth="1.35"
            />
          </>
        );
      case 'overview':
        return (
          <>
            <rect
              x="2.5"
              y="2.5"
              width="4.75"
              height="4.75"
              rx="1"
              stroke="currentColor"
              strokeWidth="1.4"
            />
            <rect
              x="8.75"
              y="2.5"
              width="4.75"
              height="4.75"
              rx="1"
              stroke="currentColor"
              strokeWidth="1.4"
            />
            <rect
              x="2.5"
              y="8.75"
              width="4.75"
              height="4.75"
              rx="1"
              stroke="currentColor"
              strokeWidth="1.4"
            />
            <rect
              x="8.75"
              y="8.75"
              width="4.75"
              height="4.75"
              rx="1"
              stroke="currentColor"
              strokeWidth="1.4"
            />
          </>
        );
      case 'network':
        return (
          <>
            <rect x="1.5" y="6" width="3.5" height="4" rx="1" stroke="currentColor" strokeWidth="1.35" />
            <rect x="6.25" y="2" width="3.5" height="4" rx="1" stroke="currentColor" strokeWidth="1.35" />
            <rect x="6.25" y="10" width="3.5" height="4" rx="1" stroke="currentColor" strokeWidth="1.35" />
            <rect x="11" y="6" width="3.5" height="4" rx="1" stroke="currentColor" strokeWidth="1.35" />
            <path
              d="M5 8H5.6C6 8 6.25 4 6.25 4M5 8H5.6C6 8 6.25 12 6.25 12M9.75 4C10.35 4 10.4 8 11 8M9.75 12C10.35 12 10.4 8 11 8"
              stroke="currentColor"
              strokeWidth="1.25"
              strokeLinecap="round"
            />
          </>
        );
      case 'plus':
        return (
          <path
            d="M8 3.25V12.75M3.25 8H12.75"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        );
      case 'minus':
        return (
          <path
            d="M3.25 8H12.75"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        );
      case 'fit-screen':
        return (
          <path
            d="M2.5 5.75V3.5A1 1 0 0 1 3.5 2.5H5.75M10.25 2.5H12.5A1 1 0 0 1 13.5 3.5V5.75M13.5 10.25V12.5A1 1 0 0 1 12.5 13.5H10.25M5.75 13.5H3.5A1 1 0 0 1 2.5 12.5V10.25"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        );
      case 'settings':
        return (
          <>
            <circle
              cx="8"
              cy="8"
              r="2.2"
              stroke="currentColor"
              strokeWidth="1.4"
            />
            <path
              d="M8 1.9V3.1M8 12.9V14.1M1.9 8H3.1M12.9 8H14.1M3.68 3.68L4.53 4.53M11.47 11.47L12.32 12.32M12.32 3.68L11.47 4.53M4.53 11.47L3.68 12.32"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
            />
          </>
        );
    }
  };

  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 16 16"
      fill="none"
      className={`ads-icon ${className}`.trim()}
      aria-hidden={decorative ? true : undefined}
      role={decorative ? undefined : 'img'}
      aria-label={label}
    >
      {renderPaths()}
    </svg>
  );
};
