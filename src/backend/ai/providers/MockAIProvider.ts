import type {
  EngineeringClarification,
  ExtractedRequirement,
  IntelligenceFinding,
} from '../../types/index';
import type { RawDesignSpecPayload } from '../types/DesignSpecification.types';
import type { RawEngineeringSpecPayload } from '../types/EngineeringSpecification.types';
import type { RawExtractionPayload } from '../types/Extraction.types';
import type {
  RawIntelligenceFinding,
  RawIntelligencePayload,
} from '../types/Intelligence.types';
import type { RawQaSpecPayload } from '../types/QaSpecification.types';
import type { RawDeliveryPlanPayload } from '../schemas/deliveryPlanSchema';
import type { RawJiraChangeImpactPayload } from '../prompts/jiraChangeImpactPrompt';
import type { AIProvider, AIRequest, AIResponse } from './AIProvider';

export const MOCK_AI_MODEL_ID = 'mock-deterministic-v1';

function extractDelimitedBlock(
  text: string,
  startMarker: string,
  endMarker: string,
): string | null {
  const startIdx = text.indexOf(startMarker);
  const endIdx = text.indexOf(endMarker);

  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
    return null;
  }

  return text.slice(startIdx + startMarker.length, endIdx).trim();
}

function extractUntrustedPrdBody(userPrompt: string): string {
  return (
    extractDelimitedBlock(
      userPrompt,
      '<<<UNTRUSTED_PRD_CONTENT_START>>>',
      '<<<UNTRUSTED_PRD_CONTENT_END>>>',
    ) ?? userPrompt.trim()
  );
}

function extractTitle(userPrompt: string): string {
  const match = /^PRD Title:\s*(.+)$/m.exec(userPrompt);
  return match ? match[1].trim() : 'Untitled PRD';
}

function buildMockIntelligencePayload(userPrompt: string): RawIntelligencePayload {
  const title = extractTitle(userPrompt);
  const extractedBlock = extractDelimitedBlock(
    userPrompt,
    '<<<UNTRUSTED_EXTRACTED_REQUIREMENTS_START>>>',
    '<<<UNTRUSTED_EXTRACTED_REQUIREMENTS_END>>>',
  );

  let requirements: ExtractedRequirement[] = [];
  let acceptanceCriteria: string[] = [];
  let integrations: string[] = [];
  if (extractedBlock) {
    try {
      const parsed = JSON.parse(extractedBlock) as {
        requirements?: ExtractedRequirement[];
        acceptanceCriteria?: string[];
        integrations?: string[];
      };
      if (Array.isArray(parsed.requirements)) {
        requirements = parsed.requirements;
      }
      if (Array.isArray(parsed.acceptanceCriteria)) {
        acceptanceCriteria = parsed.acceptanceCriteria;
      }
      if (Array.isArray(parsed.integrations)) {
        integrations = parsed.integrations;
      }
    } catch {
      requirements = [];
    }
  }

  const findings: RawIntelligenceFinding[] = [];
  const primaryReq = requirements[0];
  const secondaryReq = requirements[1];

  if (primaryReq) {
    findings.push({
      category: 'ambiguity',
      title: `Clarify exact scope and delivery behavior for ${primaryReq.id} (Mock)`,
      description: `The requirement "${primaryReq.title}" leaves implementation boundaries and edge-case behavior open to interpretation.`,
      whyItMatters:
        'Ambiguous functional expectations cause Engineering, Design, and QA to make conflicting assumptions.',
      possibleInterpretations: [
        'Synchronous inline behavior with immediate user feedback.',
        'Asynchronous background execution with status notification.',
      ],
      severity: 'high',
      confidence: 'medium',
      relatedRequirementIds: [primaryReq.id],
      sourceEvidence: [
        {
          quote: primaryReq.sourceEvidence.quote,
          ...(primaryReq.sourceEvidence.section
            ? { section: primaryReq.sourceEvidence.section }
            : {}),
          requirementId: primaryReq.id,
        },
      ],
      impact:
        'Teams may build incompatible UX flows or miss required edge cases.',
      recommendation:
        'Specify concrete trigger conditions, failure states, and expected user feedback.',
      clarificationQuestion: `What exact user-facing behavior and error handling are expected for "${primaryReq.title}"?`,
    });

    if (acceptanceCriteria.length === 0) {
      findings.push({
        category: 'incomplete_acceptance_criteria',
        title: `Define testable acceptance criteria for ${primaryReq.id} (Mock)`,
        description:
          'No explicit acceptance criteria were extracted to verify happy-path and failure conditions.',
        whyItMatters:
          'QA and Engineering need verifiable pass/fail conditions before implementation starts.',
        severity: 'medium',
        confidence: 'high',
        relatedRequirementIds: [primaryReq.id],
        sourceEvidence: [
          {
            quote: primaryReq.sourceEvidence.quote,
            ...(primaryReq.sourceEvidence.section
              ? { section: primaryReq.sourceEvidence.section }
              : {}),
            requirementId: primaryReq.id,
          },
        ],
        impact:
          'Acceptance testing may miss failure scenarios or boundary conditions.',
        recommendation:
          'Add Given/When/Then criteria covering valid, invalid, and permission-denied flows.',
        clarificationQuestion: `What measurable outcomes confirm that ${primaryReq.id} is complete?`,
      });
    }
  }

  if (secondaryReq) {
    findings.push({
      category: 'unanswered_question',
      title: `Confirm permissions and failure fallback around ${secondaryReq.id} (Mock)`,
      description:
        'The PRD does not clarify which user roles can trigger or view this behavior, nor how failures are surfaced.',
      whyItMatters:
        'Access boundaries and error states directly affect security and user trust.',
      severity: 'medium',
      confidence: 'medium',
      relatedRequirementIds: [secondaryReq.id],
      sourceEvidence: [
        {
          quote: secondaryReq.sourceEvidence.quote,
          ...(secondaryReq.sourceEvidence.section
            ? { section: secondaryReq.sourceEvidence.section }
            : {}),
          requirementId: secondaryReq.id,
        },
      ],
      impact:
        'Developers may assume unrestricted access or inconsistent fallback behavior.',
      recommendation:
        'Document authorized user roles and degraded-state messaging.',
      clarificationQuestion: `Which roles are permitted to perform the capability in ${secondaryReq.id}, and what happens on failure?`,
    });
  }

  if (integrations.length > 0 && primaryReq) {
    findings.push({
      category: 'risk',
      title: 'External integration dependency lacks explicit fallback guidance (Mock)',
      description: `The PRD references external integrations (${integrations.slice(0, 2).join(', ')}) without detailing unavailability handling.`,
      whyItMatters:
        'External outages or timeouts can block primary user workflows if no graceful degradation is defined.',
      severity: 'high',
      confidence: 'low',
      relatedRequirementIds: [primaryReq.id],
      sourceEvidence: [
        {
          quote: primaryReq.sourceEvidence.quote,
          ...(primaryReq.sourceEvidence.section
            ? { section: primaryReq.sourceEvidence.section }
            : {}),
          requirementId: primaryReq.id,
        },
      ],
      impact:
        'Users could encounter unhandled errors or data loss if the integration is unreachable.',
      recommendation:
        'Define retry, timeout, and user-facing fallback behavior when the integration is unavailable.',
      clarificationQuestion:
        'What fallback experience should users see when external integrations fail or time out?',
    });
  }

  return {
    overview: `[MOCK AI] Deterministic intelligence review for "${title}" across ${requirements.length} extracted requirements.`,
    findings,
  };
}

