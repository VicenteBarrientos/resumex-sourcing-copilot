import type { ExtractedCriteria } from "@/lib/candidates";
import type { SourcingSearch } from "@/lib/projects";
import type { SourcingMode } from "@/lib/sourcing-modes";
import { DEFAULT_SOURCING_MODE } from "@/lib/sourcing-modes";

type RoleCategory = "recruiting" | "engineering" | "sales" | "general";

const RECRUITER_BOOLEAN_SECTION = "Recruiter Boolean Searches";

const KNOWN_KEYWORDS: { pattern: RegExp; keyword: string }[] = [
  { pattern: /full[- ]cycle recruiting/i, keyword: "full-cycle recruiting" },
  { pattern: /technical recruiting/i, keyword: "technical recruiting" },
  { pattern: /engineering recruiting/i, keyword: "engineering recruiting" },
  { pattern: /software engineers?/i, keyword: "software engineers" },
  { pattern: /linkedin recruiter/i, keyword: "LinkedIn Recruiter" },
  { pattern: /\bstartup\b/i, keyword: "startup" },
  { pattern: /\bsaas\b/i, keyword: "SaaS" },
  { pattern: /\blatam\b|latin america/i, keyword: "LATAM" },
  { pattern: /\bremote\b/i, keyword: "Remote" },
  { pattern: /greenhouse/i, keyword: "Greenhouse" },
  { pattern: /\blever\b/i, keyword: "Lever" },
  { pattern: /workday/i, keyword: "Workday" },
];

const RECRUITING_ROLE_PATTERN =
  /talent acquisition|recruiter|recruiting|sourcer|headhunter|\bta partner\b/i;

const ENGINEERING_ROLE_PATTERN =
  /engineer|developer|software|devops|sre|architect|programmer|data scientist/i;

const SALES_ROLE_PATTERN =
  /sales|account executive|business development|account manager/i;

function quote(term: string): string {
  return `"${term.replace(/"/g, "")}"`;
}

function orGroup(terms: string[]): string {
  const unique = [...new Set(terms.filter(Boolean))];
  if (unique.length === 0) return "";
  if (unique.length === 1) return quote(unique[0]);
  return `(${unique.map(quote).join(" OR ")})`;
}

function orGroupRaw(terms: string[]): string {
  const unique = [...new Set(terms.filter(Boolean))];
  if (unique.length === 0) return "";
  if (unique.length === 1) return unique[0];
  return `(${unique.join(" OR ")})`;
}

function compact(parts: string[]): string {
  return parts.filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
}

function isUsableSeniority(seniority: string): boolean {
  return seniority !== "Not detected" && seniority !== "Not stated";
}

function isSentenceLike(term: string): boolean {
  const trimmed = term.trim();
  if (!trimmed) return true;
  if (trimmed.split(/\s+/).length > 5) return true;
  if (/\d+\+?\s*(?:years?|yrs?)\b/i.test(trimmed)) return true;
  if (
    /^(?:must|should|ability|experience|proven|strong|minimum|at least|responsible)/i.test(
      trimmed,
    )
  ) {
    return true;
  }
  return false;
}

function extractKnownKeywords(text: string): string[] {
  const found: string[] = [];
  for (const { pattern, keyword } of KNOWN_KEYWORDS) {
    if (pattern.test(text)) found.push(keyword);
  }
  return found;
}

function cleanKeyword(term: string): string | null {
  const trimmed = term.trim();
  if (!trimmed || isSentenceLike(trimmed)) return null;
  if (trimmed.length > 35) return null;
  return trimmed;
}

export function collectSearchKeywords(criteria: ExtractedCriteria): string[] {
  const pool = [
    ...criteria.keywords,
    ...criteria.required_skills,
    ...criteria.preferred_skills,
    ...criteria.skills,
    ...criteria.industries,
    criteria.jobTitle,
    criteria.years_experience !== "Not stated" ? criteria.years_experience : "",
  ];

  const keywords = new Set<string>();

  for (const term of pool) {
    if (!term) continue;
    const cleaned = cleanKeyword(term);
    if (cleaned) keywords.add(cleaned);
    for (const kw of extractKnownKeywords(term)) keywords.add(kw);
  }

  const locations = criteria.locations?.length
    ? criteria.locations
    : criteria.location !== "Not detected"
      ? [criteria.location]
      : [];

  for (const loc of locations) {
    if (/latam|latin america/i.test(loc)) keywords.add("LATAM");
    else if (/remote/i.test(loc)) keywords.add("Remote");
    else if (loc && loc !== "Not detected") keywords.add(loc);
  }

  return [...keywords];
}

export function detectRoleCategory(criteria: ExtractedCriteria): RoleCategory {
  const haystack = [
    criteria.jobTitle,
    ...criteria.skills,
    ...criteria.keywords,
    ...criteria.required_skills,
    ...criteria.preferred_skills,
  ]
    .join(" ")
    .toLowerCase();

  if (RECRUITING_ROLE_PATTERN.test(haystack)) return "recruiting";
  if (ENGINEERING_ROLE_PATTERN.test(haystack)) return "engineering";
  if (SALES_ROLE_PATTERN.test(haystack)) return "sales";
  return "general";
}

