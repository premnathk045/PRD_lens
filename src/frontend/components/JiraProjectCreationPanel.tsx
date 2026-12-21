import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  buildDeterministicJiraProjectConfig,
  getSupportedProjectTypeKeys,
} from '../../shared/jiraProjectConfigBuilder';
import {
  findTemplateByKey,
  getDefaultTemplateForTypeAndStyle,
  getTemplatesForType,
  isValidJiraProjectKey,
  normalizeJiraLabel,
} from '../../shared/jiraProjectTemplates';
import type {
  JiraError,
  JiraProjectCreationLifecycleStatus,
  JiraProjectCreationOptions,
  JiraProjectEditedConfig,
  JiraProjectKeyCheckResult,
  JiraUserSummary,
  StoredJiraProjectAssociation,
  StoredJiraProjectCreationRecord,
} from '../types';
import { formatTimestamp } from '../utils/statusPresentation';
import {
  AdsButton,
  AdsConfirmDialog,
  AdsLozenge,
  AdsSectionMessage,
  AdsSectionSkeleton,
  type AdsLozengeAppearance,
} from './ads';

export interface JiraProjectCreationPanelProps {
  pageId?: string;
  pageTitle: string;
  prdWebUrl?: string;
  spaceId?: string;
  spaceKey?: string;
  spaceName?: string;
  existingAssociation: StoredJiraProjectAssociation | null;
  record: StoredJiraProjectCreationRecord | null;
  initialConfig?: JiraProjectEditedConfig | null;
  reusedLegacyBlueprint?: boolean;
  options: JiraProjectCreationOptions | null;
  leadResults: JiraUserSummary[];
  leadSearchRestrictedToSelf: boolean;
  leadSearchNote: string | null;
  keyCheckResult: JiraProjectKeyCheckResult | null;
  isLoadingOptions: boolean;
  isSearchingLeads: boolean;
  isCheckingKey: boolean;
  isSavingDraft: boolean;
  isValidating: boolean;
  isCreatingProject: boolean;
  isRetryingSetup: boolean;
  error: JiraError | null;
  recoveredExisting: boolean;
  onLoadOptions: () => void;
  onSearchLeads: (query: string) => void;
  onCheckKey: (key: string) => void;
  onSaveDraft: (config: JiraProjectEditedConfig) => Promise<boolean>;
  onValidate: (config: JiraProjectEditedConfig) => Promise<boolean>;
  onCreateProject: (params: {
    config: JiraProjectEditedConfig;
    replaceExistingAssociation?: boolean;
  }) => Promise<boolean>;
  onRetrySetup: () => Promise<boolean>;
  onDismissError: () => void;
  onClosePanel: () => void;
  onOpenDeliveryPlan: () => void;
  onOpenExternalUrl?: (url: string) => void;
  onNotify?: (params: {
    appearance: 'success' | 'info' | 'warning' | 'error';
    title: string;
    description?: string;
  }) => void;
}

const LIFECYCLE_META: Record<
  JiraProjectCreationLifecycleStatus,
  { label: string; appearance: AdsLozengeAppearance }
> = {
  not_started: { label: 'Configuration', appearance: 'default' },
  blueprint_generating: { label: 'Configuration', appearance: 'default' },
  blueprint_ready: { label: 'Draft ready', appearance: 'moved' },
  awaiting_review: { label: 'Needs validation', appearance: 'moved' },
  ready_to_create: { label: 'Ready to create', appearance: 'success' },
  creating: { label: 'Creating project', appearance: 'inprogress' },
  created: { label: 'Created', appearance: 'success' },
  partially_configured: { label: 'Partially configured', appearance: 'moved' },
  failed: { label: 'Action failed', appearance: 'removed' },
};

const TYPE_LABELS: Record<'software' | 'business', string> = {
  software: 'Software (Scrum / Kanban)',
  business: 'Business (Project & Task Management)',
};

