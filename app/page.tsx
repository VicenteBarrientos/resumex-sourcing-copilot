"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { CollapsibleSection } from "@/components/CollapsibleSection";
import { ThemeToggle } from "@/components/ThemeToggle";
import {
  COLLAPSIBLE_SECTION_KEYS,
} from "@/lib/collapsible-sections";
import { formatCredits } from "@/lib/format-credits";
import {
  CANDIDATE_STATUSES,
  exportProfilesToCsv,
  RECOMMENDED_ACTIONS,
  type CandidateProfile,
  type CandidateStatus,
  type ExtractedCriteria,
  type RecommendedAction,
} from "@/lib/candidates";
import {
  deleteProject,
  formatProjectDate,
  generateProjectId,
  getAllProjects,
  saveProject,
  type SavedProject,
  type SourcingSearch,
} from "@/lib/projects";
import { parseManualImport } from "@/lib/manual-import";
import type { DiscoveryResult, SearchPartitionStats } from "@/lib/candidate-validation";
import {
  buildExportSummary,
  filterCandidatesForExport,
  type ExportMode,
} from "@/lib/candidate-export";
import { applyProfileIntelligenceToCandidates } from "@/lib/profile-intelligence";
import {
  normalizeExtractedCriteria,
} from "@/lib/jd-parse";
import {
  generateSearches,
  groupSearchesBySection,
} from "@/lib/search-generator";
import {
  applySearchPreset,
  estimateSearchCost,
  filterSelectedSearches,
  getAllSearchIds,
  getSearchId,
  type SearchEffectiveness,
  type SearchSelectionPreset,
} from "@/lib/search-cost";
import {
  DEFAULT_SOURCING_MODE,
  detectSourcingModeHint,
  getSourcingModeLabel,
  normalizeSourcingMode,
  SOURCING_MODES,
  type SourcingMode,
} from "@/lib/sourcing-modes";

// --- Types ---

interface ParseResult {
  criteria: ExtractedCriteria;
  searches: SourcingSearch[];
}

// --- Parsing constants ---

const SENIORITY_PATTERNS: { pattern: RegExp; label: string }[] = [
  { pattern: /\bmid[- ]level\b/i, label: "Mid-Level" },
  { pattern: /\bintern\b/i, label: "Intern" },
  { pattern: /\b(?:chief|cto|ceo|cfo|coo|cmo)\b/i, label: "Executive" },
  { pattern: /\bvice president\b|\bvp\b/i, label: "VP" },
  { pattern: /\bdirector\b/i, label: "Director" },
  { pattern: /\bhead of\b/i, label: "Head of" },
  { pattern: /\bprincipal\b/i, label: "Principal" },
  { pattern: /\bstaff\b/i, label: "Staff" },
  { pattern: /\bsenior\b/i, label: "Senior" },
  { pattern: /\blead\b/i, label: "Lead" },
  { pattern: /\bmanager\b/i, label: "Manager" },
  { pattern: /\bassociate\b/i, label: "Associate" },
  { pattern: /\bjunior\b|\bjr\.?\b/i, label: "Junior" },
  { pattern: /\bentry[- ]level\b/i, label: "Entry Level" },
];

const INDUSTRY_KEYWORDS = [
  "Retail Media",
  "Ad Tech",
  "Advertising",
  "E-commerce",
  "SaaS",
  "Healthcare",
  "Finance",
  "Fintech",
  "Manufacturing",
  "Technology",
  "Cybersecurity",
  "Biotech",
  "Pharmaceutical",
  "Automotive",
  "Real Estate",
  "Media",
  "Telecommunications",
  "Energy",
  "Consulting",
  "Insurance",
  "Education",
  "Logistics",
  "Supply Chain",
];

const SKILL_KEYWORDS = [
  "Sales",
  "Marketing",
  "Business Development",
  "Account Management",
  "Python",
  "JavaScript",
  "TypeScript",
  "React",
  "Node.js",
  "AWS",
  "Azure",
  "GCP",
  "SQL",
  "Data Analysis",
  "Machine Learning",
  "Product Management",
  "Project Management",
  "Agile",
  "Scrum",
  "CRM",
  "Salesforce",
  "HubSpot",
  "SEO",
  "SEM",
  "PPC",
  "Programmatic",
  "DSP",
  "SSP",
  "Retail Media",
  "Brand Partnerships",
  "Revenue Operations",
  "Go-to-Market",
  "Negotiation",
  "Leadership",
  "Strategy",
  "Analytics",
  "Tableau",
  "Power BI",
  "Excel",
];

const US_LOCATIONS = [
  "United States",
  "USA",
  "U.S.",
  "Remote",
  "Hybrid",
  "New York",
  "San Francisco",
  "Los Angeles",
  "Chicago",
  "Austin",
  "Seattle",
  "Boston",
  "Denver",
  "Atlanta",
  "Dallas",
  "Miami",
  "Washington DC",
  "California",
  "Texas",
  "Florida",
  "New York",
  "Washington",
  "Colorado",
  "Georgia",
  "Illinois",
  "Massachusetts",
  "Virginia",
  "North Carolina",
  "Pennsylvania",
  "Ohio",
  "Michigan",
  "New Jersey",
  "Arizona",
  "Oregon",
  "Tennessee",
  "Maryland",
  "Minnesota",
  "Missouri",
  "Indiana",
  "Wisconsin",
  "Connecticut",
  "Utah",
  "Nevada",
  "South Carolina",
  "Kentucky",
  "Louisiana",
  "Alabama",
  "Iowa",
  "Oklahoma",
  "Arkansas",
  "Kansas",
  "Nebraska",
  "New Mexico",
  "Idaho",
  "Hawaii",
  "New Hampshire",
  "Maine",
  "Montana",
  "Rhode Island",
  "Delaware",
  "South Dakota",
  "North Dakota",
  "Alaska",
  "Vermont",
  "Wyoming",
  "West Virginia",
];

const TITLE_ROLE_PATTERNS = [
  /(?:job title|position title|role title|title)[:\s]+([^\n]+)/i,
  /(?:we are (?:seeking|looking for|hiring)|seeking|hiring)[:\s]+(?:a|an)?\s*([^\n.]{5,80})/i,
  /(?:position|role)[:\s]+([^\n]+)/i,
  /^([A-Z][A-Za-z0-9\s/&,\-]{4,70})$/m,
];

// --- Parsing helpers ---

function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function extractSeniority(text: string): string {
  for (const { pattern, label } of SENIORITY_PATTERNS) {
    if (pattern.test(text)) return label;
  }
  return "Not detected";
}

function cleanJobTitle(title: string): string {
  let cleaned = normalizeWhitespace(title);
  cleaned = cleaned.split(
    /\s+(?:to join|who will|that will|responsible for|for our|for the|we are|our team)/i,
  )[0].trim();
  cleaned = cleaned.replace(/[.,;:]+$/, "");

  const roleMatch = cleaned.match(
    /\b((?:Mid[- ]Level|Senior|Junior|Staff|Principal|Lead|Associate|Intern)\s+(?:[A-Za-z]+\s+){0,3}(?:Engineer|Developer|Designer|Analyst|Manager|Director|Specialist|Architect|Scientist|Administrator|Consultant|Representative|Coordinator|Sales|Marketer))\b/i,
  );
  if (roleMatch?.[1]) {
    return normalizeWhitespace(roleMatch[1]);
  }

  if (cleaned.length > 60) {
    const short = cleaned.match(
      /\b((?:Mid[- ]Level|Senior|Junior|Staff|Principal|Lead)\s+[A-Za-z]+(?:\s+[A-Za-z]+){0,3})/i,
    );
    if (short?.[1]) return normalizeWhitespace(short[1]);
  }

  return cleaned;
}

function extractJobTitle(text: string, seniority: string): string {
  const midLevelMatch = text.match(
    /\b(Mid[- ]Level\s+(?:Software\s+)?Engineer)\b/i,
  );
  if (midLevelMatch?.[1]) {
    return cleanJobTitle(midLevelMatch[1]);
  }

  for (const pattern of TITLE_ROLE_PATTERNS) {
    const match = text.match(pattern);
    if (match?.[1]) {
      const title = cleanJobTitle(match[1].replace(/[.!]+$/, ""));
      if (title.length >= 4 && title.length <= 80) return title;
    }
  }

  const roleMatch = text.match(
    /\b((?:Mid[- ]Level|Senior|Lead|Principal|Staff|Associate|Junior|Director|Manager|Head of|VP|Vice President|Chief)\s+(?:of\s+)?[A-Za-z][A-Za-z\s/&,\-]{2,50})/i,
  );
  if (roleMatch?.[1]) {
    return cleanJobTitle(roleMatch[1]);
  }

  const firstLine = text.split("\n").find((line) => line.trim().length > 0)?.trim();
  if (
    firstLine &&
    firstLine.length <= 80 &&
    !firstLine.toLowerCase().includes("description") &&
    !firstLine.toLowerCase().includes("about")
  ) {
    return cleanJobTitle(firstLine);
  }

  return seniority !== "Not detected"
    ? `${mapLocalSeniority(seniority)} Professional`
    : "Role from job description";
}