function isExecutiveLevel(seniority: string): boolean {
  return /director|vp|c-level|principal|head of/i.test(seniority);
}

const RECRUITING_TITLE_VARIANTS = [
  "Senior Talent Acquisition Partner",
  "Talent Acquisition Partner",
  "Technical Recruiter",
  "Recruiter",
] as const;

const RECRUITING_FOCUS_ORDER = [
  "software engineers",
  "engineering recruiting",
  "full-cycle recruiting",
  "technical recruiting",
] as const;

function buildRecruitingTitleVariants(
  jobTitle: string,
  seniority: string,
): string[] {
  const title = jobTitle.trim();
  const isSenior = /senior/i.test(title) || seniority === "Senior";
  const isTA = /talent acquisition/i.test(title);

  if (isTA) {
    return isSenior
      ? [...RECRUITING_TITLE_VARIANTS]
      : RECRUITING_TITLE_VARIANTS.filter(
          (variant) => variant !== "Senior Talent Acquisition Partner",
        ).slice(0, 4);
  }

  const variants = new Set<string>();
  if (title && title !== "Role from job description") {
    variants.add(
      isUsableSeniority(seniority) &&
        !title.toLowerCase().includes(seniority.toLowerCase())
        ? `${seniority} ${title}`
        : title,
    );
  }
  variants.add("Technical Recruiter");
  variants.add("Recruiter");

  return [...variants].slice(0, 4);
}

function pickRecruitingFocus(
  keywords: string[],
  criteria: ExtractedCriteria,
): string[] {
  const haystack = [
    ...keywords,
    criteria.jobTitle,
    ...criteria.skills,
    ...criteria.required_skills,
    ...criteria.preferred_skills,
  ]
    .join(" ")
    .toLowerCase();

  const available = new Set<string>();

  if (/software engineer|engineering/i.test(haystack)) {
    available.add("software engineers");
    available.add("engineering recruiting");
  }
  if (/engineering recruiting/i.test(haystack)) {
    available.add("engineering recruiting");
  }
  if (/full[- ]cycle/i.test(haystack)) {
    available.add("full-cycle recruiting");
  }
  if (/technical recruiting/i.test(haystack)) {
    available.add("technical recruiting");
  }

  const ordered = RECRUITING_FOCUS_ORDER.filter((term) => available.has(term));

  if (ordered.length >= 2) {
    return ordered
      .filter((term) => term !== "technical recruiting")
      .slice(0, 3);
  }

  if (ordered.length > 0) return ordered.slice(0, 3);
  return ["technical recruiting"];
}

function pickIndustryKeywords(keywords: string[]): string[] {
  const industries = keywords.filter((kw) =>
    /^(startup|SaaS|Fintech|Healthcare|E-commerce|Technology)$/i.test(kw),
  );
  if (industries.length === 0) return ["startup", "SaaS"];
  return [...new Set(industries.map((i) => (i === "saas" ? "SaaS" : i)))].slice(
    0,
    3,
  );
}

function pickPrimaryIndustry(keywords: string[]): string {
  const industries = pickIndustryKeywords(keywords);
  if (industries.includes("SaaS")) return "SaaS";
  if (industries.includes("startup")) return "startup";
  return industries[0] ?? "SaaS";
}

function pickRecruitingLocations(
  criteria: ExtractedCriteria,
  keywords: string[],
): string[] {
  const locations = pickLocationKeywords(criteria, keywords);
  const preferred = ["Remote", "LATAM"].filter((loc) =>
    locations.some((l) => l.toLowerCase() === loc.toLowerCase()),
  );
  const rest = locations.filter(
    (loc) => !preferred.some((p) => p.toLowerCase() === loc.toLowerCase()),
  );

  const ordered = [...preferred, ...rest];
  return ordered.length > 0 ? ordered.slice(0, 2) : ["Remote"];
}

function pickLocationKeywords(
  criteria: ExtractedCriteria,
  keywords: string[],
): string[] {
  const locations = keywords.filter((kw) =>
    /^(LATAM|Remote|United States|USA|Hybrid)$/i.test(kw),
  );

  const fromCriteria = (criteria.locations?.length
    ? criteria.locations
    : criteria.location !== "Not detected"
      ? [criteria.location]
      : []
  ).map((loc) => (/latam|latin america/i.test(loc) ? "LATAM" : loc));

  const merged = [...new Set([...locations, ...fromCriteria])].filter(
    (loc) => loc && loc !== "Not detected",
  );

  if (merged.length === 0) return ["Remote"];
  return merged.slice(0, 3);
}

function pickToolKeywords(keywords: string[]): string[] {
  return keywords
    .filter((kw) => /linkedin recruiter|greenhouse|lever|workday/i.test(kw))
    .slice(0, 2);
}

