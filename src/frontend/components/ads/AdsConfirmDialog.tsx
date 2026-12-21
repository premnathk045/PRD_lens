import React, { useEffect, useId, useRef } from 'react';
import { AdsButton, type AdsButtonAppearance } from './AdsButton';

export interface AdsConfirmDialogProps {
  isOpen: boolean;
  title: string;
  description?: React.ReactNode;
  children?: React.ReactNode;
  confirmLabel: string;
  confirmAppearance?: AdsButtonAppearance;
  cancelLabel?: string;
  isBusy?: boolean;
  confirmDisabled?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  size?: 'medium' | 'large';
}

export const AdsConfirmDialog: React.FC<AdsConfirmDialogProps> = ({
  isOpen,
  title,
  description,
  children,
  confirmLabel,
  confirmAppearance = 'primary',
  cancelLabel = 'Cancel',
  isBusy = false,
  confirmDisabled = false,
  onConfirm,
  onCancel,
  size = 'medium',
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const headingId = useId();
  const descId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    if (isOpen && !dialog.open) {
      if (typeof dialog.showModal === 'function') {
        dialog.showModal();
        cancelBtnRef.current?.focus();
      }
    } else if (!isOpen && dialog.open) {
      dialog.returnValue = '';
      if (typeof dialog.close === 'function') {
        dialog.close();
      }
    }
  }, [isOpen]);

  return (
    <dialog
      ref={dialogRef}
      className={`ads-dialog ads-dialog--${size}`}
      aria-labelledby={headingId}
      aria-describedby={description ? descId : undefined}
      onCancel={(event) => {
        event.preventDefault();
        if (!isBusy) {
          onCancel();
        }
      }}
    >
      <div className="ads-dialog__surface">
        <div className="ads-dialog__header">
          <h1 id={headingId} className="ads-dialog__title">
            {title}
          </h1>
        </div>

        <div className="ads-dialog__body">
          {description && (
            <p id={descId} className="ads-dialog__intro">
              {description}
            </p>
          )}
          {children}
        </div>

        <div className="ads-dialog__footer">
          <AdsButton
            appearance="subtle"
            disabled={isBusy}
            onClick={onCancel}
            autoFocus
          >
            <span ref={cancelBtnRef as React.RefObject<HTMLSpanElement>}>
              {cancelLabel}
            </span>
          </AdsButton>
          <AdsButton
            appearance={confirmAppearance}
            isLoading={isBusy}
            disabled={confirmDisabled || isBusy}
            onClick={onConfirm}
          >
            {confirmLabel}
          </AdsButton>
        </div>
      </div>
    </dialog>
  );
};
