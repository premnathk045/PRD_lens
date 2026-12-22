import { randomUUID } from 'node:crypto';
import type { JiraSyncRecord } from '../types/index';
import {
  buildJiraChangeImpactUserPrompt,
  CHANGE_IMPACT_JSON_SCHEMA,
  JIRA_CHANGE_IMPACT_SYSTEM_INSTRUCTION,
  rawJiraChangeImpactPayloadSchema,
} from '../ai/prompts/jiraChangeImpactPrompt';
import {
  defaultAIProviderFactory,
  type AIProviderFactory,
  type AIProviderRequestOptions,
} from '../ai/services/AIProviderFactory';
import type { AIProvider } from '../ai/providers/AIProvider';
import { cleanStringArray } from '../ai/services/lensGroundingUtils';
import { deriveExtractionId } from '../ai/services/RequirementsIntelligenceService';
import {
  analysisRepository,
  type AnalysisRepository,
} from '../repositories/analysisRepository';
import {
  deliveryPlanRepository,
  type DeliveryPlanRepository,
} from '../repositories/DeliveryPlanRepository';
import {
  designSpecificationRepository,
  type DesignSpecificationRepository,
} from '../repositories/DesignSpecificationRepository';
import {
  engineeringSpecificationRepository,
  type EngineeringSpecificationRepository,
} from '../repositories/EngineeringSpecificationRepository';
import {
  jiraIssueMappingRepository,
  type JiraIssueMappingRepository,
} from '../repositories/JiraIssueMappingRepository';
import {
  jiraProjectRepository,
  type JiraProjectRepository,
} from '../repositories/JiraProjectRepository';
import {
  jiraSyncRepository,
  type JiraSyncRepository,
} from '../repositories/JiraSyncRepository';
import {
  qaSpecificationRepository,
  type QaSpecificationRepository,
} from '../repositories/QaSpecificationRepository';
import {
  requirementsIntelligenceRepository,
  type RequirementsIntelligenceRepository,
} from '../repositories/RequirementsIntelligenceRepository';
import type {
  AnalyzeJiraChangeImpactResult,
  ConfluencePageContext,
  ConfluencePageData,
  DeliveryPlanDocument,
  GetJiraChangeImpactResult,
  JiraChangeImpactProposal,
  JiraSourceChangeDetail,
  StoredDesignSpecification,
  StoredEngineeringSpecification,
  StoredJiraChangeImpactSnapshot,
  StoredJiraIssueMappingRecord,
  StoredPrdAnalysis,
  StoredQaSpecification,
  StoredRequirementsIntelligence,
} from '../types/index';
import { jiraService, type JiraService } from './jiraService';

export interface ChangeImpactServiceDependencies {
  jira?: JiraService;
  aiProviderFactory?: AIProviderFactory;
  aiProvider?: AIProvider;
  extractionRepository?: AnalysisRepository;
  intelligenceRepository?: RequirementsIntelligenceRepository;
  engineeringSpecRepository?: EngineeringSpecificationRepository;
  designSpecRepository?: DesignSpecificationRepository;
  qaSpecRepository?: QaSpecificationRepository;
  projectRepository?: JiraProjectRepository;
  planRepository?: DeliveryPlanRepository;
  mappingRepository?: JiraIssueMappingRepository;
  syncRepository?: JiraSyncRepository;
}