function pickTechSkills(keywords: string[]): string[] {
  const skip = /recruiting|recruiter|talent acquisition|years|experience/i;
  return keywords
    .filter((kw) => !skip.test(kw) && kw.length <= 25)
    .slice(0, 4);
}

function buildFullTitle(criteria: ExtractedCriteria): string {
  const { jobTitle, seniority } = criteria;
  if (
    isUsableSeniority(seniority) &&
    !jobTitle.toLowerCase().includes(seniority.toLowerCase())
  ) {
    return `${seniority} ${jobTitle}`;
  }
  return jobTitle;
}

function generateRecruitingSearches(criteria: ExtractedCriteria): SourcingSearch[] {
  const keywords = collectSearchKeywords(criteria);
  const titleVariants = buildRecruitingTitleVariants(
    criteria.jobTitle,
    criteria.seniority,
  );
  const fullTitle = buildFullTitle(criteria);
  const focusKeywords = pickRecruitingFocus(keywords, criteria);
  const industryKeywords = pickIndustryKeywords(keywords);
  const primaryIndustry = pickPrimaryIndustry(keywords);
  const locationKeywords = pickRecruitingLocations(criteria, keywords);
  const toolKeywords = pickToolKeywords(keywords);

  const taTitle = /talent acquisition/i.test(criteria.jobTitle)
    ? "Talent Acquisition"
    : titleVariants[0];

  return [
    {
      section: RECRUITER_BOOLEAN_SECTION,
      searchLabel: "LinkedIn X-Ray Search",
      sourceType: "LinkedIn X-Ray",
      query: compact([
        "site:linkedin.com/in",
        orGroup(titleVariants),
        orGroup(focusKeywords),
        quote(primaryIndustry),
        orGroup(locationKeywords),
      ]),
    },
    {
      section: RECRUITER_BOOLEAN_SECTION,
      searchLabel: "Google Broad Search",
      sourceType: "Google Broad",
      query: compact([
        quote(fullTitle || titleVariants[0]),
        ...focusKeywords.slice(0, 2).map(quote),
        ...locationKeywords.slice(0, 1).map(quote),
        ...(toolKeywords.length
          ? toolKeywords.slice(0, 1).map(quote)
          : [quote("LinkedIn Recruiter")]),
      ]),
    },
    {
      section: RECRUITER_BOOLEAN_SECTION,
      searchLabel: "The Org Search",
      sourceType: "The Org",
      query: compact([
        "site:theorg.com",
        quote(taTitle),
        ...industryKeywords.slice(0, 2).map(quote),
        ...locationKeywords.slice(0, 1).map(quote),
      ]),
    },
    {
      section: RECRUITER_BOOLEAN_SECTION,
      searchLabel: "Startup Search",
      sourceType: "Startup",
      query: compact([
        "site:linkedin.com/in",
        quote(
          titleVariants.find((t) => /technical recruiter/i.test(t)) ??
            titleVariants[0],
        ),
        ...industryKeywords
          .filter((k) => /startup|saas/i.test(k))
          .slice(0, 2)
          .map(quote),
        ...locationKeywords.map(quote),
      ]),
    },
    {
      section: RECRUITER_BOOLEAN_SECTION,
      searchLabel: "Open-to-work Search",
      sourceType: "Open-to-work",
      query: compact([
        "site:linkedin.com/in",
        orGroup(titleVariants.slice(0, 2)),
        '("open to work" OR "#opentowork")',
        ...locationKeywords.slice(0, 1).map(quote),
      ]),
    },
  ];
}

const ENGINEERING_TALENT_POOL_SECTION = "Talent Pool Searches";

const SENIORITY_PREFIX_PATTERN =
  /^(?:senior|mid[- ]level|junior|staff|principal|lead|associate|entry[- ]level)\s+/i;

const SOFTWARE_ENGINEER_TITLE_VARIANTS = [
  "Software Engineer",
  "Full Stack Engineer",
  "Full Stack Developer",
  "Backend Engineer",
  "Frontend Engineer",
  "Product Engineer",
] as const;

const DEFAULT_LATAM_TARGET_COMPANIES = [
  "Buk",
  "Betterfly",
  "AgendaPro",
  "Fintual",
  "Mercado Libre",
];

const LANGUAGE_SKILLS = [
  "TypeScript",
  "JavaScript",
  "Python",
  "Java",
  "Go",
  "Ruby",
  "Kotlin",
  "Swift",
];

const FRAMEWORK_SKILLS = [
  "React",
  "Next.js",
  "Node.js",
  "Vue",
  "Angular",
  "Express",
  "Django",
  "FastAPI",
];

const GITHUB_FOCUS_SKILLS = ["TypeScript", "React", "Node.js"] as const;

export function stripSeniorityFromTitle(title: string): string {
  return title.replace(SENIORITY_PREFIX_PATTERN, "").trim();
}