function buildMockEngineeringSpecPayload(
  userPrompt: string,
): RawEngineeringSpecPayload {
  const title = extractTitle(userPrompt);
  const contextBlock = extractDelimitedBlock(
    userPrompt,
    '<<<UNTRUSTED_ENGINEERING_CONTEXT_START>>>',
    '<<<UNTRUSTED_ENGINEERING_CONTEXT_END>>>',
  );

  let requirements: ExtractedRequirement[] = [];
  let findings: Array<
    IntelligenceFinding & { humanDecisionStatus?: string }
  > = [];
  let clarifications: EngineeringClarification[] = [];
  let integrations: string[] = [];
  let constraints: string[] = [];
  let acceptanceCriteria: string[] = [];

  if (contextBlock) {
    try {
      const parsed = JSON.parse(contextBlock) as {
        requirements?: ExtractedRequirement[];
        intelligenceFindings?: Array<
          IntelligenceFinding & { humanDecisionStatus?: string }
        >;
        engineeringClarifications?: EngineeringClarification[];
        prdSummary?: {
          integrations?: string[];
          constraints?: string[];
          acceptanceCriteria?: string[];
        };
      };
      if (Array.isArray(parsed.requirements)) {
        requirements = parsed.requirements;
      }
      if (Array.isArray(parsed.intelligenceFindings)) {
        findings = parsed.intelligenceFindings;
      }
      if (Array.isArray(parsed.engineeringClarifications)) {
        clarifications = parsed.engineeringClarifications;
      }
      if (Array.isArray(parsed.prdSummary?.integrations)) {
        integrations = parsed.prdSummary.integrations;
      }
      if (Array.isArray(parsed.prdSummary?.constraints)) {
        constraints = parsed.prdSummary.constraints;
      }
      if (Array.isArray(parsed.prdSummary?.acceptanceCriteria)) {
        acceptanceCriteria = parsed.prdSummary.acceptanceCriteria;
      }
    } catch {
      requirements = [];
    }
  }

  const firstReq = requirements[0];
  const functionalReqs = requirements.filter((r) => r.type === 'functional');
  const nonFunctionalReqs = requirements.filter(
    (r) => r.type === 'non_functional',
  );
  const businessRuleReqs = requirements.filter(
    (r) => r.type === 'business_rule',
  );
  const constraintReqs = requirements.filter(
    (r) => r.type === 'technical_constraint',
  );
  const dataReqs = requirements.filter((r) => r.type === 'data_requirement');
  const integrationReqs = requirements.filter((r) => r.type === 'integration');

  const unresolvedFindings = findings.filter(
    (f) =>
      f.humanDecisionStatus === 'open' ||
      f.humanDecisionStatus === 'accepted' ||
      f.status === 'open' ||
      f.status === 'accepted',
  );

  const approvedClarifications = clarifications.filter(
    (c) => c.approvalStatus === 'approved',
  );

  const items: RawEngineeringSpecPayload['items'] = [];

  if (firstReq) {
    items.push({
      section: 'engineeringObjectives',
      title: `Deliver verified core capabilities for ${title}`,
      description: `Implement the product requirements captured in Phase 3 (${requirements.map((r) => r.id).join(', ')}) while surfacing technical unknowns.`,
      evidenceClassification: 'derived_requirement',
      relatedRequirementIds: requirements.map((r) => r.id),
      relatedFindingIds: [],
      sourceEvidence: [
        {
          quote: firstReq.sourceEvidence.quote,
          requirementId: firstReq.id,
        },
      ],
      rationale: 'Derived engineering goal summarizing Phase 3 scope.',
    });
  }

  for (const req of functionalReqs.length > 0
    ? functionalReqs
    : firstReq
      ? [firstReq]
      : []) {
    items.push({
      section: 'functionalRequirements',
      title: req.title,
      description: req.description,
      originalRequirementId: req.id,
      expectedBehaviour: `Implement ${req.title.toLowerCase()} preserving source behaviour: ${req.description}`,
      evidenceClassification:
        req.evidenceClassification === 'explicit'
          ? 'confirmed_requirement'
          : 'derived_requirement',
      relatedRequirementIds: [req.id],
      relatedFindingIds: findings
        .filter((f) => f.relatedRequirementIds.includes(req.id))
        .map((f) => f.id),
      sourceEvidence: [
        {
          quote: req.sourceEvidence.quote,
          ...(req.sourceEvidence.section
            ? { section: req.sourceEvidence.section }
            : {}),
          requirementId: req.id,
        },
      ],
      implementationNotes:
        'Keep implementation modular and verify unresolved questions before committing to external contracts.',
    });
  }

  for (const clr of approvedClarifications) {
    items.push({
      section: 'functionalRequirements',
      title: `Approved Clarification: ${clr.title}`,
      description: clr.answer,
      expectedBehaviour: clr.answer,
      evidenceClassification: 'confirmed_requirement',
      relatedRequirementIds: clr.relatedRequirementIds,
      relatedFindingIds: clr.relatedFindingIds,
      clarificationIds: [clr.id],
      sourceEvidence: [],
      rationale: `Explicitly approved engineering clarification (${clr.id}).`,
    });
  }

  for (const req of nonFunctionalReqs) {
    items.push({
      section: 'nonFunctionalRequirements',
      title: req.title,
      description: req.description,
      subCategory: 'reliability',
      evidenceClassification:
        req.evidenceClassification === 'explicit'
          ? 'confirmed_requirement'
          : 'derived_requirement',
      relatedRequirementIds: [req.id],
      relatedFindingIds: findings
        .filter((f) => f.relatedRequirementIds.includes(req.id))
        .map((f) => f.id),
      sourceEvidence: [
        {
          quote: req.sourceEvidence.quote,
          ...(req.sourceEvidence.section
            ? { section: req.sourceEvidence.section }
            : {}),
          requirementId: req.id,
        },
      ],
      missingTargetNote:
        'Confirm quantitative SLA thresholds if not specified in the PRD.',
    });
  }

  for (const req of businessRuleReqs) {
    items.push({
      section: 'businessLogic',
      title: req.title,
      description: req.description,
      expectedOutcome: req.description,
      evidenceClassification: 'confirmed_requirement',
      relatedRequirementIds: [req.id],
      relatedFindingIds: findings
        .filter((f) => f.relatedRequirementIds.includes(req.id))
        .map((f) => f.id),
      sourceEvidence: [
        {
          quote: req.sourceEvidence.quote,
          ...(req.sourceEvidence.section
            ? { section: req.sourceEvidence.section }
            : {}),
          requirementId: req.id,
        },
      ],
    });
  }

  for (const req of dataReqs) {
    items.push({
      section: 'dataRequirements',
      title: req.title,
      description: req.description,
      entityName: req.title,
      importantAttributes: ['Derived from source requirement description'],
      relationships: [],
      dataOwnership: 'Feature domain store (details require confirmation)',
      validationRequirements: [req.description],
      lifecycleConsiderations: 'Standard create/read lifecycle unless specified.',
      retentionAndDeletion:
        'Confirm retention and deletion policy with product/compliance.',
      sensitiveDataConsiderations:
        'Review PII/audit sensitivity before persistence.',
      modellingStatus: 'source_supported',
      evidenceClassification: 'confirmed_requirement',
      relatedRequirementIds: [req.id],
      relatedFindingIds: findings
        .filter((f) => f.relatedRequirementIds.includes(req.id))
        .map((f) => f.id),
      sourceEvidence: [
        {
          quote: req.sourceEvidence.quote,
          ...(req.sourceEvidence.section
            ? { section: req.sourceEvidence.section }
            : {}),
          requirementId: req.id,
        },
      ],
    });
  }

  for (const req of integrationReqs) {
    const sysName = integrations[0] ?? req.title;
    const reqFindingIds = findings
      .filter((f) => f.relatedRequirementIds.includes(req.id))
      .map((f) => f.id);
    const evList = [
      {
        quote: req.sourceEvidence.quote,
        ...(req.sourceEvidence.section
          ? { section: req.sourceEvidence.section }
          : {}),
        requirementId: req.id,
      },
    ];
    items.push({
      section: 'integrationRequirements',
      title: req.title,
      description: req.description,
      systemName: sysName,
      purpose: req.description,
      informationExchanged: 'As specified in source requirement',
      communicationDirection: 'unspecified',
      knownConstraints: constraints.slice(0, 2),
      unresolvedQuestions: [
        'Confirm retry policy, timeout, and unavailability fallback behaviour.',
      ],
      evidenceClassification: 'confirmed_requirement',
      relatedRequirementIds: [req.id],
      relatedFindingIds: reqFindingIds,
      sourceEvidence: evList,
    });
    items.push({
      section: 'dependencies',
      title: `External integration dependency: ${sysName}`,
      description: req.description,
      dependencyType: 'explicit',
      dependencyTarget: sysName,
      evidenceClassification: 'confirmed_requirement',
      relatedRequirementIds: [req.id],
      relatedFindingIds: reqFindingIds,
      sourceEvidence: evList,
    });
  }

  for (const req of constraintReqs) {
    items.push({
      section: 'technicalConstraints',
      title: req.title,
      description: req.description,
      subCategory: 'platform',
      evidenceClassification: 'confirmed_requirement',
      relatedRequirementIds: [req.id],
      relatedFindingIds: [],
      sourceEvidence: [
        {
          quote: req.sourceEvidence.quote,
          ...(req.sourceEvidence.section
            ? { section: req.sourceEvidence.section }
            : {}),
          requirementId: req.id,
        },
      ],
    });
  }

  const mappedReqIds = new Set(items.flatMap((i) => i.relatedRequirementIds));
  const remainingReqIds = requirements
    .filter((r) => !mappedReqIds.has(r.id))
    .map((r) => r.id);

  if (firstReq) {
    items.push({
      section: 'systemComponents',
      title: 'Feature Orchestration Service (Proposed)',
      responsibility: `Coordinate core workflow behavior for "${title}"`,
      description:
        'Proposed logical backend coordinator derived from functional requirements; architecture remains subject to team approval.',
      componentStatus: 'proposed',
      evidenceClassification: 'recommended_approach',
      relatedRequirementIds: [firstReq.id, ...remainingReqIds],
      relatedFindingIds: [],
      sourceEvidence: [
        {
          quote: firstReq.sourceEvidence.quote,
          ...(firstReq.sourceEvidence.section
            ? { section: firstReq.sourceEvidence.section }
            : {}),
          requirementId: firstReq.id,
        },
      ],
      rationale:
        'Separating orchestration from transport/UI eases incremental validation.',
    });

    items.push({
      section: 'architectureConsiderations',
      title: 'Modular request/workflow boundary (Proposed)',
      description:
        'Keep product business rules decoupled from transport handlers so edge-case clarifications do not force broad refactoring.',
      subCategory: 'application_structure',
      recommendedApproach:
        'Encapsulate domain workflow inside a dedicated backend service module.',
      evidenceClassification: 'recommended_approach',
      relatedRequirementIds: [firstReq.id],
      relatedFindingIds: [],
      sourceEvidence: [],
    });

    items.push({
      section: 'apiRequirements',
      title: 'Primary feature operation (Design Required)',
      description:
        'Logical API operation supporting the primary user workflow; concrete endpoint paths and schemas require API design review.',
      operation: `Execute ${title} primary action`,
      purpose: firstReq.description,
      resourceOrEntity: title,
      inputConsiderations: 'Validate caller input and permissions.',
      outputConsiderations: 'Return structured success or actionable error.',
      authRequirements:
        'Enforce user authentication and authorization (confirm exact role matrix).',
      errorScenarios: ['Invalid input', 'Unauthorized caller'],
      contractStatus: 'requires_api_design',
      evidenceClassification: 'recommended_approach',
      relatedRequirementIds: [firstReq.id],
      relatedFindingIds: [],
      sourceEvidence: [
        {
          quote: firstReq.sourceEvidence.quote,
          requirementId: firstReq.id,
        },
      ],
    });

    items.push({
      section: 'securityRequirements',
      title: 'Confirm authorization boundaries for feature actions',
      description:
        'Verify which authenticated roles can invoke or modify feature data before implementation.',
      subCategory: 'authorisation',
      unresolvedDecision:
        'Role-based access matrix is not fully detailed in the PRD.',
      evidenceClassification: 'unresolved_question',
      relatedRequirementIds: [firstReq.id],
      relatedFindingIds: [],
      sourceEvidence: [],
    });

    items.push({
      section: 'performanceRequirements',
      title: 'Confirm quantitative latency and throughput targets',
      description:
        'PRD does not state numeric latency or concurrency thresholds; clarify expectations before load testing.',
      subCategory: 'response_time',
      missingTargetNote:
        'No explicit numeric response-time target present in source PRD.',
      evidenceClassification: 'unresolved_question',
      relatedRequirementIds: [firstReq.id],
      relatedFindingIds: [],
      sourceEvidence: [],
    });

    items.push({
      section: 'errorHandling',
      title: 'Surface actionable validation and processing failures',
      description:
        'Handle invalid input and downstream operational errors without silent data loss.',
      subCategory: 'failed_operation',
      expectedBehaviour:
        'Return structured failure state rather than silently dropping user actions.',
      recoveryStrategy:
        'Consider bounded retry for transient downstream failures once SLA is confirmed.',
      evidenceClassification: 'recommended_approach',
      relatedRequirementIds: [firstReq.id],
      relatedFindingIds: [],
      sourceEvidence: [],
    });

    items.push({
      section: 'engineeringAssumptions',
      title: 'Existing application authentication context is reused',
      description:
        'Assumes the feature executes within the existing authenticated user session unless specified otherwise.',
      evidenceClassification: 'assumption',
      relatedRequirementIds: [firstReq.id],
      relatedFindingIds: [],
      sourceEvidence: [],
    });
  }

  for (const f of unresolvedFindings) {
    items.push({
      section: 'openQuestions',
      title: f.title,
      description: f.description,
      question: f.clarificationQuestion,
      whyItMatters: f.whyItMatters,
      severityOrPriority: f.severity,
      blocksImplementation: f.severity === 'critical' || f.severity === 'high',
      evidenceClassification: 'unresolved_question',
      relatedRequirementIds: f.relatedRequirementIds,
      relatedFindingIds: [f.id],
      sourceEvidence: f.sourceEvidence,
    });

    if (
      f.category === 'risk' ||
      f.severity === 'critical' ||
      f.severity === 'high'
    ) {
      items.push({
        section: 'engineeringRisks',
        title: f.title,
        description: f.description,
        technicalConsequence: f.impact,
        severityOrPriority: f.severity,
        suggestedMitigation: f.recommendation,
        evidenceClassification: 'unresolved_question',
        relatedRequirementIds: f.relatedRequirementIds,
        relatedFindingIds: [f.id],
        sourceEvidence: f.sourceEvidence,
      });
    }
  }

  for (const ac of acceptanceCriteria) {
    items.push({
      section: 'engineeringAcceptanceCriteria',
      title: ac,
      description: ac,
      approvalStatus: 'grounded_in_source',
      evidenceClassification: 'confirmed_requirement',
      relatedRequirementIds: firstReq ? [firstReq.id] : [],
      relatedFindingIds: [],
      sourceEvidence: [{ quote: ac }],
    });
  }

  if (acceptanceCriteria.length === 0 && firstReq) {
    items.push({
      section: 'engineeringAcceptanceCriteria',
      title: `Candidate acceptance criterion for ${firstReq.id} (Requires Approval)`,
      description: `Verify ${firstReq.title} handles valid execution and rejects unauthorized or invalid requests.`,
      approvalStatus: 'candidate_requires_approval',
      gapIdentified:
        'Source PRD lacks explicit testable acceptance criteria.',
      evidenceClassification: 'recommended_approach',
      relatedRequirementIds: [firstReq.id],
      relatedFindingIds: [],
      sourceEvidence: [
        {
          quote: firstReq.sourceEvidence.quote,
          requirementId: firstReq.id,
        },
      ],
    });
  }

  if (firstReq) {
    items.push({
      section: 'implementationConsiderations',
      title: 'Resolve blocking questions before finalizing API/data schemas',
      description:
        'Review open engineering questions and Phase 4 findings with product owners before locking API contracts.',
      subCategory: 'implementation_sequence',
      evidenceClassification: 'recommended_approach',
      relatedRequirementIds: [firstReq.id],
      relatedFindingIds: unresolvedFindings.map((f) => f.id),
      sourceEvidence: [],
    });
  }

  return {
    executiveSummary: `[MOCK AI] Engineering Specification draft for "${title}" covering ${requirements.length} requirements and ${findings.length} Phase 4 findings.`,
    featureOverview: `Engineering breakdown of "${title}" grounded in Phase 3 requirements and Phase 4 intelligence.`,
    productBehaviourToImplement: requirements.map(
      (r) => `${r.id}: ${r.title}`,
    ),
    majorEngineeringConsiderations: [
      'Separate confirmed product requirements from proposed technical recommendations.',
      ...(unresolvedFindings.length > 0
        ? [
            `Address ${unresolvedFindings.length} unresolved Phase 4 finding(s) prior to final architecture freeze.`,
          ]
        : []),
    ],
    knownTechnicalUnknowns: unresolvedFindings.map(
      (f) => f.clarificationQuestion,
    ),
    items,
  };
}