export function detectSourceChangesAgainstPlan(params: {
  page: ConfluencePageData;
  plan: DeliveryPlanDocument;
  extraction: StoredPrdAnalysis | null;
  intelligence: StoredRequirementsIntelligence | null;
  engineeringSpec: StoredEngineeringSpecification | null;
  designSpec: StoredDesignSpecification | null;
  qaSpec: StoredQaSpecification | null;
}): {
  sourceChanges: JiraSourceChangeDetail[];
  affectedRequirementIds: string[];
} {
  const { page, plan, extraction, intelligence, engineeringSpec, designSpec, qaSpec } =
    params;
  const changes: JiraSourceChangeDetail[] = [];

  if (page.version.number !== plan.pageVersion) {
    changes.push({
      sourceType: 'prd',
      description: `Confluence PRD updated from v${plan.pageVersion} to v${page.version.number}.`,
      previousRef: `v${plan.pageVersion}`,
      currentRef: `v${page.version.number}`,
    });
  }

  const currentExtractionId = extraction ? deriveExtractionId(extraction) : null;
  if (currentExtractionId && currentExtractionId !== plan.extractionId) {
    changes.push({
      sourceType: 'extraction',
      description: `Requirements extraction updated (PRD v${extraction?.pageVersion ?? '?'}).`,
      previousRef: plan.extractionId,
      currentRef: currentExtractionId,
    });
  }

  if (
    intelligence &&
    intelligence.analysisId !== plan.intelligenceAnalysisId
  ) {
    changes.push({
      sourceType: 'intelligence',
      description: 'Requirements Intelligence findings were updated.',
      previousRef: plan.intelligenceAnalysisId,
      currentRef: intelligence.analysisId,
    });
  }

  const checkSpec = (
    lens: 'engineering' | 'design' | 'qa',
    latest:
      | StoredEngineeringSpecification
      | StoredDesignSpecification
      | StoredQaSpecification
      | null,
  ) => {
    const base = plan.sourceSpecs[lens];
    if (!base.included || !latest) return;
    if (latest.specificationId !== base.specificationId) {
      changes.push({
        sourceType: lens,
        description: `${lens.charAt(0).toUpperCase() + lens.slice(1)} Specification changed (${base.specificationId ?? 'prev'} -> ${latest.specificationId}).`,
        previousRef: base.specificationId,
        currentRef: latest.specificationId,
      });
    } else if (
      base.approvedAt &&
      latest.lastUpdatedAt &&
      Date.parse(latest.lastUpdatedAt) > Date.parse(base.approvedAt)
    ) {
      changes.push({
        sourceType: lens,
        description: `${lens.charAt(0).toUpperCase() + lens.slice(1)} Specification (${latest.specificationId}) was modified after delivery plan generation.`,
        previousRef: base.approvedAt,
        currentRef: latest.lastUpdatedAt,
      });
    }
  };

  checkSpec('engineering', engineeringSpec);
  checkSpec('design', designSpec);
  checkSpec('qa', qaSpec);

  // Determine affected requirement IDs:
  // Compare plan's requirementCoverage titles vs current extraction requirements + requirements touched by changed specs
  const currentReqs = extraction?.extraction.requirements ?? [];
  const planReqById = new Map(
    plan.requirementCoverage.map((rc) => [rc.requirementId, rc]),
  );
  const affectedReqIds = new Set<string>();

  for (const req of currentReqs) {
    const prev = planReqById.get(req.id);
    if (!prev || prev.requirementTitle !== req.title) {
      affectedReqIds.add(req.id);
    }
  }
  for (const prev of plan.requirementCoverage) {
    if (!currentReqs.some((r) => r.id === prev.requirementId)) {
      affectedReqIds.add(prev.requirementId);
    }
  }

  // If PRD/extraction/specs changed and specific req diff didn't narrow it down (e.g. description edited without title change),
  // include requirements mapped in the delivery plan as potentially impacted.
  if (changes.length > 0 && affectedReqIds.size === 0) {
    for (const item of plan.workItems) {
      if (item.jiraCreationStatus === 'created') {
        for (const reqId of item.sourceRequirementIds) {
          affectedReqIds.add(reqId);
        }
      }
    }
  }

  return {
    sourceChanges: changes,
    affectedRequirementIds: Array.from(affectedReqIds),
  };
}