export function buildEngineeringTitleVariants(jobTitle: string): string[] {
  const base = stripSeniorityFromTitle(jobTitle);
  const variants = new Set<string>();

  if (
    /software engineer|full[- ]?stack|backend|frontend|product engineer|developer/i.test(
      base,
    ) ||
    /software engineer|developer/i.test(jobTitle)
  ) {
    for (const variant of SOFTWARE_ENGINEER_TITLE_VARIANTS) {
      variants.add(variant);
    }
  } else if (/devops|sre|site reliability/i.test(base)) {
    variants.add("DevOps Engineer");
    variants.add("Site Reliability Engineer");
    variants.add("Platform Engineer");
  } else if (/data engineer/i.test(base)) {
    variants.add("Data Engineer");
    variants.add("Software Engineer");
    variants.add("Backend Engineer");
  } else if (base) {
    variants.add(base);
    if (/engineer/i.test(base)) variants.add("Software Engineer");
  } else {
    for (const variant of SOFTWARE_ENGINEER_TITLE_VARIANTS) {
      variants.add(variant);
    }
  }

  return [...variants]
    .filter((title) => !SENIORITY_PREFIX_PATTERN.test(title))
    .slice(0, 6);
}

function pickTargetCompanies(criteria: ExtractedCriteria): string[] {
  const fromCriteria = (criteria.target_companies ?? []).filter(Boolean);
  if (fromCriteria.length > 0) return fromCriteria.slice(0, 6);

  const locationHaystack = [
    criteria.location,
    ...(criteria.locations ?? []),
  ]
    .join(" ")
    .toLowerCase();

  if (/santiago|chile|latam|argentina|mexico|colombia|brazil/i.test(locationHaystack)) {
    return [...DEFAULT_LATAM_TARGET_COMPANIES];
  }

  return fromCriteria;
}

function pickEngineeringLocation(
  criteria: ExtractedCriteria,
  keywords: string[],
): string {
  const locations = pickLocationKeywords(criteria, keywords);
  const city = locations.find(
    (loc) => !/^(Remote|LATAM|Hybrid|United States|USA)$/i.test(loc),
  );
  return city ?? locations[0] ?? "Remote";
}

function pickSkillGroups(keywords: string[]): {
  languages: string[];
  frameworks: string[];
} {
  const lowerKeywords = keywords.map((k) => k.toLowerCase());

  const languages = LANGUAGE_SKILLS.filter((skill) =>
    lowerKeywords.includes(skill.toLowerCase()),
  );

  const frameworks = FRAMEWORK_SKILLS.filter((skill) =>
    lowerKeywords.includes(skill.toLowerCase()),
  );

  return {
    languages: languages.length > 0 ? languages.slice(0, 3) : ["TypeScript", "JavaScript"],
    frameworks: frameworks.length > 0 ? frameworks.slice(0, 3) : ["React", "Next.js"],
  };
}

function pickGithubSkills(keywords: string[]): string[] {
  const matched = GITHUB_FOCUS_SKILLS.filter((skill) =>
    keywords.some((kw) => kw.toLowerCase().includes(skill.toLowerCase())),
  );
  return matched.length > 0 ? [...matched] : [...GITHUB_FOCUS_SKILLS];
}

function generateEngineeringSearches(
  criteria: ExtractedCriteria,
): SourcingSearch[] {
  const keywords = collectSearchKeywords(criteria);
  const titleVariants = buildEngineeringTitleVariants(criteria.jobTitle);
  const primaryTitles = titleVariants.slice(0, 2);
  const companies = pickTargetCompanies(criteria);
  const location = pickEngineeringLocation(criteria, keywords);
  const { languages, frameworks } = pickSkillGroups(keywords);
  const githubSkills = pickGithubSkills(keywords);
  const primaryTitle = titleVariants[0] ?? "Software Engineer";

  const searches: SourcingSearch[] = [
    {
      section: ENGINEERING_TALENT_POOL_SECTION,
      searchLabel: "LinkedIn Title Search",
      sourceType: "LinkedIn X-Ray",
      query: compact([
        "site:linkedin.com/in",
        orGroup(titleVariants),
        quote(location),
      ]),
    },
    {
      section: ENGINEERING_TALENT_POOL_SECTION,
      searchLabel: "LinkedIn Company Search",
      sourceType: "LinkedIn X-Ray",
      query: compact([
        "site:linkedin.com/in",
        orGroup(primaryTitles),
        companies.length > 0 ? orGroup(companies) : "",
        quote(location),
      ]),
    },
    {
      section: ENGINEERING_TALENT_POOL_SECTION,
      searchLabel: "LinkedIn Skills Search",
      sourceType: "LinkedIn X-Ray",
      query: compact([
        "site:linkedin.com/in",
        orGroupRaw(languages),
        orGroupRaw(frameworks),
        quote(location),
      ]),
    },
    {
      section: ENGINEERING_TALENT_POOL_SECTION,
      searchLabel: "LinkedIn Startup Search",
      sourceType: "LinkedIn X-Ray",
      query: compact([
        "site:linkedin.com/in",
        quote(primaryTitle),
        '("SaaS" OR "Startup")',
        quote(location),
      ]),
    },
  ];

  for (const skill of githubSkills) {
    searches.push({
      section: ENGINEERING_TALENT_POOL_SECTION,
      searchLabel: `GitHub ${skill} Search`,
      sourceType: "GitHub",
      query: compact(["site:github.com", orGroupRaw([skill])]),
    });
  }

  return searches;
}

