import type { ExtractedCriteria } from "@/lib/candidates";

export type SourcingMode = "general" | "engineering" | "legal";

export const SOURCING_MODES: SourcingMode[] = ["general", "engineering", "legal"];

export const DEFAULT_SOURCING_MODE: SourcingMode = "general";

const LEGAL_HINT_PATTERN =
  /\battorneys?\b|\blawyers?\b|\bassociate attorney\b|\bcorporate associate\b|\bm&a\b|\bmergers?\s*&\s*acquisitions?\b|\blegal counsel\b|\bgeneral counsel\b|\blegal director\b|\bcounsel\b|\blaw firm\b|\bbar admission\b|\badmitted to the bar\b|\bbiglaw\b|\bamlaw\b|\bvault\b|\bjuris doctor\b|\bjd\b|\blitigation\b|\bpractice area\b|\bin-house counsel\b|(?<![a-z])legal(?![a-z])/i;

const ENGINEERING_HINT_PATTERN =
  /\bsoftware engineer\b|\bengineer\b|\bdeveloper\b|\bsoftware\b|\bdevops\b|\bsre\b|\barchitect\b|\bprogrammer\b|\bdata scientist\b/i;

const LEGAL_OVERRIDE_PATTERN =
  /\btechnology transactions\b|\bm&a\b|\bmergers?\s*&\s*acquisitions?\b|\battorneys?\b|\blawyers?\b|\bcorporate associate\b|\blaw firm\b|\bcounsel\b|\bbar admission\b|\bbiglaw\b|\bamlaw\b|\bvault\b|(?<![a-z])legal(?![a-z])/i;

export function normalizeSourcingMode(value: unknown): SourcingMode {
  if (value === "engineering" || value === "legal" || value === "general") {
    return value;
  }
  return DEFAULT_SOURCING_MODE;
}

export function getSourcingModeLabel(mode: SourcingMode): string {
  switch (mode) {
    case "engineering":
      return "Engineering";
    case "legal":
      return "Legal";
    case "general":
    default:
      return "General";
  }
}

function buildHintHaystack(
  criteria: ExtractedCriteria,
  jobDescription = "",
): string {
  return [
    jobDescription,
    criteria.jobTitle,
    criteria.seniority,
    criteria.location,
    ...criteria.locations,
    ...criteria.skills,
    ...criteria.keywords,
    ...criteria.required_skills,
    ...criteria.preferred_skills,
    ...criteria.industries,
    ...criteria.target_companies,
  ]
    .join(" ")
    .toLowerCase();
}

export function detectSourcingModeHint(
  criteria: ExtractedCriteria,
  jobDescription = "",
): SourcingMode {
  const haystack = buildHintHaystack(criteria, jobDescription);

  if (LEGAL_HINT_PATTERN.test(haystack)) {
    return "legal";
  }

  if (
    ENGINEERING_HINT_PATTERN.test(haystack) &&
    !LEGAL_OVERRIDE_PATTERN.test(haystack)
  ) {
    return "engineering";
  }

  return "general";
}

export function isLegalSourcingMode(
  criteria: ExtractedCriteria | undefined,
  sourcingMode?: SourcingMode,
): boolean {
  if (sourcingMode === "legal") return true;
  if (sourcingMode === "engineering" || sourcingMode === "general") return false;
  if (!criteria) return false;
  return detectSourcingModeHint(criteria) === "legal";
}

export function isEngineeringSourcingMode(
  criteria: ExtractedCriteria | undefined,
  sourcingMode?: SourcingMode,
): boolean {
  if (sourcingMode === "engineering") return true;
  if (sourcingMode === "legal" || sourcingMode === "general") return false;
  if (!criteria) return false;
  return detectSourcingModeHint(criteria) === "engineering";
}