export function isJiraIssueActiveOrTerminal(
  status?: string,
  statusCategory?: string,
): { flagged: boolean; warning?: string } {
  const normStatus = (status ?? '').trim().toLowerCase();
  const normCat = (statusCategory ?? '').trim().toLowerCase();
  const isActiveOrDone =
    normCat === 'indeterminate' ||
    normCat === 'done' ||
    normStatus.includes('progress') ||
    normStatus.includes('review') ||
    normStatus.includes('done') ||
    normStatus.includes('closed') ||
    normStatus.includes('cancel') ||
    normStatus.includes('resolved');

  if (!isActiveOrDone) {
    return { flagged: false };
  }

  return {
    flagged: true,
    warning: `Jira issue is currently "${status ?? statusCategory}". Review carefully before modifying active or completed work.`,
  };
}

function extractPlainTextPreview(adfOrString: unknown): string | undefined {
  if (typeof adfOrString === 'string') {
    return adfOrString.slice(0, 500);
  }
  if (!adfOrString || typeof adfOrString !== 'object') {
    return undefined;
  }
  const texts: string[] = [];
  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    const rec = node as Record<string, unknown>;
    if (typeof rec.text === 'string') {
      texts.push(rec.text);
    }
    if (Array.isArray(rec.content)) {
      for (const child of rec.content) {
        walk(child);
      }
    }
  };
  walk(adfOrString);
  const joined = texts.join(' ').replace(/\s+/g, ' ').trim();
  return joined ? joined.slice(0, 500) : undefined;
}