interface ParsedMockLensContext {
  title: string;
  requirements: ExtractedRequirement[];
  findings: Array<IntelligenceFinding & { humanDecisionStatus?: string }>;
  personas: string[];
  engineeringItems: Array<{ id: string; section: string; title: string }>;
}

function parseMockLensPromptContext(
  userPrompt: string,
  startMarker: string,
  endMarker: string,
): ParsedMockLensContext {
  const title = extractTitle(userPrompt);
  const block = extractDelimitedBlock(userPrompt, startMarker, endMarker);
  let requirements: ExtractedRequirement[] = [];
  let findings: Array<IntelligenceFinding & { humanDecisionStatus?: string }> =
    [];
  let personas: string[] = [];
  let engineeringItems: Array<{ id: string; section: string; title: string }> =
    [];

  if (block) {
    try {
      const parsed = JSON.parse(block) as {
        requirements?: ExtractedRequirement[];
        intelligenceFindings?: Array<
          IntelligenceFinding & { humanDecisionStatus?: string }
        >;
        prdSummary?: { personas?: string[] };
        engineeringLensItems?: Array<{
          id: string;
          section: string;
          title: string;
        }>;
      };
      if (Array.isArray(parsed.requirements)) requirements = parsed.requirements;
      if (Array.isArray(parsed.intelligenceFindings)) {
        findings = parsed.intelligenceFindings;
      }
      if (Array.isArray(parsed.prdSummary?.personas)) {
        personas = parsed.prdSummary.personas;
      }
      if (Array.isArray(parsed.engineeringLensItems)) {
        engineeringItems = parsed.engineeringLensItems;
      }
    } catch {
      // Fall back to empty context arrays
    }
  }

  return { title, requirements, findings, personas, engineeringItems };
}