function extractLocation(text: string): string {
  const locationLabel = text.match(
    /(?:location|based in|office location|work location)[:\s]+([^\n]+)/i,
  );
  if (locationLabel?.[1]) {
    return normalizeWhitespace(locationLabel[1].replace(/[.!]+$/, ""));
  }

  const found: string[] = [];
  for (const loc of US_LOCATIONS) {
    const regex = new RegExp(`\\b${loc.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
    if (regex.test(text) && !found.includes(loc)) {
      found.push(loc);
    }
  }

  if (found.includes("Remote")) return "Remote";
  if (found.includes("United States") || found.includes("USA") || found.includes("U.S.")) {
    const city = found.find(
      (l) => !["United States", "USA", "U.S.", "Remote", "Hybrid"].includes(l),
    );
    return city ? `${city}, United States` : "United States";
  }

  return found[0] ?? "Not detected";
}

function extractIndustries(text: string): string[] {
  const found = INDUSTRY_KEYWORDS.filter((industry) => {
    const regex = new RegExp(
      `\\b${industry.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`,
      "i",
    );
    return regex.test(text);
  });

  if (found.length > 0) return [...new Set(found)].slice(0, 4);

  const industrySection = text.match(
    /(?:industry|sector|vertical)[:\s]+([^\n]+)/i,
  );
  if (industrySection?.[1]) {
    return [normalizeWhitespace(industrySection[1])];
  }

  return ["General"];
}

const PREFERRED_ONLY_KEYWORDS = ["AWS", "Azure", "GCP", "SaaS"];

const COMPANY_STOPWORDS = new Set([
  "location",
  "about",
  "role",
  "mid",
  "we",
  "the",
  "our",
  "your",
  "team",
  "company",
  "job",
  "description",
  "requirements",
  "qualifications",
  "responsibilities",
  "preferred",
  "nice",
  "have",
  "must",
  "essential",
  "key",
  "benefits",
  "engineering",
  "product",
  "software",
  "united",
  "states",
  "remote",
  "hybrid",
  "director",
  "manager",
  "senior",
  "sales",
  "marketing",
]);

function extractYearsExperience(text: string): string {
  const patterns = [
    /\b(\d+\+\s*years?(?:\s+of\s+(?:[\w\s/+-]+?\s+)?experience)?)\b/i,
    /\b(\d+\s*[-–—]\s*\d+\+?\s*years?(?:\s+of\s+experience)?)\b/i,
    /\b(at least|minimum of)\s+(\d+\+?\s*years?(?:\s+of\s+experience)?)\b/i,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) {
      return normalizeWhitespace(match[1] ?? match[2] ?? match[0]);
    }
  }

  return "Not stated";
}

function extractSkillSections(text: string): {
  requiredText: string;
  preferredText: string;
} {
  const preferredMatch = text.match(
    /(?:nice to have|preferred qualifications?|bonus points?|desired skills?|preferred skills?)[:\s]*([\s\S]*?)$/i,
  );
  const preferredText = preferredMatch?.[1]?.trim() ?? "";

  const requiredMatch = text.match(
    /(?:requirements|qualifications|must have|required skills?|minimum qualifications|what you'll bring|what we need)[:\s]*([\s\S]*?)(?=nice to have|preferred qualifications?|bonus points?|desired skills?|preferred skills?|$)/i,
  );
  const requiredText = requiredMatch?.[1]?.trim() || text;

  return { requiredText, preferredText };
}

function matchSkillKeywords(blockText: string, keywords: string[]): string[] {
  const found: string[] = [];
  for (const skill of keywords) {
    const regex = new RegExp(
      `\\b${skill.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`,
      "i",
    );
    if (regex.test(blockText)) found.push(skill);
  }
  return found;
}

function extractSkillsFromBlock(
  blockText: string,
  industries: string[],
  includeIndustries: boolean,
): string[] {
  const skills = new Set<string>(matchSkillKeywords(blockText, SKILL_KEYWORDS));

  if (includeIndustries) {
    for (const industry of industries) {
      if (industry !== "General") skills.add(industry);
    }
  }

  const bullets = blockText.match(/[-•*]\s*([^\n]+)/g);
  bullets?.forEach((bullet) => {
    const cleaned = bullet.replace(/^[-•*]\s*/, "").trim();
    const phrase = cleaned.split(/[.;:]/)[0]?.trim();
    if (phrase && phrase.length >= 3 && phrase.length <= 40) {
      skills.add(phrase);
    }
  });

  return [...skills];
}

function extractSkillsSplit(
  text: string,
  industries: string[],
): { required: string[]; preferred: string[] } {
  const { requiredText, preferredText } = extractSkillSections(text);

  let required = extractSkillsFromBlock(requiredText, industries, true);
  let preferred = extractSkillsFromBlock(preferredText, industries, false);

  for (const skill of PREFERRED_ONLY_KEYWORDS) {
    const inPreferred =
      preferredText.length > 0 &&
      matchSkillKeywords(preferredText, [skill]).length > 0;

    if (inPreferred) {
      preferred = [...new Set([...preferred, skill])];
      required = required.filter((s) => s.toLowerCase() !== skill.toLowerCase());
    }
  }

  if (required.length === 0 && preferred.length === 0) {
    required = extractSkillsFromBlock(text, industries, true).slice(0, 8);
  }

  return {
    required: required.slice(0, 8),
    preferred: preferred.slice(0, 8),
  };
}

function isInvalidCompanyName(name: string): boolean {
  const normalized = name.trim().toLowerCase();
  if (normalized.length < 2 || normalized.length > 40) return true;
  if (COMPANY_STOPWORDS.has(normalized)) return true;
  return normalized.split(/\s+/).every((word) => COMPANY_STOPWORDS.has(word));
}

function extractCompanyNames(text: string): string[] {
  const companies = new Set<string>();

  const patterns = [
    /\b(?:at|with|from|join)\s+([A-Z][A-Za-z0-9& .'-]{2,40}?)(?:[,.\n;]|$|\s+(?:and|or)\b)/gi,
    /\b(?:clients?|customers?|partners?)[:\s]+([A-Z][A-Za-z0-9& .,'-]{2,60})/gi,
  ];

  for (const pattern of patterns) {
    let match: RegExpExecArray | null;
    const regex = new RegExp(pattern.source, pattern.flags);
    while ((match = regex.exec(text)) !== null) {
      const raw = match[1]
        .split(/\s+(?:and|or)\s+/i)[0]
        .trim();
      if (!isInvalidCompanyName(raw)) {
        companies.add(raw);
      }
    }
  }

  return [...companies].slice(0, 4);
}

function mapLocalSeniority(label: string): string {
  const mapping: Record<string, string> = {
    Intern: "Intern",
    Junior: "Junior",
    "Mid-Level": "Mid-Level",
    Senior: "Senior",
    Staff: "Staff",
    Principal: "Principal",
    Director: "Director",
    VP: "VP",
    Executive: "C-Level",
    "Head of": "Director",
    Lead: "Senior",
    Associate: "Junior",
    "Entry Level": "Junior",
  };

  if (label === "Not detected") return "Not stated";
  return mapping[label] ?? "Not stated";
}

function parseJobDescription(text: string): ParseResult {
  const seniorityRaw = extractSeniority(text);
  const industries = extractIndustries(text);
  const location = extractLocation(text);
  const companies = extractCompanyNames(text);
  const { required, preferred } = extractSkillsSplit(text, industries);
  const combinedSkills = [...required, ...preferred].filter(
    (skill, index, arr) => arr.indexOf(skill) === index,
  );
  const criteria: ExtractedCriteria = {
    jobTitle: extractJobTitle(text, seniorityRaw),
    location,
    locations: location !== "Not detected" ? [location] : [],
    skills: combinedSkills,
    required_skills: required,
    preferred_skills: preferred,
    seniority: mapLocalSeniority(seniorityRaw),
    industries,
    target_companies: companies,
    years_experience: extractYearsExperience(text),
    keywords: [],
    parse_source: "local",
  };
  const searches = generateSearches(criteria, DEFAULT_SOURCING_MODE);

  return { criteria, searches };
}

function exportToCsv(searches: SourcingSearch[]): void {
  const date = new Date().toISOString().split("T")[0];
  const header = "Search Query,Source Type,Date Generated";
  const rows = searches.map((s) => {
    const escaped = `"${s.query.replace(/"/g, '""')}"`;
    return `${escaped},"${s.sourceType}","${date}"`;
  });
  const csv = [header, ...rows].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `resumex-sourcing-searches-${date}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

// --- UI ---

export default function Home() {
  const [projectName, setProjectName] = useState("");
  const [sourcingMode, setSourcingMode] = useState<SourcingMode>(DEFAULT_SOURCING_MODE);
  const [loadedProjectId, setLoadedProjectId] = useState<string | null>(null);
  const [savedProjects, setSavedProjects] = useState<SavedProject[]>([]);
  const [saveConfirmation, setSaveConfirmation] = useState(false);
  const [jobDescription, setJobDescription] = useState("");
  const [result, setResult] = useState<ParseResult | null>(null);
  const [copiedIndex, setCopiedIndex] = useState<number | string | "all" | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [candidates, setCandidates] = useState<CandidateProfile[]>([]);
  const [discoveryResults, setDiscoveryResults] = useState<DiscoveryResult[]>([]);
  const [searchStats, setSearchStats] = useState<SearchPartitionStats | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [isRanking, setIsRanking] = useState(false);
  const [rankError, setRankError] = useState<string | null>(null);
  const [isEnriching, setIsEnriching] = useState(false);
  const [enrichError, setEnrichError] = useState<string | null>(null);
  const [enrichProgress, setEnrichProgress] = useState<string | null>(null);
  const [manualImportText, setManualImportText] = useState("");
  const [importMessage, setImportMessage] = useState<string | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [minScore, setMinScore] = useState(0);
  const [actionFilter, setActionFilter] = useState<RecommendedAction | "All">(
    "All",
  );
  const [statusFilter, setStatusFilter] = useState<CandidateStatus | "All">(
    "All",
  );
  const [selectedSearchIds, setSelectedSearchIds] = useState<Set<string>>(
    new Set(),
  );
  const [searchEffectiveness, setSearchEffectiveness] = useState<
    SearchEffectiveness[]
  >([]);
  const [generatedDateLabel, setGeneratedDateLabel] = useState<string | null>(
    null,
  );

  useEffect(() => {
    if (!result) {
      setGeneratedDateLabel(null);
      return;
    }
    setGeneratedDateLabel(
      new Date().toLocaleDateString("en-US", { dateStyle: "medium" }),
    );
  }, [result]);

  const generatedDate = generatedDateLabel;

  const modeHint = useMemo(() => {
    if (!jobDescription.trim() && !result?.criteria) return null;
    const criteria =
      result?.criteria ??
      ({
        jobTitle: "",
        location: "Not detected",
        locations: [],
        skills: [],
        required_skills: [],
        preferred_skills: [],
        seniority: "Not stated",
        industries: [],
        target_companies: [],
        years_experience: "Not stated",
        keywords: [],
      } satisfies ExtractedCriteria);
    return detectSourcingModeHint(criteria, jobDescription);
  }, [result?.criteria, jobDescription]);

  const searchCostEstimate = useMemo(() => {
    if (!result?.searches.length) {
      return { items: [], selectedCount: 0, totalCredits: 0 };
    }
    return estimateSearchCost(result.searches, selectedSearchIds);
  }, [result?.searches, selectedSearchIds]);

  useEffect(() => {
    if (result?.searches.length) {
      setSelectedSearchIds(getAllSearchIds(result.searches));
    } else {
      setSelectedSearchIds(new Set());
    }
  }, [result?.searches]);

  const filteredCandidates = useMemo(() => {
    let list = [...candidates];

    if (minScore > 0) {
      list = list.filter((c) => (c.match_score ?? -1) >= minScore);
    }
    if (actionFilter !== "All") {
      list = list.filter((c) => c.recommended_action === actionFilter);
    }
    if (statusFilter !== "All") {
      list = list.filter((c) => c.status === statusFilter);
    }

    list.sort((a, b) => {
      const scoreA = a.match_score ?? -1;
      const scoreB = b.match_score ?? -1;
      return scoreB - scoreA;
    });

    return list;
  }, [candidates, minScore, actionFilter, statusFilter]);

  const hasRankings = useMemo(
    () => candidates.some((c) => c.match_score != null),
    [candidates],
  );

  const hasEnrichments = useMemo(
    () => candidates.some((c) => c.enrichment != null),
    [candidates],
  );

  useEffect(() => {
    setSavedProjects(getAllProjects());
  }, []);

  const refreshSavedProjects = useCallback(() => {
    setSavedProjects(getAllProjects());
  }, []);

  const handleSaveProject = useCallback(() => {
    if (!projectName.trim()) return;

    const now = new Date().toISOString();
    const projectId = loadedProjectId ?? generateProjectId();
    const existing = savedProjects.find((p) => p.project_id === projectId);

    const project: SavedProject = {
      project_id: projectId,
      project_name: projectName.trim(),
      job_description: jobDescription,
      sourcing_mode: sourcingMode,
      extracted_criteria: result?.criteria ?? null,
      generated_searches: result?.searches ?? [],
      candidate_results: candidates,
      filters: { minScore, actionFilter, statusFilter },
      created_at: existing?.created_at ?? now,
      updated_at: now,
    };

    saveProject(project);
    setLoadedProjectId(projectId);
    refreshSavedProjects();
    setSaveConfirmation(true);
    setTimeout(() => setSaveConfirmation(false), 2000);
  }, [
    projectName,
    loadedProjectId,
    savedProjects,
    jobDescription,
    result,
    candidates,
    sourcingMode,
    minScore,
    actionFilter,
    statusFilter,
    refreshSavedProjects,
  ]);

  const handleLoadProject = useCallback((project: SavedProject) => {
    const mode = normalizeSourcingMode(project.sourcing_mode);
    setLoadedProjectId(project.project_id);
    setProjectName(project.project_name);
    setJobDescription(project.job_description);
    setSourcingMode(mode);

    if (project.extracted_criteria) {
      const criteria = normalizeExtractedCriteria(project.extracted_criteria);
      const searches = generateSearches(criteria, mode);
      setResult({ criteria, searches });
      setHasSearched(true);
    } else {
      setResult(null);
      setHasSearched(!!project.job_description.trim());
    }

    setCandidates(project.candidate_results.map((c) => ({
      ...c,
      import_source:
        c.import_source ?? (c.search_query_used ? "Serper" : "Manual"),
    })));
    setMinScore(project.filters.minScore);
    setActionFilter(project.filters.actionFilter);
    setStatusFilter(project.filters.statusFilter);
    setCopiedIndex(null);
    setSearchError(null);
    setRankError(null);
    setEnrichError(null);
    setEnrichProgress(null);
    setIsSearching(false);
    setIsRanking(false);
    setIsEnriching(false);
  }, []);

  const handleDeleteProject = useCallback(
    (projectId: string) => {
      deleteProject(projectId);
      refreshSavedProjects();
      if (loadedProjectId === projectId) {
        setLoadedProjectId(null);
      }
    },
    [loadedProjectId, refreshSavedProjects],
  );

  const handleSourcingModeChange = useCallback(
    (mode: SourcingMode) => {
      setSourcingMode(mode);
      if (result?.criteria) {
        const searches = generateSearches(result.criteria, mode);
        setResult({
          criteria: result.criteria,
          searches,
        });
        setSelectedSearchIds(getAllSearchIds(searches));
        setSearchEffectiveness([]);
      }
    },
    [result?.criteria],
  );

  const handleFindCandidates = useCallback(async () => {
    if (!jobDescription.trim()) return;

    setIsParsing(true);
    setParseError(null);
    setCopiedIndex(null);
    setCandidates([]);
    setDiscoveryResults([]);
    setSearchStats(null);
    setSearchEffectiveness([]);
    setSearchError(null);
    setRankError(null);
    setEnrichError(null);
    setEnrichProgress(null);
    setImportMessage(null);
    setMinScore(0);
    setActionFilter("All");
    setStatusFilter("All");

    try {
      let criteria: ExtractedCriteria;
      let aiError: string | null = null;

      const response = await fetch("/api/parse-jd", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobDescription }),
      });

      const data = (await response.json()) as {
        criteria?: ExtractedCriteria;
        parse_source?: "ai";
        error?: string;
      };

      if (response.ok && data.criteria) {
        criteria = normalizeExtractedCriteria({
          ...data.criteria,
          parse_source: data.parse_source ?? "ai",
        });
      } else {
        aiError =
          data.error ??
          `AI parsing failed with status ${response.status}. Using local fallback.`;
        criteria = parseJobDescription(jobDescription).criteria;
      }

      setParseError(aiError);
      const searches = generateSearches(criteria, sourcingMode);
      setResult({ criteria, searches });
      setHasSearched(true);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "AI parsing request failed. Using local fallback.";
      setParseError(message);
      const criteria = parseJobDescription(jobDescription).criteria;
      const searches = generateSearches(criteria, sourcingMode);
      setResult({ criteria, searches });
      setHasSearched(true);
    } finally {
      setIsParsing(false);
    }
  }, [jobDescription, sourcingMode]);

  const handleClear = useCallback(() => {
    setProjectName("");
    setSourcingMode(DEFAULT_SOURCING_MODE);
    setLoadedProjectId(null);
    setJobDescription("");
    setResult(null);
    setHasSearched(false);
    setCopiedIndex(null);
    setCandidates([]);
    setDiscoveryResults([]);
    setSearchStats(null);
    setSearchEffectiveness([]);
    setSelectedSearchIds(new Set());
    setSearchError(null);
    setIsSearching(false);
    setIsRanking(false);
    setIsEnriching(false);
    setRankError(null);
    setEnrichError(null);
    setEnrichProgress(null);
    setManualImportText("");
    setImportMessage(null);
    setIsParsing(false);
    setParseError(null);
    setMinScore(0);
    setActionFilter("All");
    setStatusFilter("All");
  }, []);

  const handleApplySearchPreset = useCallback(
    (preset: SearchSelectionPreset) => {
      if (!result?.searches.length) return;
      setSelectedSearchIds(applySearchPreset(result.searches, preset));
    },
    [result?.searches],
  );

  const handleToggleSearch = useCallback((searchId: string, checked: boolean) => {
    setSelectedSearchIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(searchId);
      else next.delete(searchId);
      return next;
    });
  }, []);

  const handleSearchWeb = useCallback(async () => {
    if (!result?.searches.length || selectedSearchIds.size === 0) return;

    const searchRuns = filterSelectedSearches(result.searches, selectedSearchIds);
    setIsSearching(true);
    setSearchError(null);

    try {
      const response = await fetch("/api/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ searches: searchRuns }),
      });

      const data = (await response.json()) as {
        candidates?: Omit<CandidateProfile, "id">[];
        discovery?: DiscoveryResult[];
        stats?: SearchPartitionStats;
        effectiveness?: SearchEffectiveness[];
        error?: string;
      };

      if (!response.ok) {
        throw new Error(data.error ?? "Search failed.");
      }

      const profiles: CandidateProfile[] = applyProfileIntelligenceToCandidates(
        (data.candidates ?? []).map((profile, index) => ({
          ...profile,
          id: `${normalizeProfileId(profile.source_url)}-${index}`,
          import_source: "Serper" as const,
        })),
        result?.criteria,
      );

      setCandidates(profiles);
      setDiscoveryResults(data.discovery ?? []);
      setSearchStats(data.stats ?? null);
      setSearchEffectiveness(data.effectiveness ?? []);
      setRankError(null);
      setEnrichError(null);
      setEnrichProgress(null);
    } catch (error) {
      setSearchError(
        error instanceof Error ? error.message : "Search request failed.",
      );
      setCandidates([]);
      setDiscoveryResults([]);
      setSearchStats(null);
      setSearchEffectiveness([]);
    } finally {
      setIsSearching(false);
    }
  }, [result, selectedSearchIds]);

  const handleImportCandidates = useCallback(() => {
    const { candidates: imported, discovery: rejected } = parseManualImport(
      manualImportText,
      candidates,
    );

    if (imported.length === 0 && rejected.length === 0) {
      setImportMessage("No new candidates to import. Check your input.");
      setTimeout(() => setImportMessage(null), 3000);
      return;
    }

    if (imported.length > 0) {
      setCandidates((prev) => [
        ...prev,
        ...applyProfileIntelligenceToCandidates(imported, result?.criteria),
      ]);
    }
    if (rejected.length > 0) {
      setDiscoveryResults((prev) => [...prev, ...rejected]);
      setSearchStats((prev) => ({
        people_found: (prev?.people_found ?? candidates.length) + imported.length,
        results_rejected: (prev?.results_rejected ?? discoveryResults.length) + rejected.length,
        duplicate_results: prev?.duplicate_results ?? 0,
      }));
    }

    const parts: string[] = [];
    if (imported.length > 0) {
      parts.push(`Imported ${imported.length} candidate${imported.length === 1 ? "" : "s"}`);
    }
    if (rejected.length > 0) {
      parts.push(`${rejected.length} rejected to Discovery Results`);
    }
    setImportMessage(parts.join(" · "));
    setManualImportText("");
    setTimeout(() => setImportMessage(null), 4000);
  }, [manualImportText, candidates, discoveryResults.length, result?.criteria]);

  const handleExportProfiles = useCallback(
    (mode: ExportMode) => {
      const exportSet = filterCandidatesForExport(candidates, mode);
      if (exportSet.length === 0) {
        window.alert("No candidates meet the export criteria.");
        return;
      }

      const summary = buildExportSummary(candidates, mode);
      if (!window.confirm(summary.warningMessage)) return;

      exportProfilesToCsv(exportSet, mode, sourcingMode);
    },
    [candidates, sourcingMode],
  );

  const handleRankCandidates = useCallback(async () => {
    if (!candidates.length || !jobDescription.trim()) return;

    setIsRanking(true);
    setRankError(null);

    try {
      const response = await fetch("/api/rank", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobDescription,
          extractedCriteria: result?.criteria,
          sourcingMode,
          candidates,
        }),
      });

      const data = (await response.json()) as {
        candidates?: CandidateProfile[];
        error?: string;
      };

      if (!response.ok) {
        throw new Error(data.error ?? "Ranking failed.");
      }

      setCandidates(data.candidates ?? []);
    } catch (error) {
      setRankError(
        error instanceof Error ? error.message : "Ranking request failed.",
      );
    } finally {
      setIsRanking(false);
    }
  }, [candidates, jobDescription, result?.criteria, sourcingMode]);

  const handleEnrichCandidates = useCallback(async () => {
    if (!candidates.length) return;

    setIsEnriching(true);
    setEnrichError(null);
    setEnrichProgress(`Enriching 0 of ${candidates.length}...`);

    try {
      const response = await fetch("/api/enrich", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          candidates,
          extractedCriteria: result?.criteria,
        }),
      });

      const data = (await response.json()) as {
        enrichments?: { id: string; enrichment: CandidateProfile["enrichment"] }[];
        error?: string;
      };

      if (!response.ok) {
        throw new Error(data.error ?? "Enrichment failed.");
      }

      const enrichmentMap = new Map(
        (data.enrichments ?? []).map((item) => [item.id, item.enrichment]),
      );

      setCandidates((prev) =>
        prev.map((candidate) => ({
          ...candidate,
          enrichment: enrichmentMap.get(candidate.id) ?? candidate.enrichment,
        })),
      );
      setEnrichProgress(null);
    } catch (error) {
      setEnrichError(
        error instanceof Error ? error.message : "Enrichment request failed.",
      );
      setEnrichProgress(null);
    } finally {
      setIsEnriching(false);
    }
  }, [candidates, result?.criteria]);

  const updateCandidateStatus = useCallback(
    (id: string, status: CandidateStatus) => {
      setCandidates((prev) =>
        prev.map((c) => (c.id === id ? { ...c, status } : c)),
      );
    },
    [],
  );

  const copyText = useCallback(async (text: string, index: number | string | "all") => {
    await navigator.clipboard.writeText(text);
    setCopiedIndex(index);
    setTimeout(() => setCopiedIndex(null), 2000);
  }, []);

  const copyAll = useCallback(async () => {
    if (!result) return;
    const all = result.searches.map((s) => s.query).join("\n");
    await copyText(all, "all");
  }, [result, copyText]);

  return (
    <div className="app-shell">
      {/* Header */}
      <header className="app-header">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-cyan-600 text-sm font-bold text-white shadow-lg shadow-indigo-500/30">
              RX
            </div>
            <span className="text-lg font-semibold tracking-tight text-slate-900 dark:text-white">
              ResumeX Sourcing Copilot
            </span>
          </div>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <span className="badge-version">
              v18 — Collapsible Sections + TalentX Theme
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
        {/* Hero */}
        <section className="mb-8 text-center sm:mb-10">
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl lg:text-5xl dark:text-white">
            Find Candidates From Any Job Description
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-slate-700 sm:text-lg dark:text-slate-300">
            Paste a job description and generate sourcing searches you can use
            to find qualified candidates across public web sources.
          </p>
        </section>

        {/* Input */}
        <section className="app-card relative mb-6 p-5 sm:p-6">
          {saveConfirmation && (
            <div className="absolute right-4 top-4 rounded-lg border border-emerald-500/40 bg-emerald-950/60 px-3 py-1.5 text-xs font-medium text-emerald-300 shadow-lg">
              Saved
            </div>
          )}
          <label
            htmlFor="sourcing-mode"
            className="mb-3 block text-sm font-semibold text-slate-800 dark:text-slate-200"
          >
            Sourcing Mode
          </label>
          <div
            className="mb-4 flex flex-col gap-3"
            role="group"
            aria-label="Sourcing mode"
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {SOURCING_MODES.map((mode) => {
                const selected = sourcingMode === mode;
                const descriptions: Record<SourcingMode, string> = {
                  general: "Standard recruiting searches for any role",
                  engineering: "LinkedIn, GitHub, and talent-pool engineering searches",
                  legal: "BigLaw, in-house, and legal directory sourcing",
                };

                return (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => handleSourcingModeChange(mode)}
                    className={`relative z-10 w-full cursor-pointer rounded-2xl border-2 p-4 text-left transition focus:outline-none focus:ring-2 focus:ring-indigo-500/40 ${
                      selected
                        ? "border-indigo-600 bg-indigo-50 shadow-md ring-2 ring-indigo-200 dark:border-cyan-500 dark:bg-cyan-950 dark:ring-cyan-700"
                        : "border-slate-300 bg-white hover:border-indigo-300 hover:shadow-sm dark:border-slate-600 dark:bg-slate-900 dark:hover:border-cyan-500"
                    }`}
                  >
                    <span className="block text-base font-semibold text-slate-900 dark:text-white">
                      {getSourcingModeLabel(mode)}
                    </span>
                    <span className="mt-1 block text-sm text-slate-700 dark:text-slate-300">
                      {descriptions[mode]}
                    </span>
                  </button>
                );
              })}
            </div>
            {modeHint && modeHint !== sourcingMode && (
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Auto-detected hint:{" "}
                <span className="font-medium text-slate-800 dark:text-slate-100">
                  {getSourcingModeLabel(modeHint)}
                </span>
                {" · "}manual selection overrides
              </p>
            )}
          </div>
          <label
            htmlFor="project-name"
            className="mb-3 block text-sm font-semibold text-slate-800 dark:text-slate-200"
          >
            Project Name
          </label>
          <input
            id="project-name"
            type="text"
            value={projectName}
            onChange={(e) => setProjectName(e.target.value)}
            placeholder="e.g. Director of Sales — Retail Media"
            className="app-input mb-4"
          />
          <label
            htmlFor="job-description"
            className="mb-3 block text-sm font-semibold text-slate-800 dark:text-slate-200"
          >
            Job Description
          </label>
          <textarea
            id="job-description"
            value={jobDescription}
            onChange={(e) => setJobDescription(e.target.value)}
            placeholder="Paste the full job description here — include title, location, requirements, and industry context for best results..."
            rows={10}
            className="app-input resize-y leading-relaxed"
          />
          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <button
              type="button"
              onClick={handleFindCandidates}
              disabled={!jobDescription.trim() || isParsing}
              className="btn-primary"
            >
              {isParsing ? (
                <>
                  <LoadingSpinner />
                  Parsing...
                </>
              ) : (
                "Find Candidates"
              )}
            </button>
            <button
              type="button"
              onClick={handleSaveProject}
              disabled={!projectName.trim()}
              className="btn-secondary border-emerald-400 text-emerald-900 hover:bg-emerald-50 dark:border-emerald-600 dark:text-emerald-100 dark:hover:bg-emerald-950"
            >
              Save Project
            </button>
            <button
              type="button"
              onClick={handleClear}
              className="btn-secondary"
            >
              Clear
            </button>
          </div>
          {loadedProjectId && (
            <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
              Editing saved project · changes will overwrite on save
            </p>
          )}
        </section>

        {/* Saved Projects */}
        <CollapsibleSection
          sectionKey={COLLAPSIBLE_SECTION_KEYS.savedProjects}
          title="Saved Projects"
          subtitle="Projects are stored locally in your browser."
          defaultOpen={false}
        >
          {savedProjects.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500 dark:border-slate-700/80 dark:bg-slate-950/40 dark:text-slate-500">
              No saved projects yet. Enter a project name and click Save Project.
            </p>
          ) : (
            <div className="space-y-3">
              {savedProjects.map((project) => (
                <SavedProjectCard
                  key={project.project_id}
                  project={project}
                  isActive={loadedProjectId === project.project_id}
                  onLoad={() => handleLoadProject(project)}
                  onDelete={() => handleDeleteProject(project.project_id)}
                />
              ))}
            </div>
          )}
        </CollapsibleSection>

        {/* Empty state */}
        {hasSearched && !result && (
          <p className="text-center text-slate-500 dark:text-slate-400">
            Enter a job description to generate searches.
          </p>
        )}

        {result && (
          <div className="space-y-6">
            <CollapsibleSection
              sectionKey={COLLAPSIBLE_SECTION_KEYS.extractedCriteria}
              title="Extracted Criteria"
              subtitle="Structured fields for recruiter search and sourcing"
              badge={<SourcingModeBadge mode={sourcingMode} />}
              defaultOpen={false}
            >
              <ExtractedCriteriaPanel
                criteria={result.criteria}
                parseError={parseError}
              />
            </CollapsibleSection>

            <CollapsibleSection
              sectionKey={COLLAPSIBLE_SECTION_KEYS.generatedSearches}
              title="Generated Sourcing Searches"
              subtitle={
                generatedDate
                  ? `${result.searches.length} searches · Generated ${generatedDate}`
                  : `${result.searches.length} searches`
              }
              badge={<SourcingModeBadge mode={sourcingMode} />}
              defaultOpen={false}
            >
              <div className="mb-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleSearchWeb}
                  disabled={isSearching || selectedSearchIds.size === 0}
                  className="btn-success"
                >
                  {isSearching ? (
                    <>
                      <LoadingSpinner />
                      Searching Web...
                    </>
                  ) : (
                    `Search Web (${formatCredits(searchCostEstimate.totalCredits)})`
                  )}
                </button>
                <button type="button" onClick={copyAll} className="btn-ghost">
                  {copiedIndex === "all" ? "Copied!" : "Copy All"}
                </button>
                <button
                  type="button"
                  onClick={() => exportToCsv(result.searches)}
                  className="btn-ghost"
                >
                  Export Searches CSV
                </button>
              </div>

              <div className="space-y-6">
                {groupSearchesBySection(result.searches).map((group) => (
                  <div key={`${sourcingMode}-${group.section ?? "default"}`}>
                    {group.section && (
                      <h3 className="mb-3 text-base font-semibold text-emerald-700 dark:text-emerald-300">
                        {group.section}
                      </h3>
                    )}
                    <div className="space-y-3">
                      {group.searches.map((search) => {
                        const globalIndex = result.searches.indexOf(search);
                        const searchId = getSearchId(search, globalIndex);
                        return (
                          <SearchCard
                            key={searchId}
                            search={search}
                            searchId={searchId}
                            selected={selectedSearchIds.has(searchId)}
                            onToggle={(checked) =>
                              handleToggleSearch(searchId, checked)
                            }
                            copied={copiedIndex === searchId}
                            onCopy={() => copyText(search.query, searchId)}
                          />
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </CollapsibleSection>

            <CollapsibleSection
              sectionKey={COLLAPSIBLE_SECTION_KEYS.estimatedSerperCost}
              title="Estimated Serper Cost"
              subtitle={`${selectedSearchIds.size} of ${result.searches.length} searches selected · 1 credit per search`}
              defaultOpen={false}
            >
              <SearchCostPanel
                estimate={searchCostEstimate}
                selectedCount={selectedSearchIds.size}
                totalSearches={result.searches.length}
                onPreset={handleApplySearchPreset}
              />
            </CollapsibleSection>

            {searchEffectiveness.length > 0 && (
              <CollapsibleSection
                sectionKey={COLLAPSIBLE_SECTION_KEYS.searchEffectiveness}
                title="Search Effectiveness"
                subtitle="Candidates found per Serper credit, by search query"
                defaultOpen={false}
              >
                <SearchEffectivenessPanel
                  effectiveness={searchEffectiveness}
                  stats={searchStats}
                />
              </CollapsibleSection>
            )}

            <CollapsibleSection
              sectionKey={COLLAPSIBLE_SECTION_KEYS.manualImport}
              title="Manual Candidate Import"
              subtitle="Paste profile URLs or raw candidate notes. Works without Serper."
              defaultOpen={false}
            >
              <label
                htmlFor="manual-import"
                className="mb-3 block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                URLs or Candidate Notes
              </label>
              <textarea
                id="manual-import"
                value={manualImportText}
                onChange={(e) => setManualImportText(e.target.value)}
                placeholder={`https://www.linkedin.com/in/example\nhttps://github.com/example\nJohn Smith — Director of Sales at Walmart Connect — Chicago — Retail Media`}
                rows={6}
                className="app-input resize-y font-mono leading-relaxed"
              />
              <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
                <button
                  type="button"
                  onClick={handleImportCandidates}
                  disabled={!manualImportText.trim()}
                  className="btn-primary from-teal-600 to-cyan-600 hover:from-teal-500 hover:to-cyan-500"
                >
                  Import Candidates
                </button>
                {importMessage && (
                  <span className="text-sm text-teal-700 dark:text-teal-300">
                    {importMessage}
                  </span>
                )}
              </div>
            </CollapsibleSection>

            {(isSearching ||
              searchError ||
              candidates.length > 0 ||
              discoveryResults.length > 0) && (
              <>
                <CollapsibleSection
                  sectionKey={COLLAPSIBLE_SECTION_KEYS.searchResults}
                  title="Search Results"
                  subtitle={
                    isSearching
                      ? "Fetching public search results via Serper..."
                      : isEnriching
                        ? enrichProgress ?? "Enriching candidate profiles..."
                        : isRanking
                          ? "Scoring candidates with evidence-based intelligence..."
                          : searchError
                            ? "Search could not be completed."
                            : hasRankings
                              ? `${filteredCandidates.length} of ${candidates.length} people shown · Sorted by match score`
                              : hasEnrichments
                                ? `${filteredCandidates.length} of ${candidates.length} people shown · ${candidates.filter((c) => c.enrichment).length} enriched`
                                : `${candidates.length} validated candidate${candidates.length === 1 ? "" : "s"}`
                  }
                  badge={<SourcingModeBadge mode={sourcingMode} />}
                  defaultOpen={false}
                >
                  {searchStats && !isSearching && (
                    <div className="mb-4 flex flex-wrap gap-2">
                      <StatBadge label="People Found" value={searchStats.people_found} tone="emerald" />
                      <StatBadge label="Results Rejected" value={searchStats.results_rejected} tone="amber" />
                      <StatBadge label="Duplicate Results" value={searchStats.duplicate_results} tone="slate" />
                      {searchStats.credits_used != null && (
                        <StatBadge label="Credits Used" value={searchStats.credits_used} tone="slate" />
                      )}
                      {searchStats.candidates_per_credit != null && (
                        <StatBadge
                          label="Candidates / Credit"
                          value={searchStats.candidates_per_credit}
                          tone="emerald"
                        />
                      )}
                    </div>
                  )}

                  {candidates.length > 0 && (
                    <div className="mb-4 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={handleEnrichCandidates}
                        disabled={isEnriching || isSearching || isRanking}
                        className="btn-ghost bg-cyan-50 text-cyan-800 hover:bg-cyan-100 dark:bg-cyan-900/40 dark:text-cyan-200 dark:hover:bg-cyan-900/60"
                      >
                        {isEnriching ? (
                          <>
                            <LoadingSpinner />
                            Enriching...
                          </>
                        ) : (
                          "Enrich Candidates"
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={handleRankCandidates}
                        disabled={isRanking || isSearching || isEnriching}
                        className="btn-ghost bg-violet-50 text-violet-800 hover:bg-violet-100 dark:bg-violet-900/40 dark:text-violet-200 dark:hover:bg-violet-900/60"
                      >
                        {isRanking ? (
                          <>
                            <LoadingSpinner />
                            Ranking...
                          </>
                        ) : (
                          "Rank Candidates"
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExportProfiles("default")}
                        className="btn-primary px-4 py-2"
                      >
                        Export Profiles CSV
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExportProfiles("reviewed")}
                        className="btn-ghost"
                      >
                        Export Reviewed Only
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExportProfiles("shortlisted")}
                        className="btn-ghost border-emerald-300 text-emerald-800 dark:border-emerald-500/40 dark:text-emerald-200"
                      >
                        Export Shortlisted Only
                      </button>
                    </div>
                  )}

                  {searchError && (
                    <div className="mb-4 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-500/40 dark:bg-red-950/40 dark:text-red-200">
                      {searchError}
                    </div>
                  )}

                  {rankError && (
                    <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/30 dark:text-amber-100">
                      {rankError}
                    </div>
                  )}

                  {enrichError && (
                    <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/30 dark:text-amber-100">
                      {enrichError}
                    </div>
                  )}

                  {isSearching && (
                    <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-slate-50 py-16 dark:border-slate-700/60 dark:bg-slate-900/60">
                      <div className="flex flex-col items-center gap-3 text-slate-500 dark:text-slate-400">
                        <LoadingSpinner size="lg" />
                        <p className="text-sm">Running searches across public web sources...</p>
                      </div>
                    </div>
                  )}

                  {isRanking && !isSearching && !isEnriching && (
                    <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-slate-50 py-16 dark:border-slate-700/60 dark:bg-slate-900/60">
                      <div className="flex flex-col items-center gap-3 text-slate-500 dark:text-slate-400">
                        <LoadingSpinner size="lg" />
                        <p className="text-sm">Evaluating fit with conservative AI scoring...</p>
                      </div>
                    </div>
                  )}

                  {isEnriching && !isSearching && (
                    <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-slate-50 py-16 dark:border-slate-700/60 dark:bg-slate-900/60">
                      <div className="flex flex-col items-center gap-3 text-slate-500 dark:text-slate-400">
                        <LoadingSpinner size="lg" />
                        <p className="text-sm">
                          {enrichProgress ??
                            "Fetching source pages and generating enrichment..."}
                        </p>
                      </div>
                    </div>
                  )}
                </CollapsibleSection>

                {candidates.length > 0 && (
                  <CollapsibleSection
                    sectionKey={COLLAPSIBLE_SECTION_KEYS.candidateResults}
                    title="Candidate Results"
                    subtitle={`${filteredCandidates.length} of ${candidates.length} candidates shown`}
                    badge={<SourcingModeBadge mode={sourcingMode} />}
                    defaultOpen={false}
                  >
                    {!isSearching && !isRanking && !isEnriching && (
                      <CandidateResultsTable
                        candidates={filteredCandidates}
                        totalCount={candidates.length}
                        hasRankings={hasRankings}
                        minScore={minScore}
                        actionFilter={actionFilter}
                        statusFilter={statusFilter}
                        onMinScoreChange={setMinScore}
                        onActionFilterChange={setActionFilter}
                        onStatusFilterChange={setStatusFilter}
                        onStatusChange={updateCandidateStatus}
                      />
                    )}
                  </CollapsibleSection>
                )}

                {discoveryResults.length > 0 && (
                  <CollapsibleSection
                    sectionKey={COLLAPSIBLE_SECTION_KEYS.discoveryResults}
                    title="Discovery Results"
                    subtitle={`${discoveryResults.length} rejected or low-confidence result${discoveryResults.length === 1 ? "" : "s"}`}
                    defaultOpen={false}
                  >
                    {!isSearching && !isRanking && !isEnriching && (
                      <DiscoveryResultsTable results={discoveryResults} />
                    )}
                  </CollapsibleSection>
                )}
              </>
            )}
          </div>
        )}
      </main>

      <footer className="border-t border-slate-200 py-6 text-center text-xs text-slate-500 dark:border-slate-800/60 dark:text-slate-500">
        ResumeX Sourcing Copilot · Version 18 · Collapsible sections + TalentX theme · Local projects · No scraping or outreach
      </footer>
    </div>
  );
}