export function createChangeImpactService(
  deps: ChangeImpactServiceDependencies = {},
) {
  const jira = deps.jira ?? jiraService;
  const factory = deps.aiProviderFactory ?? defaultAIProviderFactory;
  const extractionRepo = deps.extractionRepository ?? analysisRepository;
  const intelligenceRepo =
    deps.intelligenceRepository ?? requirementsIntelligenceRepository;
  const engSpecRepo =
    deps.engineeringSpecRepository ?? engineeringSpecificationRepository;
  const designSpecRepo =
    deps.designSpecRepository ?? designSpecificationRepository;
  const qaSpecRepo = deps.qaSpecRepository ?? qaSpecificationRepository;
  const projectRepo = deps.projectRepository ?? jiraProjectRepository;
  const planRepo = deps.planRepository ?? deliveryPlanRepository;
  const mappingRepo = deps.mappingRepository ?? jiraIssueMappingRepository;
  const syncRepo = deps.syncRepository ?? jiraSyncRepository;

  return {
    async getChangeImpact(
      page: ConfluencePageData,
      context: ConfluencePageContext | null,
      preloaded?: {
        plan?: DeliveryPlanDocument | null;
        extraction?: StoredPrdAnalysis | null;
        intelligence?: StoredRequirementsIntelligence | null;
        engSpec?: StoredEngineeringSpecification | null;
        designSpec?: StoredDesignSpecification | null;
        qaSpec?: StoredQaSpecification | null;
        snapshot?: StoredJiraChangeImpactSnapshot | null;
        syncHistory?: JiraSyncRecord[];
      },
    ): Promise<GetJiraChangeImpactResult> {
      try {
        const [
          plan,
          extraction,
          intelligence,
          engSpec,
          designSpec,
          qaSpec,
          snapshot,
          syncHistory,
        ] = await Promise.all([
          preloaded && 'plan' in preloaded
            ? Promise.resolve(preloaded.plan ?? null)
            : planRepo.getLatestByPageId(page.id),
          preloaded && 'extraction' in preloaded
            ? Promise.resolve(preloaded.extraction ?? null)
            : extractionRepo.getByPageId(page.id),
          preloaded && 'intelligence' in preloaded
            ? Promise.resolve(preloaded.intelligence ?? null)
            : intelligenceRepo.getLatestByPageId(page.id),
          preloaded && 'engSpec' in preloaded
            ? Promise.resolve(preloaded.engSpec ?? null)
            : engSpecRepo.getLatestByPageId(page.id, { includeOriginal: false }).catch(() => null),
          preloaded && 'designSpec' in preloaded
            ? Promise.resolve(preloaded.designSpec ?? null)
            : designSpecRepo.getLatestByPageId(page.id, { includeOriginal: false }).catch(() => null),
          preloaded && 'qaSpec' in preloaded
            ? Promise.resolve(preloaded.qaSpec ?? null)
            : qaSpecRepo.getLatestByPageId(page.id, { includeOriginal: false }).catch(() => null),
          preloaded && 'snapshot' in preloaded
            ? Promise.resolve(preloaded.snapshot ?? null)
            : syncRepo.getImpactSnapshot(page.id),
          preloaded && 'syncHistory' in preloaded
            ? Promise.resolve(preloaded.syncHistory ?? [])
            : syncRepo.getSyncHistory(page.id),
        ]);

        const detected = plan
          ? detectSourceChangesAgainstPlan({
              page,
              plan,
              extraction,
              intelligence,
              engineeringSpec: engSpec,
              designSpec,
              qaSpec,
            })
          : { sourceChanges: [], affectedRequirementIds: [] };

        return {
          ok: true,
          snapshot,
          syncHistory,
          hasSourceChanges: detected.sourceChanges.length > 0,
          detectedChanges: detected.sourceChanges,
          context,
        };
      } catch (error) {
        return {
          ok: false,
          context,
          error: {
            code: 'STORAGE_ERROR',
            retryable: true,
            message:
              error instanceof Error
                ? error.message
                : 'Unable to load Jira change impact state.',
          },
        };
      }
    },

    async analyzeChangeImpact(
      page: ConfluencePageData,
      context: ConfluencePageContext | null,
      aiOptions?: AIProviderRequestOptions,
    ): Promise<AnalyzeJiraChangeImpactResult> {
      const [
        association,
        plan,
        mappings,
        extraction,
        intelligence,
        engSpec,
        designSpec,
        qaSpec,
        syncHistory,
      ] = await Promise.all([
        projectRepo.getByPageId(page.id),
        planRepo.getLatestByPageId(page.id),
        mappingRepo.listByPageId(page.id),
        extractionRepo.getByPageId(page.id),
        intelligenceRepo.getLatestByPageId(page.id),
        engSpecRepo.getLatestByPageId(page.id, { includeOriginal: false }).catch(() => null),
        designSpecRepo.getLatestByPageId(page.id, { includeOriginal: false }).catch(() => null),
        qaSpecRepo.getLatestByPageId(page.id, { includeOriginal: false }).catch(() => null),
        syncRepo.getSyncHistory(page.id),
      ]);

      if (!plan) {
        return {
          ok: false,
          context,
          error: {
            code: 'NOT_FOUND',
            retryable: false,
            message:
              'No delivery plan exists for this PRD yet. Generate a delivery plan and create Jira issues first.',
          },
        };
      }

      const detected = detectSourceChangesAgainstPlan({
        page,
        plan,
        extraction,
        intelligence,
        engineeringSpec: engSpec,
        designSpec,
        qaSpec,
      });

      const createdMappings = mappings.filter(
        (m) => m.mappingStatus === 'created' && Boolean(m.jiraIssueKey),
      );

      if (detected.sourceChanges.length === 0 || createdMappings.length === 0) {
        const emptySnapshot: StoredJiraChangeImpactSnapshot = {
          schemaVersion: '1.0',
          snapshotId: `IMP-${page.id}-${randomUUID().slice(0, 8)}`,
          pageId: page.id,
          pageTitle: page.title,
          deliveryPlanId: plan.deliveryPlanId,
          baselinePageVersion: plan.pageVersion,
          currentPageVersion: page.version.number,
          hasSourceChanges: detected.sourceChanges.length > 0,
          sourceChanges: detected.sourceChanges,
          affectedRequirementIds: detected.affectedRequirementIds,
          proposals: [],
          analyzedAt: new Date().toISOString(),
        };
        await syncRepo.saveImpactSnapshot(emptySnapshot);
        return { ok: true, snapshot: emptySnapshot, syncHistory, context };
      }

      const affectedSet = new Set(detected.affectedRequirementIds);
      const candidateMappings = createdMappings.filter((m) =>
        m.sourceRequirementIds.some((reqId) => affectedSet.has(reqId)),
      );
      const targets =
        candidateMappings.length > 0 ? candidateMappings : createdMappings;

      // Retrieve live state for each candidate Jira issue so comparison & concurrency checks are accurate
      const liveDetails = new Map<
        string,
        {
          summary: string;
          status?: string;
          statusCategory?: string;
          updatedAt?: string;
          descriptionPreview?: string;
          webUrl?: string;
        }
      >();
      const updatedMappingBatch: StoredJiraIssueMappingRecord[] = [];
      const retrievedAt = new Date().toISOString();

      await Promise.all(
        targets.map(async (m) => {
          const res = await jira.getIssue(m.jiraIssueKey, association?.siteUrl);
          if (res.ok) {
            liveDetails.set(m.jiraIssueKey, {
              summary: res.issue.summary,
              status: res.issue.status,
              statusCategory: res.issue.statusCategory,
              updatedAt: res.issue.updatedAt,
              descriptionPreview: extractPlainTextPreview(res.issue.description),
              webUrl: res.issue.webUrl ?? m.jiraIssueUrl,
            });
            updatedMappingBatch.push({
              ...m,
              summary: res.issue.summary || m.summary,
              lastRetrievedAt: retrievedAt,
              ...(res.issue.status ? { jiraStatus: res.issue.status } : {}),
              ...(res.issue.statusCategory
                ? { jiraStatusCategory: res.issue.statusCategory }
                : {}),
              ...(res.issue.updatedAt
                ? { jiraUpdatedAt: res.issue.updatedAt }
                : {}),
            });
          } else {
            liveDetails.set(m.jiraIssueKey, {
              summary: m.summary,
              status: m.jiraStatus,
              statusCategory: m.jiraStatusCategory,
              updatedAt: m.jiraUpdatedAt,
              webUrl: m.jiraIssueUrl,
            });
          }
        }),
      );

      if (updatedMappingBatch.length > 0) {
        await mappingRepo.upsertMany(page.id, updatedMappingBatch);
      }

      let provider: AIProvider;
      try {
        provider =
          deps.aiProvider ??
          factory.createProvider({
            ...aiOptions,
            feature: 'jira_change_impact',
          });
      } catch (error) {
        return {
          ok: false,
          context,
          error: {
            code: 'INVALID_RESPONSE',
            retryable: false,
            message:
              error instanceof Error
                ? error.message
                : 'Invalid AI provider configuration.',
          },
        };
      }
      const prompt = buildJiraChangeImpactUserPrompt({
        pageTitle: page.title,
        baselinePageVersion: plan.pageVersion,
        currentPageVersion: page.version.number,
        sourceChanges: detected.sourceChanges.map((c) => ({
          sourceType: c.sourceType,
          description: c.description,
        })),
        currentRequirements: (extraction?.extraction.requirements ?? []).map(
          (r) => ({
            id: r.id,
            title: r.title,
            description: r.description,
            priority: r.priority,
          }),
        ),
        candidateIssues: targets.map((m) => {
          const live = liveDetails.get(m.jiraIssueKey);
          return {
            jiraIssueKey: m.jiraIssueKey,
            currentSummary: live?.summary ?? m.summary,
            ...(live?.status ? { currentStatus: live.status } : {}),
            ...(live?.descriptionPreview
              ? { currentDescriptionPreview: live.descriptionPreview }
              : {}),
            linkedRequirementIds: m.sourceRequirementIds,
            team: m.responsibleTeam,
          };
        }),
      });

      let aiResp;
      try {
        aiResp = await provider.generateStructuredOutput({
          systemInstruction: JIRA_CHANGE_IMPACT_SYSTEM_INSTRUCTION,
          userPrompt: prompt,
          responseJsonSchema: CHANGE_IMPACT_JSON_SCHEMA,
        });
      } catch (error) {
        return {
          ok: false,
          context,
          error: {
            code: 'JIRA_API_ERROR',
            retryable: true,
            message:
              error instanceof Error
                ? error.message
                : 'AI impact analysis failed.',
          },
        };
      }

      const parsed = rawJiraChangeImpactPayloadSchema.safeParse(
        aiResp.parsedJson,
      );
      if (!parsed.success) {
        return {
          ok: false,
          context,
          error: {
            code: 'INVALID_RESPONSE',
            retryable: true,
            message: 'AI change impact response failed schema validation.',
          },
        };
      }

      const mappingByKey = new Map(targets.map((m) => [m.jiraIssueKey, m]));
      const whatChangedText = detected.sourceChanges
        .map((c) => c.description)
        .join(' ');

      const proposals: JiraChangeImpactProposal[] = [];
      for (const imp of parsed.data.impacts) {
        const mapping = mappingByKey.get(imp.jiraIssueKey);
        if (!mapping) continue;
        const live = liveDetails.get(imp.jiraIssueKey);
        const activeCheck = isJiraIssueActiveOrTerminal(
          live?.status,
          live?.statusCategory,
        );

        proposals.push({
          proposalId: `PROP-${mapping.workItemId}-${randomUUID().slice(0, 6)}`,
          jiraIssueId: mapping.jiraIssueId,
          jiraIssueKey: mapping.jiraIssueKey,
          jiraIssueUrl: live?.webUrl ?? mapping.jiraIssueUrl,
          workItemId: mapping.workItemId,
          currentJiraSummary: live?.summary ?? mapping.summary,
          ...(live?.status ? { currentJiraStatus: live.status } : {}),
          ...(live?.statusCategory
            ? { currentJiraStatusCategory: live.statusCategory }
            : {}),
          ...(live?.descriptionPreview
            ? { currentJiraDescriptionPreview: live.descriptionPreview }
            : {}),
          ...(live?.updatedAt
            ? { currentJiraUpdatedAt: live.updatedAt }
            : {}),
          isActiveOrTerminalState: activeCheck.flagged,
          ...(activeCheck.warning
            ? { activeStateWarning: activeCheck.warning }
            : {}),
          linkedRequirementIds: mapping.sourceRequirementIds,
          whatChanged: whatChangedText,
          whyAffected: imp.whyAffected,
          proposedSummary: imp.proposedSummary,
          proposedDescription: imp.proposedDescription,
          proposedAcceptanceCriteria: cleanStringArray(
            imp.proposedAcceptanceCriteria,
          ),
          aiRationale: imp.aiRationale,
          confidence: imp.confidence,
          reviewStatus: 'pending_review',
          lastRetrievedAt: retrievedAt,
        });
      }

      const snapshot: StoredJiraChangeImpactSnapshot = {
        schemaVersion: '1.0',
        snapshotId: `IMP-${page.id}-${randomUUID().slice(0, 8)}`,
        pageId: page.id,
        pageTitle: page.title,
        deliveryPlanId: plan.deliveryPlanId,
        baselinePageVersion: plan.pageVersion,
        currentPageVersion: page.version.number,
        hasSourceChanges: true,
        sourceChanges: detected.sourceChanges,
        affectedRequirementIds: detected.affectedRequirementIds,
        proposals,
        analyzedAt: new Date().toISOString(),
        provider: aiResp.metadata.provider,
        model: aiResp.metadata.model,
        isMock: aiResp.metadata.isMock,
      };

      await syncRepo.saveImpactSnapshot(snapshot);
      return { ok: true, snapshot, syncHistory, context };
    },
  };
}

export const changeImpactService = createChangeImpactService();