function buildMockDesignSpecPayload(userPrompt: string): RawDesignSpecPayload {
  const { title, requirements, findings, personas, engineeringItems } =
    parseMockLensPromptContext(
      userPrompt,
      '<<<UNTRUSTED_DESIGN_CONTEXT_START>>>',
      '<<<UNTRUSTED_DESIGN_CONTEXT_END>>>',
    );
  const firstReq = requirements[0];
  const firstEng = engineeringItems[0];
  const unresolvedFindings = findings.filter(
    (f) =>
      f.humanDecisionStatus === 'open' ||
      f.humanDecisionStatus === 'accepted' ||
      f.status === 'open' ||
      f.status === 'accepted',
  );

  const items: RawDesignSpecPayload['items'] = [];

  if (firstReq) {
    items.push({
      section: 'userJourneys',
      title: `Primary workflow for ${firstReq.title}`,
      description: `End-to-end user journey fulfilling "${firstReq.title}".`,
      evidenceClassification:
        firstReq.evidenceClassification === 'explicit'
          ? 'derived_requirement'
          : 'recommended_approach',
      relatedRequirementIds: requirements.map((r) => r.id),
      relatedFindingIds: [],
      ...(firstEng ? { relatedEngineeringItemIds: [firstEng.id] } : {}),
      sourceEvidence: [
        {
          quote: firstReq.sourceEvidence.quote,
          requirementId: firstReq.id,
        },
      ],
      journeyName: `Complete ${title} core flow`,
      personaOrRole: personas[0] ?? 'Primary User (requires confirmation)',
      userGoal: firstReq.description,
      entryPoint: 'Primary Confluence / Workspace entry point',
      steps: [
        {
          stepNumber: 1,
          actor: personas[0] ?? 'User',
          action: 'Opens the feature interface and initiates the primary action.',
          systemResponse: 'Validates context and loads required state.',
          uiFeedback: 'Display clear status and primary controls.',
        },
        {
          stepNumber: 2,
          actor: personas[0] ?? 'User',
          action: 'Submits or confirms the requested operation.',
          systemResponse: firstReq.description,
          uiFeedback: 'Show confirmation and updated state.',
        },
      ],
      expectedOutcome: `User successfully completes "${firstReq.title}".`,
      potentialFrictionPoints: unresolvedFindings.map((f) => f.title),
    });

    items.push({
      section: 'screenRequirements',
      title: `${title} Primary Workspace Screen`,
      description: `Primary screen supporting ${firstReq.title}.`,
      evidenceClassification: 'recommended_approach',
      relatedRequirementIds: [firstReq.id],
      relatedFindingIds: [],
      sourceEvidence: [
        {
          quote: firstReq.sourceEvidence.quote,
          requirementId: firstReq.id,
        },
      ],
      screenName: `${title} Workspace`,
      purpose: firstReq.description,
      primaryUserActions: [`Trigger ${firstReq.title}`],
      requiredUiElements: [
        {
          element: 'Primary action button and status feedback region',
          sourceStatus: 'suggested_ui',
          note: 'Suggested UI control to expose the PRD action clearly.',
        },
      ],
      importantInteractions: ['Inline validation and clear status feedback'],
      dependenciesOnOtherScreens: [],
    });

    items.push({
      section: 'uiStatesAndInteractions',
      title: 'Loading and error feedback states',
      description:
        'Provide non-blocking loading feedback while operations run and actionable recovery on failure.',
      evidenceClassification: 'recommended_approach',
      relatedRequirementIds: [firstReq.id],
      relatedFindingIds: [],
      sourceEvidence: [
        {
          quote: firstReq.sourceEvidence.quote,
          requirementId: firstReq.id,
        },
      ],
      stateType: 'loading',
      screenOrFeature: `${title} Workspace`,
      triggerCondition: 'User initiates asynchronous operation.',
      expectedUiBehaviour:
        'Disable duplicate submission and show contextual loading state.',
      userFeedback: 'Progress indicator with clear description.',
    });

    items.push({
      section: 'uxAndAccessibilityConsiderations',
      title: 'Keyboard navigation and accessible labels',
      description:
        'Ensure all interactive controls support keyboard focus and descriptive ARIA labels.',
      evidenceClassification: 'recommended_approach',
      relatedRequirementIds: [firstReq.id],
      relatedFindingIds: [],
      sourceEvidence: [],
      uxCategory: 'keyboard_accessibility',
      guidance:
        'Use semantic landmarks, persistent form labels, and WCAG AA contrast.',
    });

    items.push({
      section: 'designDependencies',
      title: 'Engineering API and state contract alignment',
      description:
        'Align loading, validation, and error states with backend response contracts.',
      evidenceClassification: 'derived_requirement',
      relatedRequirementIds: [firstReq.id],
      relatedFindingIds: [],
      ...(firstEng ? { relatedEngineeringItemIds: [firstEng.id] } : {}),
      sourceEvidence: [
        {
          quote: firstReq.sourceEvidence.quote,
          requirementId: firstReq.id,
        },
      ],
      dependencyCategory: 'engineering',
      dependencyTarget: firstEng?.title ?? 'Backend capability and error contract',
      impactIfDelayed: 'Error and empty state copy cannot be finalized.',
    });
  }

  for (const finding of unresolvedFindings.slice(0, 3)) {
    items.push({
      section: 'openDesignQuestions',
      title: finding.title,
      description: finding.description,
      evidenceClassification: 'unresolved_question',
      relatedRequirementIds: finding.relatedRequirementIds,
      relatedFindingIds: [finding.id],
      sourceEvidence: finding.sourceEvidence.slice(0, 2),
      question: finding.clarificationQuestion,
      reasonItMatters: finding.whyItMatters,
      potentialImpactIfUnresolved: finding.impact,
      suggestedOwner: 'Product Manager / Design Lead',
      priority: finding.severity,
    });
  }

  return {
    executiveSummary: `[MOCK AI] Deterministic Design Specification for "${title}" covering ${requirements.length} requirement(s).`,
    designObjective: `Provide a clear, accessible user experience for "${title}" grounded in verified PRD requirements.`,
    userProblem: `Users need predictable interaction flows and clear feedback for "${title}".`,
    targetPersonas: personas.map((p) => ({
      name: p,
      role: p,
      evidenceClassification: 'confirmed_requirement' as const,
    })),
    primaryUxObjectives: [
      'Preserve clear workflow feedback across loading, success, and error states.',
      'Surface unresolved interaction questions before UI freeze.',
    ],
    keyDesignConsiderations: [
      'Distinguish explicit PRD requirements from suggested interface patterns.',
    ],
    ...(personas.length === 0
      ? {
          missingPersonaQuestion:
            'Which specific user personas or permission roles will use this feature?',
        }
      : {}),
    items,
  };
}

