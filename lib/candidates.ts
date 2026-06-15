import {
  isLinkedInProfile,
  parseLinkedInSearchTitle,
} from "@/lib/profile-intelligence";
import type { SourcingMode } from "@/lib/sourcing-modes";
import { getSourcingModeLabel } from "@/lib/sourcing-modes";

export type CandidateStatus =
  | "New"
  | "Reviewed"
  | "Shortlisted"
  | "Rejected"
  | "Contacted";

export const CANDIDATE_STATUSES: CandidateStatus[] = [
  "New",
  "Reviewed",
  "Shortlisted",
  "Rejected",
  "Contacted",
];

export type RecommendedAction =
  | "Strong Review"
  | "Review"
  | "Maybe"
  | "Reject";

export const RECOMMENDED_ACTIONS: RecommendedAction[] = [
  "Strong Review",
  "Review",
  "Maybe",
  "Reject",
];

export interface ExtractedCriteria {
  jobTitle: string;
  location: string;
  skills: string[];
  seniority: string;
  industries: string[];
  locations: string[];
  required_skills: string[];
  preferred_skills: string[];
  target_companies: string[];
  years_experience: string;
  keywords: string[];
  parse_source?: "ai" | "local";
}

export interface CandidateEnrichment {
  page_title: string | null;
  meta_description: string | null;
  candidate_name: string;
  likely_current_title: string;
  likely_current_company: string;
  likely_location: string;
  years_experience_estimate: string;
  skills_detected: string;
  industries_detected: string;
  evidence_summary: string;
  confidence_score: number;
  fetch_error?: string | null;
  enriched_at: string;
}

export type ImportSource = "Serper" | "Manual";

export type ProfileQuality = "High" | "Medium" | "Low";

export interface CandidateProfile {
  id: string;
  name_or_title: string;
  current_company: string | null;
  current_title: string | null;
  location: string | null;
  source_url: string;
  source_type: string;
  snippet: string;
  search_query_used: string;
  status: CandidateStatus;
  date_added: string;
  import_source: ImportSource;
  detected_seniority?: string | null;
  skills_detected?: string[];
  candidate_quality_score?: number | null;
  profile_quality?: ProfileQuality | null;
  match_score?: number | null;
  confidence_score?: number | null;
  confirmed_evidence?: string | null;
  inferred_evidence?: string | null;
  missing_information?: string | null;
  negative_evidence?: string | null;
  reasoning_summary?: string | null;
  match_summary?: string | null;
  must_have_matches?: string | null;
  nice_to_have_matches?: string | null;
  concerns?: string | null;
  recommended_action?: RecommendedAction | null;
  match_breakdown?: string | null;
  enrichment?: CandidateEnrichment | null;
}

export interface SerperOrganicResult {
  title: string;
  link: string;
  snippet: string;
  position?: number;
}

export function normalizeUrl(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.hostname = parsed.hostname.replace(/^www\./, "").toLowerCase();
    parsed.hash = "";
    const path = parsed.pathname.replace(/\/$/, "") || "/";
    return `${parsed.protocol}//${parsed.hostname}${path}${parsed.search}`;
  } catch {
    return url.toLowerCase().trim();
  }
}

