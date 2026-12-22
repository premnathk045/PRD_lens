import React, { useEffect, useId, useMemo, useState } from 'react';
import {
  AdsButton,
  AdsEmptyState,
  AdsIcon,
  AdsLozenge,
  AdsMetadataStrip,
  AdsPageHeader,
  AdsSectionMessage,
  AdsSectionSkeleton,
  type AdsIconName,
} from '../components/ads';
import {
  getAiFeatureLabel,
  type AiSettingsError,
  type AiSettingsState,
  type AiUsageBreakdownEntry,
  type AiUsageDashboardData,
  type AiUsagePeriodSummary,
  type SupportedGeminiModelId,
} from '../types';

export type SettingsSectionId = 'ai';

export interface SettingsSectionDefinition {
  id: SettingsSectionId;
  label: string;
  description: string;
  icon: AdsIconName;
}

export const SETTINGS_SECTIONS: ReadonlyArray<SettingsSectionDefinition> = [
  {
    id: 'ai',
    label: 'AI Settings',
    description: 'Model configuration, providers & usage',
    icon: 'sparkle',
  },
];

export interface SettingsPageProps {
  hasActivePrd?: boolean;
  settings: AiSettingsState | null;
  usage: AiUsageDashboardData | null;
  isLoadingSettings: boolean;
  isLoadingUsage: boolean;
  isSaving: boolean;
  settingsError: AiSettingsError | null;
  usageError: string | null;
  saveError: AiSettingsError | null;
  onRefreshSettings: () => void;
  onRefreshUsage: () => void;
  onSaveModel: (model: SupportedGeminiModelId) => Promise<boolean>;
  onDismissSaveError?: () => void;
  onBackToWorkspace?: () => void;
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US').format(value);
}

function formatTimestamp(iso?: string): string {
  if (!iso) {
    return '—';
  }
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return iso;
  }
  return new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(parsed);
}

function computeSharePercent(
  entry: AiUsageBreakdownEntry,
  period: AiUsagePeriodSummary,
): number {
  const denom =
    period.totals.totalTokens > 0
      ? period.totals.totalTokens
      : period.totals.totalRequests;
  if (denom <= 0) {
    return 0;
  }
  const numer =
    period.totals.totalTokens > 0 ? entry.totalTokens : entry.totalRequests;
  return Math.min(100, Math.max(0, Math.round((numer / denom) * 100)));
}

interface UsageBreakdownCardProps {
  title: string;
  caption: string;
  entries: AiUsageBreakdownEntry[];
  period: AiUsagePeriodSummary;
  entityHeader: string;
  emptyText: string;
}