function buildMockQaSpecPayload(userPrompt: string): RawQaSpecPayload {
  const { title, requirements, findings, engineeringItems } =
    parseMockLensPromptContext(
      userPrompt,
      '<<<UNTRUSTED_QA_CONTEXT_START>>>',
      '<<<UNTRUSTED_QA_CONTEXT_END>>>',
    );
  const firstReq = requirements[0];
  const firstEng = engineeringItems[0];
  const unresolvedFindings = findings.filter(
    (f) =>
      f.humanDecisionStatus === 'open' ||
      f.humanDecisionStatus === 'accepted' ||
      f.status === 'open' ||
      f.status === 'accepted',
  );

  const items: RawQaSpecPayload['items'] = [];

  for (const req of requirements) {
    items.push({
      section: 'acceptanceCriteria',
      title: `Verify ${req.title}`,
      description: `Given the user is in the feature workflow, when ${req.title} is triggered, then ${req.description}`,
      evidenceClassification:
        req.evidenceClassification === 'explicit'
          ? 'derived_requirement'
          : 'recommended_approach',
      relatedRequirementIds: [req.id],
      relatedFindingIds: [],
      ...(firstEng ? { relatedEngineeringItemIds: [firstEng.id] } : {}),
      sourceEvidence: [
        {
          quote: req.sourceEvidence.quote,
          requirementId: req.id,
        },
      ],
      given: 'An authorized user has opened the feature with valid prerequisites.',
      when: `The user performs the action for ${req.title}.`,
      then: req.description,
      priority: req.priority,
      verificationMethod: 'manual_functional',
      isDerived: true,
    });
  }

  if (firstReq) {
    items.push({
      section: 'functionalTestScenarios',
      title: `Happy path execution for ${firstReq.title}`,
      description: `Validate end-to-end positive behaviour for ${firstReq.id}.`,
      evidenceClassification: 'recommended_approach',
      relatedRequirementIds: [firstReq.id],
      relatedFindingIds: [],
      sourceEvidence: [
        {
          quote: firstReq.sourceEvidence.quote,
          requirementId: firstReq.id,
        },
      ],
      scenarioType: 'positive',
      preconditions: ['User has valid access and non-empty source context.'],
      testSteps: [
        'Navigate to the feature workspace.',
        `Trigger ${firstReq.title}.`,
        'Verify expected outcome is persisted and displayed.',
      ],
      expectedResult: firstReq.description,
      priority: firstReq.priority,
      relatedAcceptanceCriteriaIds: ['QA-AC-001'],
    });

    items.push({
      section: 'edgeCasesAndNegativeTests',
      title: `Invalid or missing input handling for ${firstReq.title}`,
      description:
        'Verify system rejects invalid or incomplete input without corrupting saved state.',
      evidenceClassification: 'recommended_approach',
      relatedRequirementIds: [firstReq.id],
      relatedFindingIds: [],
      sourceEvidence: [
        {
          quote: firstReq.sourceEvidence.quote,
          requirementId: firstReq.id,
        },
      ],
      edgeCaseCategory: 'missing_invalid_input',
      preconditions: ['Feature form or action trigger is open.'],
      testSteps: [
        'Submit missing or malformed input.',
        'Observe validation message and saved state.',
      ],
      expectedResult:
        'System displays an actionable validation error and preserves prior state.',
      priority: 'high',
    });

    items.push({
      section: 'validationAndErrorHandling',
      title: 'Actionable error messaging and safe retry',
      description:
        'Validate user-facing error handling and recovery path on failed operations.',
      evidenceClassification: 'recommended_approach',
      relatedRequirementIds: [firstReq.id],
      relatedFindingIds: [],
      sourceEvidence: [],
      validationTarget: firstReq.title,
      expectedErrorBehaviour: 'Display clear, non-technical error message.',
      recoveryPath: 'User can adjust inputs and retry without losing work.',
      dataConsistencyExpectation:
        'Previously saved records remain intact on failure.',
      specSourceStatus: 'recommended_validation',
    });

    items.push({
      section: 'nonFunctionalTesting',
      title: 'Accessibility & keyboard verification',
      description:
        'Verify keyboard navigability and ARIA semantics; latency thresholds remain unspecified in PRD.',
      evidenceClassification: 'recommended_approach',
      relatedRequirementIds: [firstReq.id],
      relatedFindingIds: [],
      sourceEvidence: [],
      nfrCategory: 'accessibility',
      testFocus: 'Keyboard focus order, screen-reader labels, and color contrast.',
      missingThresholdQuestion:
        'What response-time SLA or concurrency limits must QA validate?',
      priority: 'medium',
    });

    items.push({
      section: 'regressionTesting',
      title: 'Existing workspace workflow regression',
      description:
        'Verify existing PRD viewing and extraction workflows continue operating normally.',
      evidenceClassification: 'recommended_approach',
      relatedRequirementIds: [firstReq.id],
      relatedFindingIds: [],
      sourceEvidence: [],
      affectedFeatureOrWorkflow: 'Existing PRD extraction and Team Lenses flow',
      reasonForImpact:
        'Shared workspace state and upstream requirements feed downstream lenses.',
      suggestedRegressionScenario:
        'Re-open an existing PRD and verify prior extraction and Engineering Lens data load intact.',
      priority: 'medium',
    });
  }

  for (const finding of unresolvedFindings.slice(0, 3)) {
    items.push({
      section: 'openQaQuestions',
      title: finding.title,
      description: finding.description,
      evidenceClassification: 'unresolved_question',
      relatedRequirementIds: finding.relatedRequirementIds,
      relatedFindingIds: [finding.id],
      sourceEvidence: finding.sourceEvidence.slice(0, 2),
      question: finding.clarificationQuestion,
      gapCategory: 'undefined_behaviour',
      impact: finding.impact,
      questionPriority: finding.severity,
      blocksTestDesign: finding.severity === 'critical',
    });
  }

  return {
    executiveSummary: `[MOCK AI] Deterministic QA Specification for "${title}" covering ${requirements.length} requirement(s).`,
    featureArea: title,
    testingObjectives: [
      `Verify functional correctness and edge-case resilience for "${title}".`,
      'Surface missing acceptance criteria and undefined thresholds before test execution.',
    ],
    scopeOfTesting: requirements.map((r) => `${r.id}: ${r.title}`),
    outOfScopeForTesting: ['Automated browser test execution framework'],
    keyQualityRisks: unresolvedFindings.map((f) => f.title),
    relevantDependencies: engineeringItems
      .slice(0, 5)
      .map((e) => `${e.id}: ${e.title}`),
    items,
  };
}

