import type { ExtractedCriteria } from "@/lib/candidates";
import {
  analyzeCandidateHeuristics,
} from "@/lib/ranking-heuristics";
import type { RankingCandidateContext } from "@/lib/ranking-heuristics";
import type { SourcingMode } from "@/lib/sourcing-modes";
import {
  isEngineeringSourcingMode,
  isLegalSourcingMode,
} from "@/lib/sourcing-modes";

export interface MatchFactorScores {
  title_alignment: number;
  technical_recruiting: number;
  company_relevance: number;
  location_relevance: number;
  saas_experience: number;
  remote_experience: number;
  seniority_match: number;
}

export interface FactorScoringResult {
  factors: MatchFactorScores;
  match_score: number;
  confidence_score: number;
  evidence_signal_count: number;
  company_signals: string[];
}

const FACTOR_LABELS: { key: keyof MatchFactorScores; label: string }[] = [
  { key: "title_alignment", label: "Title Alignment" },
  { key: "technical_recruiting", label: "Technical Recruiting" },
  { key: "company_relevance", label: "Company Relevance" },
  { key: "location_relevance", label: "Location Relevance" },
  { key: "saas_experience", label: "SaaS Experience" },
  { key: "remote_experience", label: "Remote Experience" },
  { key: "seniority_match", label: "Seniority Match" },
];

interface CompanyProfile {
  signals: string[];
  company_relevance: number;
  technical_recruiting?: number;
  saas_experience?: number;
  remote_experience?: number;
  location_relevance?: number;
}

const COMPANY_PROFILES: Record<string, CompanyProfile> = {
  bairesdev: {
    signals: ["technical recruiting", "software engineers", "LATAM"],
    company_relevance: 15,
    technical_recruiting: 5,
    location_relevance: 4,
  },
  gitlab: {
    signals: ["remote-first", "software engineers"],
    company_relevance: 14,
    remote_experience: 8,
    technical_recruiting: 4,
  },
  betterfly: {
    signals: ["startup", "SaaS"],
    company_relevance: 12,
    saas_experience: 10,
  },
  globant: {
    signals: ["software engineers", "LATAM"],
    company_relevance: 14,
    technical_recruiting: 4,
    location_relevance: 4,
  },
  buk: {
    signals: ["startup", "SaaS"],
    company_relevance: 12,
    saas_experience: 10,
  },
  fintual: {
    signals: ["startup", "fintech"],
    company_relevance: 14,
    saas_experience: 8,
  },
  mercadolibre: {
    signals: ["tech", "LATAM"],
    company_relevance: 14,
    location_relevance: 5,
  },
  agendapro: {
    signals: ["startup", "SaaS"],
    company_relevance: 12,
    saas_experience: 9,
  },
  deel: {
    signals: ["remote", "SaaS"],
    company_relevance: 11,
    remote_experience: 6,
    saas_experience: 5,
  },
  gong: {
    signals: ["SaaS"],
    company_relevance: 10,
    saas_experience: 8,
  },
};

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
    .join(" ")
    .toLowerCase();
}

