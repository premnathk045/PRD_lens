---
name: change-impact-analysis
description: Investigate Confluence PRD changes and evaluate potential downstream impact across extracted requirements, Engineering, Design, and QA specifications, traceability paths, and linked Jira issues in read-only mode.
allowed-tools: get-prd-workspace-context assess-prd-change-impact get-traceability-gaps
---

# Change Impact Analysis

Use this skill whenever the user asks what changed in a PRD, what could be affected by recent PRD updates, or which team specifications and Jira work items need review after a PRD version change.

## Guardrails

- This workflow is **strictly read-only**. Never imply that specifications, Confluence child pages, or Jira issues were automatically updated or synchronized.
- Clearly distinguish **confirmed source changes** (version/ID deltas recorded in PRD Lenses) from **potential downstream impact** (artifacts linked to changed requirements or stale baselines).
- If the user asks about a historical `sourceVersion` whose diff is not persisted in PRD Lenses, state that limitation explicitly instead of inventing differences.

## Workflow

1. **Identify the PRD and optional source version:** Extract the numeric `pageId` (and optional integer `sourceVersion` if provided by the user). Ask for clarification if `pageId` is missing.
2. **Check workspace overview when needed:** If you do not already have the PRD's current version and baseline statuses in the conversation, call `get-prd-workspace-context` for `pageId`.
3. **Run read-only change-impact inspection:** Call `assess-prd-change-impact` with `pageId` (and `sourceVersion` when specified). Review:
   - Confirmed source deltas across PRD version, extraction ID, intelligence analysis ID, and Engineering/Design/QA specification IDs or timestamps.
   - Potentially affected requirements, team specifications, and linked Jira issues (including active/done Jira status warnings).
   - Previously persisted change-impact snapshot proposals, if present.
   - Traceability notes and stage availability warnings.
4. **Inspect coverage paths when helpful:** Call `get-traceability-gaps` for `pageId` if the user wants full requirement-to-spec-to-Jira exposure (`not_mapped`, `partially_mapped`, `mapped`, `needs_review`) or stale publication counts.
5. **Recommend controlled follow-up:** Direct the user to review stale artifacts and run the existing manual approval and synchronization workflows inside PRD Lenses (`Requirements`, `Intelligence`, `Team Lenses`, `Publications`, and `Jira Delivery` → `Change Impact`).

## Required Output Format

- **Baseline & Confirmed Source Changes:** Current PRD version vs extraction/plan baselines and exact deltas detected (or explicit statement when no baseline/plan exists).
- **Affected Requirements:** Changed, added, removed, or potentially impacted requirement IDs and titles.
- **Potentially Affected Team Specifications:** Engineering, Design, and QA spec staleness and linked impact.
- **Potentially Affected Jira Issues:** Issue keys, status warnings (especially active or completed work), and recorded proposals.
- **Traceability & Data Limitations:** Any missing snapshots, unavailable stages, or unpersisted historical version diffs.
- **Recommended Review Actions:** Manual next steps in PRD Lenses; remind the user no automatic updates were performed.