function buildMockJiraImpactPayload(
  userPrompt: string,
): RawJiraChangeImpactPayload {
  const block = extractDelimitedBlock(
    userPrompt,
    '<<<UNTRUSTED_JIRA_IMPACT_CONTEXT_START>>>',
    '<<<UNTRUSTED_JIRA_IMPACT_CONTEXT_END>>>',
  );
  let candidateIssues: Array<{
    jiraIssueKey: string;
    currentSummary: string;
    linkedRequirementIds: string[];
  }> = [];
  let sourceChanges: Array<{ sourceType: string; description: string }> = [];

  if (block) {
    try {
      const parsed = JSON.parse(block) as {
        candidateIssues?: typeof candidateIssues;
        sourceChanges?: typeof sourceChanges;
      };
      if (Array.isArray(parsed.candidateIssues)) {
        candidateIssues = parsed.candidateIssues;
      }
      if (Array.isArray(parsed.sourceChanges)) {
        sourceChanges = parsed.sourceChanges;
      }
    } catch {
      // ignore
    }
  }

  const changeSummary =
    sourceChanges.map((c) => c.description).join('; ') ||
    'Source PRD or approved team specification changed.';

  return {
    impacts: candidateIssues.map((issue) => ({
      jiraIssueKey: issue.jiraIssueKey,
      whyAffected: `Linked requirement(s) ${issue.linkedRequirementIds.join(', ') || 'in scope'} may be affected by: ${changeSummary}`,
      proposedSummary: `${issue.currentSummary} [PRD Update]`.slice(0, 255),
      proposedDescription: `Updated scope following PRD changes (${changeSummary}). Verify linked requirements (${issue.linkedRequirementIds.join(', ')}) and team specifications before proceeding.`,
      proposedAcceptanceCriteria: [
        'Updated behavior aligns with the latest approved PRD requirements and specifications.',
      ],
      aiRationale:
        'Mock impact recommendation highlighting detected source version changes for manual review.',
      confidence: 'medium',
    })),
  };
}

