import type { CandidateProfile, ExtractedCriteria } from "@/lib/candidates";

export type ProfileQuality = "High" | "Medium" | "Low";

export interface ProfileIntelligence {
  name: string | null;
  title: string | null;
  company: string | null;
  location: string | null;
  seniority: string | null;
  skills_detected: string[];
  structured_title_found: boolean;
  company_found: boolean;
  location_found: boolean;
  skills_found: boolean;
  candidate_quality_score: number;
  profile_quality: ProfileQuality;
}

const COMMON_TECH_SKILLS = [
  "TypeScript",
  "JavaScript",
  "React",
  "Node.js",
  "Python",
  "Java",
  "Go",
  "Rust",
  "Ruby",
  "PHP",
  "C#",
  ".NET",
  "AWS",
  "GCP",
  "Azure",
  "Docker",
  "Kubernetes",
  "PostgreSQL",
  "MongoDB",
  "Redis",
  "GraphQL",
  "REST",
  "Vue",
  "Angular",
  "Next.js",
  "Ruby on Rails",
  "Django",
  "Flask",
  "Spring",
  "Kafka",
  "Terraform",
  "CI/CD",
  "Machine Learning",
  "TensorFlow",
  "PyTorch",
  "SQL",
  "NoSQL",
  "Microservices",
  "SaaS",
  "Recruiting",
  "Talent Acquisition",
  "Sourcing",
];

const SENIORITY_PATTERNS: { pattern: RegExp; label: string }[] = [
  { pattern: /\bprincipal\b/i, label: "Principal" },
  { pattern: /\bstaff\b/i, label: "Staff" },
  { pattern: /\b(?:senior|sr\.?)\b/i, label: "Senior" },
  { pattern: /\b(?:junior|jr\.?)\b/i, label: "Junior" },
  { pattern: /\bL([1-5])\b/i, label: "L$1" },
  { pattern: /\b(?:lead|tl|tech lead|team lead)\b/i, label: "Lead" },
  { pattern: /\b(?:mid[\s-]?level|midlevel)\b/i, label: "Mid-Level" },
  { pattern: /\bentry[\s-]?level\b/i, label: "Entry-Level" },
  { pattern: /\bmanager\b/i, label: "Manager" },
  { pattern: /\bdirector\b/i, label: "Director" },
  { pattern: /\bhead of\b/i, label: "Head" },
  { pattern: /\bvp\b/i, label: "VP" },
];

function cleanLinkedInTitle(title: string): string {
  return title
    .replace(/\s*\|\s*LinkedIn\s*$/i, "")
    .replace(/\s*-\s*LinkedIn\s*$/i, "")
    .trim();
}

function parseTitleAtCompany(
  segment: string,
): { title: string; company: string } | null {
  const atMatch = segment.match(/^(.+?)\s+(?:@|at)\s+(.+)$/i);
  if (!atMatch) return null;

  const parsedTitle = atMatch[1].trim();
  const parsedCompany = atMatch[2].trim();
  if (!parsedTitle || !parsedCompany) return null;

  return { title: parsedTitle, company: parsedCompany };
}