function normalizeCompanyKey(company: string | null): string | null {
  if (!company) return null;
  return company.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function resolveCompanyProfile(company: string | null): CompanyProfile | null {
  const key = normalizeCompanyKey(company);
  if (!key) return null;

  for (const [name, profile] of Object.entries(COMPANY_PROFILES)) {
    if (key.includes(name) || name.includes(key)) return profile;
  }
  return null;
}

function criteriaWants(
  criteria: ExtractedCriteria | undefined,
  pattern: RegExp,
): boolean {
  if (!criteria) return false;
  const haystack = [
    criteria.jobTitle,
    criteria.seniority,
    criteria.location,
    ...criteria.locations,
    ...criteria.skills,
    ...criteria.keywords,
    ...criteria.required_skills,
    ...criteria.preferred_skills,
    ...criteria.industries,
  ]
    .join(" ")
    .toLowerCase();
  return pattern.test(haystack);
}

function scoreTitleAlignment(title: string | null, text: string): number {
  if (!title) {
    if (/recruiter|talent acquisition|sourcer/i.test(text)) return 6;
    return 0;
  }

  if (/senior talent acquisition partner/i.test(title)) return 20;
  if (/talent acquisition partner/i.test(title)) return 17;
  if (/senior technical recruiter/i.test(title)) return 18;
  if (/technical recruiter/i.test(title)) return 15;
  if (/senior recruiter/i.test(title)) return 13;
  if (/recruiter|talent acquisition|sourcer/i.test(title)) return 9;
  return 3;
}

function scoreEngineeringTitleAlignment(title: string | null, text: string): number {
  const titleText = (title ?? text).toLowerCase();

  if (/staff|principal|distinguished/i.test(titleText)) return 16;
  if (/senior.*software engineer|senior.*full[- ]?stack/i.test(titleText)) return 18;
  if (/software engineer (ii|l2|level 2)|swe (ii|2)/i.test(titleText)) return 17;
  if (
    /software engineer|full[- ]?stack engineer|backend engineer|frontend engineer|product engineer/i.test(
      titleText,
    )
  ) {
    return 16;
  }
  if (/tech lead|technical lead/i.test(titleText)) return 15;
  if (/developer|engineer/i.test(titleText)) return 12;
  if (/software engineer|full[- ]?stack|developer/i.test(text)) return 8;
  return 0;
}

const ENGINEERING_SKILL_PATTERNS: { pattern: RegExp; points: number }[] = [
  { pattern: /\btypescript\b/i, points: 5 },
  { pattern: /\bjavascript\b|\bjs\b/i, points: 4 },
  { pattern: /\breact\b/i, points: 5 },
  { pattern: /\bnext\.?js\b/i, points: 4 },
  { pattern: /\bnode\.?js\b/i, points: 4 },
  { pattern: /\bpython\b/i, points: 3 },
  { pattern: /\bjava\b/i, points: 3 },
  { pattern: /\bgo\b|\bgolang\b/i, points: 3 },
  { pattern: /\bkotlin\b/i, points: 3 },
  { pattern: /\bruby\b/i, points: 3 },
];

function scoreEngineeringSkills(text: string, criteria?: ExtractedCriteria): number {
  const wantedSkills = [
    ...(criteria?.required_skills ?? []),
    ...(criteria?.preferred_skills ?? []),
    ...(criteria?.skills ?? []),
    ...(criteria?.keywords ?? []),
  ]
    .join(" ")
    .toLowerCase();

  let score = 0;
  const matched = new Set<string>();

  for (const { pattern, points } of ENGINEERING_SKILL_PATTERNS) {
    const label = pattern.source;
    if (matched.has(label)) continue;
    const wanted = wantedSkills.length === 0 || pattern.test(wantedSkills);
    if (wanted && pattern.test(text)) {
      score += points;
      matched.add(label);
    }
  }

  if (/\bfull[- ]?stack\b/i.test(text)) score = Math.max(score, 4);
  if (/\bsaas\b/i.test(text)) score = Math.max(score, 3);

  return Math.min(15, score);
}

function scoreEngineeringLocation(
  location: string | null,
  text: string,
  criteria?: ExtractedCriteria,
  companyProfile?: CompanyProfile | null,
): number {
  let score = 0;
  const wantsSantiago = criteriaWants(criteria, /santiago|chile|gran santiago/i);
  const wantsLatam = criteriaWants(criteria, /latam|latin america/i);
  const hasSantiago = /santiago|chile|gran santiago|región metropolitana/i.test(text);
  const hasLatam = /latam|latin america|argentina|brazil|mexico|chile|colombia|uruguay|peru/i.test(
    text,
  );

  if (wantsSantiago && hasSantiago) score += 12;
  else if (hasSantiago) score += 8;
  else if (wantsLatam && hasLatam) score += 8;
  else if (hasLatam) score += 5;

  if (location && location.length > 2) score += 2;
  if (companyProfile?.location_relevance) {
    score += companyProfile.location_relevance;
  }

  return Math.min(14, score);
}

function scoreEngineeringCompanyRelevance(
  company: string | null,
  profile: CompanyProfile | null,
  criteria?: ExtractedCriteria,
): number {
  if (profile) return profile.company_relevance;

  if (company && criteria?.target_companies?.length) {
    const key = normalizeCompanyKey(company);
    for (const target of criteria.target_companies) {
      const targetKey = normalizeCompanyKey(target);
      if (
        key &&
        targetKey &&
        (key.includes(targetKey) || targetKey.includes(key))
      ) {
        return 14;
      }
    }
  }

  if (company) return 6;
  return 0;
}

function scoreTechnicalRecruiting(title: string | null, text: string): number {
  if (title && /senior technical recruiter/i.test(title)) return 15;
  if (title && /technical recruiter/i.test(title)) return 12;
  if (/engineering recruiting|technical recruiting/i.test(text)) return 10;
  if (title && /talent acquisition partner/i.test(title)) return 7;
  if (/full[- ]cycle recruiting/i.test(text)) return 6;
  if (/recruiter|recruiting|sourcer/i.test(text)) return 4;
  return 0;
}

function scoreSeniorityMatch(
  title: string | null,
  criteria?: ExtractedCriteria,
): number {
  const target = criteria?.seniority?.toLowerCase() ?? "";
  const titleText = (title ?? "").toLowerCase();

  if (!target || target === "not stated" || target === "not detected") {
    if (/senior/i.test(titleText)) return 10;
    if (/mid[- ]level/i.test(titleText)) return 8;
    return 6;
  }

  if (/senior|staff|principal|director|vp|c-level/i.test(target)) {
    if (/senior|staff|principal|director|head of/i.test(titleText)) return 15;
    if (/lead/i.test(titleText)) return 11;
    if (/mid[- ]level|associate/i.test(titleText)) return 5;
    return 7;
  }

  if (/mid[- ]level/i.test(target)) {
    if (/mid[- ]level/i.test(titleText)) return 14;
    if (/engineer ii|swe ii|\bl2\b|level 2/i.test(titleText)) return 15;
    if (/senior/i.test(titleText)) return 9;
    if (/junior|associate|entry/i.test(titleText)) return 5;
    return 7;
  }

  if (/junior|entry|associate/i.test(target)) {
    if (/junior|associate|entry/i.test(titleText)) return 14;
    if (/senior/i.test(titleText)) return 4;
    return 7;
  }

  return 8;
}

function scoreCompanyRelevance(
  company: string | null,
  profile: CompanyProfile | null,
): number {
  if (profile) return profile.company_relevance;
  if (company) return 5;
  return 0;
}

function scoreLocationRelevance(
  location: string | null,
  text: string,
  criteria?: ExtractedCriteria,
  companyProfile?: CompanyProfile | null,
): number {
  let score = 0;
  const wantsLatam = criteriaWants(criteria, /latam|latin america/i);
  const wantsRemote = criteriaWants(criteria, /remote/i);
  const hasLatam = /latam|latin america|argentina|brazil|mexico|chile|colombia|uruguay|peru/i.test(
    text,
  );
  const hasRemote = /\bremote\b/i.test(text);

  if (wantsLatam && hasLatam) score += 8;
  else if (hasLatam) score += 5;

  if (wantsRemote && hasRemote) score += 6;
  else if (hasRemote) score += 4;

  if (location && location.length > 2) score += 2;
  if (companyProfile?.location_relevance) {
    score += companyProfile.location_relevance;
  }

  return Math.min(10, score);
}

function scoreSaasExperience(
  text: string,
  companyProfile: CompanyProfile | null,
): number {
  let score = 0;
  if (companyProfile?.saas_experience) score = companyProfile.saas_experience;
  if (/\bsaas\b/i.test(text)) score = Math.max(score, 8);
  if (/\bstartup\b/i.test(text)) score = Math.max(score, 6);
  return Math.min(10, score);
}

function scoreRemoteExperience(
  text: string,
  companyProfile: CompanyProfile | null,
): number {
  let score = 0;
  if (companyProfile?.remote_experience) score = companyProfile.remote_experience;
  if (/\bremote\b|\bremote-first\b|work from home/i.test(text)) {
    score = Math.max(score, 8);
  }
  if (companyProfile?.signals.some((s) => /remote/i.test(s))) {
    score = Math.max(score, 9);
  }
  return Math.min(10, score);
}

function applyCompanyBonusToTechnical(
  base: number,
  companyProfile: CompanyProfile | null,
): number {
  if (!companyProfile?.technical_recruiting) return base;
  return Math.min(15, base + companyProfile.technical_recruiting);
}

const LEGAL_PRACTICE_PATTERNS = [
  { pattern: /litigation|trial/i, label: "litigation" },
  { pattern: /corporate|m&a|mergers/i, label: "corporate" },
  { pattern: /employment|labor/i, label: "employment" },
  { pattern: /intellectual property|\bip\b/i, label: "intellectual property" },
  { pattern: /real estate/i, label: "real estate" },
  { pattern: /tax/i, label: "tax" },
  { pattern: /privacy|data protection/i, label: "privacy" },
  { pattern: /regulatory|compliance/i, label: "regulatory" },
  { pattern: /commercial/i, label: "commercial" },
  { pattern: /banking|finance|securities/i, label: "finance" },
];

function legalCriteriaText(criteria?: ExtractedCriteria): string {
  if (!criteria) return "";
  return [
    criteria.jobTitle,
    ...criteria.industries,
    ...criteria.skills,
    ...criteria.required_skills,
    ...criteria.preferred_skills,
    ...criteria.keywords,
  ]
    .join(" ")
    .toLowerCase();
}

function scoreLegalTitleAlignment(title: string | null, text: string): number {
  const titleText = (title ?? text).toLowerCase();
  if (/general counsel/i.test(titleText)) return 18;
  if (/managing partner|equity partner/i.test(titleText)) return 18;
  if (/senior associate/i.test(titleText)) return 16;
  if (/partner/i.test(titleText)) return 17;
  if (/corporate counsel|legal counsel/i.test(titleText)) return 16;
  if (/legal director/i.test(titleText)) return 15;
  if (/associate/i.test(titleText)) return 14;
  if (/lawyer|attorney|counsel/i.test(titleText)) return 12;
  if (/lawyer|attorney|counsel/i.test(text)) return 8;
  return 0;
}

function scoreLegalPracticeArea(text: string, criteria?: ExtractedCriteria): number {
  const wanted = legalCriteriaText(criteria);
  let score = 0;

  for (const { pattern, label } of LEGAL_PRACTICE_PATTERNS) {
    const wantedMatch = !wanted || pattern.test(wanted);
    if (wantedMatch && pattern.test(text)) {
      score += 5;
    } else if (pattern.test(text)) {
      score += 3;
    }
    if (wanted && pattern.test(wanted) && pattern.test(text)) {
      score = Math.max(score, 12);
    }
  }

  if (criteria?.industries.some((industry) => text.toLowerCase().includes(industry.toLowerCase()))) {
    score = Math.max(score, 8);
  }

  return Math.min(15, score);
}

function scoreLegalFirmRelevance(
  company: string | null,
  criteria?: ExtractedCriteria,
): number {
  if (!company) return 0;

  const key = normalizeCompanyKey(company);
  if (!key) return 5;

  if (criteria?.target_companies?.length) {
    for (const target of criteria.target_companies) {
      const targetKey = normalizeCompanyKey(target);
      if (targetKey && (key.includes(targetKey) || targetKey.includes(key))) {
        return 15;
      }
    }
  }

  if (/llp|llc|law firm|legal|attorneys|counsel/i.test(company)) return 12;
  return 6;
}

function scoreLegalJurisdiction(
  location: string | null,
  text: string,
  criteria?: ExtractedCriteria,
): number {
  const wantedLocations = [
    ...(criteria?.locations ?? []),
    ...(criteria?.location && criteria.location !== "Not detected"
      ? [criteria.location]
      : []),
  ]
    .filter(Boolean)
    .map((loc) => loc.toLowerCase());

  let score = 0;
  const combined = `${location ?? ""} ${text}`.toLowerCase();

  for (const wanted of wantedLocations) {
    if (wanted.length > 2 && combined.includes(wanted)) {
      score = Math.max(score, 12);
    }
  }

  if (/bar admission|admitted to|licensed in/i.test(text)) score = Math.max(score, 8);
  if (location && location.length > 2) score += 2;

  return Math.min(14, score);
}

function scoreInHouseVsFirmAlignment(text: string, criteria?: ExtractedCriteria): number {
  const haystack = legalCriteriaText(criteria);
  const wantsInHouse = /in[- ]house|corporate legal|general counsel/i.test(haystack);
  const wantsFirm = /law firm|firm experience|private practice/i.test(haystack);
  const inHouseSignals = /in[- ]house|corporate counsel|general counsel|legal department/i.test(
    text,
  );
  const firmSignals = /law firm|llp|llc|private practice|partner at/i.test(text);

  if (wantsInHouse && inHouseSignals) return 12;
  if (wantsFirm && firmSignals) return 12;
  if (inHouseSignals || firmSignals) return 7;
  return 0;
}

function scoreLegalLanguageMatch(text: string, criteria?: ExtractedCriteria): number {
  const haystack = legalCriteriaText(criteria);
  let score = 0;

  if (/english|bilingual/i.test(haystack) && /english|bilingual|fluent/i.test(text)) {
    score += 6;
  }
  if (/spanish|portuguese|french|german/i.test(haystack)) {
    const langs = ["spanish", "portuguese", "french", "german"].filter((lang) =>
      haystack.includes(lang),
    );
    if (langs.some((lang) => text.toLowerCase().includes(lang))) score += 6;
  }
  if (/bilingual|multilingual/i.test(text)) score = Math.max(score, 8);

  return Math.min(10, score);
}

function scoreLegalAttorneyLevel(
  title: string | null,
  criteria?: ExtractedCriteria,
): number {
  const titleText = (title ?? "").toLowerCase();
  const target = criteria?.seniority?.toLowerCase() ?? "";

  if (/partner|general counsel|legal director/i.test(target)) {
    if (/partner|general counsel|legal director/i.test(titleText)) return 15;
    if (/senior associate|counsel/i.test(titleText)) return 10;
    return 6;
  }

  if (/senior|staff/i.test(target)) {
    if (/senior associate|counsel|partner/i.test(titleText)) return 14;
    if (/associate/i.test(titleText)) return 10;
    return 6;
  }

  if (/associate|mid/i.test(target)) {
    if (/associate/i.test(titleText)) return 14;
    if (/senior associate/i.test(titleText)) return 11;
    if (/partner/i.test(titleText)) return 8;
    return 7;
  }

  if (/partner/i.test(titleText)) return 12;
  if (/senior associate|counsel/i.test(titleText)) return 11;
  if (/associate/i.test(titleText)) return 10;
  return 7;
}

export function computeMatchFactors(
  candidate: RankingCandidateContext,
  criteria?: ExtractedCriteria,
  sourcingMode?: SourcingMode,
): FactorScoringResult {
  const text = candidateText(candidate);
  const title = candidate.current_title;
  const companyProfile = resolveCompanyProfile(candidate.current_company);
  const engineering = isEngineeringSourcingMode(criteria, sourcingMode);
  const legal = isLegalSourcingMode(criteria, sourcingMode);

  const factors: MatchFactorScores = legal
    ? {
        title_alignment: scoreLegalTitleAlignment(title, text),
        technical_recruiting: scoreLegalPracticeArea(text, criteria),
        company_relevance: scoreLegalFirmRelevance(candidate.current_company, criteria),
        location_relevance: scoreLegalJurisdiction(
          candidate.location,
          text,
          criteria,
        ),
        saas_experience: scoreInHouseVsFirmAlignment(text, criteria),
        remote_experience: scoreLegalLanguageMatch(text, criteria),
        seniority_match: scoreLegalAttorneyLevel(title, criteria),
      }
    : engineering
    ? {
        title_alignment: scoreEngineeringTitleAlignment(title, text),
        technical_recruiting: scoreEngineeringSkills(text, criteria),
        company_relevance: scoreEngineeringCompanyRelevance(
          candidate.current_company,
          companyProfile,
          criteria,
        ),
        location_relevance: scoreEngineeringLocation(
          candidate.location,
          text,
          criteria,
          companyProfile,
        ),
        saas_experience: scoreSaasExperience(text, companyProfile),
        remote_experience: scoreRemoteExperience(text, companyProfile),
        seniority_match: scoreSeniorityMatch(title, criteria),
      }
    : {
        title_alignment: scoreTitleAlignment(title, text),
        technical_recruiting: applyCompanyBonusToTechnical(
          scoreTechnicalRecruiting(title, text),
          companyProfile,
        ),
        company_relevance: scoreCompanyRelevance(
          candidate.current_company,
          companyProfile,
        ),
        location_relevance: scoreLocationRelevance(
          candidate.location,
          text,
          criteria,
          companyProfile,
        ),
        saas_experience: scoreSaasExperience(text, companyProfile),
        remote_experience: scoreRemoteExperience(text, companyProfile),
        seniority_match: scoreSeniorityMatch(title, criteria),
      };

  const match_score = Math.min(
    100,
    Object.values(factors).reduce((sum, value) => sum + value, 0),
  );

  let evidence_signal_count = 0;
  if (candidate.current_title) evidence_signal_count += 1;
  if (candidate.current_company) evidence_signal_count += 1;
  if (candidate.location) evidence_signal_count += 1;
  if (candidate.source_url) evidence_signal_count += 1;
  if (candidate.snippet.length >= 40) evidence_signal_count += 1;
  if (candidate.snippet.length >= 120) evidence_signal_count += 1;
  if (companyProfile) evidence_signal_count += 1;
  if (/recruiter|talent acquisition/i.test(text)) evidence_signal_count += 1;
  if (engineering && /software engineer|developer|engineer/i.test(text)) {
    evidence_signal_count += 1;
  }
  if (legal && /lawyer|attorney|counsel|associate|partner/i.test(text)) {
    evidence_signal_count += 1;
  }

  const confidence_score = computeCalibratedConfidence(
    candidate,
    criteria,
    evidence_signal_count,
  );

  return {
    factors,
    match_score,
    confidence_score,
    evidence_signal_count,
    company_signals: companyProfile?.signals ?? [],
  };
}

export function computeConfidenceFromEvidence(signalCount: number): number {
  if (signalCount <= 1) return 22;
  if (signalCount === 2) return 30;
  if (signalCount === 3) return 40;
  if (signalCount === 4) return 52;
  if (signalCount === 5) return 63;
  if (signalCount === 6) return 74;
  if (signalCount === 7) return 82;
  return 90;
}

function computeCalibratedConfidence(
  candidate: RankingCandidateContext,
  criteria: ExtractedCriteria | undefined,
  signalCount: number,
): number {
  let confidence = computeConfidenceFromEvidence(signalCount);
  const heuristics = analyzeCandidateHeuristics(candidate, criteria);

  if (heuristics.missing_signals.length > 0) {
    confidence -= heuristics.missing_signals.length * 7;
  }

  const isSparseManualNote =
    !candidate.source_url &&
    candidate.snippet.length < 120 &&
    candidate.snippet.includes("—");

  if (isSparseManualNote) {
    confidence = Math.min(confidence, 45);
  } else if (!candidate.source_url && candidate.snippet.length < 80) {
    confidence = Math.min(confidence, 50);
  }

  if (heuristics.confidence_cap != null) {
    confidence = Math.min(confidence, heuristics.confidence_cap);
  }

  return Math.max(15, Math.min(95, Math.round(confidence)));
}

export function formatMatchBreakdown(
  factors: MatchFactorScores,
  options?: { engineering?: boolean; legal?: boolean },
): string {
  let labels = FACTOR_LABELS;
  if (options?.engineering) {
    labels = FACTOR_LABELS.map((entry) =>
      entry.key === "technical_recruiting"
        ? { ...entry, label: "Skills Match" }
        : entry,
    );
  } else if (options?.legal) {
    labels = FACTOR_LABELS.map((entry) => {
      switch (entry.key) {
        case "technical_recruiting":
          return { ...entry, label: "Practice Area" };
        case "company_relevance":
          return { ...entry, label: "Firm Relevance" };
        case "location_relevance":
          return { ...entry, label: "Jurisdiction" };
        case "saas_experience":
          return { ...entry, label: "In-House/Firm Fit" };
        case "remote_experience":
          return { ...entry, label: "Language Match" };
        case "seniority_match":
          return { ...entry, label: "Attorney Level" };
        default:
          return entry;
      }
    });
  }

  return labels
    .filter(({ key }) => factors[key] > 0)
    .map(({ key, label }) => `+${factors[key]} ${label}`)
    .join("; ");
}

export function parseMatchBreakdown(breakdown: string): MatchFactorScores | null {
  const factors: MatchFactorScores = {
    title_alignment: 0,
    technical_recruiting: 0,
    company_relevance: 0,
    location_relevance: 0,
    saas_experience: 0,
    remote_experience: 0,
    seniority_match: 0,
  };

  const labelToKey = Object.fromEntries(
    FACTOR_LABELS.map(({ key, label }) => [label.toLowerCase(), key]),
  ) as Record<string, keyof MatchFactorScores>;

  for (const part of breakdown.split(";")) {
    const match = part.trim().match(/^\+(\d+)\s+(.+)$/);
    if (!match) continue;
    const value = Number(match[1]);
    const key = labelToKey[match[2].trim().toLowerCase()];
    if (key) factors[key] = value;
  }

  const hasValues = Object.values(factors).some((value) => value > 0);
  return hasValues ? factors : null;
}