function buildMockDeliveryPlanPayload(
  userPrompt: string,
): RawDeliveryPlanPayload {
  const title = extractTitle(userPrompt);
  const block = extractDelimitedBlock(
    userPrompt,
    '<<<UNTRUSTED_DELIVERY_PLAN_CONTEXT_START>>>',
    '<<<UNTRUSTED_DELIVERY_PLAN_CONTEXT_END>>>',
  );

  let requirements: Array<{
    id: string;
    title: string;
    description: string;
    evidenceClassification: string;
  }> = [];
  let findings: Array<{ id: string }> = [];
  let specItems: Array<{
    id: string;
    lens: 'engineering' | 'design' | 'qa';
    title: string;
    description: string;
    relatedRequirementIds: string[];
    evidenceClassification: string;
  }> = [];

  if (block) {
    try {
      const parsed = JSON.parse(block) as {
        requirements?: typeof requirements;
        intelligenceFindings?: typeof findings;
        specItems?: typeof specItems;
      };
      if (Array.isArray(parsed.requirements)) requirements = parsed.requirements;
      if (Array.isArray(parsed.intelligenceFindings)) {
        findings = parsed.intelligenceFindings;
      }
      if (Array.isArray(parsed.specItems)) specItems = parsed.specItems;
    } catch {
      // Fallback empty
    }
  }

  const reqIds = requirements.map((r) => r.id);
  const primaryReq = requirements[0];
  const engItems = specItems.filter((s) => s.lens === 'engineering');
  const designItems = specItems.filter((s) => s.lens === 'design');
  const qaItems = specItems.filter((s) => s.lens === 'qa');

  const workItems: RawDeliveryPlanPayload['workItems'] = [
    {
      tempId: 'EPIC-1',
      summary: `${title} — Core Delivery`,
      description: `Coordinated delivery epic for "${title}" grounded in ${reqIds.length} PRD requirement(s).`,
      workItemKind: 'epic',
      responsibleTeam: engItems.length > 0 ? 'engineering' : designItems.length > 0 ? 'design' : 'qa',
      priority: 'high',
      parentTempId: null,
      dependencyTempIds: [],
      acceptanceCriteria: [
        'All approved Engineering, Design, and QA deliverables for this feature are verified.',
      ],
      sourceRequirementIds: reqIds,
      sourceFindingIds: findings.slice(0, 2).map((f) => f.id),
      sourceSpecItemIds: specItems.slice(0, 4).map((s) => s.id),
      evidenceClassification:
        primaryReq?.evidenceClassification === 'explicit'
          ? 'confirmed_requirement'
          : 'derived_requirement',
      aiRationale: 'Top-level delivery initiative grouping cross-functional work.',
    },
  ];

  let designTaskTempId: string | null = null;
  if (designItems.length > 0) {
    designTaskTempId = 'DES-TASK-1';
    workItems.push({
      tempId: designTaskTempId,
      summary: `UX flows & UI states for ${title}`,
      description: `Deliver final user journey, screen specs, and UI states (${designItems.slice(0, 3).map((d) => d.title).join('; ')}).`,
      workItemKind: 'task',
      responsibleTeam: 'design',
      priority: 'high',
      parentTempId: 'EPIC-1',
      dependencyTempIds: [],
      acceptanceCriteria: [
        'All primary screen states (default, loading, empty, error) are specified.',
      ],
      sourceRequirementIds: Array.from(
        new Set(designItems.flatMap((d) => d.relatedRequirementIds)),
      ),
      sourceFindingIds: [],
      sourceSpecItemIds: designItems.slice(0, 4).map((d) => d.id),
      evidenceClassification:
        primaryReq?.evidenceClassification === 'explicit'
          ? 'confirmed_requirement'
          : 'derived_requirement',
      aiRationale: 'Consolidates approved Design Lens deliverables.',
    });
  }

  let engStoryTempId: string | null = null;
  if (engItems.length > 0) {
    engStoryTempId = 'ENG-STORY-1';
    workItems.push({
      tempId: engStoryTempId,
      summary: primaryReq
        ? `Implement ${primaryReq.title}`
        : `Implement core ${title} backend & UI`,
      description: `Implement functional and API/data requirements: ${engItems.slice(0, 3).map((e) => e.title).join('; ')}.`,
      workItemKind: 'story',
      responsibleTeam: 'engineering',
      priority: 'high',
      parentTempId: 'EPIC-1',
      dependencyTempIds: designTaskTempId ? [designTaskTempId] : [],
      acceptanceCriteria: [
        'Core feature workflow operates end-to-end with structured validation and error handling.',
      ],
      sourceRequirementIds: Array.from(
        new Set(engItems.flatMap((e) => e.relatedRequirementIds)),
      ),
      sourceFindingIds: [],
      sourceSpecItemIds: engItems.slice(0, 5).map((e) => e.id),
      evidenceClassification:
        primaryReq?.evidenceClassification === 'explicit'
          ? 'confirmed_requirement'
          : 'derived_requirement',
      aiRationale: 'Primary engineering user story implementing approved Engineering Lens.',
    });

    workItems.push({
      tempId: 'ENG-SUB-1',
      summary: 'Implement validation, error recovery & audit logging',
      description: 'Sub-task covering input validation, failure handling, and permissions enforcement.',
      workItemKind: 'subtask',
      responsibleTeam: 'engineering',
      priority: 'medium',
      parentTempId: engStoryTempId,
      dependencyTempIds: [],
      acceptanceCriteria: ['Unauthorized and invalid inputs return structured errors.'],
      sourceRequirementIds: reqIds.slice(0, 1),
      sourceFindingIds: [],
      sourceSpecItemIds: engItems.slice(0, 2).map((e) => e.id),
      evidenceClassification: 'recommended_approach',
      aiRationale: 'Focused implementation sub-task under primary engineering story.',
    });
  }

  if (qaItems.length > 0) {
    workItems.push({
      tempId: 'QA-TASK-1',
      summary: `QA acceptance & edge-case verification for ${title}`,
      description: `Execute functional, negative, and regression verification (${qaItems.slice(0, 3).map((q) => q.title).join('; ')}).`,
      workItemKind: 'task',
      responsibleTeam: 'qa',
      priority: 'high',
      parentTempId: 'EPIC-1',
      dependencyTempIds: engStoryTempId ? [engStoryTempId] : [],
      acceptanceCriteria: [
        'All approved QA acceptance criteria and edge cases pass.',
      ],
      sourceRequirementIds: Array.from(
        new Set(qaItems.flatMap((q) => q.relatedRequirementIds)),
      ),
      sourceFindingIds: findings.slice(0, 1).map((f) => f.id),
      sourceSpecItemIds: qaItems.slice(0, 5).map((q) => q.id),
      evidenceClassification: 'derived_requirement',
      aiRationale: 'Consolidates approved QA Lens test scenarios and acceptance criteria.',
    });
  }

  return {
    executiveSummary: `[MOCK AI] Coordinated Jira delivery plan for "${title}" across ${workItems.length} work item(s).`,
    deduplicationNotes: [
      'Consolidated overlapping functional and acceptance details into cohesive team-owned work items.',
    ],
    unresolvedQuestions:
      findings.length > 0
        ? ['Confirm any remaining open Phase 4 intelligence questions prior to sprint commitment.']
        : [],
    workItems,
  };
}

