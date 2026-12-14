import type { AdsIconName, AdsLozengeAppearance } from '../components/ads';
import type {
  ClarificationApprovalStatus,
  ConfluencePublicationStatus,
  EngineeringCoverageStatus,
  EngineeringEvidenceClassification,
  EngineeringReviewStatus,
  FindingSeverity,
  FindingStatus,
  PrdWorkflowStatusSummary,
} from '../types';

export interface StatusPresentation {
  label: string;
  appearance: AdsLozengeAppearance;
  icon?: AdsIconName;
  isBold?: boolean;
}

export function formatTimestamp(isoString?: string): string | null {
  if (!isoString) {
    return null;
  }
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return date.toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function formatShortDate(isoString?: string): string | null {
  if (!isoString) {
    return null;
  }
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

/**
 * Formats a Confluence space for display while avoiding noisy personal-space
 * account hash keys (e.g. `~7120204cf3f17d2b...`).
 */
export function formatSpaceName(space: {
  id: string;
  key?: string;
  name?: string;
}): string {
  const isPersonalKey = Boolean(space.key && space.key.startsWith('~'));
  if (space.name && space.key && !isPersonalKey) {
    return `${space.name} (${space.key})`;
  }
  if (space.name) {
    return isPersonalKey ? `${space.name} · Personal` : space.name;
  }
  if (space.key && !isPersonalKey) {
    return `Space ${space.key}`;
  }
  if (isPersonalKey) {
    return 'Personal space';
  }
  return `Space ${space.id}`;
}

export function formatTokenUsage(usage?: {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
}): string | null {
  if (!usage) {
    return null;
  }
  const parts = [
    typeof usage.inputTokens === 'number'
      ? `${usage.inputTokens.toLocaleString()} in`
      : null,
    typeof usage.outputTokens === 'number'
      ? `${usage.outputTokens.toLocaleString()} out`
      : null,
    typeof usage.totalTokens === 'number'
      ? `${usage.totalTokens.toLocaleString()} total`
      : null,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : null;
}

export function getExtractionStatusPresentation(
  status: PrdWorkflowStatusSummary['extraction']['status'],
): StatusPresentation {
  switch (status) {
    case 'completed':
      return { label: 'Completed', appearance: 'success', icon: 'check-circle' };
    case 'stale':
      return { label: 'Stale', appearance: 'moved', icon: 'warning' };
    case 'running':
      return { label: 'In progress', appearance: 'inprogress', icon: 'clock' };
    case 'failed':
      return { label: 'Failed', appearance: 'removed', icon: 'error' };
    case 'not_started':
      return { label: 'Not started', appearance: 'default' };
  }
}

export function getIntelligenceStatusPresentation(
  status: PrdWorkflowStatusSummary['intelligence']['status'],
): StatusPresentation {
  switch (status) {
    case 'completed':
      return { label: 'Completed', appearance: 'success', icon: 'check-circle' };
    case 'stale':
      return { label: 'Stale', appearance: 'moved', icon: 'warning' };
    case 'running':
      return { label: 'In progress', appearance: 'inprogress', icon: 'clock' };
    case 'failed':
      return { label: 'Failed', appearance: 'removed', icon: 'error' };
    case 'not_started':
      return { label: 'Not started', appearance: 'default' };
  }
}

export function getEngSpecWorkflowPresentation(
  status: PrdWorkflowStatusSummary['engineeringSpec']['status'],
): StatusPresentation {
  switch (status) {
    case 'approved':
      return { label: 'Approved', appearance: 'success', icon: 'check-circle' };
    case 'in_review':
      return { label: 'In review', appearance: 'inprogress', icon: 'clock' };
    case 'draft':
      return { label: 'Draft', appearance: 'default' };
    case 'stale':
      return { label: 'Stale', appearance: 'moved', icon: 'warning' };
    case 'running':
      return { label: 'In progress', appearance: 'inprogress', icon: 'clock' };
    case 'failed':
      return { label: 'Failed', appearance: 'removed', icon: 'error' };
    case 'not_started':
      return { label: 'Not started', appearance: 'default' };
  }
}

export function getReviewStatusPresentation(
  status: EngineeringReviewStatus,
): StatusPresentation {
  switch (status) {
    case 'approved':
      return { label: 'Approved', appearance: 'success', icon: 'check-circle' };
    case 'in_review':
      return { label: 'In review', appearance: 'inprogress', icon: 'clock' };
    case 'draft':
      return { label: 'Draft', appearance: 'default' };
  }
}

export function getPublicationStatusPresentation(
  status: ConfluencePublicationStatus,
): StatusPresentation {
  switch (status) {
    case 'published':
      return { label: 'Published', appearance: 'success', icon: 'check-circle' };
    case 'update_available':
      return { label: 'Update available', appearance: 'moved', icon: 'warning' };
    case 'publishing':
      return { label: 'In progress', appearance: 'inprogress', icon: 'clock' };
    case 'failed':
      return { label: 'Failed', appearance: 'removed', icon: 'error' };
    case 'not_published':
      return { label: 'Not started', appearance: 'default' };
  }
}

export function getFreshnessPresentation(state: {
  isEmpty?: boolean;
  hasAnalysis?: boolean;
  isStale?: boolean;
  hasUpdateAvailable?: boolean;
}): StatusPresentation {
  if (state.isEmpty) {
    return { label: 'Empty source', appearance: 'moved', icon: 'warning' };
  }
  if (state.isStale) {
    return { label: 'Stale', appearance: 'moved', icon: 'warning' };
  }
  if (state.hasUpdateAvailable) {
    return { label: 'Update available', appearance: 'moved', icon: 'warning' };
  }
  if (!state.hasAnalysis) {
    return { label: 'Not analysed', appearance: 'default', icon: 'info' };
  }
  return { label: 'Up to date', appearance: 'success', icon: 'check-circle' };
}

export function getSeverityPresentation(
  severity: FindingSeverity,
): StatusPresentation {
  switch (severity) {
    case 'critical':
      return { label: 'Critical', appearance: 'removed', icon: 'error', isBold: true };
    case 'high':
      return { label: 'High', appearance: 'removed', icon: 'warning' };
    case 'medium':
      return { label: 'Medium', appearance: 'moved' };
    case 'low':
      return { label: 'Low', appearance: 'default' };
  }
}

export function getFindingStatusPresentation(
  status: FindingStatus,
): StatusPresentation {
  switch (status) {
    case 'open':
      return { label: 'Open', appearance: 'inprogress' };
    case 'accepted':
      return { label: 'Accepted', appearance: 'moved' };
    case 'dismissed':
      return { label: 'Dismissed', appearance: 'default' };
    case 'resolved':
      return { label: 'Resolved', appearance: 'success', icon: 'check-circle' };
  }
}

export function getClassificationPresentation(
  classification: EngineeringEvidenceClassification,
): StatusPresentation {
  switch (classification) {
    case 'confirmed_requirement':
      return { label: 'Confirmed Requirement', appearance: 'success' };
    case 'derived_requirement':
      return { label: 'Derived Requirement', appearance: 'inprogress' };
    case 'recommended_approach':
      return { label: 'Recommended Approach', appearance: 'new' };
    case 'assumption':
      return { label: 'Assumption', appearance: 'moved' };
    case 'unresolved_question':
      return { label: 'Unresolved Question', appearance: 'removed' };
  }
}

export function getCoverageStatusPresentation(
  status: EngineeringCoverageStatus,
): StatusPresentation {
  switch (status) {
    case 'fully_addressed':
      return { label: 'Fully addressed', appearance: 'success', icon: 'check-circle' };
    case 'partially_addressed':
      return { label: 'Partially addressed', appearance: 'moved', icon: 'warning' };
    case 'requires_clarification':
      return { label: 'Requires clarification', appearance: 'removed', icon: 'error' };
    case 'not_applicable':
      return { label: 'Not applicable', appearance: 'default' };
  }
}

export function getClarificationStatusPresentation(
  status: ClarificationApprovalStatus,
): StatusPresentation {
  switch (status) {
    case 'approved':
      return { label: 'Approved clarification', appearance: 'success', icon: 'check-circle' };
    case 'pending_approval':
      return { label: 'Pending approval', appearance: 'moved', icon: 'clock' };
    case 'rejected':
      return { label: 'Rejected', appearance: 'removed', icon: 'close' };
  }
}