export const JiraProjectCreationPanel: React.FC<JiraProjectCreationPanelProps> = ({
  pageId = '',
  pageTitle,
  prdWebUrl,
  spaceId,
  spaceKey,
  spaceName,
  existingAssociation,
  record,
  initialConfig = null,
  reusedLegacyBlueprint = false,
  options,
  leadResults,
  leadSearchRestrictedToSelf,
  leadSearchNote,
  keyCheckResult,
  isLoadingOptions,
  isSearchingLeads,
  isCheckingKey,
  isSavingDraft,
  isValidating,
  isCreatingProject,
  isRetryingSetup,
  error,
  recoveredExisting,
  onLoadOptions,
  onSearchLeads,
  onCheckKey,
  onSaveDraft,
  onValidate,
  onCreateProject,
  onRetrySetup,
  onDismissError,
  onClosePanel,
  onOpenDeliveryPlan,
  onOpenExternalUrl,
  onNotify,
}) => {
  const nameId = useId();
  const keyId = useId();
  const descId = useId();
  const urlId = useId();
  const typeId = useId();
  const templateId = useId();
  const leadSearchId = useId();
  const categoryId = useId();
  const assigneeTypeId = useId();
  const newComponentNameId = useId();
  const newComponentDescId = useId();
  const newLabelId = useId();

  const buildDefaultConfig = (
    opts: JiraProjectCreationOptions | null,
  ): { config: JiraProjectEditedConfig; keyAdjustedFrom?: string } =>
    buildDeterministicJiraProjectConfig({
      prd: {
        pageId: pageId || record?.pageId || 'prd',
        pageTitle,
        webUrl: prdWebUrl,
        spaceId: spaceId ?? record?.spaceId,
        spaceKey,
        spaceName,
      },
      projectTypes: opts?.projectTypes,
      categories: opts?.categories,
      existingProjectKeys: opts?.existingProjectKeys,
      currentUser: opts?.currentUser ?? null,
    });

  const [draft, setDraft] = useState<JiraProjectEditedConfig>(() => {
    if (record?.editedConfig) return record.editedConfig;
    if (initialConfig) return initialConfig;
    return buildDefaultConfig(options).config;
  });
  const [suggestedKeyAdjustedFrom, setSuggestedKeyAdjustedFrom] = useState<
    string | undefined
  >(undefined);
  const [hasUnsavedEdits, setHasUnsavedEdits] = useState(false);
  const [leadQuery, setLeadQuery] = useState('');
  const [newCompName, setNewCompName] = useState('');
  const [newCompDesc, setNewCompDesc] = useState('');
  const [newLabelInput, setNewLabelInput] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [replaceConfirmed, setReplaceConfirmed] = useState(false);
  const loadedOptionsRef = useRef(false);
  const appliedOptionsDefaultsRef = useRef(false);

  useEffect(() => {
    if (!options && !isLoadingOptions && !loadedOptionsRef.current) {
      loadedOptionsRef.current = true;
      onLoadOptions();
    }
  }, [options, isLoadingOptions, onLoadOptions]);

  // Sync saved draft edits from backend record whenever a new server version arrives.
  useEffect(() => {
    if (record?.editedConfig) {
      setDraft(record.editedConfig);
      setHasUnsavedEdits(false);
    }
  }, [record?.editedConfig?.updatedAt]);

  // Apply live Jira defaults (current user lead, collision-free suggested key,
  // supported project type/template) once options load if user hasn't edited yet.
  useEffect(() => {
    if (!options || appliedOptionsDefaultsRef.current) {
      return;
    }
    appliedOptionsDefaultsRef.current = true;

    if (record?.editedConfig) {
      if (!record.editedConfig.leadAccountId && options.currentUser) {
        setDraft((prev) =>
          prev.leadAccountId
            ? prev
            : {
                ...prev,
                leadAccountId: options.currentUser!.accountId,
                leadDisplayName: options.currentUser!.displayName,
              },
        );
      }
      return;
    }

    if (hasUnsavedEdits) {
      return;
    }

    const built = buildDefaultConfig(options);
    setDraft(built.config);
    setSuggestedKeyAdjustedFrom(built.keyAdjustedFrom);
  }, [options, record?.editedConfig, hasUnsavedEdits]);

  const lifecycle: JiraProjectCreationLifecycleStatus = isCreatingProject
    ? 'creating'
    : (record?.lifecycleStatus ?? 'not_started');

  const lifecycleMeta = LIFECYCLE_META[lifecycle];
  const isCompletedProject =
    Boolean(record?.createdProject) &&
    (lifecycle === 'created' || lifecycle === 'partially_configured');

  const availableTypes = useMemo(() => {
    const keys = getSupportedProjectTypeKeys(options?.projectTypes);
    return keys.map((key) => ({ key, label: TYPE_LABELS[key] }));
  }, [options?.projectTypes]);

  const filteredTemplates = useMemo(
    () => getTemplatesForType(draft.projectTypeKey),
    [draft.projectTypeKey],
  );

  const selectedTemplate = useMemo(
    () => findTemplateByKey(draft.projectTemplateKey),
    [draft.projectTemplateKey],
  );

  const updateDraft = (patch: Partial<JiraProjectEditedConfig>) => {
    setDraft((prev) => ({
      ...prev,
      ...patch,
      updatedAt: new Date().toISOString(),
    }));
    setHasUnsavedEdits(true);
  };

  const handleTypeChange = (nextType: 'software' | 'business') => {
    const defaultTpl = getDefaultTemplateForTypeAndStyle(
      nextType,
      draft.projectStyle,
    );
    updateDraft({
      projectTypeKey: nextType,
      projectTemplateKey: defaultTpl.key,
      projectStyle: defaultTpl.style,
      components: draft.components.map((c) => ({
        ...c,
        ...(defaultTpl.supportsClassicComponents
          ? { manualOnlyReason: undefined }
          : {
              manualOnlyReason:
                'Team-managed and simplified business Jira projects do not support classic components via REST API.',
            }),
      })),
    });
  };

  const handleTemplateChange = (nextTemplateKey: string) => {
    const tpl = findTemplateByKey(nextTemplateKey);
    if (!tpl) return;
    updateDraft({
      projectTypeKey: tpl.projectTypeKey,
      projectTemplateKey: tpl.key,
      projectStyle: tpl.style,
      components: draft.components.map((c) => ({
        ...c,
        ...(tpl.supportsClassicComponents
          ? { manualOnlyReason: undefined }
          : {
              manualOnlyReason:
                'Team-managed and simplified business Jira projects do not support classic components via REST API.',
            }),
      })),
    });
  };

  const handleAddComponent = () => {
    const trimmedName = newCompName.trim();
    if (trimmedName.length < 2) return;
    const supportsClassic = selectedTemplate?.supportsClassicComponents ?? false;
    updateDraft({
      components: [
        ...draft.components,
        {
          id: `CMP-USER-${Date.now()}`,
          name: trimmedName.slice(0, 80),
          description: newCompDesc.trim().slice(0, 400),
          rationale: 'Added manually during project setup.',
          referencedRequirementIds: [],
          provenance: supportsClassic ? 'user_configured' : 'manual_required',
          accepted: true,
          ...(!supportsClassic
            ? {
                manualOnlyReason:
                  'Team-managed and simplified business Jira projects do not support classic components via REST API.',
              }
            : {}),
        },
      ],
    });
    setNewCompName('');
    setNewCompDesc('');
  };

  const handleAddLabel = () => {
    const normalized = normalizeJiraLabel(newLabelInput);
    if (!normalized) return;
    if (draft.labels.some((l) => l.label.toLowerCase() === normalized)) {
      setNewLabelInput('');
      return;
    }
    updateDraft({
      labels: [
        ...draft.labels,
        {
          id: `LBL-USER-${Date.now()}`,
          label: normalized,
          rationale: 'Added manually during project setup.',
          provenance: 'user_configured',
          accepted: true,
        },
      ],
    });
    setNewLabelInput('');
  };

  const handleResetToDefaults = () => {
    const built = buildDefaultConfig(options);
    setDraft(built.config);
    setSuggestedKeyAdjustedFrom(built.keyAdjustedFrom);
    setHasUnsavedEdits(true);
    setConfirmResetOpen(false);
  };

  const validation = record?.validationSnapshot ?? null;
  const fieldIssuesByName = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const issue of validation?.fieldIssues ?? []) {
      const list = map.get(issue.field) ?? [];
      list.push(issue.message);
      map.set(issue.field, list);
    }
    return map;
  }, [validation?.fieldIssues]);

  const keySyntaxValid = isValidJiraProjectKey(draft.projectKey);
  const matchingKeyCheck =
    keyCheckResult && keyCheckResult.key === draft.projectKey.toUpperCase()
      ? keyCheckResult
      : null;

  const hasAdminPermission =
    options?.globalPermissions.administer ?? validation?.hasAdminPermission ?? null;

  const canOpenCreateConfirm =
    !hasUnsavedEdits &&
    Boolean(validation?.canCreate) &&
    lifecycle === 'ready_to_create' &&
    !isCreatingProject &&
    !isValidating;

  const handleConfirmCreate = async () => {
    setConfirmOpen(false);
    const ok = await onCreateProject({
      config: draft,
      replaceExistingAssociation: existingAssociation ? replaceConfirmed : false,
    });
    if (ok) {
      onNotify?.({
        appearance: 'success',
        title: `Jira project ${draft.projectKey} created`,
        description:
          'The project has been verified and connected to this PRD workspace. You can now generate the unified Delivery Plan.',
      });
    }
  };

  const acceptedComponents = draft.components.filter((c) => c.accepted);
  const acceptedLabels = draft.labels.filter((l) => l.accepted);

  const hasBasicDetails =
    draft.projectName.trim().length > 0 &&
    keySyntaxValid &&
    draft.description.trim().length > 0;
  const hasTypeAndLead = Boolean(
    draft.projectTypeKey && draft.projectTemplateKey && draft.leadAccountId,
  );
  const isValidatedReady =
    !hasUnsavedEdits &&
    Boolean(validation?.canCreate) &&
    lifecycle === 'ready_to_create';
  const step1State = hasBasicDetails ? 'done' : 'active';
  const step2State = hasTypeAndLead ? 'done' : hasBasicDetails ? 'active' : 'todo';
  const step3State = isValidatedReady ? 'done' : validation ? 'warn' : 'todo';
  const step4State = isCompletedProject
    ? 'done'
    : isValidatedReady
      ? 'active'
      : 'todo';

  return (
    <div className="ads-surface ads-jira-create-panel">
      {/* Header & Lifecycle */}
      <header className="ads-jira-create-header">
        <div className="ads-jira-create-header__top">
          <AdsButton
            appearance="subtle"
            spacing="compact"
            iconBefore="arrow-left"
            onClick={onClosePanel}
          >
            Back to Jira options
          </AdsButton>
          {!isCompletedProject && (
            <AdsButton
              appearance="default"
              spacing="compact"
              iconBefore="refresh"
              onClick={() => setConfirmResetOpen(true)}
            >
              Reset to PRD Defaults
            </AdsButton>
          )}
        </div>

        <div className="ads-jira-create-header__main">
          <div className="ads-jira-create-title-row">
            <h3 className="ads-jira-create-title">Create New Jira Project</h3>
            <AdsLozenge appearance={lifecycleMeta.appearance}>
              {lifecycleMeta.label}
            </AdsLozenge>
            {hasUnsavedEdits && !isCompletedProject && (
              <AdsLozenge appearance="moved">Unsaved changes</AdsLozenge>
            )}
          </div>
          <p className="ads-jira-create-subtitle">
            Configure a new Jira Cloud project prefilled from{' '}
            <strong>{pageTitle}</strong>. Nothing is created in Jira until you
            validate and explicitly confirm.
          </p>
        </div>

        {!isCompletedProject && (
          <nav
            className="ads-jira-create-stepper"
            aria-label="Project creation steps"
          >
            <div
              className={`ads-jira-create-step ads-jira-create-step--${step1State}`}
            >
              <span className="ads-jira-create-step__dot">1</span>
              <span className="ads-jira-create-step__label">Project details</span>
            </div>
            <span className="ads-jira-create-step__line" aria-hidden="true" />
            <div
              className={`ads-jira-create-step ads-jira-create-step--${step2State}`}
            >
              <span className="ads-jira-create-step__dot">2</span>
              <span className="ads-jira-create-step__label">Type &amp; lead</span>
            </div>
            <span className="ads-jira-create-step__line" aria-hidden="true" />
            <div
              className={`ads-jira-create-step ads-jira-create-step--${step3State}`}
            >
              <span className="ads-jira-create-step__dot">3</span>
              <span className="ads-jira-create-step__label">Validate</span>
            </div>
            <span className="ads-jira-create-step__line" aria-hidden="true" />
            <div
              className={`ads-jira-create-step ads-jira-create-step--${step4State}`}
            >
              <span className="ads-jira-create-step__dot">4</span>
              <span className="ads-jira-create-step__label">Create project</span>
            </div>
          </nav>
        )}
      </header>

      <div className="ads-jira-create-body">
        {/* Loading configuration options */}
        {isLoadingOptions && !options && !isCompletedProject && (
          <AdsSectionSkeleton
            label="Loading Jira project options..."
            description="Checking supported project types, categories, permissions, and existing project keys."
          />
        )}

        {/* Error banner */}
        {error && (
          <AdsSectionMessage
            appearance="error"
            title={`Project creation error (${error.code})`}
            actions={
              <AdsButton
                appearance="subtle"
                spacing="compact"
                onClick={onDismissError}
              >
                Dismiss
              </AdsButton>
            }
          >
            <p>{error.message}</p>
            {error.guidance && <p className="ads-text-subtle">{error.guidance}</p>}
            {record?.creationAttempt?.retryRequiresVerification && (
              <p className="ads-text-subtle">
                The previous request for key{' '}
                <code>{record.creationAttempt.attemptedKey}</code> ended without a
                definitive response. Retrying will check Jira first so no duplicate
                project is created.
              </p>
            )}
          </AdsSectionMessage>
        )}

        {/* Environment warnings */}
        {options && options.warnings.length > 0 && !isCompletedProject && (
          <AdsSectionMessage appearance="warning" title="Jira environment notes">
            <ul className="ads-bullet-list">
              {options.warnings.map((w, idx) => (
                <li key={`${idx}-${w.slice(0, 20)}`}>{w}</li>
              ))}
            </ul>
          </AdsSectionMessage>
        )}

        {/* Admin permission warning */}
        {hasAdminPermission === false && !isCompletedProject && (
          <AdsSectionMessage
            appearance="warning"
            title="Jira Administrator permission required to create projects"
          >
            <p>
              Your account does not currently have the{' '}
              <strong>Administer Jira</strong> global permission required by Jira
              Cloud&apos;s project creation API. Granting Forge app scopes does not
              elevate user permissions.
            </p>
            <p className="ads-text-subtle">
              You can still configure and save a draft below, then ask a Jira
              Administrator to grant permission or create the project manually in Jira.
            </p>
          </AdsSectionMessage>
        )}

        {/* Legacy blueprint carryover notice */}
        {reusedLegacyBlueprint && !isCompletedProject && (
          <AdsSectionMessage
            appearance="information"
            title="Previous draft settings carried over"
          >
            <p>
              Your previously saved project configuration has been loaded into this
              form. Review and validate the settings below before creating the project.
            </p>
          </AdsSectionMessage>
        )}

        {/* Completed / Partially Configured Success State */}
        {isCompletedProject && record?.createdProject && (
          <div className="ads-stack-lg">
            <AdsSectionMessage
              appearance={lifecycle === 'created' ? 'success' : 'warning'}
              title={
                lifecycle === 'created'
                  ? `Jira project ${record.createdProject.key} created & connected`
                  : `Jira project ${record.createdProject.key} created (some optional steps need attention)`
              }
            >
              <p>
                {recoveredExisting
                  ? `Verified and recovered existing project "${record.createdProject.name}" (${record.createdProject.key}) from your previous creation attempt without creating a duplicate.`
                  : `Successfully created "${record.createdProject.name}" (${record.createdProject.key}, ID ${record.createdProject.id}) and linked it to "${pageTitle}".`}
              </p>
              <p className="ads-text-subtle">
                Created {formatTimestamp(record.createdProject.createdAt)}
                {record.createdProject.projectStyle
                  ? ` · Style: ${record.createdProject.projectStyle}`
                  : ''}
                {record.appliedLabels.length > 0
                  ? ` · Default delivery labels: ${record.appliedLabels.join(', ')}`
                  : ''}
              </p>
            </AdsSectionMessage>

            {record.componentResults.length > 0 && (
              <section className="ads-jira-create-card">
                <div className="ads-jira-create-card__head">
                  <h4 className="ads-jira-create-card__title">
                    Component Configuration Status
                  </h4>
                  <AdsLozenge appearance="default">
                    {record.componentResults.length} total
                  </AdsLozenge>
                </div>
                <ul className="ads-jira-create-list">
                  {record.componentResults.map((cr) => (
                    <li key={cr.name} className="ads-jira-create-list__row">
                      <div>
                        <strong>{cr.name}</strong>
                        {(cr.error || cr.reason) && (
                          <p className="ads-field-hint">{cr.error ?? cr.reason}</p>
                        )}
                      </div>
                      <AdsLozenge
                        appearance={
                          cr.status === 'created' || cr.status === 'already_existed'
                            ? 'success'
                            : cr.status === 'manual_required'
                              ? 'moved'
                              : 'removed'
                        }
                      >
                        {cr.status.replace(/_/g, ' ')}
                      </AdsLozenge>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {record.manualPendingItems.length > 0 && (
              <AdsSectionMessage
                appearance="information"
                title="Items to complete later in Jira"
              >
                <ul className="ads-bullet-list">
                  {record.manualPendingItems.map((item, idx) => (
                    <li key={`${idx}-${item.slice(0, 20)}`}>{item}</li>
                  ))}
                </ul>
              </AdsSectionMessage>
            )}

            <div className="ads-jira-create-footer">
              <div className="ads-jira-create-footer__group">
                {lifecycle === 'partially_configured' && (
                  <AdsButton
                    appearance="default"
                    isLoading={isRetryingSetup}
                    onClick={() => void onRetrySetup()}
                  >
                    Retry Failed Setup
                  </AdsButton>
                )}
              </div>
              <div className="ads-jira-create-footer__group">
                {record.createdProject.webUrl && onOpenExternalUrl && (
                  <AdsButton
                    appearance="default"
                    iconAfter="external-link"
                    onClick={() =>
                      onOpenExternalUrl(record.createdProject!.webUrl!)
                    }
                  >
                    Open Project in Jira
                  </AdsButton>
                )}
                <AdsButton appearance="primary" onClick={onOpenDeliveryPlan}>
                  Generate Delivery Plan
                </AdsButton>
              </div>
            </div>
          </div>
        )}

        {/* Configuration & Review Form */}
        {!isCompletedProject && (
          <div className="ads-jira-create-sections">
            {existingAssociation && (
              <AdsSectionMessage
                appearance="warning"
                title={`PRD is already connected to ${existingAssociation.projectKey}`}
              >
                <p>
                  Creating a new project will only replace the PRD association after
                  your explicit confirmation. Existing issues in{' '}
                  <strong>{existingAssociation.projectName}</strong> will not be
                  modified or deleted.
                </p>
              </AdsSectionMessage>
            )}

            {/* Section 1: Project Details (Required) */}
            <section className="ads-jira-create-card">
              <div className="ads-jira-create-card__head">
                <div className="ads-jira-create-card__heading">
                  <div>
                    <h4 className="ads-jira-create-card__title">
                      1. Project Details
                    </h4>
                    <p className="ads-jira-create-card__desc">
                      Prefilled from the current Confluence PRD. Fields marked * are
                      required.
                    </p>
                  </div>
                </div>
                <AdsLozenge appearance={hasBasicDetails ? 'success' : 'default'}>
                  {hasBasicDetails ? 'Complete' : 'Required'}
                </AdsLozenge>
              </div>

              <div className="ads-jira-create-card__body">
                <div className="ads-jira-create-grid">
                  <div className="ads-field-group">
                    <div className="ads-field-label-row">
                      <label htmlFor={nameId} className="ads-field-label">
                        Project Name *
                      </label>
                      <span className="ads-field-counter">
                        {draft.projectName.length}/80
                      </span>
                    </div>
                    <input
                      id={nameId}
                      type="text"
                      className="ads-input"
                      value={draft.projectName}
                      maxLength={80}
                      placeholder="e.g., Loyalty Rewards Engine"
                      onChange={(e) => updateDraft({ projectName: e.target.value })}
                    />
                    {fieldIssuesByName.get('projectName')?.map((msg) => (
                      <p key={msg} className="ads-field-error">
                        {msg}
                      </p>
                    ))}
                  </div>

                  <div className="ads-field-group">
                    <div className="ads-field-label-row">
                      <label htmlFor={keyId} className="ads-field-label">
                        Project Key *
                      </label>
                      <span className="ads-field-counter">
                        {draft.projectKey.length}/10
                      </span>
                    </div>
                    <div className="ads-jira-create-key-row">
                      <input
                        id={keyId}
                        type="text"
                        className="ads-input ads-jira-create-key-input"
                        value={draft.projectKey}
                        maxLength={10}
                        placeholder="LRE"
                        onChange={(e) =>
                          updateDraft({ projectKey: e.target.value.toUpperCase() })
                        }
                      />
                      <AdsButton
                        appearance="default"
                        isLoading={isCheckingKey}
                        disabled={!keySyntaxValid || isCheckingKey}
                        onClick={() => onCheckKey(draft.projectKey)}
                      >
                        Check Key
                      </AdsButton>
                    </div>
                    {suggestedKeyAdjustedFrom && (
                      <p className="ads-field-hint">
                        Adjusted from <code>{suggestedKeyAdjustedFrom}</code> to
                        avoid a conflict with an existing Jira project key.
                      </p>
                    )}
                    {!keySyntaxValid && draft.projectKey.length > 0 && (
                      <p className="ads-field-error">
                        Must be 2–10 uppercase letters or digits starting with a
                        letter.
                      </p>
                    )}
                    {matchingKeyCheck && (
                      <p
                        className={
                          matchingKeyCheck.available === false
                            ? 'ads-field-error'
                            : 'ads-field-success'
                        }
                      >
                        {matchingKeyCheck.available === true
                          ? `Available among visible projects. ${matchingKeyCheck.visibilityNote ?? ''}`
                          : matchingKeyCheck.reason}
                      </p>
                    )}
                    {fieldIssuesByName.get('projectKey')?.map((msg) => (
                      <p key={msg} className="ads-field-error">
                        {msg}
                      </p>
                    ))}
                  </div>
                </div>

                <div className="ads-field-group">
                  <div className="ads-field-label-row">
                    <label htmlFor={descId} className="ads-field-label">
                      Project Description *
                    </label>
                    <span className="ads-field-counter">
                      {draft.description.length}/2000
                    </span>
                  </div>
                  <textarea
                    id={descId}
                    className="ads-textarea ads-jira-create-textarea"
                    rows={3}
                    value={draft.description}
                    maxLength={2000}
                    placeholder="Summarize the scope and goals of this Jira project..."
                    onChange={(e) => updateDraft({ description: e.target.value })}
                  />
                  {fieldIssuesByName.get('description')?.map((msg) => (
                    <p key={msg} className="ads-field-error">
                      {msg}
                    </p>
                  ))}
                </div>

                <div className="ads-field-group">
                  <label htmlFor={urlId} className="ads-field-label">
                    Reference Project URL (optional)
                  </label>
                  <input
                    id={urlId}
                    type="url"
                    className="ads-input"
                    value={draft.projectUrl ?? ''}
                    placeholder={prdWebUrl ?? 'https://...'}
                    onChange={(e) => updateDraft({ projectUrl: e.target.value })}
                  />
                  <p className="ads-field-hint">
                    Jira derives the project path from the Project Key. This
                    optional URL stores a reference link such as the source
                    Confluence PRD.
                  </p>
                  {fieldIssuesByName.get('projectUrl')?.map((msg) => (
                    <p key={msg} className="ads-field-error">
                      {msg}
                    </p>
                  ))}
                </div>
              </div>
            </section>

            {/* Section 2: Project Type, Template & Settings */}
            <section className="ads-jira-create-card">
              <div className="ads-jira-create-card__head">
                <div className="ads-jira-create-card__heading">
                  <div>
                    <h4 className="ads-jira-create-card__title">
                      2. Project Type &amp; Settings
                    </h4>
                    <p className="ads-jira-create-card__desc">
                      Select a supported Jira Cloud project type, template, lead,
                      and optional category.
                    </p>
                  </div>
                </div>
                <AdsLozenge appearance={hasTypeAndLead ? 'success' : 'default'}>
                  {hasTypeAndLead ? 'Complete' : 'Required & optional'}
                </AdsLozenge>
              </div>

              <div className="ads-jira-create-card__body">
                <div className="ads-jira-create-grid">
                  <div className="ads-field-group">
                    <label htmlFor={typeId} className="ads-field-label">
                      Project Type *
                    </label>
                    <select
                      id={typeId}
                      className="ads-select"
                      value={draft.projectTypeKey}
                      onChange={(e) =>
                        handleTypeChange(e.target.value as 'software' | 'business')
                      }
                    >
                      {availableTypes.map((t) => (
                        <option key={t.key} value={t.key}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                    {fieldIssuesByName.get('projectTypeKey')?.map((msg) => (
                      <p key={msg} className="ads-field-error">
                        {msg}
                      </p>
                    ))}
                  </div>

                  <div className="ads-field-group">
                    <label htmlFor={templateId} className="ads-field-label">
                      Project Template *
                    </label>
                    <select
                      id={templateId}
                      className="ads-select"
                      value={draft.projectTemplateKey}
                      onChange={(e) => handleTemplateChange(e.target.value)}
                    >
                      {filteredTemplates.map((tpl) => (
                        <option key={tpl.key} value={tpl.key}>
                          {tpl.name}
                        </option>
                      ))}
                    </select>
                    {selectedTemplate && (
                      <div className="ads-jira-create-template-meta">
                        <AdsLozenge appearance="default">
                          {selectedTemplate.style}
                        </AdsLozenge>
                        <span className="ads-field-hint">
                          {selectedTemplate.supportsClassicComponents
                            ? 'Supports classic Jira components via API.'
                            : 'Classic components are manual-only (use labels instead).'}
                        </span>
                      </div>
                    )}
                    {fieldIssuesByName.get('projectTemplateKey')?.map((msg) => (
                      <p key={msg} className="ads-field-error">
                        {msg}
                      </p>
                    ))}
                  </div>
                </div>

                <div className="ads-jira-create-divider" />

                <div className="ads-field-group">
                  <label htmlFor={leadSearchId} className="ads-field-label">
                    Project Lead *
                  </label>
                  <div className="ads-jira-create-key-row">
                    <input
                      id={leadSearchId}
                      type="search"
                      className="ads-input"
                      value={leadQuery}
                      placeholder="Search Jira users by name or email..."
                      onChange={(e) => setLeadQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          onSearchLeads(leadQuery);
                        }
                      }}
                    />
                    <AdsButton
                      appearance="default"
                      isLoading={isSearchingLeads}
                      onClick={() => onSearchLeads(leadQuery)}
                    >
                      Find Lead
                    </AdsButton>
                  </div>
                  {(options?.currentUser || leadResults.length > 0) && (
                    <div className="ads-jira-create-lead-chips">
                      {options?.currentUser && (
                        <button
                          type="button"
                          className={`ads-jira-create-chip ${draft.leadAccountId === options.currentUser.accountId ? 'ads-jira-create-chip--selected' : ''}`}
                          onClick={() =>
                            updateDraft({
                              leadAccountId: options.currentUser!.accountId,
                              leadDisplayName: options.currentUser!.displayName,
                            })
                          }
                        >
                          {`${draft.leadAccountId === options.currentUser.accountId ? '✓ ' : ''}${options.currentUser.displayName} (You)`}
                        </button>
                      )}
                      {leadResults
                        .filter(
                          (u) => u.accountId !== options?.currentUser?.accountId,
                        )
                        .map((u) => (
                          <button
                            key={u.accountId}
                            type="button"
                            className={`ads-jira-create-chip ${draft.leadAccountId === u.accountId ? 'ads-jira-create-chip--selected' : ''}`}
                            onClick={() =>
                              updateDraft({
                                leadAccountId: u.accountId,
                                leadDisplayName: u.displayName,
                              })
                            }
                          >
                            {draft.leadAccountId === u.accountId
                              ? `✓ ${u.displayName}`
                              : u.displayName}
                          </button>
                        ))}
                    </div>
                  )}
                  {draft.leadAccountId && (
                    <p className="ads-field-hint">
                      Selected lead:{' '}
                      <strong>
                        {draft.leadDisplayName ?? draft.leadAccountId}
                      </strong>
                    </p>
                  )}
                  {leadSearchRestrictedToSelf && leadSearchNote && (
                    <p className="ads-field-hint">{leadSearchNote}</p>
                  )}
                  {fieldIssuesByName.get('leadAccountId')?.map((msg) => (
                    <p key={msg} className="ads-field-error">
                      {msg}
                    </p>
                  ))}
                </div>

                <div className="ads-jira-create-grid">
                  <div className="ads-field-group">
                    <label htmlFor={categoryId} className="ads-field-label">
                      Project Category (optional)
                    </label>
                    <select
                      id={categoryId}
                      className="ads-select"
                      value={draft.categoryId ?? ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        const match = options?.categories.find((c) => c.id === val);
                        updateDraft({
                          categoryId: val || null,
                          categoryName: match?.name ?? null,
                        });
                      }}
                    >
                      <option value="">None (no category)</option>
                      {(options?.categories ?? []).map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="ads-field-group">
                    <label htmlFor={assigneeTypeId} className="ads-field-label">
                      Default Assignee (optional)
                    </label>
                    <select
                      id={assigneeTypeId}
                      className="ads-select"
                      value={draft.assigneeType}
                      onChange={(e) =>
                        updateDraft({
                          assigneeType: e.target.value as
                            | 'PROJECT_LEAD'
                            | 'UNASSIGNED',
                        })
                      }
                    >
                      <option value="PROJECT_LEAD">Project Lead</option>
                      <option value="UNASSIGNED">Unassigned</option>
                    </select>
                  </div>
                </div>
              </div>
            </section>

            {/* Section 3: Optional Components & Default Labels */}
            <section className="ads-jira-create-card">
              <div className="ads-jira-create-card__head">
                <div className="ads-jira-create-card__heading">
                  <div>
                    <h4 className="ads-jira-create-card__title">
                      3. Components &amp; Labels (Optional)
                    </h4>
                    <p className="ads-jira-create-card__desc">
                      Add optional Jira components and default labels applied when
                      issues are created from the Delivery Plan.
                    </p>
                  </div>
                </div>
                <AdsLozenge appearance="default">Optional</AdsLozenge>
              </div>

              <div className="ads-jira-create-card__body">
                <div className="ads-jira-create-subsection">
                  <div className="ads-field-label-row">
                    <h5 className="ads-jira-create-sublabel">Components</h5>
                    <span className="ads-field-counter">
                      {acceptedComponents.length} selected
                    </span>
                  </div>
                  {!selectedTemplate?.supportsClassicComponents && (
                    <p className="ads-field-hint ads-jira-create-notice-line">
                      {selectedTemplate?.name ?? 'This template'} does not support
                      classic Jira components via REST API. Components added here
                      are saved as manual setup notes instead of being auto-created.
                    </p>
                  )}
                  {draft.components.length > 0 ? (
                    <ul className="ads-jira-create-list">
                      {draft.components.map((comp) => (
                        <li key={comp.id} className="ads-jira-create-list__row">
                          <label className="ads-jira-create-checkbox">
                            <input
                              type="checkbox"
                              checked={comp.accepted}
                              onChange={(e) =>
                                updateDraft({
                                  components: draft.components.map((c) =>
                                    c.id === comp.id
                                      ? { ...c, accepted: e.target.checked }
                                      : c,
                                  ),
                                })
                              }
                            />
                            <span className="ads-jira-create-checkbox__text">
                              <strong>{comp.name}</strong>
                              {comp.description && (
                                <span className="ads-field-hint">
                                  {comp.description}
                                </span>
                              )}
                            </span>
                          </label>
                          <div className="ads-inline-actions">
                            {!selectedTemplate?.supportsClassicComponents && (
                              <AdsLozenge appearance="moved">
                                Manual only
                              </AdsLozenge>
                            )}
                            <AdsButton
                              appearance="subtle"
                              spacing="compact"
                              onClick={() =>
                                updateDraft({
                                  components: draft.components.filter(
                                    (c) => c.id !== comp.id,
                                  ),
                                })
                              }
                            >
                              Remove
                            </AdsButton>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="ads-jira-create-empty-hint">
                      No components added yet. Add components below to organize work
                      by domain or service.
                    </p>
                  )}
                  <div className="ads-jira-create-inline-add ads-jira-create-inline-add--component">
                    <label htmlFor={newComponentNameId} className="ads-sr-only">
                      New component name
                    </label>
                    <input
                      id={newComponentNameId}
                      type="text"
                      className="ads-input"
                      value={newCompName}
                      placeholder="Component name (e.g., Auth Service)"
                      onChange={(e) => setNewCompName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && newCompName.trim().length >= 2) {
                          handleAddComponent();
                        }
                      }}
                    />
                    <label htmlFor={newComponentDescId} className="ads-sr-only">
                      New component description
                    </label>
                    <input
                      id={newComponentDescId}
                      type="text"
                      className="ads-input"
                      value={newCompDesc}
                      placeholder="Short description (optional)"
                      onChange={(e) => setNewCompDesc(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && newCompName.trim().length >= 2) {
                          handleAddComponent();
                        }
                      }}
                    />
                    <AdsButton
                      appearance="default"
                      iconBefore="plus"
                      disabled={newCompName.trim().length < 2}
                      onClick={handleAddComponent}
                    >
                      Add
                    </AdsButton>
                  </div>
                </div>

                <div className="ads-jira-create-divider" />

                <div className="ads-jira-create-subsection">
                  <div className="ads-field-label-row">
                    <h5 className="ads-jira-create-sublabel">Default Labels</h5>
                    <span className="ads-field-counter">
                      {acceptedLabels.length} selected
                    </span>
                  </div>
                  <p className="ads-field-hint">
                    Saved as default labels for newly created Jira issues. Click a
                    label to toggle it on or off.
                  </p>
                  {draft.labels.length > 0 && (
                    <div className="ads-jira-create-lead-chips">
                      {draft.labels.map((lbl) => (
                        <button
                          key={lbl.id}
                          type="button"
                          className={`ads-jira-create-chip ${lbl.accepted ? 'ads-jira-create-chip--selected' : ''}`}
                          onClick={() =>
                            updateDraft({
                              labels: draft.labels.map((l) =>
                                l.id === lbl.id
                                  ? { ...l, accepted: !l.accepted }
                                  : l,
                              ),
                            })
                          }
                        >
                          {lbl.accepted ? `✓ ${lbl.label}` : lbl.label}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="ads-jira-create-inline-add">
                    <label htmlFor={newLabelId} className="ads-sr-only">
                      Add label
                    </label>
                    <input
                      id={newLabelId}
                      type="text"
                      className="ads-input"
                      value={newLabelInput}
                      placeholder="Add label (e.g., checkout-v2)"
                      onChange={(e) => setNewLabelInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleAddLabel();
                      }}
                    />
                    <AdsButton
                      appearance="default"
                      iconBefore="plus"
                      disabled={!normalizeJiraLabel(newLabelInput)}
                      onClick={handleAddLabel}
                    >
                      Add Label
                    </AdsButton>
                  </div>
                </div>
              </div>
            </section>

            {/* Section 4: Pre-creation Readiness & Actions */}
            <section className="ads-jira-create-card ads-jira-create-card--review">
              <div className="ads-jira-create-card__head">
                <div className="ads-jira-create-card__heading">
                  <div>
                    <h4 className="ads-jira-create-card__title">
                      4. Review &amp; Readiness Check
                    </h4>
                    <p className="ads-jira-create-card__desc">
                      Validate fields, key availability, template support, and Jira
                      admin permissions before creating the project.
                    </p>
                  </div>
                </div>
                <AdsLozenge
                  appearance={
                    isValidatedReady
                      ? 'success'
                      : validation
                        ? 'moved'
                        : 'default'
                  }
                >
                  {isValidatedReady
                    ? 'Ready'
                    : validation
                      ? 'Action needed'
                      : 'Not validated'}
                </AdsLozenge>
              </div>

              <div className="ads-jira-create-card__body">
                {/* Compact live summary */}
                <dl className="ads-jira-create-preview-grid">
                  <div>
                    <dt>Project</dt>
                    <dd>
                      <strong>{draft.projectName || '—'}</strong>{' '}
                      {draft.projectKey && (
                        <code className="ads-jira-create-key-badge">
                          {draft.projectKey}
                        </code>
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>Template</dt>
                    <dd>
                      {selectedTemplate?.name ?? draft.projectTemplateKey}{' '}
                      <span className="ads-field-hint">
                        ({draft.projectStyle})
                      </span>
                    </dd>
                  </div>
                  <div>
                    <dt>Project Lead</dt>
                    <dd>
                      {draft.leadDisplayName ?? draft.leadAccountId ?? 'Not set'}
                    </dd>
                  </div>
                  <div>
                    <dt>Components &amp; Labels</dt>
                    <dd>
                      {acceptedComponents.length} component
                      {acceptedComponents.length === 1 ? '' : 's'} ·{' '}
                      {acceptedLabels.length} label
                      {acceptedLabels.length === 1 ? '' : 's'}
                    </dd>
                  </div>
                </dl>

                {validation ? (
                  <div className="ads-stack-sm">
                    <div className="ads-jira-create-checks-grid">
                      <div
                        className={`ads-jira-create-check-tile ads-jira-create-check-tile--${validation.isValid ? 'ok' : 'fail'}`}
                      >
                        <span className="ads-jira-create-check-tile__label">
                          Fields
                        </span>
                        <AdsLozenge
                          appearance={validation.isValid ? 'success' : 'removed'}
                        >
                          {validation.isValid ? 'Valid' : 'Issues'}
                        </AdsLozenge>
                      </div>
                      <div
                        className={`ads-jira-create-check-tile ads-jira-create-check-tile--${
                          validation.keyAvailable === true
                            ? 'ok'
                            : validation.keyAvailable === false
                              ? 'fail'
                              : 'warn'
                        }`}
                      >
                        <span className="ads-jira-create-check-tile__label">
                          Project Key
                        </span>
                        <AdsLozenge
                          appearance={
                            validation.keyAvailable === true
                              ? 'success'
                              : validation.keyAvailable === false
                                ? 'removed'
                                : 'moved'
                          }
                        >
                          {validation.keyAvailable === true
                            ? 'Available'
                            : validation.keyAvailable === false
                              ? 'Unavailable'
                              : 'Unverified'}
                        </AdsLozenge>
                      </div>
                      <div
                        className={`ads-jira-create-check-tile ads-jira-create-check-tile--${validation.templateSupported ? 'ok' : 'fail'}`}
                      >
                        <span className="ads-jira-create-check-tile__label">
                          Template
                        </span>
                        <AdsLozenge
                          appearance={
                            validation.templateSupported ? 'success' : 'removed'
                          }
                        >
                          {validation.templateSupported
                            ? 'Supported'
                            : 'Unsupported'}
                        </AdsLozenge>
                      </div>
                      <div
                        className={`ads-jira-create-check-tile ads-jira-create-check-tile--${validation.hasAdminPermission ? 'ok' : 'fail'}`}
                      >
                        <span className="ads-jira-create-check-tile__label">
                          Admin Permission
                        </span>
                        <AdsLozenge
                          appearance={
                            validation.hasAdminPermission ? 'success' : 'removed'
                          }
                        >
                          {validation.hasAdminPermission ? 'Verified' : 'Missing'}
                        </AdsLozenge>
                      </div>
                    </div>

                    {validation.fieldIssues.length > 0 && (
                      <ul className="ads-bullet-list">
                        {validation.fieldIssues.map((fi, idx) => (
                          <li
                            key={`${idx}-${fi.field}`}
                            className={
                              fi.severity === 'error'
                                ? 'ads-field-error'
                                : 'ads-field-hint'
                            }
                          >
                            <strong>{fi.field}:</strong> {fi.message}
                          </li>
                        ))}
                      </ul>
                    )}
                    {validation.manualOnlyItems.length > 0 && (
                      <p className="ads-field-hint">
                        <strong>Manual / deferred notes:</strong>{' '}
                        {validation.manualOnlyItems.join(' ')}
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="ads-jira-create-empty-hint">
                    {hasUnsavedEdits
                      ? 'You have unsaved edits. Run "Validate Configuration" to verify all prerequisites before creating the project.'
                      : 'Run "Validate Configuration" to verify all prerequisites before enabling project creation.'}
                  </p>
                )}

                <div className="ads-jira-create-footer">
                  <div className="ads-jira-create-footer__group">
                    <AdsButton
                      appearance="default"
                      isLoading={isSavingDraft}
                      disabled={!hasUnsavedEdits || isSavingDraft}
                      onClick={() => void onSaveDraft(draft)}
                    >
                      Save Draft
                    </AdsButton>
                  </div>
                  <div className="ads-jira-create-footer__group">
                    <AdsButton
                      appearance={canOpenCreateConfirm ? 'default' : 'primary'}
                      isLoading={isValidating}
                      disabled={isValidating || isCreatingProject}
                      onClick={() => void onValidate(draft)}
                    >
                      {isValidating ? 'Validating...' : 'Validate Configuration'}
                    </AdsButton>
                    <AdsButton
                      appearance="primary"
                      isLoading={isCreatingProject}
                      disabled={!canOpenCreateConfirm}
                      onClick={() => {
                        setReplaceConfirmed(false);
                        setConfirmOpen(true);
                      }}
                    >
                      {isCreatingProject
                        ? 'Creating Project...'
                        : 'Create Jira Project'}
                    </AdsButton>
                  </div>
                </div>
              </div>
            </section>
          </div>
        )}
      </div>

      {/* Final Confirmation Modal */}
      <AdsConfirmDialog
        isOpen={confirmOpen}
        size="large"
        title="Confirm Jira Project Creation"
        description="Review the exact configuration below. Clicking confirm will create a new Jira Cloud project and connect it to this PRD workspace."
        confirmLabel="Confirm & Create Jira Project"
        cancelLabel="Review Again"
        isBusy={isCreatingProject}
        confirmDisabled={Boolean(existingAssociation && !replaceConfirmed)}
        onConfirm={() => {
          if (existingAssociation && !replaceConfirmed) return;
          void handleConfirmCreate();
        }}
        onCancel={() => setConfirmOpen(false)}
      >
        <div className="ads-stack-sm">
          <dl className="ads-jira-create-summary-dl">
            <dt>Project Name</dt>
            <dd>{draft.projectName}</dd>
            <dt>Project Key</dt>
            <dd>
              <code>{draft.projectKey}</code>
            </dd>
            <dt>Description</dt>
            <dd>{draft.description}</dd>
            <dt>Type &amp; Template</dt>
            <dd>
              {draft.projectTypeKey} · {selectedTemplate?.name ?? draft.projectTemplateKey}{' '}
              ({draft.projectStyle})
            </dd>
            <dt>Project Lead</dt>
            <dd>{draft.leadDisplayName ?? draft.leadAccountId ?? '—'}</dd>
            <dt>Category</dt>
            <dd>{draft.categoryName ?? 'None'}</dd>
            <dt>Components</dt>
            <dd>
              {acceptedComponents.length === 0
                ? 'None'
                : selectedTemplate?.supportsClassicComponents
                  ? `Auto-create (${acceptedComponents.length}): ${acceptedComponents.map((c) => c.name).join(', ')}`
                  : `Manual only (team-managed): ${acceptedComponents.map((c) => c.name).join(', ')}`}
            </dd>
            <dt>Default Labels</dt>
            <dd>
              {acceptedLabels.length > 0
                ? acceptedLabels.map((l) => l.label).join(', ')
                : 'None'}
            </dd>
          </dl>
          {existingAssociation && (
            <label className="ads-jira-create-checkbox">
              <input
                type="checkbox"
                checked={replaceConfirmed}
                onChange={(e) => setReplaceConfirmed(e.target.checked)}
              />
              <span>
                I understand this replaces the PRD connection from{' '}
                <strong>{existingAssociation.projectKey}</strong> to{' '}
                <strong>{draft.projectKey}</strong> (existing Jira issues will
                not be deleted).
              </span>
            </label>
          )}
        </div>
      </AdsConfirmDialog>

      {/* Reset confirmation */}
      <AdsConfirmDialog
        isOpen={confirmResetOpen}
        title="Reset to PRD Defaults?"
        description="This will replace your current edits with the default configuration derived from the current Confluence PRD."
        confirmLabel="Reset Configuration"
        confirmAppearance="warning"
        cancelLabel="Keep Edits"
        onConfirm={handleResetToDefaults}
        onCancel={() => setConfirmResetOpen(false)}
      />
    </div>
  );
};
