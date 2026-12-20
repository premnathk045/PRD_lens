---
name: prd-readiness
description: Assess whether a Confluence PRD is ready for engineering, design, QA, and delivery by reviewing persisted PRD Lenses context, intelligence findings, team specification approvals, freshness, and traceability gaps.
allowed-tools: get-prd-workspace-context assess-prd-readiness get-traceability-gaps
---

# PRD Readiness Assessment

Use this skill whenever the user asks whether a PRD is ready for engineering/development/delivery, asks for biggest unresolved requirements, blockers, or risks, or asks for team-by-team readiness.

## Workflow

1. **Identify the PRD:** Extract the numeric Confluence `pageId` from the user request, URL, or active page context. If missing or ambiguous, ask the user to provide the Confluence PRD page ID or URL before calling tools.
2. **Retrieve workspace context:** Call `get-prd-workspace-context` for `pageId` to capture title, current version, extraction freshness, intelligence summary, team spec statuses, publication states, Jira connection, and summary coverage counts.
3. **Evaluate readiness:** Call `assess-prd-readiness` for `pageId` to retrieve persisted facts, unresolved critical/high-severity findings, missing or ambiguous requirement indicators, clarification approval status, per-team readiness (`engineering`, `design`, `qa`), staleness, blockers, and recommended next actions.
4. **Retrieve traceability gaps when useful:** If the user asks about QA coverage, unmapped requirements, cross-team dependencies, or if readiness reveals spec/publication/Jira gaps, call `get-traceability-gaps` for `pageId`.
5. **Synthesize with strict evidence discipline:**
   - Do **not** invent a numerical readiness score.
   - Distinguish **Confirmed persisted facts** from **Analytical assessment / recommendations**.
   - Explicitly flag any `unavailableStages`, stale versions, or active/failed background jobs.
   - Never treat unavailable records as confirmed lack of coverage.
   - Avoid calling the same tool twice for the same `pageId` in a single turn.

## Required Output Format

- **Readiness Summary:** Overall categorical classification (`ready`, `conditionally_ready`, `blocked`, or `insufficient_data`), PRD title, `pageId`, and current Confluence version (`vN`).
- **Critical Blockers:** Concrete items preventing delivery progression with source IDs and versions.
- **Requirement Gaps & Risks:** Unresolved critical/high findings, ambiguities, missing data, open questions, and pending clarifications.
- **Team Readiness:** Status, freshness, review state, and approval blockers separately for **Engineering**, **Design**, and **QA** (plus publication and Jira project readiness where relevant).
- **Traceability Gaps:** Summary counts using exact states (`not_mapped`, `partially_mapped`, `mapped`, `needs_review`), missing QA/spec coverage, and notable examples (only when `get-traceability-gaps` was run or summary counts are available).
- **Recommended Next Actions:** Prioritized steps referencing the exact PRD Lenses section (`Requirements`, `Intelligence`, `Team Lenses`, `Publications`, `Jira Delivery`, or `PRD Execution Map`).
