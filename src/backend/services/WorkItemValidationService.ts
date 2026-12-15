import type {
  DeliveryPlanDocument,
  DeliveryWorkItem,
  JiraIssueTypeMappingConfig,
} from '../types/index';

export interface WorkItemValidationResult {
  workItems: DeliveryWorkItem[];
  hasBlockingErrors: boolean;
  invalidCount: number;
}

function hasParentCycle(
  startId: string,
  byId: Map<string, DeliveryWorkItem>,
): boolean {
  const visited = new Set<string>([startId]);
  let current = byId.get(startId)?.parentWorkItemId ?? null;
  while (current) {
    if (visited.has(current)) {
      return true;
    }
    visited.add(current);
    current = byId.get(current)?.parentWorkItemId ?? null;
  }
  return false;
}

function hasDependencyCycle(
  startId: string,
  byId: Map<string, DeliveryWorkItem>,
): boolean {
  const visiting = new Set<string>();
  const visited = new Set<string>();

  const dfs = (id: string): boolean => {
    if (visiting.has(id)) return true;
    if (visited.has(id)) return false;
    visiting.add(id);
    const node = byId.get(id);
    if (node) {
      for (const depId of node.dependencyWorkItemIds) {
        if (dfs(depId)) return true;
      }
    }
    visiting.delete(id);
    visited.add(id);
    return false;
  };

  return dfs(startId);
}

export function validateDeliveryWorkItems(
  workItems: readonly DeliveryWorkItem[],
  issueTypeMappings: JiraIssueTypeMappingConfig,
): WorkItemValidationResult {
  const cloned = workItems.map((item) => ({
    ...item,
    validationErrors: [] as string[],
  }));
  const byId = new Map(cloned.map((item) => [item.workItemId, item]));
  let invalidCount = 0;

  for (const item of cloned) {
    const errors: string[] = [];

    if (!item.summary.trim()) {
      errors.push('Summary is required.');
    } else if (item.summary.trim().length > 255) {
      errors.push('Summary must be 255 characters or fewer.');
    }

    if (!item.description.trim()) {
      errors.push('Description is required.');
    }

    const mapped = issueTypeMappings[item.workItemKind];
    if (!mapped || !mapped.supported || !mapped.issueTypeId) {
      errors.push(
        `Issue type "${item.workItemKind}" is not supported or mapped in the connected Jira project.${
          mapped?.alternativeKind
            ? ` Change to "${mapped.alternativeKind}" or exclude this item.`
            : ''
        }`,
      );
    }

    if (item.parentWorkItemId) {
      if (item.parentWorkItemId === item.workItemId) {
        errors.push('Work item cannot reference itself as its parent.');
      } else {
        const parent = byId.get(item.parentWorkItemId);
        if (!parent) {
          errors.push(
            `Parent work item "${item.parentWorkItemId}" does not exist in this delivery plan.`,
          );
        } else {
          if (hasParentCycle(item.workItemId, byId)) {
            errors.push('Circular parent hierarchy detected.');
          }
          if (item.workItemKind === 'epic') {
            errors.push('An Epic cannot have a parent work item in this hierarchy.');
          } else if (item.workItemKind === 'subtask') {
            if (parent.workItemKind === 'epic' || parent.workItemKind === 'subtask') {
              errors.push(
                'A Sub-task must have a Story or Task as its parent (not an Epic or another Sub-task).',
              );
            }
          } else if (parent.workItemKind === 'subtask') {
            errors.push('A Story or Task cannot have a Sub-task as its parent.');
          }

          if (
            item.reviewStatus === 'approved' &&
            parent.reviewStatus === 'excluded'
          ) {
            errors.push(
              `Parent "${parent.workItemId} (${parent.summary})" is excluded. Approve the parent or reassign to an active parent.`,
            );
          }
        }
      }
    } else if (item.workItemKind === 'subtask') {
      errors.push(
        'A Sub-task requires a valid Story or Task parent before it can be created in Jira.',
      );
    }

    for (const depId of item.dependencyWorkItemIds) {
      if (depId === item.workItemId) {
        errors.push('Work item cannot depend on itself.');
      } else if (!byId.has(depId)) {
        errors.push(`Dependency "${depId}" does not exist in this delivery plan.`);
      }
    }

    if (hasDependencyCycle(item.workItemId, byId)) {
      errors.push('Circular dependency detected involving this work item.');
    }

    item.validationErrors = Array.from(new Set(errors));
    if (item.validationErrors.length > 0 && item.reviewStatus !== 'excluded') {
      invalidCount += 1;
    }
  }

  return {
    workItems: cloned,
    hasBlockingErrors: invalidCount > 0,
    invalidCount,
  };
}

export function canApproveWorkItem(
  item: DeliveryWorkItem,
  allItems: readonly DeliveryWorkItem[],
  issueTypeMappings: JiraIssueTypeMappingConfig,
): { ok: true } | { ok: false; reasons: string[] } {
  const simulated = allItems.map((w) =>
    w.workItemId === item.workItemId
      ? { ...w, reviewStatus: 'approved' as const }
      : w,
  );
  const res = validateDeliveryWorkItems(simulated, issueTypeMappings);
  const target = res.workItems.find((w) => w.workItemId === item.workItemId);
  if (!target || target.validationErrors.length === 0) {
    return { ok: true };
  }
  return { ok: false, reasons: target.validationErrors };
}

export function getCreationEligibleWorkItems(
  plan: DeliveryPlanDocument,
  issueTypeMappings: JiraIssueTypeMappingConfig,
): {
  eligible: DeliveryWorkItem[];
  blocked: Array<{ item: DeliveryWorkItem; reasons: string[] }>;
} {
  const validated = validateDeliveryWorkItems(plan.workItems, issueTypeMappings);
  const byId = new Map(validated.workItems.map((w) => [w.workItemId, w]));
  const eligible: DeliveryWorkItem[] = [];
  const blocked: Array<{ item: DeliveryWorkItem; reasons: string[] }> = [];

  for (const item of validated.workItems) {
    if (item.reviewStatus !== 'approved') {
      continue;
    }
    if (item.jiraCreationStatus === 'created' && item.jiraIssueKey) {
      continue;
    }

    const reasons = [...item.validationErrors];
    if (item.parentWorkItemId) {
      const parent = byId.get(item.parentWorkItemId);
      if (parent && parent.reviewStatus !== 'approved' && parent.jiraCreationStatus !== 'created') {
        reasons.push(
          `Required parent "${parent.workItemId} (${parent.summary})" must be approved before creating this child work item.`,
        );
      }
    }

    if (reasons.length > 0) {
      blocked.push({ item, reasons: Array.from(new Set(reasons)) });
    } else {
      eligible.push(item);
    }
  }

  return { eligible, blocked };
}