const UsageBreakdownCard: React.FC<UsageBreakdownCardProps> = ({
  title,
  caption,
  entries,
  period,
  entityHeader,
  emptyText,
}) => {
  const headingId = useId();

  return (
    <div className="ads-settings-subcard">
      <div className="ads-settings-subcard__head">
        <div>
          <h4 id={headingId} className="ads-settings-subcard__title">
            {title}
          </h4>
          <p className="ads-settings-subcard__caption">{caption}</p>
        </div>
      </div>

      {entries.length === 0 ? (
        <p className="ads-settings-muted">{emptyText}</p>
      ) : (
        <div
          tabIndex={0}
          role="region"
          aria-labelledby={headingId}
          className="ads-usage-table-wrapper"
        >
          <table className="ads-usage-table">
            <thead>
              <tr>
                <th scope="col">{entityHeader}</th>
                <th scope="col">Requests</th>
                <th scope="col">Input</th>
                <th scope="col">Output</th>
                <th scope="col">Total Tokens</th>
                <th scope="col">Share</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => {
                const share = computeSharePercent(entry, period);
                return (
                  <tr key={entry.key}>
                    <th scope="row" className="ads-usage-table__name">
                      <span>{entry.label}</span>
                      {entry.failedRequests > 0 && (
                        <span className="ads-usage-table__sub">
                          {formatNumber(entry.successfulRequests)} ok ·{' '}
                          {formatNumber(entry.failedRequests)} failed
                        </span>
                      )}
                    </th>
                    <td data-label="Requests">
                      {formatNumber(entry.totalRequests)}
                    </td>
                    <td data-label="Input">
                      {formatNumber(entry.inputTokens)}
                    </td>
                    <td data-label="Output">
                      {formatNumber(entry.outputTokens)}
                    </td>
                    <td data-label="Total Tokens">
                      <strong>{formatNumber(entry.totalTokens)}</strong>
                    </td>
                    <td data-label="Share" className="ads-usage-table__share">
                      <div className="ads-usage-share">
                        <progress
                          className="ads-usage-progress"
                          value={share}
                          max={100}
                          aria-label={`${entry.label} share: ${share}%`}
                        />
                        <span className="ads-usage-share__pct">{share}%</span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export const SettingsPage: React.FC<SettingsPageProps> = ({
  hasActivePrd = false,
  settings,
  usage,
  isLoadingSettings,
  isLoadingUsage,
  isSaving,
  settingsError,
  usageError,
  saveError,
  onRefreshSettings,
  onRefreshUsage,
  onSaveModel,
  onDismissSaveError,
  onBackToWorkspace,
}) => {
  const [activeSection, setActiveSection] = useState<SettingsSectionId>('ai');
  const [draftModel, setDraftModel] = useState<SupportedGeminiModelId>(
    settings?.selectedModel ?? 'gemini-3.8-flash',
  );
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>('all-time');
  const [justSavedModel, setJustSavedModel] = useState<string | null>(null);

  const modelFormHeadingId = useId();
  const modelSelectId = useId();
  const modelHelpId = useId();
  const periodSelectId = useId();

  useEffect(() => {
    if (settings?.selectedModel) {
      setDraftModel(settings.selectedModel);
    }
  }, [settings?.selectedModel]);

  const availablePeriods = useMemo<AiUsagePeriodSummary[]>(() => {
    if (!usage) {
      return [];
    }
    return [usage.allTime, ...usage.months];
  }, [usage]);

  const activePeriod = useMemo<AiUsagePeriodSummary | null>(() => {
    if (!usage) {
      return null;
    }
    return (
      availablePeriods.find((p) => p.periodId === selectedPeriodId) ??
      usage.allTime
    );
  }, [availablePeriods, selectedPeriodId, usage]);

  const selectedModelOption = useMemo(
    () =>
      settings?.supportedModels.find((m) => m.id === draftModel) ??
      settings?.supportedModels[0],
    [settings?.supportedModels, draftModel],
  );

  const hasUnsavedModelChange = Boolean(
    settings && draftModel !== settings.selectedModel,
  );

  const handleModelSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setJustSavedModel(null);
    const saved = await onSaveModel(draftModel);
    if (saved) {
      setJustSavedModel(draftModel);
    }
  };

  return (
    <div className="ads-settings-page">
      <AdsPageHeader
        title="Application settings"
        subtitle="Manage your personal AI preferences, inspect upcoming integrations, and review consolidated external AI usage."
        lozenges={
          settings ? (
            <AdsLozenge appearance={settings.isMock ? 'moved' : 'inprogress'}>
              {settings.providerLabel}
            </AdsLozenge>
          ) : undefined
        }
        actions={
          hasActivePrd && onBackToWorkspace ? (
            <AdsButton
              appearance="default"
              iconBefore="arrow-left"
              onClick={onBackToWorkspace}
            >
              Back to workspace
            </AdsButton>
          ) : undefined
        }
      />

      <div className="ads-settings-layout">
        <aside
          className="ads-settings-nav"
          aria-label="Settings sections"
        >
          <div className="ads-settings-nav__heading">Preferences</div>
          <ul className="ads-settings-nav__list">
            {SETTINGS_SECTIONS.map((sec) => {
              const isActive = activeSection === sec.id;
              return (
                <li key={sec.id}>
                  <button
                    type="button"
                    aria-current={isActive ? 'page' : undefined}
                    className={`ads-settings-nav__item ${isActive ? 'ads-settings-nav__item--active' : ''
                      }`.trim()}
                    onClick={() => setActiveSection(sec.id)}
                  >
                    <AdsIcon name={sec.icon} size="small" />
                    <span className="ads-settings-nav__item-copy">
                      <span className="ads-settings-nav__item-label">
                        {sec.label}
                      </span>
                      <span className="ads-settings-nav__item-desc">
                        {sec.description}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>

        <div className="ads-settings-content">
          {activeSection === 'ai' && (
            <>
              {/* 1. AI Model Configuration */}
              <section
                className="ads-surface ads-settings-card"
                aria-labelledby={modelFormHeadingId}
              >
                <div className="ads-settings-card__header">
                  <div>
                    <h2
                      id={modelFormHeadingId}
                      className="ads-settings-card__title"
                    >
                      AI Model Configuration
                    </h2>
                    <p className="ads-settings-card__subtitle">
                      Select the Google Gemini model used for new AI-powered PRD
                      extraction, intelligence analysis, Team Lenses, Jira
                      delivery planning, and change-impact evaluations.
                    </p>
                  </div>
                  {settings && (
                    <AdsLozenge
                      appearance={settings.isMock ? 'moved' : 'success'}
                      icon={settings.isMock ? 'warning' : 'check-circle'}
                    >
                      Active:{' '}
                      {settings.isMock ? 'mock' : settings.selectedModel}
                    </AdsLozenge>
                  )}
                </div>

                {isLoadingSettings && !settings ? (
                  <AdsSectionSkeleton label="Loading AI settings" rows={3} />
                ) : settingsError && !settings ? (
                  <AdsSectionMessage
                    appearance="error"
                    title="Unable to Load AI Settings"
                    actions={
                      <AdsButton
                        appearance="default"
                        spacing="compact"
                        iconBefore="refresh"
                        onClick={onRefreshSettings}
                      >
                        Retry
                      </AdsButton>
                    }
                  >
                    {settingsError.message}
                  </AdsSectionMessage>
                ) : settings ? (
                  <>
                    <AdsMetadataStrip
                      items={[
                        {
                          label: 'Provider',
                          value: settings.providerLabel,
                        },
                        {
                          label: 'Active model',
                          value: settings.selectedModel,
                          isCode: true,
                        },
                        {
                          label: 'Preference scope',
                          value: settings.canPersist
                            ? settings.isUsingDefault
                              ? 'Your account (default)'
                              : 'Your account (saved)'
                            : 'Default (read-only preview)',
                        },
                        {
                          label: 'Backend API key',
                          value: settings.isApiKeyConfigured
                            ? 'Configured on backend'
                            : 'Not configured',
                        },
                        ...(settings.updatedAt
                          ? [
                            {
                              label: 'Last saved',
                              value: formatTimestamp(settings.updatedAt),
                            },
                          ]
                          : []),
                      ]}
                    />

                    {settings.isMock && (
                      <AdsSectionMessage
                        appearance="information"
                        title="Local Mock Provider Active"
                      >
                        The backend is currently running with{' '}
                        <code>AI_PROVIDER=mock</code>. You can still configure
                        and save your preferred Gemini model for live Gemini
                        deployments.
                      </AdsSectionMessage>
                    )}

                    {!settings.canPersist && (
                      <AdsSectionMessage
                        appearance="warning"
                        title="User Context Unavailable"
                      >
                        Personal settings can only be saved when running inside
                        an authenticated Confluence user session.
                      </AdsSectionMessage>
                    )}

                    {saveError && (
                      <AdsSectionMessage
                        appearance="error"
                        title="Failed to Save Model Preference"
                        onDismiss={onDismissSaveError}
                      >
                        {saveError.message}
                      </AdsSectionMessage>
                    )}

                    <form
                      aria-labelledby={modelFormHeadingId}
                      className="ads-settings-form"
                      onSubmit={(e) => void handleModelSubmit(e)}
                    >
                      <div className="ads-settings-field">
                        <label
                          htmlFor={modelSelectId}
                          className="ads-settings-label"
                        >
                          Gemini model
                        </label>
                        <select
                          id={modelSelectId}
                          name="model"
                          className="ads-select ads-settings-select"
                          value={draftModel}
                          disabled={isSaving}
                          aria-describedby={modelHelpId}
                          onChange={(e) => {
                            setDraftModel(
                              e.target.value as SupportedGeminiModelId,
                            );
                            setJustSavedModel(null);
                          }}
                        >
                          {settings.supportedModels.map((option) => (
                            <option key={option.id} value={option.id}>
                              {option.label} — {option.tierLabel}
                            </option>
                          ))}
                        </select>
                        <p id={modelHelpId} className="ads-settings-help">
                          {selectedModelOption?.description} Changing models
                          applies to newly started jobs only; previously
                          generated specifications and in-flight jobs remain
                          unaffected.
                        </p>
                      </div>

                      <div className="ads-settings-form__actions">
                        <AdsButton
                          type="submit"
                          appearance="primary"
                          isLoading={isSaving}
                          disabled={
                            isSaving ||
                            !settings.canPersist ||
                            !hasUnsavedModelChange
                          }
                        >
                          {isSaving ? 'Saving...' : 'Save model preference'}
                        </AdsButton>

                        {justSavedModel && (
                          <span
                            role="status"
                            aria-live="polite"
                            className="ads-settings-saved-note"
                          >
                            <AdsIcon name="check-circle" size="small" />
                            Saved {justSavedModel} as your active model.
                          </span>
                        )}
                      </div>
                    </form>
                  </>
                ) : null}
              </section>

              {/* 2. Atlassian Forge LLM */}
              <section
                className="ads-surface ads-settings-card ads-settings-card--muted"
                aria-labelledby="forge-llm-heading"
              >
                <div className="ads-settings-card__header">
                  <div className="ads-settings-card__title-row">
                    <h2
                      id="forge-llm-heading"
                      className="ads-settings-card__title"
                    >
                      Atlassian Forge LLM
                    </h2>
                    <AdsLozenge appearance="new">Coming Soon</AdsLozenge>
                  </div>
                </div>
                <p className="ads-settings-card__subtitle">
                  Native Atlassian Forge LLM integration is being considered as
                  an upcoming AI provider option for PRD Lenses, allowing
                  organizations to run AI workflows directly within Atlassian
                  platform capabilities. External Google Gemini remains the
                  active provider today.
                </p>
              </section>

              {/* 3. AI Usage Dashboard */}
              <section
                className="ads-surface ads-settings-card"
                aria-labelledby="ai-usage-heading"
              >
                <div className="ads-settings-card__header">
                  <div>
                    <h2
                      id="ai-usage-heading"
                      className="ads-settings-card__title"
                    >
                      AI Usage Dashboard
                    </h2>
                    <p className="ads-settings-card__subtitle">
                      Consolidated external Gemini usage across PRD Lenses
                      workflows, recorded directly from provider responses.
                    </p>
                  </div>

                  <div className="ads-settings-usage-controls">
                    {availablePeriods.length > 0 && (
                      <div className="ads-settings-period-field">
                        <label
                          htmlFor={periodSelectId}
                          className="ads-settings-period-label"
                        >
                          Time period
                        </label>
                        <select
                          id={periodSelectId}
                          className="ads-select ads-settings-period-select"
                          value={selectedPeriodId}
                          onChange={(e) => setSelectedPeriodId(e.target.value)}
                        >
                          {availablePeriods.map((period) => (
                            <option
                              key={period.periodId}
                              value={period.periodId}
                            >
                              {period.label}
                              {period.periodId === usage?.currentMonthId
                                ? ' · Current month'
                                : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <AdsButton
                      appearance="default"
                      spacing="compact"
                      iconBefore="refresh"
                      isLoading={isLoadingUsage}
                      onClick={onRefreshUsage}
                    >
                      Refresh
                    </AdsButton>
                  </div>
                </div>

                {isLoadingUsage && !usage ? (
                  <AdsSectionSkeleton label="Loading AI usage metrics" rows={4} />
                ) : usageError && !usage ? (
                  <AdsSectionMessage
                    appearance="error"
                    title="Unable to Load AI Usage Metrics"
                    actions={
                      <AdsButton
                        appearance="default"
                        spacing="compact"
                        iconBefore="refresh"
                        onClick={onRefreshUsage}
                      >
                        Retry
                      </AdsButton>
                    }
                  >
                    {usageError}
                  </AdsSectionMessage>
                ) : activePeriod ? (
                  <>
                    <div className="ads-settings-usage-meta">
                      <span>
                        Showing <strong>{activePeriod.label}</strong>
                      </span>
                      {usage?.updatedAt && (
                        <span>
                          Last recorded: {formatTimestamp(usage.updatedAt)}
                        </span>
                      )}
                    </div>

                    {activePeriod.totals.totalRequests === 0 ? (
                      <AdsEmptyState
                        icon="discovery"
                        heading="No external AI usage recorded for this period"
                        description="Real Gemini API requests and token counts from PRD extraction, intelligence analysis, Team Lenses, Jira delivery planning, and change-impact checks will appear here automatically."
                      />
                    ) : (
                      <>
                        <div className="ads-usage-kpi-grid">
                          <div className="ads-usage-kpi-card">
                            <span className="ads-usage-kpi-card__label">
                              Total AI requests
                            </span>
                            <span className="ads-usage-kpi-card__value">
                              {formatNumber(activePeriod.totals.totalRequests)}
                            </span>
                            <span className="ads-usage-kpi-card__sub">
                              {formatNumber(
                                activePeriod.totals.successfulRequests,
                              )}{' '}
                              succeeded ·{' '}
                              {formatNumber(activePeriod.totals.failedRequests)}{' '}
                              failed
                            </span>
                          </div>

                          <div className="ads-usage-kpi-card">
                            <span className="ads-usage-kpi-card__label">
                              Total input tokens
                            </span>
                            <span className="ads-usage-kpi-card__value">
                              {formatNumber(activePeriod.totals.inputTokens)}
                            </span>
                            <span className="ads-usage-kpi-card__sub">
                              Reported prompt tokens
                            </span>
                          </div>

                          <div className="ads-usage-kpi-card">
                            <span className="ads-usage-kpi-card__label">
                              Total output tokens
                            </span>
                            <span className="ads-usage-kpi-card__value">
                              {formatNumber(activePeriod.totals.outputTokens)}
                            </span>
                            <span className="ads-usage-kpi-card__sub">
                              Reported candidate tokens
                            </span>
                          </div>

                          <div className="ads-usage-kpi-card">
                            <span className="ads-usage-kpi-card__label">
                              Total tokens consumed
                            </span>
                            <span className="ads-usage-kpi-card__value">
                              {formatNumber(activePeriod.totals.totalTokens)}
                            </span>
                            <span className="ads-usage-kpi-card__sub">
                              {activePeriod.totals.thoughtsTokens > 0
                                ? `Includes ${formatNumber(activePeriod.totals.thoughtsTokens)} thinking tokens`
                                : 'From Gemini usageMetadata'}
                            </span>
                          </div>
                        </div>

                        {activePeriod.totals.requestsWithoutTokenMetadata > 0 && (
                          <AdsSectionMessage
                            appearance="information"
                            title="Actual vs. Unavailable Token Metadata"
                          >
                            Token sums reflect actual values reported by Gemini{' '}
                            <code>usageMetadata</code> across{' '}
                            {formatNumber(
                              activePeriod.totals.requestsWithTokenMetadata,
                            )}{' '}
                            request(s).{' '}
                            {formatNumber(
                              activePeriod.totals.requestsWithoutTokenMetadata,
                            )}{' '}
                            request(s) (including failed calls or responses
                            without metadata) did not report token counts and are
                            never estimated or fabricated.
                          </AdsSectionMessage>
                        )}

                        <div className="ads-usage-breakdowns">
                          <UsageBreakdownCard
                            title="Usage by model"
                            caption="External AI requests and token consumption grouped by Gemini model."
                            entries={activePeriod.byModel}
                            period={activePeriod}
                            entityHeader="Model"
                            emptyText="No model usage recorded in this period."
                          />

                          <UsageBreakdownCard
                            title="Usage by feature / workflow"
                            caption="External AI requests and token consumption grouped by PRD Lenses capability."
                            entries={activePeriod.byFeature}
                            period={activePeriod}
                            entityHeader="Workflow"
                            emptyText="No workflow usage recorded in this period."
                          />
                        </div>

                        {usage && usage.recentEvents.length > 0 && (
                          <div className="ads-settings-subcard">
                            <div className="ads-settings-subcard__head">
                              <div>
                                <h4 className="ads-settings-subcard__title">
                                  Recent AI requests
                                </h4>
                                <p className="ads-settings-subcard__caption">
                                  Latest {usage.recentEvents.length} recorded
                                  external AI calls (all time).
                                </p>
                              </div>
                            </div>
                            <div
                              tabIndex={0}
                              role="region"
                              aria-label="Recent external AI requests"
                              className="ads-usage-table-wrapper"
                            >
                              <table className="ads-usage-table">
                                <thead>
                                  <tr>
                                    <th scope="col">Timestamp</th>
                                    <th scope="col">Workflow</th>
                                    <th scope="col">Model</th>
                                    <th scope="col">Status</th>
                                    <th scope="col">Tokens</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {usage.recentEvents.map((ev, idx) => (
                                    <tr
                                      key={`${ev.timestamp}-${ev.feature}-${idx}`}
                                    >
                                      <th
                                        scope="row"
                                        className="ads-usage-table__name"
                                      >
                                        {formatTimestamp(ev.timestamp)}
                                      </th>
                                      <td data-label="Workflow">
                                        {getAiFeatureLabel(ev.feature)}
                                      </td>
                                      <td data-label="Model">
                                        <code>{ev.model}</code>
                                      </td>
                                      <td data-label="Status">
                                        <AdsLozenge
                                          appearance={
                                            ev.success ? 'success' : 'removed'
                                          }
                                        >
                                          {ev.success
                                            ? 'Succeeded'
                                            : ev.errorCode || 'Failed'}
                                        </AdsLozenge>
                                      </td>
                                      <td data-label="Tokens">
                                        {ev.tokenMetadataAvailable &&
                                          typeof ev.totalTokens === 'number'
                                          ? `${formatNumber(ev.totalTokens)} (${formatNumber(ev.inputTokens ?? 0)} in / ${formatNumber(ev.outputTokens ?? 0)} out)`
                                          : 'Unavailable'}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </>
                ) : null}
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
