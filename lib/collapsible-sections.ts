export const COLLAPSIBLE_SECTION_KEYS = {
  savedProjects: "saved-projects",
  extractedCriteria: "extracted-criteria",
  generatedSearches: "generated-searches",
  estimatedSerperCost: "estimated-serper-cost",
  searchEffectiveness: "search-effectiveness",
  manualImport: "manual-import",
  searchResults: "search-results",
  candidateResults: "candidate-results",
  discoveryResults: "discovery-results",
} as const;

export type CollapsibleSectionKey =
  (typeof COLLAPSIBLE_SECTION_KEYS)[keyof typeof COLLAPSIBLE_SECTION_KEYS];

const STORAGE_PREFIX = "resumex-collapsible-";

export function readSectionOpen(
  key: CollapsibleSectionKey,
  defaultOpen: boolean,
): boolean {
  if (typeof window === "undefined") return defaultOpen;
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${key}`);
    if (raw === null) return defaultOpen;
    return raw === "true";
  } catch {
    return defaultOpen;
  }
}

export function writeSectionOpen(
  key: CollapsibleSectionKey,
  open: boolean,
): void {
  localStorage.setItem(`${STORAGE_PREFIX}${key}`, String(open));
}

export function collapseAllSections(): void {
  for (const key of Object.values(COLLAPSIBLE_SECTION_KEYS)) {
    writeSectionOpen(key, false);
  }
}

export function expandAllSections(): void {
  for (const key of Object.values(COLLAPSIBLE_SECTION_KEYS)) {
    writeSectionOpen(key, true);
  }
}