const LEGAL_SOURCING_SECTION = "Legal Sourcing Searches";

export type LegalEmployerIntent = "law_firm" | "in_house" | "balanced";

const LAW_FIRM_INTENT_PATTERN =
  /\bassociate\b|\bsenior associate\b|\bpartner\b|\blaw firm\b|\bbiglaw\b|\bamlaw\b|\bvault\b|\bpractice area\b/i;

const IN_HOUSE_INTENT_PATTERN =
  /\bgeneral counsel\b|\bcorporate counsel\b|\blegal counsel\b|\blegal director\b/i;

const BIGLAW_ASSOCIATE_TITLE_VARIANTS = [
  "Corporate Associate",
  "M&A Associate",
  "Private Equity Associate",
  "Corporate Attorney",
  "Mergers & Acquisitions Associate",
  "Capital Markets Associate",
  "Finance Associate",
  "Funds Associate",
] as const;

const IN_HOUSE_TITLE_VARIANTS = [
  "General Counsel",
  "Corporate Counsel",
  "Legal Counsel",
  "Legal Director",
] as const;

const LAW_FIRM_TITLE_VARIANTS = [
  "Partner",
  "Senior Associate",
  "Associate",
  "Attorney",
  ...BIGLAW_ASSOCIATE_TITLE_VARIANTS,
] as const;

const GENERIC_LEGAL_TITLE_VARIANTS = [
  "Lawyer",
  "Attorney",
  "Counsel",
] as const;

const DEFAULT_BIGLAW_FIRMS = [
  "Kirkland & Ellis",
  "Latham & Watkins",
  "Skadden",
  "Sullivan & Cromwell",
  "Davis Polk",
];

function legalCriteriaHaystack(criteria: ExtractedCriteria): string {
  return [
    criteria.jobTitle,
    ...criteria.skills,
    ...criteria.required_skills,
    ...criteria.preferred_skills,
    ...criteria.keywords,
    ...criteria.industries,
  ].join(" ");
}

export function detectLegalEmployerIntent(
  criteria: ExtractedCriteria,
): LegalEmployerIntent {
  const haystack = legalCriteriaHaystack(criteria);
  const lawFirmSignals = LAW_FIRM_INTENT_PATTERN.test(haystack);
  const inHouseSignals = IN_HOUSE_INTENT_PATTERN.test(haystack);

  if (lawFirmSignals && !inHouseSignals) return "law_firm";
  if (inHouseSignals && !lawFirmSignals) return "in_house";

  if (lawFirmSignals && inHouseSignals) {
    if (IN_HOUSE_INTENT_PATTERN.test(criteria.jobTitle)) return "in_house";
    if (LAW_FIRM_INTENT_PATTERN.test(criteria.jobTitle)) return "law_firm";
    return "law_firm";
  }

  return "balanced";
}

function buildBigLawAssociateTitles(practiceAreas: string[]): string[] {
  const titles = new Set<string>(BIGLAW_ASSOCIATE_TITLE_VARIANTS);
  const practiceText = practiceAreas.join(" ");

  if (/m&a|mergers/i.test(practiceText)) {
    titles.add("M&A Associate");
    titles.add("Mergers & Acquisitions Associate");
  }
  if (/corporate/i.test(practiceText)) {
    titles.add("Corporate Associate");
    titles.add("Corporate Attorney");
  }
  if (/private equity|pe\b/i.test(practiceText)) {
    titles.add("Private Equity Associate");
  }
  if (/capital markets/i.test(practiceText)) {
    titles.add("Capital Markets Associate");
  }
  if (/finance|banking/i.test(practiceText)) {
    titles.add("Finance Associate");
  }
  if (/funds/i.test(practiceText)) {
    titles.add("Funds Associate");
  }

  return [...titles].slice(0, 8);
}

export function buildLegalTitleVariants(
  jobTitle: string,
  intent: LegalEmployerIntent = "balanced",
  practiceAreas: string[] = [],
): string[] {
  const base = stripSeniorityFromTitle(jobTitle);
  const variants = new Set<string>();

  if (intent === "law_firm") {
    for (const variant of LAW_FIRM_TITLE_VARIANTS) {
      variants.add(variant);
    }
    for (const variant of buildBigLawAssociateTitles(practiceAreas)) {
      variants.add(variant);
    }
  } else if (intent === "in_house") {
    for (const variant of IN_HOUSE_TITLE_VARIANTS) {
      variants.add(variant);
    }
    for (const variant of GENERIC_LEGAL_TITLE_VARIANTS) {
      variants.add(variant);
    }
  } else {
    for (const variant of GENERIC_LEGAL_TITLE_VARIANTS) {
      variants.add(variant);
    }
    for (const variant of IN_HOUSE_TITLE_VARIANTS) {
      variants.add(variant);
    }
    for (const variant of buildBigLawAssociateTitles(practiceAreas).slice(0, 4)) {
      variants.add(variant);
    }
  }

  if (base && base !== "Role from job description") {
    variants.add(base);
    if (/counsel/i.test(base)) {
      variants.add("Legal Counsel");
      variants.add("Corporate Counsel");
    }
    if (/associate/i.test(base) && intent !== "in_house") {
      for (const variant of buildBigLawAssociateTitles(practiceAreas).slice(0, 4)) {
        variants.add(variant);
      }
    }
  }

  return [...variants].slice(0, 10);
}