export function inferSourceTypeFromUrl(url: string, query: string): string {
  const siteMatch = query.match(/site:([^\s"]+)/i);
  if (siteMatch?.[1]) {
    const site = siteMatch[1].toLowerCase();
    if (site.includes("linkedin.com")) return "LinkedIn Profiles";
    if (site.includes("github.com")) return "GitHub";
    if (site.includes("theorg.com")) return "The Org";
    if (site.includes("wellfound.com")) return "Wellfound";
    if (site.includes("crunchbase.com")) return "Crunchbase";
    if (site.includes("twitter.com") || site.includes("x.com")) return "X / Twitter";
    if (site.includes("angel.co")) return "AngelList";
    return site;
  }

  try {
    const hostname = new URL(url).hostname.replace(/^www\./, "").toLowerCase();
    if (hostname.includes("linkedin.com")) return "LinkedIn Profiles";
    if (hostname.includes("github.com")) return "GitHub";
    if (hostname.includes("theorg.com")) return "The Org";
    if (hostname.includes("wellfound.com")) return "Wellfound";
    if (hostname.includes("crunchbase.com")) return "Crunchbase";
    if (hostname.includes("twitter.com") || hostname.includes("x.com"))
      return "X / Twitter";
    if (hostname.includes("angel.co")) return "AngelList";
    return hostname;
  } catch {
    return "Open Web";
  }
}

function cleanTitle(title: string): string {
  return title
    .replace(/\s*\|\s*LinkedIn\s*$/i, "")
    .replace(/\s*-\s*LinkedIn\s*$/i, "")
    .replace(/\s*\|\s*GitHub\s*$/i, "")
    .replace(/\s*\|\s*Crunchbase\s*$/i, "")
    .replace(/\s*\|\s*Wellfound\s*$/i, "")
    .trim();
}

function inferLocation(snippet: string): string | null {
  const patterns = [
    /(?:^|[·|•])\s*((?:Greater\s+)?[A-Za-z .'-]+(?:Area|Metropolitan Area|United States|USA|UK|Canada))/,
    /(?:Location|Based in|Lives in)[:\s]+([A-Za-z .,'-]+?)(?:\.|·|\||$)/i,
    /([A-Za-z .'-]+,\s*[A-Z]{2}(?:,\s*United States)?)\s*(?:·|\||$)/,
    /([A-Za-z .'-]+,\s*[A-Za-z .'-]+)\s*(?:·|\||$)/,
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

export function inferProfileFromResult(
  result: SerperOrganicResult,
  searchQuery: string,
): Omit<CandidateProfile, "id" | "status" | "date_added" | "import_source"> {
  const title = cleanTitle(result.title);
  const snippet = result.snippet ?? "";
  const source_url = result.link;
  const source_type = inferSourceTypeFromUrl(result.link, searchQuery);

  if (isLinkedInProfile(source_url, source_type)) {
    const parsed = parseLinkedInSearchTitle(title, snippet);
    return {
      name_or_title: parsed.name ?? title,
      current_title: parsed.title,
      current_company: parsed.company,
      location: parsed.location,
      source_url,
      source_type,
      snippet,
      search_query_used: searchQuery,
    };
  }

  let name_or_title = title;
  let current_title: string | null = null;
  let current_company: string | null = null;

  const nameTitleAtCompany = title.match(
    /^(.+?)\s[-–—]\s(.+?)\s+at\s+(.+)$/i,
  );
  if (nameTitleAtCompany) {
    name_or_title = nameTitleAtCompany[1].trim();
    current_title = nameTitleAtCompany[2].trim();
    current_company = nameTitleAtCompany[3].trim();
  } else {
    const parts = title.split(/\s[-–—]\s/);
    if (parts.length >= 3) {
      name_or_title = parts[0].trim();
      current_title = parts[1].trim();
      current_company = parts.slice(2).join(" - ").trim();
    } else if (parts.length === 2) {
      const second = parts[1].trim();
      const atInSecond = second.match(/^(.+?)\s+at\s+(.+)$/i);
      if (atInSecond) {
        name_or_title = parts[0].trim();
        current_title = atInSecond[1].trim();
        current_company = atInSecond[2].trim();
      } else {
        name_or_title = parts[0].trim();
        current_title = second;
      }
    }
  }

  if (!current_company) {
    current_company = inferCompanyFromSnippet(snippet);
  }

  const location = inferLocation(snippet);

  return {
    name_or_title,
    current_company,
    current_title,
    location,
    source_url: result.link,
    source_type: inferSourceTypeFromUrl(result.link, searchQuery),
    snippet,
    search_query_used: searchQuery,
  };
}

export function exportProfilesToCsv(
  profiles: CandidateProfile[],
  mode: "default" | "reviewed" | "shortlisted" = "default",
  sourcingMode: SourcingMode = "general",
): void {
  const header = [
    "Candidate Name / Title",
    "Current Title",
    "Current Company",
    "Location",
    "Source URL",
    "Source Type",
    "Match Score",
    "Confidence Score",
    "Profile Quality",
    "Candidate Quality Score",
    "Detected Seniority",
    "Skills Detected",
    "Recommended Action",
    "Confirmed Evidence",
    "Inferred Evidence",
    "Missing Information",
    "Negative Evidence",
    "Reasoning Summary",
    "Match Breakdown",
    "Search Query Used",
    "Import Source",
    "Status",
    "Date Added",
    "Sourcing Mode",
  ].join(",");

  const escape = (value: string | number | null | undefined) =>
    `"${String(value ?? "").replace(/"/g, '""')}"`;

  const rows = profiles.map((p) =>
    [
      escape(p.name_or_title),
      escape(p.current_title),
      escape(p.current_company),
      escape(p.location),
      escape(p.source_url),
      escape(p.source_type),
      escape(p.match_score ?? ""),
      escape(p.confidence_score ?? ""),
      escape(p.profile_quality ?? ""),
      escape(p.candidate_quality_score ?? ""),
      escape(p.detected_seniority ?? ""),
      escape(p.skills_detected?.join("; ") ?? ""),
      escape(p.recommended_action ?? ""),
      escape(p.confirmed_evidence ?? p.must_have_matches ?? ""),
      escape(p.inferred_evidence ?? p.nice_to_have_matches ?? ""),
      escape(p.missing_information ?? p.concerns ?? ""),
      escape(p.negative_evidence ?? ""),
      escape(p.reasoning_summary ?? p.match_summary ?? ""),
      escape(p.match_breakdown ?? ""),
      escape(p.search_query_used),
      escape(p.import_source ?? "Serper"),
      escape(p.status),
      escape(p.date_added),
      escape(getSourcingModeLabel(sourcingMode)),
    ].join(","),
  );

  const csv = [header, ...rows].join("\n");
  const date = new Date().toISOString().split("T")[0];
  const suffix =
    mode === "shortlisted"
      ? "shortlisted"
      : mode === "reviewed"
        ? "reviewed"
        : "client-ready";
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `resumex-candidates-${suffix}-${date}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}