function SourcingModeBadge({ mode }: { mode: SourcingMode }) {
  const tone =
    mode === "engineering"
      ? "border-cyan-500/40 bg-cyan-50 text-cyan-700 dark:bg-cyan-950/40 dark:text-cyan-300"
      : mode === "legal"
        ? "border-amber-500/40 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
        : "border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-slate-600 dark:bg-slate-800/60 dark:text-slate-300";

  return (
    <span
      className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${tone}`}
    >
      {getSourcingModeLabel(mode)}
    </span>
  );
}

function SavedProjectCard({
  project,
  isActive,
  onLoad,
  onDelete,
}: {
  project: SavedProject;
  isActive: boolean;
  onLoad: () => void;
  onDelete: () => void;
}) {
  return (
    <div
      className={`flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between ${
        isActive
          ? "border-indigo-300 bg-indigo-50/60 dark:border-indigo-500/50 dark:bg-indigo-950/20"
          : "border-slate-200 bg-slate-50 dark:border-slate-700/60 dark:bg-slate-900/60"
      }`}
    >
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-semibold text-slate-900 dark:text-slate-100">{project.project_name}</p>
          <SourcingModeBadge
            mode={normalizeSourcingMode(project.sourcing_mode)}
          />
          {isActive && (
            <span className="rounded-md bg-blue-600/20 px-2 py-0.5 text-xs text-blue-300">
              Loaded
            </span>
          )}
        </div>
        <p className="mt-1 text-xs text-slate-500">
          Created {formatProjectDate(project.created_at)} ·{" "}
          {project.candidate_results.length} candidate
          {project.candidate_results.length === 1 ? "" : "s"}
        </p>
      </div>
      <div className="flex shrink-0 gap-2">
        <button
          type="button"
          onClick={onLoad}
          className="cursor-pointer rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 transition hover:border-indigo-400 hover:bg-indigo-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-cyan-500 dark:hover:bg-slate-700"
        >
          Load
        </button>
        <button
          type="button"
          onClick={onDelete}
          className="cursor-pointer rounded-lg border border-red-300 bg-red-50 px-4 py-2 text-sm font-semibold text-red-700 transition hover:bg-red-100 dark:border-red-500/50 dark:bg-red-950 dark:text-red-200 dark:hover:bg-red-900"
        >
          Delete
        </button>
      </div>
    </div>
  );
}

function ExtractedCriteriaPanel({
  criteria,
  parseError,
}: {
  criteria: ExtractedCriteria;
  parseError: string | null;
}) {
  const normalized = normalizeExtractedCriteria(criteria);

  return (
    <div>
      <div className="mb-4 flex justify-end">
        <span
          className={`inline-flex w-fit rounded-full border px-3 py-1 text-xs font-medium ${
            normalized.parse_source === "ai"
              ? "border-violet-300 bg-violet-50 text-violet-700 dark:border-violet-500/40 dark:bg-violet-950/40 dark:text-violet-300"
              : "border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-600 dark:bg-slate-800/60 dark:text-slate-300"
          }`}
        >
          {normalized.parse_source === "ai" ? "AI Extraction" : "Local Fallback"}
        </span>
      </div>

      {parseError && (
        <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/30 dark:text-amber-100">
          <p className="font-medium text-amber-50">AI parsing unavailable</p>
          <p className="mt-1">{parseError}</p>
          {parseError.includes("OPENAI_API_KEY") && (
            <p className="mt-2 text-xs text-amber-200/90">
              Add OPENAI_API_KEY to <code className="text-amber-100">.env.local</code> and restart the dev server.
            </p>
          )}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <CriteriaField label="Title" value={normalized.jobTitle} />
        <CriteriaField label="Seniority" value={normalized.seniority} />
        <CriteriaField
          label="Years Experience"
          value={normalized.years_experience}
        />
        <CriteriaTagField label="Locations" items={normalized.locations} />
        <CriteriaTagField
          label="Required Skills"
          items={normalized.required_skills}
        />
        <CriteriaTagField
          label="Preferred Skills"
          items={normalized.preferred_skills}
        />
        <CriteriaTagField label="Industries" items={normalized.industries} />
        <CriteriaTagField
          label="Target Companies"
          items={normalized.target_companies}
        />
        <CriteriaTagField
          label="Keywords"
          items={normalized.keywords}
          className="lg:col-span-2"
        />
      </div>
    </div>
  );
}

function CriteriaField({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="app-card-muted p-4">
      <p className="mb-1 text-xs font-medium uppercase tracking-wider text-indigo-600 dark:text-indigo-300/80">
        {label}
      </p>
      <p className="text-sm leading-relaxed text-slate-800 dark:text-slate-100">{value}</p>
    </div>
  );
}

function CriteriaTagField({
  label,
  items,
  className = "",
}: {
  label: string;
  items: string[];
  className?: string;
}) {
  return (
    <div className={`app-card-muted p-4 ${className}`}>
      <p className="mb-2 text-xs font-medium uppercase tracking-wider text-indigo-600 dark:text-indigo-300/80">
        {label}
      </p>
      {items.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {items.map((item) => (
            <span
              key={`${label}-${item}`}
              className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 dark:border-slate-600/80 dark:bg-slate-800/80 dark:text-slate-200"
            >
              {item}
            </span>
          ))}
        </div>
      ) : (
        <p className="text-sm text-slate-500">Not stated</p>
      )}
    </div>
  );
}

function normalizeProfileId(url: string): string {
  return url.replace(/[^a-zA-Z0-9]/g, "").slice(0, 40);
}

function LoadingSpinner({ size = "sm" }: { size?: "sm" | "lg" }) {
  const dim = size === "lg" ? "h-8 w-8" : "h-4 w-4";
  return (
    <span
      className={`inline-block animate-spin rounded-full border-2 border-current border-t-transparent ${dim}`}
      aria-hidden
    />
  );
}

function StatBadge({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "emerald" | "amber" | "slate";
}) {
  const colors = {
    emerald: "border-emerald-500/30 bg-emerald-950/30 text-emerald-300",
    amber: "border-amber-500/30 bg-amber-950/30 text-amber-200",
    slate: "border-slate-600 bg-slate-800/80 text-slate-300",
  };

  return (
    <span
      className={`inline-flex items-center gap-2 rounded-md border px-2.5 py-1 text-xs ${colors[tone]}`}
    >
      <span className="font-medium">{label}</span>
      <span className="font-semibold">{value}</span>
    </span>
  );
}

function DiscoveryResultsTable({ results }: { results: DiscoveryResult[] }) {
  if (results.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-700/80 bg-slate-900/40 px-4 py-10 text-center text-sm text-slate-400">
        No rejected results. Non-person URLs and invalid profiles appear here.
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-slate-700/60 bg-slate-900/60">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] text-left text-sm">
          <thead>
            <tr className="border-b border-slate-700/80 bg-slate-950/40 text-xs uppercase tracking-wider text-slate-400">
              <th className="px-4 py-3 font-medium">Title / Name</th>
              <th className="px-4 py-3 font-medium">Rejection Reason</th>
              <th className="px-4 py-3 font-medium">Source</th>
              <th className="px-4 py-3 font-medium">URL</th>
              <th className="px-4 py-3 font-medium">Snippet</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/80">
            {results.map((result) => (
              <tr key={result.id} className="transition hover:bg-slate-800/30">
                <td className="px-4 py-3 align-top font-medium text-slate-200">
                  {result.name_or_title}
                </td>
                <td className="px-4 py-3 align-top text-amber-200/90">
                  {result.rejection_reason}
                </td>
                <td className="px-4 py-3 align-top">
                  <span className="rounded-md border border-slate-600/80 bg-slate-800/80 px-2 py-0.5 text-xs text-slate-400">
                    {result.source_type}
                  </span>
                </td>
                <td className="px-4 py-3 align-top">
                  {result.source_url ? (
                    <a
                      href={result.source_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block max-w-[220px] truncate text-xs text-blue-400 hover:text-blue-300"
                    >
                      {result.source_url}
                    </a>
                  ) : (
                    <span className="text-xs text-slate-500">—</span>
                  )}
                </td>
                <td className="max-w-sm px-4 py-3 align-top text-slate-400">
                  {result.snippet}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function CandidateResultsTable({
  candidates,
  totalCount,
  hasRankings,
  minScore,
  actionFilter,
  statusFilter,
  onMinScoreChange,
  onActionFilterChange,
  onStatusFilterChange,
  onStatusChange,
}: {
  candidates: CandidateProfile[];
  totalCount: number;
  hasRankings: boolean;
  minScore: number;
  actionFilter: RecommendedAction | "All";
  statusFilter: CandidateStatus | "All";
  onMinScoreChange: (value: number) => void;
  onActionFilterChange: (value: RecommendedAction | "All") => void;
  onStatusFilterChange: (value: CandidateStatus | "All") => void;
  onStatusChange: (id: string, status: CandidateStatus) => void;
}) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  return (
    <div className="overflow-hidden rounded-xl border border-slate-700/60 bg-slate-900/60">
      <div className="flex flex-col gap-3 border-b border-slate-700/80 bg-slate-950/60 px-4 py-3 sm:flex-row sm:flex-wrap sm:items-end">
        <FilterField label="Minimum Match">
          <select
            value={minScore}
            onChange={(e) => onMinScoreChange(Number(e.target.value))}
            disabled={!hasRankings}
            className="w-full rounded-lg border border-slate-600 bg-slate-950 px-2 py-1.5 text-xs text-slate-200 focus:border-blue-500 focus:outline-none disabled:opacity-50"
          >
            <option value={0}>Any score</option>
            <option value={40}>40+</option>
            <option value={60}>60+</option>
            <option value={80}>80+</option>
          </select>
        </FilterField>
        <FilterField label="Recommended Action">
          <select
            value={actionFilter}
            onChange={(e) =>
              onActionFilterChange(e.target.value as RecommendedAction | "All")
            }
            disabled={!hasRankings}
            className="w-full rounded-lg border border-slate-600 bg-slate-950 px-2 py-1.5 text-xs text-slate-200 focus:border-blue-500 focus:outline-none disabled:opacity-50"
          >
            <option value="All">All actions</option>
            {RECOMMENDED_ACTIONS.map((action) => (
              <option key={action} value={action}>
                {action}
              </option>
            ))}
          </select>
        </FilterField>
        <FilterField label="Status">
          <select
            value={statusFilter}
            onChange={(e) =>
              onStatusFilterChange(e.target.value as CandidateStatus | "All")
            }
            className="w-full rounded-lg border border-slate-600 bg-slate-950 px-2 py-1.5 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
          >
            <option value="All">All statuses</option>
            {CANDIDATE_STATUSES.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
        </FilterField>
        <p className="text-xs text-slate-500 sm:ml-auto sm:pb-1">
          Showing {candidates.length} of {totalCount}
          {!hasRankings && " · Rank candidates to enable score filters"}
        </p>
      </div>

      {candidates.length === 0 ? (
        <div className="px-4 py-10 text-center text-sm text-slate-400">
          No candidates match the current filters.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1320px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-700/80 bg-slate-950/40 text-xs uppercase tracking-wider text-slate-400">
                <th className="px-4 py-3 font-medium">Match</th>
                <th className="px-4 py-3 font-medium">Confidence</th>
                <th className="px-4 py-3 font-medium">Profile Quality</th>
                <th className="px-4 py-3 font-medium">Action</th>
                <th className="px-4 py-3 font-medium">Name / Title</th>
                <th className="px-4 py-3 font-medium">Current Title</th>
                <th className="px-4 py-3 font-medium">Company</th>
                <th className="px-4 py-3 font-medium">Location</th>
                <th className="px-4 py-3 font-medium">Reasoning</th>
                <th className="px-4 py-3 font-medium">Missing Info</th>
                <th className="px-4 py-3 font-medium">Source</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {candidates.map((candidate) => (
                <Fragment key={candidate.id}>
                  <tr className="transition hover:bg-slate-800/30">
                    <td className="px-4 py-3 align-top">
                      <ScoreBadge score={candidate.match_score} label="match" />
                    </td>
                    <td className="px-4 py-3 align-top">
                      <ScoreBadge
                        score={candidate.confidence_score}
                        label="confidence"
                      />
                    </td>
                    <td className="px-4 py-3 align-top">
                      <ProfileQualityBadge
                        quality={candidate.profile_quality}
                        score={candidate.candidate_quality_score}
                      />
                    </td>
                    <td className="px-4 py-3 align-top">
                      <ActionBadge action={candidate.recommended_action} />
                    </td>
                    <td className="px-4 py-3 align-top">
                      <p className="font-medium text-slate-100">
                        {candidate.enrichment?.candidate_name ??
                          candidate.name_or_title}
                      </p>
                      {candidate.enrichment && (
                        <span className="mt-1 inline-block rounded-md bg-cyan-950/50 px-2 py-0.5 text-xs text-cyan-300">
                          Enriched · {candidate.enrichment.confidence_score}%
                          page confidence
                        </span>
                      )}
                      <span className="mt-1 inline-block rounded-md border border-slate-600/80 bg-slate-800/80 px-2 py-0.5 text-xs text-slate-400">
                        {candidate.import_source}
                      </span>
                      {candidate.confirmed_evidence && (
                        <p className="mt-1 text-xs text-emerald-400/90">
                          Confirmed: {candidate.confirmed_evidence}
                        </p>
                      )}
                    </td>
                  <td className="px-4 py-3 align-top text-slate-300">
                    {candidate.current_title ?? "—"}
                  </td>
                  <td className="px-4 py-3 align-top text-slate-300">
                    {candidate.current_company ?? "—"}
                  </td>
                  <td className="px-4 py-3 align-top text-slate-300">
                    {candidate.location ?? "—"}
                  </td>
                  <td className="max-w-xs px-4 py-3 align-top text-slate-300">
                    {candidate.reasoning_summary ??
                      candidate.match_summary ??
                      "—"}
                  </td>
                  <td className="max-w-xs px-4 py-3 align-top text-slate-400">
                    {candidate.missing_information ?? candidate.concerns ?? "—"}
                  </td>
                  <td className="px-4 py-3 align-top">
                    <span className="mb-1 inline-block rounded-md border border-slate-600/80 bg-slate-800/80 px-2 py-0.5 text-xs text-slate-400">
                      {candidate.source_type}
                    </span>
                    {candidate.source_url ? (
                      <a
                        href={candidate.source_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block max-w-[180px] truncate text-xs text-blue-400 hover:text-blue-300"
                      >
                        {candidate.source_url}
                      </a>
                    ) : (
                      <span className="block text-xs text-slate-500">No URL</span>
                    )}
                  </td>
                    <td className="px-4 py-3 align-top">
                      <select
                        value={candidate.status}
                        onChange={(e) =>
                          onStatusChange(
                            candidate.id,
                            e.target.value as CandidateStatus,
                          )
                        }
                        className="rounded-lg border border-slate-600 bg-slate-950 px-2 py-1.5 text-xs text-slate-200 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500/30"
                      >
                        {CANDIDATE_STATUSES.map((status) => (
                          <option key={status} value={status}>
                            {status}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedId((current) =>
                            current === candidate.id ? null : candidate.id,
                          )
                        }
                        className="rounded-lg border border-slate-600 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-cyan-500/50 hover:text-cyan-300"
                      >
                        {expandedId === candidate.id ? "Hide" : "View"}
                      </button>
                    </td>
                  </tr>
                  {expandedId === candidate.id && (
                    <tr>
                      <td colSpan={13} className="bg-slate-950/40 px-4 py-4">
                        <CandidateDetailView candidate={candidate} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function CandidateDetailView({ candidate }: { candidate: CandidateProfile }) {
  const enrichment = candidate.enrichment;
  const hasRanking = candidate.match_score != null;

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-sky-500/20 bg-slate-900/60 p-4">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-semibold text-white">Profile Intelligence</h3>
          <ProfileQualityBadge
            quality={candidate.profile_quality}
            score={candidate.candidate_quality_score}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <DetailField label="Current Title" value={candidate.current_title ?? "Unknown"} />
          <DetailField label="Current Company" value={candidate.current_company ?? "Unknown"} />
          <DetailField label="Location" value={candidate.location ?? "Unknown"} />
          <DetailField label="Detected Seniority" value={candidate.detected_seniority ?? "Unknown"} />
          <DetailField
            label="Skills Detected"
            value={
              candidate.skills_detected?.length
                ? candidate.skills_detected.join(", ")
                : "None detected"
            }
          />
          <DetailField
            label="Quality Score"
            value={
              candidate.candidate_quality_score != null
                ? `${candidate.candidate_quality_score}/100`
                : "Not scored"
            }
          />
        </div>
      </div>

      {hasRanking && (
        <div className="rounded-xl border border-violet-500/20 bg-slate-900/60 p-4">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-white">
              Evidence-Based Intelligence
            </h3>
            <ScoreBadge score={candidate.match_score} label="match" />
            <ScoreBadge score={candidate.confidence_score} label="confidence" />
            <ActionBadge action={candidate.recommended_action} />
          </div>

          <p className="mb-4 text-sm leading-relaxed text-slate-300">
            {candidate.reasoning_summary ??
              candidate.match_summary ??
              "No reasoning available."}
          </p>

          {candidate.match_breakdown && (
            <div className="mb-4 rounded-lg border border-violet-500/20 bg-violet-950/20 p-3">
              <p className="mb-2 text-xs font-medium uppercase tracking-wider text-violet-300">
                Match Breakdown
              </p>
              <p className="font-mono text-sm leading-relaxed text-violet-100">
                {candidate.match_breakdown.split("; ").map((part) => (
                  <span key={part} className="mr-3 inline-block">
                    {part}
                  </span>
                ))}
              </p>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <EvidenceBlock
              label="Confirmed Evidence"
              value={candidate.confirmed_evidence ?? candidate.must_have_matches}
              tone="emerald"
            />
            <EvidenceBlock
              label="Inferred Evidence"
              value={candidate.inferred_evidence ?? candidate.nice_to_have_matches}
              tone="blue"
            />
            <EvidenceBlock
              label="Missing Information"
              value={candidate.missing_information ?? candidate.concerns}
              tone="amber"
            />
            <EvidenceBlock
              label="Negative Evidence"
              value={candidate.negative_evidence}
              tone="red"
            />
          </div>
        </div>
      )}

      {enrichment ? (
        <div className="rounded-xl border border-cyan-500/20 bg-slate-900/60 p-4">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-white">Enrichment Detail</h3>
            <span className="rounded-md border border-cyan-500/30 bg-cyan-950/40 px-2 py-0.5 text-xs text-cyan-300">
              Page confidence {enrichment.confidence_score}%
            </span>
            {enrichment.fetch_error && (
              <span className="rounded-md border border-amber-500/30 bg-amber-950/30 px-2 py-0.5 text-xs text-amber-200">
                Page fetch limited: {enrichment.fetch_error}
              </span>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <DetailField label="Candidate Name" value={enrichment.candidate_name} />
            <DetailField label="Likely Title" value={enrichment.likely_current_title} />
            <DetailField label="Likely Company" value={enrichment.likely_current_company} />
            <DetailField label="Likely Location" value={enrichment.likely_location} />
            <DetailField
              label="Years Experience"
              value={enrichment.years_experience_estimate}
            />
            <DetailField label="Skills Detected" value={enrichment.skills_detected} />
            <DetailField
              label="Industries Detected"
              value={enrichment.industries_detected}
            />
            <DetailField label="Page Title" value={enrichment.page_title ?? "Unknown"} />
            <DetailField
              label="Meta Description"
              value={enrichment.meta_description ?? "Unknown"}
            />
          </div>

          <div className="mt-4 space-y-3">
            <DetailBlock label="Evidence Summary" value={enrichment.evidence_summary} />
            <DetailBlock label="Search Snippet" value={candidate.snippet} />
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-slate-700/80 bg-slate-900/40 p-4 text-sm text-slate-400">
          <h3 className="mb-3 text-sm font-semibold text-white">Imported Profile</h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <DetailField label="Name" value={candidate.name_or_title} />
            <DetailField
              label="Title"
              value={candidate.current_title ?? "—"}
            />
            <DetailField
              label="Company"
              value={candidate.current_company ?? "—"}
            />
            <DetailField
              label="Location"
              value={candidate.location ?? "—"}
            />
          </div>
          <p className="mt-4 text-xs text-slate-500">
            Click <strong className="text-slate-300">Enrich Candidates</strong>{" "}
            to fetch additional source page data.
          </p>
          <p className="mt-3 text-xs text-slate-500">
            Search snippet: {candidate.snippet}
          </p>
        </div>
      )}
    </div>
  );
}

function EvidenceBlock({
  label,
  value,
  tone,
}: {
  label: string;
  value?: string | null;
  tone: "emerald" | "blue" | "amber" | "red";
}) {
  const colors = {
    emerald: "border-emerald-500/20 bg-emerald-950/20 text-emerald-100",
    blue: "border-blue-500/20 bg-blue-950/20 text-blue-100",
    amber: "border-amber-500/20 bg-amber-950/20 text-amber-100",
    red: "border-red-500/20 bg-red-950/20 text-red-100",
  };

  return (
    <div className={`rounded-lg border p-3 ${colors[tone]}`}>
      <p className="mb-1 text-xs font-medium uppercase tracking-wider opacity-70">
        {label}
      </p>
      <p className="text-sm leading-relaxed">
        {value && value !== "None identified" ? value : "—"}
      </p>
    </div>
  );
}

function DetailField({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="mb-1 text-xs font-medium uppercase tracking-wider text-slate-500">
        {label}
      </p>
      <p className="text-sm text-slate-200">{value}</p>
    </div>
  );
}

function DetailBlock({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="mb-1 text-xs font-medium uppercase tracking-wider text-slate-500">
        {label}
      </p>
      <p className="text-sm leading-relaxed text-slate-300">{value}</p>
    </div>
  );
}

function FilterField({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="min-w-[140px] flex-1 text-xs text-slate-400">
      <span className="mb-1 block font-medium uppercase tracking-wider">
        {label}
      </span>
      {children}
    </label>
  );
}

function ProfileQualityBadge({
  quality,
  score,
}: {
  quality?: CandidateProfile["profile_quality"];
  score?: number | null;
}) {
  if (!quality) {
    return <span className="text-xs text-slate-500">—</span>;
  }

  const colors = {
    High: "border-emerald-500/30 bg-emerald-950/40 text-emerald-300",
    Medium: "border-amber-500/30 bg-amber-950/40 text-amber-200",
    Low: "border-slate-600 bg-slate-800/80 text-slate-400",
  };

  return (
    <span
      className={`inline-flex flex-col rounded-md border px-2 py-1 text-xs ${colors[quality]}`}
    >
      <span className="font-semibold">{quality}</span>
      {score != null && <span className="opacity-80">{score}/100</span>}
    </span>
  );
}

function ScoreBadge({
  score,
  label = "match",
}: {
  score?: number | null;
  label?: "match" | "confidence";
}) {
  if (score == null) {
    return (
      <span className="inline-flex rounded-md border border-slate-600 bg-slate-800/80 px-2 py-1 text-xs text-slate-400">
        —
      </span>
    );
  }

  const color =
    label === "confidence"
      ? score >= 70
        ? "border-cyan-500/40 bg-cyan-950/50 text-cyan-300"
        : score >= 45
          ? "border-violet-500/40 bg-violet-950/50 text-violet-300"
          : "border-slate-600 bg-slate-800/80 text-slate-400"
      : score >= 80
        ? "border-emerald-500/40 bg-emerald-950/50 text-emerald-300"
        : score >= 60
          ? "border-blue-500/40 bg-blue-950/50 text-blue-300"
          : score >= 40
            ? "border-amber-500/40 bg-amber-950/50 text-amber-300"
            : "border-slate-600 bg-slate-800/80 text-slate-400";

  return (
    <span
      className={`inline-flex min-w-[3rem] justify-center rounded-md border px-2 py-1 text-xs font-semibold ${color}`}
      title={label === "confidence" ? "Evidence confidence" : "Role match"}
    >
      {score}
    </span>
  );
}

function ActionBadge({ action }: { action?: RecommendedAction | null }) {
  if (!action) {
    return <span className="text-xs text-slate-500">—</span>;
  }

  const color =
    action === "Strong Review"
      ? "border-emerald-500/40 bg-emerald-950/40 text-emerald-300"
      : action === "Review"
        ? "border-blue-500/40 bg-blue-950/40 text-blue-300"
        : action === "Maybe"
          ? "border-amber-500/40 bg-amber-950/40 text-amber-300"
          : "border-red-500/30 bg-red-950/30 text-red-300";

  return (
    <span
      className={`inline-block whitespace-nowrap rounded-md border px-2 py-1 text-xs font-medium ${color}`}
    >
      {action}
    </span>
  );
}

function SearchCostPanel({
  estimate,
  selectedCount,
  totalSearches,
  onPreset,
}: {
  estimate: ReturnType<typeof estimateSearchCost>;
  selectedCount: number;
  totalSearches: number;
  onPreset: (preset: SearchSelectionPreset) => void;
}) {
  return (
    <div className="mb-0 rounded-xl border border-amber-200 bg-amber-50/80 p-4 dark:border-amber-500/20 dark:bg-amber-950/20">
      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-lg font-semibold text-amber-900 dark:text-amber-100">
          {formatCredits(estimate.totalCredits)}
        </p>
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        <PresetButton label="Select All" onClick={() => onPreset("all")} />
        <PresetButton label="LinkedIn Only" onClick={() => onPreset("linkedin")} />
        <PresetButton label="Company Only" onClick={() => onPreset("company")} />
        <PresetButton label="Skip GitHub" onClick={() => onPreset("no-github")} />
      </div>

      <ul className="space-y-1 text-sm text-amber-900/90 dark:text-amber-100/90">
        {estimate.items.map((item) => (
          <li key={item.id} className="flex items-center justify-between gap-3">
            <span>
              {item.label}{" "}
              <span className="text-amber-700/80 dark:text-amber-200/70">
                ({formatCredits(item.credits)})
              </span>
            </span>
            <span className="text-xs text-amber-700/70 dark:text-amber-200/60">
              {item.sourceType}
            </span>
          </li>
        ))}
        {estimate.items.length === 0 && (
          <li className="text-amber-700/80 dark:text-amber-200/70">
            Select at least one search to run.
          </li>
        )}
      </ul>
    </div>
  );
}

function PresetButton({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-md border border-amber-300 bg-amber-100 px-3 py-1.5 text-xs font-medium text-amber-900 transition hover:bg-amber-200 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-100 dark:hover:bg-amber-900/50"
    >
      {label}
    </button>
  );
}

function SearchEffectivenessPanel({
  effectiveness,
  stats,
}: {
  effectiveness: SearchEffectiveness[];
  stats: SearchPartitionStats | null;
}) {
  return (
    <div className="mt-0 overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-700/60 dark:bg-slate-900/60">
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        {stats?.candidates_per_credit != null && (
          <p className="text-sm font-medium text-emerald-700 dark:text-emerald-300">
            Overall: {stats.candidates_per_credit} candidates / credit
          </p>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wider text-slate-500 dark:border-slate-700/80 dark:bg-slate-950/40 dark:text-slate-400">
              <th className="px-3 py-2 font-medium">Search</th>
              <th className="px-3 py-2 font-medium">Candidates</th>
              <th className="px-3 py-2 font-medium">Rejected</th>
              <th className="px-3 py-2 font-medium">Per Credit</th>
              <th className="px-3 py-2 font-medium">Effectiveness</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/80">
            {effectiveness.map((item) => (
              <tr key={item.id}>
                <td className="px-3 py-3 align-top">
                  <p className="font-medium text-slate-200">{item.label}</p>
                  <p className="mt-1 text-xs text-slate-500">{item.sourceType}</p>
                </td>
                <td className="px-3 py-3 align-top text-slate-300">
                  {item.candidatesFound}
                </td>
                <td className="px-3 py-3 align-top text-slate-400">
                  {item.rejectedFound}
                </td>
                <td className="px-3 py-3 align-top text-emerald-300">
                  {item.candidatesPerCredit.toFixed(1)}
                </td>
                <td className="px-3 py-3 align-top">
                  <EffectivenessBadge rating={item.effectiveness} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function EffectivenessBadge({
  rating,
}: {
  rating: SearchEffectiveness["effectiveness"];
}) {
  const colors = {
    High: "border-emerald-500/30 bg-emerald-950/40 text-emerald-300",
    Medium: "border-blue-500/30 bg-blue-950/40 text-blue-300",
    Low: "border-amber-500/30 bg-amber-950/40 text-amber-200",
    None: "border-slate-600 bg-slate-800/80 text-slate-400",
  };

  return (
    <span
      className={`inline-block rounded-md border px-2 py-0.5 text-xs font-medium ${colors[rating]}`}
    >
      {rating}
    </span>
  );
}

function SearchCard({
  search,
  selected,
  onToggle,
  copied,
  onCopy,
}: {
  search: SourcingSearch;
  searchId: string;
  selected: boolean;
  onToggle: (checked: boolean) => void;
  copied: boolean;
  onCopy: () => void;
}) {
  return (
    <div
      className={`rounded-xl border p-4 transition ${
        selected
          ? "border-emerald-400 bg-emerald-50 hover:border-emerald-500 dark:border-emerald-500 dark:bg-slate-800"
          : "border-slate-200 bg-white hover:border-slate-300 dark:border-slate-600 dark:bg-slate-800 dark:hover:border-slate-500"
      }`}
    >
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
          <input
            type="checkbox"
            checked={selected}
            onChange={(e) => onToggle(e.target.checked)}
            className="rounded border-slate-300 bg-white text-emerald-600 focus:ring-emerald-500/40 dark:border-slate-600 dark:bg-slate-950 dark:text-emerald-500"
          />
          Include
        </label>
        {search.searchLabel && (
          <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-600/20 dark:text-emerald-300">
            {search.searchLabel}
          </span>
        )}
        <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs text-slate-600 dark:border-slate-600/80 dark:bg-slate-800/80 dark:text-slate-400">
          {search.sourceType}
        </span>
        <span className="rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-200">
          {formatCredits(1)}
        </span>
      </div>
      <p className="mb-3 break-all font-mono text-sm leading-relaxed text-slate-700 dark:text-slate-300">
        {search.query}
      </p>
      <button
        type="button"
        onClick={onCopy}
        className="btn-ghost px-3 py-1.5 text-xs"
      >
        {copied ? "Copied!" : "Copy"}
      </button>
    </div>
  );
}