const PRACTICE_AREA_KEYWORDS = [
  "Litigation",
  "Corporate",
  "M&A",
  "Employment",
  "Intellectual Property",
  "IP",
  "Real Estate",
  "Tax",
  "Regulatory",
  "Privacy",
  "Data Privacy",
  "Commercial",
  "Banking",
  "Finance",
  "Antitrust",
  "Immigration",
  "Environmental",
  "Healthcare",
  "Securities",
];

function pickPracticeAreas(criteria: ExtractedCriteria, keywords: string[]): string[] {
  const pool = [
    criteria.jobTitle,
    ...criteria.industries,
    ...criteria.skills,
    ...criteria.required_skills,
    ...criteria.preferred_skills,
    ...keywords,
  ]
    .join(" ");

  const matched = PRACTICE_AREA_KEYWORDS.filter((area) =>
    new RegExp(`\\b${area.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(pool),
  );

  if (matched.length > 0) return matched.slice(0, 3);

  const industry = criteria.industries.find(Boolean);
  if (industry) return [industry];

  return ["Corporate"];
}

function pickLegalLocation(criteria: ExtractedCriteria, keywords: string[]): string {
  const locations = pickLocationKeywords(criteria, keywords);
  const city = locations.find(
    (loc) => !/^(Remote|LATAM|Hybrid|United States|USA)$/i.test(loc),
  );
  return city ?? locations[0] ?? "United States";
}

function pickLawFirms(criteria: ExtractedCriteria): string[] {
  return (criteria.target_companies ?? []).filter(Boolean).slice(0, 5);
}

function resolveSearchFirms(
  criteria: ExtractedCriteria,
  intent: LegalEmployerIntent,
): string[] {
  const targetFirms = pickLawFirms(criteria);
  if (targetFirms.length > 0) return targetFirms;
  if (intent === "law_firm") return DEFAULT_BIGLAW_FIRMS.slice(0, 3);
  return [];
}

function buildLawFirmBioSearches(
  firms: string[],
  practiceGroup: string,
  location: string,
  associateTitles: string[],
): SourcingSearch[] {
  const titleGroup =
    orGroup(associateTitles.slice(0, 4)) ||
    '("lawyer" OR "attorney" OR "partner" OR "associate")';

  return firms.slice(0, 5).map((firm) => ({
    section: LEGAL_SOURCING_SECTION,
    searchLabel: `Law Firm Bio Search — ${firm}`,
    sourceType: "Law Firm Bios",
    query: compact([
      titleGroup,
      '("bio" OR "profile" OR "team" OR "attorneys" OR "lawyers")',
      practiceGroup,
      quote(firm),
      quote(location),
      "-site:linkedin.com",
    ]),
  }));
}

function buildCommonLegalSearches(
  practiceGroup: string,
  location: string,
  firms: string[],
): SourcingSearch[] {
  return [
    {
      section: LEGAL_SOURCING_SECTION,
      searchLabel: "Bar Association Search",
      sourceType: "Bar Association",
      query: compact([
        '("attorney" OR "lawyer")',
        '("bar association" OR "state bar" OR "bar profile")',
        practiceGroup,
        quote(location),
      ]),
    },
    {
      section: LEGAL_SOURCING_SECTION,
      searchLabel: "Legal Directory Search",
      sourceType: "Legal Directories",
      query: compact([
        "(site:martindale.com OR site:avvo.com OR site:lawyers.com OR site:findlaw.com)",
        '("lawyer" OR "attorney")',
        practiceGroup,
        quote(location),
      ]),
    },
    {
      section: LEGAL_SOURCING_SECTION,
      searchLabel: "Chambers Search",
      sourceType: "Chambers",
      query: compact([
        "site:chambers.com",
        '("lawyer" OR "attorney" OR "partner")',
        practiceGroup,
        quote(location),
      ]),
    },
    {
      section: LEGAL_SOURCING_SECTION,
      searchLabel: "Legal 500 Search",
      sourceType: "Legal 500",
      query: compact([
        "site:legal500.com",
        '("lawyer" OR "attorney" OR "partner")',
        practiceGroup,
        quote(location),
      ]),
    },
    {
      section: LEGAL_SOURCING_SECTION,
      searchLabel: "Super Lawyers Search",
      sourceType: "Super Lawyers",
      query: compact([
        "site:superlawyers.com",
        '("attorney" OR "lawyer")',
        practiceGroup,
        quote(location),
      ]),
    },
    {
      section: LEGAL_SOURCING_SECTION,
      searchLabel: "Justia Search",
      sourceType: "Justia",
      query: compact([
        "site:justia.com/lawyers",
        '("lawyer" OR "attorney")',
        practiceGroup,
        quote(location),
      ]),
    },
    {
      section: LEGAL_SOURCING_SECTION,
      searchLabel: "General Web Legal Search",
      sourceType: "Google Broad",
      query: compact([
        '("lawyer" OR "attorney" OR "counsel")',
        practiceGroup,
        firms.length > 0 ? orGroup(firms) : "",
        quote(location),
      ]),
    },
  ];
}

function generateLegalSearches(criteria: ExtractedCriteria): SourcingSearch[] {
  const keywords = collectSearchKeywords(criteria);
  const intent = detectLegalEmployerIntent(criteria);
  const practiceAreas = pickPracticeAreas(criteria, keywords);
  const location = pickLegalLocation(criteria, keywords);
  const firms = resolveSearchFirms(criteria, intent);
  const titleVariants = buildLegalTitleVariants(
    criteria.jobTitle,
    intent,
    practiceAreas,
  );
  const bigLawAssociateTitles = buildBigLawAssociateTitles(practiceAreas);
  const primaryTitles = titleVariants.slice(0, 4);
  const practiceGroup = orGroup(practiceAreas);
  const titleGroup = orGroup(primaryTitles);
  const bigLawTitleGroup = orGroup([
    "Corporate Associate",
    "M&A Associate",
    "Private Equity Associate",
  ]);
  const amLawTitleGroup = orGroup(["Corporate Associate", "M&A Associate"]);
  const firmGroup = firms.length > 0 ? orGroup(firms) : "";

  const linkedInBigLawAssociateSearch: SourcingSearch = {
    section: LEGAL_SOURCING_SECTION,
    searchLabel: "LinkedIn BigLaw Associate Search",
    sourceType: "LinkedIn X-Ray",
    query: compact([
      "site:linkedin.com/in",
      bigLawTitleGroup,
      firmGroup,
      quote(location),
    ]),
  };

  const amLawVaultSearch: SourcingSearch = {
    section: LEGAL_SOURCING_SECTION,
    searchLabel: "AmLaw/Vault Search",
    sourceType: "AmLaw/Vault",
    query: compact([
      amLawTitleGroup,
      '("Vault 100" OR "AmLaw 100")',
      quote(location),
    ]),
  };

  const linkedInLawFirmSearch: SourcingSearch = {
    section: LEGAL_SOURCING_SECTION,
    searchLabel: "LinkedIn Law Firm Search",
    sourceType: "LinkedIn X-Ray",
    query: compact([
      "site:linkedin.com/in",
      orGroup(bigLawAssociateTitles.slice(0, 4)),
      firmGroup,
      quote(location),
    ]),
  };

  const linkedInLegalTitleSearch: SourcingSearch = {
    section: LEGAL_SOURCING_SECTION,
    searchLabel: "LinkedIn Legal Title Search",
    sourceType: "LinkedIn X-Ray",
    query: compact([
      "site:linkedin.com/in",
      titleGroup,
      practiceGroup,
      quote(location),
    ]),
  };

  const linkedInInHouseSearch: SourcingSearch = {
    section: LEGAL_SOURCING_SECTION,
    searchLabel: "LinkedIn In-House Counsel Search",
    sourceType: "LinkedIn X-Ray",
    query: compact([
      "site:linkedin.com/in",
      orGroup([...IN_HOUSE_TITLE_VARIANTS]),
      practiceGroup,
      quote(location),
    ]),
  };

  const firmBioSearches = buildLawFirmBioSearches(
    firms,
    practiceGroup,
    location,
    bigLawAssociateTitles,
  );
  const commonSearches = buildCommonLegalSearches(practiceGroup, location, firms);

  if (intent === "law_firm") {
    return [
      linkedInBigLawAssociateSearch,
      amLawVaultSearch,
      ...(firms.length > 0 ? [linkedInLawFirmSearch] : []),
      ...firmBioSearches,
      linkedInLegalTitleSearch,
      ...commonSearches,
      linkedInInHouseSearch,
    ];
  }

  if (intent === "in_house") {
    return [
      linkedInInHouseSearch,
      linkedInLegalTitleSearch,
      ...commonSearches,
      ...(firms.length > 0 ? firmBioSearches : []),
    ];
  }

  return [
    linkedInLegalTitleSearch,
    linkedInInHouseSearch,
    linkedInBigLawAssociateSearch,
    amLawVaultSearch,
    ...(firms.length > 0 ? [linkedInLawFirmSearch] : []),
    ...firmBioSearches,
    ...commonSearches,
  ];
}

function generateSalesSearches(criteria: ExtractedCriteria): SourcingSearch[] {
  const keywords = collectSearchKeywords(criteria);
  const skills = pickTechSkills(keywords);
  const skill1 = skills[0] ?? criteria.industries[0] ?? "SaaS";
  const title = buildFullTitle(criteria);
  const location = pickLocationKeywords(criteria, keywords)[0] ?? "United States";
  const companies = (criteria.target_companies ?? []).slice(0, 2);

  const searches: SourcingSearch[] = [
    {
      searchLabel: "LinkedIn X-Ray Search",
      sourceType: "LinkedIn X-Ray",
      query: compact([
        "site:linkedin.com/in",
        quote(title),
        quote(skill1),
        quote(location),
      ]),
    },
    {
      searchLabel: "The Org Search",
      sourceType: "The Org",
      query: compact([
        "site:theorg.com",
        quote(criteria.jobTitle),
        quote(skill1),
      ]),
    },
    {
      searchLabel: "Google Broad Search",
      sourceType: "Google Broad",
      query: compact([
        quote(title),
        quote(skill1),
        ...companies.map(quote),
        quote(location),
      ]),
    },
    {
      searchLabel: "LinkedIn Company Search",
      sourceType: "LinkedIn Profiles",
      query: compact([
        "site:linkedin.com/in",
        quote(criteria.jobTitle),
        ...companies.map(quote),
        quote(location),
      ]),
    },
  ];

  if (isExecutiveLevel(criteria.seniority)) {
    searches.push({
      searchLabel: "Crunchbase Search",
      sourceType: "Crunchbase",
      query: compact([
        "site:crunchbase.com/person",
        quote(criteria.jobTitle),
        quote(skill1),
      ]),
    });
  }

  return searches;
}

function generateGeneralSearches(criteria: ExtractedCriteria): SourcingSearch[] {
  const keywords = collectSearchKeywords(criteria);
  const skills = pickTechSkills(keywords);
  const skill1 = skills[0] ?? criteria.industries[0] ?? "professional";
  const title = buildFullTitle(criteria);
  const location = pickLocationKeywords(criteria, keywords)[0] ?? "United States";

  const searches: SourcingSearch[] = [
    {
      searchLabel: "LinkedIn X-Ray Search",
      sourceType: "LinkedIn X-Ray",
      query: compact([
        "site:linkedin.com/in",
        quote(title),
        quote(skill1),
        quote(location),
      ]),
    },
    {
      searchLabel: "The Org Search",
      sourceType: "The Org",
      query: compact([
        "site:theorg.com",
        quote(criteria.jobTitle),
        quote(skill1),
      ]),
    },
    {
      searchLabel: "Google Broad Search",
      sourceType: "Google Broad",
      query: compact([quote(title), quote(skill1), quote(location)]),
    },
    {
      searchLabel: "LinkedIn Skills Search",
      sourceType: "LinkedIn Profiles",
      query: compact([
        "site:linkedin.com/in",
        quote(criteria.jobTitle),
        ...skills.slice(0, 2).map(quote),
        quote(location),
      ]),
    },
  ];

  if (isExecutiveLevel(criteria.seniority)) {
    searches.push({
      searchLabel: "Crunchbase Search",
      sourceType: "Crunchbase",
      query: compact([
        "site:crunchbase.com/person",
        quote(criteria.jobTitle),
        quote(skill1),
      ]),
    });
  }

  return searches;
}

export function generateSearches(
  criteria: ExtractedCriteria,
  sourcingMode: SourcingMode = DEFAULT_SOURCING_MODE,
): SourcingSearch[] {
  let searches: SourcingSearch[];
  switch (sourcingMode) {
    case "engineering":
      searches = generateEngineeringSearches(criteria);
      break;
    case "legal":
      searches = generateLegalSearches(criteria);
      break;
    case "general":
    default:
      searches = generateGeneralSearches(criteria);
      break;
  }

  return searches.map((search) => ({
    ...search,
    query: search.query.replace(/\s+/g, " ").trim(),
  }));
}

/** Auto-detect role category for hints and legacy callers. */
export function generateSearchesWithAutoDetect(
  criteria: ExtractedCriteria,
): SourcingSearch[] {
  const category = detectRoleCategory(criteria);

  let searches: SourcingSearch[];
  switch (category) {
    case "recruiting":
      searches = generateRecruitingSearches(criteria);
      break;
    case "engineering":
      searches = generateEngineeringSearches(criteria);
      break;
    case "sales":
      searches = generateSalesSearches(criteria);
      break;
    default:
      searches = generateGeneralSearches(criteria);
  }

  return searches.map((search) => ({
    ...search,
    query: search.query.replace(/\s+/g, " ").trim(),
  }));
}

export function groupSearchesBySection(
  searches: SourcingSearch[],
): { section: string | null; searches: SourcingSearch[] }[] {
  const groups: { section: string | null; searches: SourcingSearch[] }[] = [];
  const sectionOrder: (string | null)[] = [];

  for (const search of searches) {
    const section = search.section ?? null;
    let group = groups.find((g) => g.section === section);
    if (!group) {
      group = { section, searches: [] };
      groups.push(group);
      sectionOrder.push(section);
    }
    group.searches.push(search);
  }

  return groups;
}
