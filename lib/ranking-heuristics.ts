import type { ExtractedCriteria } from "@/lib/candidates";
import type { SourcingMode } from "@/lib/sourcing-modes";
import {
  isEngineeringSourcingMode,
  isLegalSourcingMode,
} from "@/lib/sourcing-modes";

export interface RankingCandidateContext {
  name_or_title: string;
  current_title: string | null;
  current_company: string | null;
  location: string | null;
  snippet: string;
  search_query_used: string;
  source_url?: string;
}

export interface HeuristicAnalysis {
  inferred_signals: string[];
  confirmed_signals: string[];
  negative_signals: string[];
  missing_signals: string[];
  match_boost: number;
  confidence_cap: number | null;
}

const TITLE_HEURISTICS: { pattern: RegExp; signals: string[]; boost: number }[] = [
  {
    pattern: /senior technical recruiter/i,
    signals: ["technical recruiting", "senior recruiter title"],
    boost: 10,
  },
  {
    pattern: /technical recruiter/i,
    signals: ["technical recruiting"],
    boost: 8,
  },
  {
    pattern: /talent acquisition partner/i,
    signals: ["full-cycle recruiting", "talent acquisition"],
    boost: 8,
  },
  {
    pattern: /senior recruiter/i,
    signals: ["senior recruiter title", "recruiting experience"],
    boost: 6,
  },
  {
    pattern: /recruiter|recruiting|talent acquisition|sourcer/i,
    signals: ["recruiting profession"],
    boost: 4,
  },
];

const COMPANY_HEURISTICS: Record<string, string[]> = {
  bairesdev: ["technical recruiting", "software engineers", "LATAM"],
  gitlab: ["remote-first", "software engineers"],
  globant: ["software engineers", "LATAM"],
  betterfly: ["startup", "SaaS"],
  buk: ["startup", "SaaS"],
  fintual: ["startup", "fintech"],
  mercadolibre: ["tech", "LATAM"],
  agendapro: ["startup", "SaaS"],
  gong: ["SaaS"],
  deel: ["remote", "SaaS"],
  remote: ["remote company experience"],
};

const LOCATION_HEURISTICS: { pattern: RegExp; signals: string[] }[] = [
  { pattern: /\blatam\b|latin america|argentina|brazil|mexico|colombia|chile|uruguay|peru/i, signals: ["LATAM location signal"] },
  { pattern: /\bremote\b/i, signals: ["remote work signal"] },
];

const NEGATIVE_TITLE_PATTERNS: { pattern: RegExp; signal: string }[] = [
  { pattern: /software engineer|developer|designer|accountant|lawyer|nurse|teacher/i, signal: "wrong profession — not a recruiter role" },
  { pattern: /sales manager|account executive|customer success/i, signal: "adjacent but different profession" },
];

function candidateText(candidate: RankingCandidateContext): string {
  return [
    candidate.name_or_title,
    candidate.current_title,
    candidate.current_company,
    candidate.location,
    candidate.snippet,
    candidate.search_query_used,
  ]
    .filter(Boolean)
    .join(" ");
}

