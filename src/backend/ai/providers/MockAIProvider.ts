import type {
  EngineeringClarification,
  ExtractedRequirement,
  IntelligenceFinding,
} from '../../types/index';
import type { RawEngineeringSpecPayload } from '../types/EngineeringSpecification.types';
import type { RawExtractionPayload } from '../types/Extraction.types';
import type {
  RawIntelligenceFinding,
  RawIntelligencePayload,
} from '../types/Intelligence.types';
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
