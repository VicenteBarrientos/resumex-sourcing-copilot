import type { CandidateProfile, RecommendedAction } from "@/lib/candidates";
import { isValidCandidate } from "@/lib/candidate-validation";

export type ExportMode = "default" | "reviewed" | "shortlisted";

export interface ExportSummary {
  exportCount: number;
  excludedCount: number;
  warningMessage: string;
}

const REVIEWED_STATUSES = new Set<CandidateProfile["status"]>([
  "Reviewed",
  "Shortlisted",
  "Contacted",
]);

function isClientReadyCandidate(candidate: CandidateProfile): boolean {
  return isValidCandidate({
    name_or_title: candidate.name_or_title,
    current_title: candidate.current_title,
    current_company: candidate.current_company,
    location: candidate.location,
    source_url: candidate.source_url,
    source_type: candidate.source_type,
    snippet: candidate.snippet,
  });
}

function matchesDefaultExportCriteria(candidate: CandidateProfile): boolean {
  if (candidate.status === "Shortlisted") return true;
  return (
    candidate.recommended_action === "Strong Review" ||
    candidate.recommended_action === "Review"
  );
}

function matchesReviewedExportCriteria(candidate: CandidateProfile): boolean {
  return REVIEWED_STATUSES.has(candidate.status);
}

function matchesShortlistedExportCriteria(candidate: CandidateProfile): boolean {
  return candidate.status === "Shortlisted";
}

export function filterCandidatesForExport(
  candidates: CandidateProfile[],
  mode: ExportMode = "default",
): CandidateProfile[] {
  const clientReady = candidates.filter(isClientReadyCandidate);

  switch (mode) {
    case "shortlisted":
      return clientReady.filter(matchesShortlistedExportCriteria);
    case "reviewed":
      return clientReady.filter(matchesReviewedExportCriteria);
    case "default":
    default:
      return clientReady.filter(matchesDefaultExportCriteria);
  }
}

export function buildExportSummary(
  candidates: CandidateProfile[],
  mode: ExportMode = "default",
): ExportSummary {
  const clientReady = candidates.filter(isClientReadyCandidate);
  const exportSet = filterCandidatesForExport(candidates, mode);
  const excludedCount = clientReady.length - exportSet.length;

  const warningMessage = `You are exporting ${exportSet.length} candidate${exportSet.length === 1 ? "" : "s"}. ${excludedCount} unranked or rejected candidate${excludedCount === 1 ? " is" : "s are"} excluded.`;

  return {
    exportCount: exportSet.length,
    excludedCount,
    warningMessage,
  };
}

export function isUnrankedOrRejectedForExport(
  candidate: CandidateProfile,
): boolean {
  if (!isClientReadyCandidate(candidate)) return true;
  if (candidate.status === "Rejected") return true;
  if (candidate.recommended_action === "Reject") return true;
  if (candidate.match_score == null) return true;
  return false;
}

export function recommendedActionLabel(action?: RecommendedAction | null): string {
  return action ?? "Unranked";
}