function normalizeCompanyKey(company: string | null): string | null {
  if (!company) return null;
  return company.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function criteriaHaystack(criteria: ExtractedCriteria): string {
  return [
    criteria.jobTitle,
    ...criteria.skills,
    ...criteria.keywords,
    ...criteria.required_skills,
    ...criteria.preferred_skills,
  ]
    .join(" ")
    .toLowerCase();
}

export function isRecruitingRole(criteria?: ExtractedCriteria): boolean {
  if (!criteria) return false;
  return /recruiter|talent acquisition|recruiting|sourcer|headhunter/i.test(
    criteriaHaystack(criteria),
  );
}

export function isEngineeringRole(criteria?: ExtractedCriteria): boolean {
  if (!criteria) return false;
  const haystack = criteriaHaystack(criteria);
  if (/recruiter|talent acquisition|recruiting|sourcer|headhunter/i.test(haystack)) {
    return false;
  }
  return /software engineer|full[- ]?stack|backend engineer|frontend engineer|product engineer|developer|devops|sre|programmer/i.test(
    haystack,
  );
}

const LEGAL_TITLE_HEURISTICS: {
  pattern: RegExp;
  signals: string[];
  boost: number;
}[] = [
  {
    pattern: /general counsel/i,
    signals: ["general counsel title", "in-house legal"],
    boost: 8,
  },
  {
    pattern: /corporate counsel|legal counsel/i,
    signals: ["in-house counsel title"],
    boost: 7,
  },
  {
    pattern: /senior associate/i,
    signals: ["senior associate attorney"],
    boost: 6,
  },
  {
    pattern: /partner/i,
    signals: ["law firm partner title"],
    boost: 7,
  },
  {
    pattern: /associate/i,
    signals: ["associate attorney title"],
    boost: 5,
  },
  {
    pattern: /lawyer|attorney|counsel/i,
    signals: ["legal profession title"],
    boost: 4,
  },
];

const ENGINEERING_TITLE_HEURISTICS: {
  pattern: RegExp;
  signals: string[];
  boost: number;
}[] = [
  {
    pattern: /senior software engineer|senior full[- ]?stack/i,
    signals: ["senior software engineer title"],
    boost: 8,
  },
  {
    pattern: /software engineer|full[- ]?stack engineer|backend engineer|frontend engineer/i,
    signals: ["software engineering title"],
    boost: 6,
  },
  {
    pattern: /developer|engineer/i,
    signals: ["engineering title"],
    boost: 4,
  },
];

export function analyzeCandidateHeuristics(
  candidate: RankingCandidateContext,
  criteria?: ExtractedCriteria,
  sourcingMode?: SourcingMode,
): HeuristicAnalysis {
  const text = candidateText(candidate);
  const inferred = new Set<string>();
  const confirmed = new Set<string>();
  const negative = new Set<string>();
  const missing = new Set<string>();
  let matchBoost = 0;
  let confidenceCap: number | null = null;

  const engineeringRole = isEngineeringSourcingMode(criteria, sourcingMode);
  const legalRole = isLegalSourcingMode(criteria, sourcingMode);
  const recruitingRole = isRecruitingRole(criteria);

  let titleBoostApplied = false;
  const titleHeuristics = legalRole
    ? LEGAL_TITLE_HEURISTICS
    : engineeringRole
      ? ENGINEERING_TITLE_HEURISTICS
      : TITLE_HEURISTICS;
  for (const { pattern, signals, boost } of titleHeuristics) {
    if (!titleBoostApplied && pattern.test(text)) {
      for (const signal of signals) inferred.add(signal);
      matchBoost += boost;
      titleBoostApplied = true;
    }
  }

  const companyKey = normalizeCompanyKey(candidate.current_company);
  if (companyKey) {
    for (const [key, signals] of Object.entries(COMPANY_HEURISTICS)) {
      if (companyKey.includes(key) || key.includes(companyKey)) {
        for (const signal of signals) inferred.add(signal);
        matchBoost += 5;
        break;
      }
    }
  }

  for (const { pattern, signals } of LOCATION_HEURISTICS) {
    if (pattern.test(text)) {
      for (const signal of signals) confirmed.add(signal);
      matchBoost += 3;
    }
  }

  if (
    candidate.current_title &&
    /recruiter|talent acquisition/i.test(candidate.current_title)
  ) {
    confirmed.add(`title alignment: ${candidate.current_title}`);
    matchBoost += 4;
  }

  if (
    engineeringRole &&
    candidate.current_title &&
    /software engineer|full[- ]?stack|developer|engineer/i.test(
      candidate.current_title,
    )
  ) {
    confirmed.add(`Current title: ${candidate.current_title}`);
    matchBoost += 4;
  }

  if (
    legalRole &&
    candidate.current_title &&
    /lawyer|attorney|counsel|associate|partner/i.test(candidate.current_title)
  ) {
    confirmed.add(`Current title: ${candidate.current_title}`);
    matchBoost += 4;
  }

  if (candidate.current_company) {
    confirmed.add(`company signal: ${candidate.current_company}`);
  }

  if (recruitingRole) {
    for (const { pattern, signal } of NEGATIVE_TITLE_PATTERNS) {
      if (pattern.test(text) && !/recruiter|recruiting|talent acquisition/i.test(text)) {
        negative.add(signal);
        matchBoost -= 25;
      }
    }

    const requirementHints = [
      { pattern: /linkedin recruiter/i, label: "LinkedIn Recruiter experience" },
      { pattern: /english|bilingual/i, label: "English proficiency" },
      { pattern: /\d+\+?\s*years?/i, label: "years of experience" },
      { pattern: /full[- ]cycle/i, label: "full-cycle recruiting" },
      { pattern: /startup|saas/i, label: "startup/SaaS experience" },
    ];

    const criteriaText = criteria
      ? [
          criteria.jobTitle,
          ...criteria.required_skills,
          ...criteria.preferred_skills,
          ...criteria.keywords,
        ].join(" ")
      : "";

    for (const { pattern, label } of requirementHints) {
      if (pattern.test(criteriaText) && !pattern.test(text)) {
        missing.add(label);
      }
    }

    if (missing.size > 0) {
      confidenceCap = Math.min(confidenceCap ?? 50, 45);
    }
  }

  if (!candidate.snippet || candidate.snippet.length < 40) {
    missing.add("limited profile snippet");
    confidenceCap = Math.min(confidenceCap ?? 50, 40);
  }

  return {
    inferred_signals: [...inferred],
    confirmed_signals: [...confirmed],
    negative_signals: [...negative],
    missing_signals: [...missing],
    match_boost: matchBoost,
    confidence_cap: confidenceCap,
  };
}

export function buildHeuristicsContext(
  candidate: RankingCandidateContext,
  analysis: HeuristicAnalysis,
): string {
  const parts: string[] = [];
  if (analysis.confirmed_signals.length) {
    parts.push(`Confirmed signals: ${analysis.confirmed_signals.join("; ")}`);
  }
  if (analysis.inferred_signals.length) {
    parts.push(`Inferred signals: ${analysis.inferred_signals.join("; ")}`);
  }
  if (analysis.negative_signals.length) {
    parts.push(`Negative signals: ${analysis.negative_signals.join("; ")}`);
  }
  if (analysis.missing_signals.length) {
    parts.push(`Likely missing info: ${analysis.missing_signals.join("; ")}`);
  }
  return parts.join(". ") || "No heuristic signals detected.";
}
