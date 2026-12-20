---
name: jira-delivery-planning
description: Coordinate the transition from approved Engineering, Design, and QA specifications to a draft Jira delivery plan while enforcing project configuration checks, freshness validation, and mandatory human approval before Jira issue creation.
allowed-tools: get-prd-workspace-context assess-prd-readiness prepare-jira-delivery-plan
---

# Jira Delivery Planning

Use this skill whenever the user asks to prepare or generate a Jira delivery plan from approved team specifications, or asks how to move a PRD into Jira execution.

## Guardrails

- **Never bypass human approval.** `prepare-jira-delivery-plan` only queues or reuses a **draft** delivery plan for user review. It **never** creates Jira issues automatically.
- Do **not** generate a plan from missing, unapproved, or stale specifications without stopping and clearly reporting the exact blockers.
- Never invent assignees, deadlines, story points, issue keys, or Jira hierarchy details.
- Never claim a plan is complete when the backend reports `status: "queued"` (background generation via Gemini is still running).

## Workflow

1. **Identify the PRD:** Extract the numeric Confluence `pageId` from context or user input. Ask for clarification if `pageId` is missing.
2. **Verify context and Jira project:** Call `get-prd-workspace-context` for `pageId` to inspect whether a Jira project is connected, whether an existing delivery plan exists, and current spec statuses.
3. **Verify specification readiness and freshness:** Call `assess-prd-readiness` for `pageId` to verify that Engineering, Design, and QA specifications are all generated, current (not stale), and `approved`, and to check for unresolved critical/high blockers.
4. **Stop if prerequisites are missing:** If no Jira project is connected, or if any of the three specifications is missing, unapproved, or stale, **do not** skip the limitation—list the exact missing/stale/unapproved items and direct the user to fix them in PRD Lenses (`Team Lenses` or `Jira Delivery`).
5. **Initiate draft delivery plan generation:** When prerequisites appear satisfied (or when the user explicitly requests triggering the check), call `prepare-jira-delivery-plan` with `pageId`.
   - Note that the backend enforces live Confluence and Jira project access checks before queuing the existing Gemini delivery-plan worker.
   - If the action returns `blocked`, explain every blocker and limitation returned.
   - If the action returns `queued`, share the `jobRunId`, note that Gemini is generating the draft asynchronously, and instruct the user to open PRD Lenses → **Jira Delivery** to inspect completion and review the plan.
   - If the action returns `existing_ready`, share the `deliveryPlanId`, `planStatus`, summary counts, and any recorded dependencies/unresolved questions from the response.
6. **Confirm approval boundary:** Explicitly remind the user that **Jira issue creation requires explicit human review and approval** inside PRD Lenses' **Jira Delivery** section (never automatic from Rovo chat).

## Required Output Format

- **Prerequisites Check:** Jira project status, extraction/intelligence freshness, and Engineering / Design / QA approval states.
- **Limitations or Blockers:** Any missing, unapproved, stale, or permission-blocked items (if applicable).
- **Delivery Plan Status:** `queued`, `existing_ready`, or `blocked`, with `deliveryPlanId` / `jobRunId` and compact item/dependency summary when returned.
- **Next Steps & Approval Requirement:** Clear instructions to review, edit, approve, and create issues via PRD Lenses → **Jira Delivery**.
