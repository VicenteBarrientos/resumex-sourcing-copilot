import type { SourcingSearch } from "@/lib/projects";

export const SERPER_CREDITS_PER_SEARCH = 1;

export type SearchSelectionPreset = "all" | "linkedin" | "company" | "no-github";

export type SearchEffectivenessRating = "High" | "Medium" | "Low" | "None";

export interface SearchCostItem {
  id: string;
  label: string;
  sourceType: string;
  query: string;
  credits: number;
}

export interface SearchCostEstimate {
  items: SearchCostItem[];
  selectedCount: number;
  totalCredits: number;
}

export interface SearchRunRequest {
  id: string;
  query: string;
  label: string;
  sourceType: string;
}

export interface SearchEffectiveness {
  id: string;
  label: string;
  sourceType: string;
  query: string;
  creditsUsed: number;
  candidatesFound: number;
  rejectedFound: number;
  duplicatesFound: number;
  candidatesPerCredit: number;
  effectiveness: SearchEffectivenessRating;
}

export function getSearchId(search: SourcingSearch, index: number): string {
  const label = search.searchLabel ?? search.sourceType;
  return `${search.sourceType}-${label}-${index}`;
}

export function isLinkedInSearch(search: SourcingSearch): boolean {
  if (/linkedin/i.test(search.sourceType)) return true;
  return /site:linkedin\.com/i.test(search.query);
}

export function isCompanySearch(search: SourcingSearch): boolean {
  if (search.searchLabel?.toLowerCase().includes("company")) return true;
  return /company search/i.test(search.searchLabel ?? "");
}

export function isGitHubSearch(search: SourcingSearch): boolean {
  if (search.sourceType === "GitHub") return true;
  if (search.searchLabel?.toLowerCase().startsWith("github")) return true;
  return /site:github\.com/i.test(search.query);
}

export function buildSearchCostItems(searches: SourcingSearch[]): SearchCostItem[] {
  return searches.map((search, index) => ({
    id: getSearchId(search, index),
    label: search.searchLabel ?? search.sourceType,
    sourceType: search.sourceType,
    query: search.query,
    credits: SERPER_CREDITS_PER_SEARCH,
  }));
}

export function estimateSearchCost(
  searches: SourcingSearch[],
  selectedIds: Set<string>,
): SearchCostEstimate {
  const items = buildSearchCostItems(searches).filter((item) =>
    selectedIds.has(item.id),
  );

  return {
    items,
    selectedCount: items.length,
    totalCredits: items.length * SERPER_CREDITS_PER_SEARCH,
  };
}

export function getAllSearchIds(searches: SourcingSearch[]): Set<string> {
  return new Set(searches.map((search, index) => getSearchId(search, index)));
}

export function applySearchPreset(
  searches: SourcingSearch[],
  preset: SearchSelectionPreset,
): Set<string> {
  const allIds = getAllSearchIds(searches);

  switch (preset) {
    case "linkedin":
      return new Set(
        searches
          .map((search, index) => ({ search, index }))
          .filter(({ search }) => isLinkedInSearch(search))
          .map(({ search, index }) => getSearchId(search, index)),
      );
    case "company":
      return new Set(
        searches
          .map((search, index) => ({ search, index }))
          .filter(({ search }) => isCompanySearch(search))
          .map(({ search, index }) => getSearchId(search, index)),
      );
    case "no-github":
      return new Set(
        searches
          .map((search, index) => ({ search, index }))
          .filter(({ search }) => !isGitHubSearch(search))
          .map(({ search, index }) => getSearchId(search, index)),
      );
    case "all":
    default:
      return allIds;
  }
}

export function filterSelectedSearches(
  searches: SourcingSearch[],
  selectedIds: Set<string>,
): SearchRunRequest[] {
  return searches
    .map((search, index) => ({
      search,
      id: getSearchId(search, index),
    }))
    .filter(({ id }) => selectedIds.has(id))
    .map(({ search, id }) => ({
      id,
      query: search.query,
      label: search.searchLabel ?? search.sourceType,
      sourceType: search.sourceType,
    }));
}

export function rateSearchEffectiveness(
  candidatesPerCredit: number,
): SearchEffectivenessRating {
  if (candidatesPerCredit >= 2) return "High";
  if (candidatesPerCredit >= 1) return "Medium";
  if (candidatesPerCredit > 0) return "Low";
  return "None";
}

export function buildSearchEffectiveness(
  runs: Array<{
    id: string;
    label: string;
    sourceType: string;
    query: string;
    candidatesFound: number;
    rejectedFound: number;
    duplicatesFound: number;
  }>,
): SearchEffectiveness[] {
  return runs.map((run) => {
    const candidatesPerCredit = run.candidatesFound / SERPER_CREDITS_PER_SEARCH;
    return {
      id: run.id,
      label: run.label,
      sourceType: run.sourceType,
      query: run.query,
      creditsUsed: SERPER_CREDITS_PER_SEARCH,
      candidatesFound: run.candidatesFound,
      rejectedFound: run.rejectedFound,
      duplicatesFound: run.duplicatesFound,
      candidatesPerCredit,
      effectiveness: rateSearchEffectiveness(candidatesPerCredit),
    };
  });
}

export function summarizeSearchEffectiveness(
  effectiveness: SearchEffectiveness[],
  creditsUsed: number,
  candidatesFound: number,
): {
  creditsUsed: number;
  candidatesFound: number;
  candidatesPerCredit: number;
} {
  const totalCredits = creditsUsed || effectiveness.length;
  return {
    creditsUsed: totalCredits,
    candidatesFound,
    candidatesPerCredit:
      totalCredits > 0 ? Number((candidatesFound / totalCredits).toFixed(2)) : 0,
  };
}