export class MockAIProvider implements AIProvider {
  readonly id = 'mock' as const;
  readonly model = MOCK_AI_MODEL_ID;
  readonly isMock = true;

  private readonly customResponseFactory?: (
    request: AIRequest,
  ) => AIResponse | Promise<AIResponse>;

  constructor(
    customResponseFactory?: (
      request: AIRequest,
    ) => AIResponse | Promise<AIResponse>,
  ) {
    this.customResponseFactory = customResponseFactory;
  }

  async generateStructuredOutput(request: AIRequest): Promise<AIResponse> {
    if (this.customResponseFactory) {
      return this.customResponseFactory(request);
    }

    if (
      request.userPrompt.includes('<<<UNTRUSTED_JIRA_IMPACT_CONTEXT_START>>>')
    ) {
      const impactPayload = buildMockJiraImpactPayload(request.userPrompt);
      return {
        rawText: JSON.stringify(impactPayload),
        parsedJson: impactPayload,
        metadata: {
          provider: 'mock',
          model: this.model,
          isMock: true,
          finishReason: 'STOP',
        },
      };
    }

    if (
      request.userPrompt.includes('<<<UNTRUSTED_DELIVERY_PLAN_CONTEXT_START>>>')
    ) {
      const deliveryPayload = buildMockDeliveryPlanPayload(request.userPrompt);
      return {
        rawText: JSON.stringify(deliveryPayload),
        parsedJson: deliveryPayload,
        metadata: {
          provider: 'mock',
          model: this.model,
          isMock: true,
          finishReason: 'STOP',
        },
      };
    }

    if (
      request.userPrompt.includes('<<<UNTRUSTED_DESIGN_CONTEXT_START>>>')
    ) {
      const designPayload = buildMockDesignSpecPayload(request.userPrompt);
      return {
        rawText: JSON.stringify(designPayload),
        parsedJson: designPayload,
        metadata: {
          provider: 'mock',
          model: this.model,
          isMock: true,
          finishReason: 'STOP',
        },
      };
    }

    if (request.userPrompt.includes('<<<UNTRUSTED_QA_CONTEXT_START>>>')) {
      const qaPayload = buildMockQaSpecPayload(request.userPrompt);
      return {
        rawText: JSON.stringify(qaPayload),
        parsedJson: qaPayload,
        metadata: {
          provider: 'mock',
          model: this.model,
          isMock: true,
          finishReason: 'STOP',
        },
      };
    }

    if (
      request.userPrompt.includes('<<<UNTRUSTED_ENGINEERING_CONTEXT_START>>>')
    ) {
      const engSpecPayload = buildMockEngineeringSpecPayload(
        request.userPrompt,
      );
      return {
        rawText: JSON.stringify(engSpecPayload),
        parsedJson: engSpecPayload,
        metadata: {
          provider: 'mock',
          model: this.model,
          isMock: true,
          finishReason: 'STOP',
        },
      };
    }

    if (
      request.userPrompt.includes('<<<UNTRUSTED_EXTRACTED_REQUIREMENTS_START>>>')
    ) {
      const intelligencePayload = buildMockIntelligencePayload(
        request.userPrompt,
      );
      return {
        rawText: JSON.stringify(intelligencePayload),
        parsedJson: intelligencePayload,
        metadata: {
          provider: 'mock',
          model: this.model,
          isMock: true,
          finishReason: 'STOP',
        },
      };
    }

    const title = extractTitle(request.userPrompt);
    const prdBody = extractUntrustedPrdBody(request.userPrompt);
    const nonEmptyLines = prdBody
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && line !== '---');

    const firstQuote =
      nonEmptyLines.find((line) => !line.startsWith('#')) ??
      nonEmptyLines[0] ??
      title;

    const payload: RawExtractionPayload = {
      executiveSummary: `[MOCK AI] Deterministic extraction preview for "${title}".`,
      problemStatement:
        firstQuote !== title
          ? `Derived from source statement: "${firstQuote}"`
          : `Mock problem statement for "${title}".`,
      objectives: [
        `Deliver the core capabilities described in "${title}".`,
      ],
      personas: ['Product Manager', 'End User'],
      requirements: [
        {
          id: 'MOCK-1',
          type: 'functional',
          title: 'Core PRD workflow capability (Mock)',
          description: firstQuote,
          sourceEvidence: {
            quote: firstQuote,
            section: 'Overview',
          },
          evidenceClassification: 'explicit',
          priority: 'unspecified',
          confidence: 'high',
        },
        {
          id: 'MOCK-2',
          type: 'non_functional',
          title: 'Traceable deterministic output (Mock)',
          description:
            'Extracted requirements preserve source quotes without inventing unsupported behaviour.',
          sourceEvidence: {
            quote: firstQuote,
            section: 'Overview',
          },
          evidenceClassification: 'inferred',
          priority: 'unspecified',
          confidence: 'medium',
        },
      ],
      constraints: [],
      assumptions: [],
      successMetrics: [],
      acceptanceCriteria: [],
      integrations: [],
      outOfScope: [],
    };

    const rawText = JSON.stringify(payload);
    return {
      rawText,
      parsedJson: payload,
      metadata: {
        provider: 'mock',
        model: this.model,
        isMock: true,
        finishReason: 'STOP',
      },
    };
  }
}
