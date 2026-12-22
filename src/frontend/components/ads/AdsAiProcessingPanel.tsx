import React, { useEffect, useMemo, useState } from 'react';
import { AdsIcon } from './AdsIcon';
import { AdsLozenge, type AdsLozengeAppearance } from './AdsLozenge';

export type AiProcessingBackendStatus =
  | 'submitting'
  | 'pending'
  | 'running';

export interface AdsAiProcessingStage {
  id: string;
  label: string;
}

export interface AdsAiProcessingPanelProps {
  title: string;
  subtitle?: string;
  backendStatus: AiProcessingBackendStatus;
  stages: ReadonlyArray<AdsAiProcessingStage>;
  startedAt?: string | null;
  stageIntervalMs?: number;
  isRetrying?: boolean;
  isPollDegraded?: boolean;
  preservedNote?: string;
  contextMeta?: React.ReactNode;
  focusDisclaimer?: string;
  className?: string;
}

export const DEFAULT_STAGE_INTERVAL_MS = 5_500;

export function formatElapsedDuration(elapsedMs: number): string {
  const safeSeconds = Math.max(0, Math.floor(elapsedMs / 1000));
  const minutes = Math.floor(safeSeconds / 60);
  const seconds = safeSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export function getActiveStageIndex(
  elapsedMs: number,
  stageCount: number,
  stageIntervalMs = DEFAULT_STAGE_INTERVAL_MS,
  isQueued = false,
): number {
  if (stageCount <= 0) {
    return -1;
  }
  if (isQueued || stageIntervalMs <= 0) {
    return 0;
  }
  const index = Math.floor(Math.max(0, elapsedMs) / stageIntervalMs);
  return Math.min(stageCount - 1, index);
}

function resolveStatusBadge(
  backendStatus: AiProcessingBackendStatus,
  isRetrying: boolean,
): { label: string; appearance: AdsLozengeAppearance } {
  if (isRetrying) {
    return { label: 'Retrying', appearance: 'inprogress' };
  }
  switch (backendStatus) {
    case 'submitting':
      return { label: 'Starting', appearance: 'inprogress' };
    case 'pending':
      return { label: 'Queued', appearance: 'new' };
    case 'running':
      return { label: 'Analysing', appearance: 'inprogress' };
  }
}

function getReassuranceMessage(
  backendStatus: AiProcessingBackendStatus,
  elapsedSeconds: number,
): string {
  if (backendStatus === 'submitting') {
    return 'Submitting your PRD to the Forge background queue...';
  }
  if (backendStatus === 'pending') {
    return 'Waiting for an available Forge background worker. Processing will begin shortly.';
  }
  if (elapsedSeconds >= 75) {
    return 'Still running in the background. Complex PRDs may take longer; you can safely browse other workspace tabs and return anytime.';
  }
  if (elapsedSeconds >= 25) {
    return 'Still working — larger PRDs can take a minute or two. You can safely switch tabs while extraction completes.';
  }
  return 'Processing asynchronously in the background. Results will appear automatically when finished.';
}

export const AdsAiProcessingPanel: React.FC<AdsAiProcessingPanelProps> = ({
  title,
  subtitle,
  backendStatus,
  stages,
  startedAt = null,
  stageIntervalMs = DEFAULT_STAGE_INTERVAL_MS,
  isRetrying = false,
  isPollDegraded = false,
  preservedNote,
  contextMeta,
  focusDisclaimer = 'Typical focus areas shown sequentially — exact AI reasoning steps are not streamed.',
  className = '',
}) => {
  const startMs = useMemo(() => {
    if (startedAt) {
      const parsed = Date.parse(startedAt);
      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
    return Date.now();
  }, [startedAt]);

  const [nowMs, setNowMs] = useState<number>(() => Math.max(startMs, Date.now()));

  useEffect(() => {
    setNowMs(Math.max(startMs, Date.now()));
    const intervalId = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(intervalId);
  }, [startMs]);

  const elapsedMs = Math.max(0, nowMs - startMs);
  const elapsedSeconds = Math.floor(elapsedMs / 1000);
  const isQueued = backendStatus === 'submitting' || backendStatus === 'pending';
  const activeIndex = getActiveStageIndex(
    elapsedMs,
    stages.length,
    stageIntervalMs,
    isQueued,
  );
  const activeStage = activeIndex >= 0 ? stages[activeIndex] : null;
  const badge = resolveStatusBadge(backendStatus, isRetrying);
  const reassurance = getReassuranceMessage(backendStatus, elapsedSeconds);
  const activeLabelId = 'ads-ai-processing-title';

  return (
    <section
      className={`ads-ai-processing ${className}`.trim()}
      aria-labelledby={activeLabelId}
      aria-busy="true"
    >
      {/* Screen-reader polite status announcement (updates on status/stage change, not every second) */}
      <div className="ads-sr-only" role="status" aria-live="polite" aria-atomic="true">
        {`${title}. Status: ${badge.label}.${activeStage ? ` ${activeStage.label}` : ''}${
          isPollDegraded ? ' Reconnecting to check background job status.' : ''
        }`}
      </div>

      <div className="ads-ai-processing__header">
        <div className="ads-ai-processing__title-wrap">
          <div className="ads-ai-processing__orb" aria-hidden="true">
            <span className="ads-ai-processing__orb-ring" />
            <span className="ads-ai-processing__orb-core">
              <AdsIcon name="sparkle" size="medium" />
            </span>
          </div>

          <div className="ads-ai-processing__headings">
            <div className="ads-ai-processing__title-row">
              <h3 id={activeLabelId} className="ads-ai-processing__title">
                {title}
              </h3>
              <AdsLozenge appearance={badge.appearance}>{badge.label}</AdsLozenge>
            </div>
            {subtitle && (
              <p className="ads-ai-processing__subtitle">{subtitle}</p>
            )}
          </div>
        </div>

        <div className="ads-ai-processing__meta">
          <span
            className="ads-ai-processing__elapsed"
            aria-label={`Elapsed time ${formatElapsedDuration(elapsedMs)}`}
          >
            <AdsIcon name="clock" size="small" />
            <span>{formatElapsedDuration(elapsedMs)} elapsed</span>
          </span>
        </div>
      </div>

      {/* Indeterminate progress bar (no value attribute — never fabricates a percentage) */}
      <div className="ads-ai-processing__track">
        <progress
          className="ads-ai-progress"
          aria-label={title}
        />
      </div>

      {activeStage && (
        <div className="ads-ai-processing__active-banner">
          <span className="ads-ai-processing__active-dot" aria-hidden="true" />
          <span className="ads-ai-processing__active-text" key={activeStage.id}>
            {isQueued
              ? 'Preparing extraction pipeline...'
              : activeStage.label}
          </span>
        </div>
      )}

      {stages.length > 0 && (
        <div className="ads-ai-processing__stages-wrap">
          {focusDisclaimer && (
            <p className="ads-ai-processing__disclaimer">{focusDisclaimer}</p>
          )}
          <ol
            className="ads-ai-processing__stages"
            aria-label="Extraction focus areas"
          >
            {stages.map((stage, index) => {
              const state =
                isQueued
                  ? index === 0
                    ? 'upcoming-active'
                    : 'upcoming'
                  : index < activeIndex
                    ? 'visited'
                    : index === activeIndex
                      ? 'active'
                      : 'upcoming';

              return (
                <li
                  key={stage.id}
                  className={`ads-ai-stage ads-ai-stage--${state}`}
                  aria-current={state === 'active' ? 'step' : undefined}
                >
                  <span className="ads-ai-stage__indicator" aria-hidden="true">
                    <span className="ads-ai-stage__dot" />
                  </span>
                  <span className="ads-ai-stage__label">{stage.label}</span>
                  {state === 'active' && (
                    <span className="ads-ai-stage__tag">Current focus</span>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      )}

      <div className="ads-ai-processing__footer">
        <p className="ads-ai-processing__reassurance">{reassurance}</p>

        {isPollDegraded && (
          <p className="ads-ai-processing__notice ads-ai-processing__notice--warn">
            <AdsIcon name="warning" size="small" />
            <span>
              Temporary connection issue while checking status. Retrying automatically — your background job has not been cancelled.
            </span>
          </p>
        )}

        {preservedNote && (
          <p className="ads-ai-processing__notice">
            <AdsIcon name="info" size="small" />
            <span>{preservedNote}</span>
          </p>
        )}

        {contextMeta && (
          <div className="ads-ai-processing__context">{contextMeta}</div>
        )}
      </div>
    </section>
  );
};