function inferLocationFromSnippet(snippet: string): string | null {
  const patterns = [
    /\b((?:Greater\s+)?[A-Za-z .'-]+ Area)\b/,
    /(?:^|[·|•])\s*((?:Greater\s+)?[A-Za-z .'-]+(?:Area|Metropolitan Area|United States|USA|UK|Canada|LATAM|Latin America))/,
    /(?:Location|Based in|Lives in)[:\s]+([A-Za-z .,'-]+?)(?:\.|·|\||$)/i,
    /([A-Za-z .'-]+,\s*[A-Z]{2}(?:,\s*United States)?)\s*(?:·|\||$)/,
    /([A-Za-z .'-]+,\s*[A-Za-z .'-]+)\s*(?:·|\||$)/,
    /(?:^|[·|•])\s*(Remote|Hybrid|On-site)\b/i,
  ];

  for (const pattern of patterns) {
    const match = snippet.match(pattern);
    if (match?.[1]) {
      const loc = match[1].trim();
      if (loc.length >= 3 && loc.length <= 60) return loc;
    }
  }

  return null;
}

export function extractSeniority(title: string | null): string | null {
  if (!title?.trim()) return null;

  for (const { pattern, label } of SENIORITY_PATTERNS) {
    const match = title.match(pattern);
    if (match) {
      return label.replace("$1", match[1] ?? "");
    }
  }

  return null;
}

function normalizeSkillToken(skill: string): string {
  return skill.trim().replace(/\s+/g, " ");
}

function skillPattern(skill: string): RegExp {
  const escaped = skill.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (skill.includes(".")) {
    return new RegExp(`\\b${escaped}\\b`, "i");
  }
  return new RegExp(`\\b${escaped}\\b`, "i");
}

export function detectSkills(
  text: string,
  criteria?: ExtractedCriteria,
): string[] {
  const found = new Set<string>();
  const skillPool = new Set<string>(COMMON_TECH_SKILLS);

  if (criteria) {
    for (const skill of [
      ...criteria.skills,
      ...criteria.required_skills,
      ...criteria.preferred_skills,
      ...criteria.keywords,
    ]) {
      const normalized = normalizeSkillToken(skill);
      if (normalized.length >= 2) skillPool.add(normalized);
    }
  }

  for (const skill of skillPool) {
    if (skillPattern(skill).test(text)) {
      found.add(skill);
    }
  }

  return [...found].sort((a, b) => a.localeCompare(b));
}

export function parseLinkedInSearchTitle(
  rawTitle: string,
  snippet = "",
): {
  name: string | null;
  title: string | null;
  company: string | null;
  location: string | null;
} {
  const cleaned = cleanLinkedInTitle(rawTitle);
  const location = inferLocationFromSnippet(snippet);

  const parts = cleaned.split(/\s[-–—]\s/);
  if (parts.length >= 2) {
    const name = parts[0].trim();
    const remainder = parts.slice(1).join(" - ").trim();
    const parsed = parseTitleAtCompany(remainder);

    if (parsed) {
      return {
        name,
        title: parsed.title,
        company: parsed.company,
        location,
      };
    }

    const titleAtCompanyInSecond = remainder.match(/^(.+?)\s+at\s+(.+)$/i);
    if (titleAtCompanyInSecond) {
      return {
        name,
        title: titleAtCompanyInSecond[1].trim(),
        company: titleAtCompanyInSecond[2].trim(),
        location,
      };
    }

    if (parts.length >= 3) {
      return {
        name,
        title: parts[1].trim(),
        company: parts.slice(2).join(" - ").trim(),
        location,
      };
    }

    return {
      name,
      title: remainder,
      company: inferCompanyFromSnippet(snippet),
      location,
    };
  }

  const direct = parseTitleAtCompany(cleaned);
  if (direct) {
    return {
      name: null,
      title: direct.title,
      company: direct.company,
      location,
    };
  }

  const nameTitleAtCompany = cleaned.match(/^(.+?)\s[-–—]\s(.+?)\s+at\s+(.+)$/i);
  if (nameTitleAtCompany) {
    return {
      name: nameTitleAtCompany[1].trim(),
      title: nameTitleAtCompany[2].trim(),
      company: nameTitleAtCompany[3].trim(),
      location,
    };
  }

  return {
    name: cleaned || null,
    title: null,
    company: inferCompanyFromSnippet(snippet),
    location,
  };
}

function inferCompanyFromSnippet(snippet: string): string | null {
  const patterns = [
    /(?:at|@)\s+([A-Za-z0-9&][A-Za-z0-9& .,'-]{1,40}?)(?:\.|·|\||,|\s+-\s|$)/i,
    /(?:Experience|Works? at|Employed at)[:\s]+([A-Za-z0-9&][A-Za-z0-9& .,'-]{1,40}?)(?:\.|·|\||$)/i,
  ];

  for (const pattern of patterns) {
    const match = snippet.match(pattern);
    if (match?.[1]) {
      const company = match[1].trim();
      if (company.length >= 2 && company.length <= 50) return company;
    }
  }

  return null;
}

export function isLinkedInProfile(
  sourceUrl: string,
  sourceType?: string,
): boolean {
  if (/linkedin\.com\/in\//i.test(sourceUrl)) return true;
  return (sourceType ?? "").toLowerCase().includes("linkedin");
}

export function computeCandidateQualityScore(fields: {
  structured_title_found: boolean;
  company_found: boolean;
  location_found: boolean;
  skills_found: boolean;
  skills_count?: number;
}): number {
  let score = 0;
  if (fields.structured_title_found) score += 30;
  if (fields.company_found) score += 25;
  if (fields.location_found) score += 25;
  if (fields.skills_found) {
    const skillBonus = Math.min(20, 10 + (fields.skills_count ?? 1) * 2);
    score += skillBonus;
  }
  return Math.max(0, Math.min(100, score));
}

export function formatProfileQuality(score: number): ProfileQuality {
  if (score >= 70) return "High";
  if (score >= 40) return "Medium";
  return "Low";
}

export function extractProfileIntelligence(
  rawTitle: string,
  snippet: string,
  criteria?: ExtractedCriteria,
): ProfileIntelligence {
  const parsed = parseLinkedInSearchTitle(rawTitle, snippet);
  const title = parsed.title;
  const company = parsed.company;
  const location = parsed.location;
  const seniority = extractSeniority(title);
  const skills_detected = detectSkills(
    `${rawTitle} ${snippet} ${title ?? ""} ${company ?? ""}`,
    criteria,
  );

  const structured_title_found = Boolean(title?.trim());
  const company_found = Boolean(company?.trim());
  const location_found = Boolean(location?.trim());
  const skills_found = skills_detected.length > 0;

  const candidate_quality_score = computeCandidateQualityScore({
    structured_title_found,
    company_found,
    location_found,
    skills_found,
    skills_count: skills_detected.length,
  });

  return {
    name: parsed.name,
    title,
    company,
    location,
    seniority,
    skills_detected,
    structured_title_found,
    company_found,
    location_found,
    skills_found,
    candidate_quality_score,
    profile_quality: formatProfileQuality(candidate_quality_score),
  };
}

export function applyProfileIntelligence<
  T extends Pick<
    CandidateProfile,
    | "name_or_title"
    | "current_title"
    | "current_company"
    | "location"
    | "source_url"
    | "source_type"
    | "snippet"
  >,
>(
  candidate: T,
  criteria?: ExtractedCriteria,
  rawTitle?: string,
): T & {
  detected_seniority: string | null;
  skills_detected: string[];
  candidate_quality_score: number;
  profile_quality: ProfileQuality;
} {
  if (!isLinkedInProfile(candidate.source_url, candidate.source_type)) {
    const skills_detected = detectSkills(
      `${candidate.name_or_title} ${candidate.snippet} ${candidate.current_title ?? ""} ${candidate.current_company ?? ""}`,
      criteria,
    );
    const structured_title_found = Boolean(candidate.current_title?.trim());
    const company_found = Boolean(candidate.current_company?.trim());
    const location_found = Boolean(candidate.location?.trim());
    const skills_found = skills_detected.length > 0;
    const candidate_quality_score = computeCandidateQualityScore({
      structured_title_found,
      company_found,
      location_found,
      skills_found,
      skills_count: skills_detected.length,
    });

    return {
      ...candidate,
      detected_seniority: extractSeniority(candidate.current_title),
      skills_detected,
      candidate_quality_score,
      profile_quality: formatProfileQuality(candidate_quality_score),
    };
  }

  const hasStructuredFields =
    Boolean(candidate.current_title?.trim()) &&
    Boolean(candidate.current_company?.trim());

  const intelligence = hasStructuredFields
    ? buildIntelligenceFromStructuredProfile(candidate, criteria)
    : extractProfileIntelligence(
        rawTitle ?? candidate.name_or_title,
        candidate.snippet,
        criteria,
      );

  const name = hasStructuredFields
    ? candidate.name_or_title
    : intelligence.name ?? candidate.name_or_title;

  return {
    ...candidate,
    name_or_title: name,
    current_title: intelligence.title ?? candidate.current_title,
    current_company: intelligence.company ?? candidate.current_company,
    location: intelligence.location ?? candidate.location,
    detected_seniority: intelligence.seniority,
    skills_detected: intelligence.skills_detected,
    candidate_quality_score: intelligence.candidate_quality_score,
    profile_quality: intelligence.profile_quality,
  };
}

function buildIntelligenceFromStructuredProfile(
  candidate: Pick<
    CandidateProfile,
    "name_or_title" | "current_title" | "current_company" | "location" | "snippet"
  >,
  criteria?: ExtractedCriteria,
): ProfileIntelligence {
  const title = candidate.current_title;
  const company = candidate.current_company;
  const location = candidate.location;
  const seniority = extractSeniority(title);
  const skills_detected = detectSkills(
    `${candidate.name_or_title} ${candidate.snippet} ${title ?? ""} ${company ?? ""}`,
    criteria,
  );

  const structured_title_found = Boolean(title?.trim());
  const company_found = Boolean(company?.trim());
  const location_found = Boolean(location?.trim());
  const skills_found = skills_detected.length > 0;
  const candidate_quality_score = computeCandidateQualityScore({
    structured_title_found,
    company_found,
    location_found,
    skills_found,
    skills_count: skills_detected.length,
  });

  return {
    name: candidate.name_or_title,
    title,
    company,
    location,
    seniority,
    skills_detected,
    structured_title_found,
    company_found,
    location_found,
    skills_found,
    candidate_quality_score,
    profile_quality: formatProfileQuality(candidate_quality_score),
  };
}

export function applyProfileIntelligenceToCandidates(
  candidates: CandidateProfile[],
  criteria?: ExtractedCriteria,
): CandidateProfile[] {
  return candidates.map((candidate) => applyProfileIntelligence(candidate, criteria));
}

function normalizeCompanyKey(company: string): string {
  return company.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function isTargetCompanyCandidate(
  candidate: Pick<CandidateProfile, "current_company">,
  criteria?: ExtractedCriteria,
): boolean {
  if (!criteria?.target_companies?.length || !candidate.current_company) {
    return false;
  }

  const companyKey = normalizeCompanyKey(candidate.current_company);
  return criteria.target_companies.some((target) => {
    const targetKey = normalizeCompanyKey(target);
    return (
      companyKey.includes(targetKey) ||
      targetKey.includes(companyKey) ||
      candidate.current_company!.toLowerCase().includes(target.toLowerCase())
    );
  });
}

export function sortCandidatesForEnrichment(
  candidates: CandidateProfile[],
  criteria?: ExtractedCriteria,
): CandidateProfile[] {
  return [...candidates].sort((a, b) => {
    const aTarget = isTargetCompanyCandidate(a, criteria) ? 1 : 0;
    const bTarget = isTargetCompanyCandidate(b, criteria) ? 1 : 0;
    if (aTarget !== bTarget) return bTarget - aTarget;

    const aRank = a.match_score ?? -1;
    const bRank = b.match_score ?? -1;
    if (aRank !== bRank) return bRank - aRank;

    const aQuality = a.candidate_quality_score ?? 0;
    const bQuality = b.candidate_quality_score ?? 0;
    return bQuality - aQuality;
  });
}
