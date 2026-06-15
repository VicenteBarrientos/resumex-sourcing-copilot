import type { CandidateProfile, SerperOrganicResult } from "@/lib/candidates";
import { inferProfileFromResult, normalizeUrl } from "@/lib/candidates";
import { applyProfileIntelligence } from "@/lib/profile-intelligence";

const GITHUB_RESERVED_SEGMENTS = new Set([
  "issues",
  "pull",
  "pulls",
  "wiki",
  "releases",
  "discussions",
  "projects",
  "settings",
  "marketplace",
  "topics",
  "orgs",
  "organizations",
  "login",
  "signup",
  "features",
  "pricing",
  "explore",
  "trending",
  "collections",
  "sponsors",
  "about",
  "security",
  "commit",
  "commits",
  "blob",
  "tree",
  "compare",
  "actions",
  "packages",
  "pulse",
  "graphs",
  "network",
  "forks",
  "stargazers",
  "watchers",
  "contributors",
  "tags",
  "search",
  "notifications",
]);

const GITHUB_EXCLUDED_PATH_PATTERNS = [
  /\/issues(?:\/|$)/i,
  /\/wiki(?:\/|$)/i,
  /\/releases(?:\/|$)/i,
  /\/discussions(?:\/|$)/i,
  /\/pull(?:\/|$)/i,
  /\/commit(?:\/|$)/i,
  /\/commits(?:\/|$)/i,
  /\/blob(?:\/|$)/i,
  /\/tree(?:\/|$)/i,
  /\/projects(?:\/|$)/i,
  /\/stargazers(?:\/|$)/i,
  /\/forks(?:\/|$)/i,
];

const KNOWN_GITHUB_ORG_USERNAMES = new Set([
  "reactjs",
  "react",
  "nodejs",
  "node",
  "microsoft",
  "facebook",
  "meta",
  "vercel",
  "openjs",
  "angular",
  "angularjs",
  "vuejs",
  "vue",
  "sveltejs",
  "svelte",
  "google",
  "googlecloud",
  "amazonaws",
  "docker",
  "kubernetes",
  "terraform",
  "rails",
  "django",
  "denoland",
  "typescript",
  "typescript-eslint",
  "babel",
  "webpack",
  "eslint",
  "prettier",
  "jestjs",
  "cypress-io",
  "storybookjs",
  "tailwindlabs",
  "supabase",
  "mongodb",
  "redis",
  "elastic",
  "hashicorp",
  "netlify",
  "cloudflare",
  "digitalocean",
  "heroku",
  "gitlab",
  "github",
  "npm",
  "yarnpkg",
  "pnpm",
  "rust-lang",
  "golang",
  "python",
  "jquery",
  "lodash",
  "moment",
  "expressjs",
  "nestjs",
  "fastify",
  "nextjs",
  "nuxt",
  "remix-run",
  "gatsbyjs",
  "electron",
  "ionic-team",
  "apache",
  "linuxfoundation",
  "cncf",
  "openai",
  "anthropics",
  "stripe",
  "shopify",
  "twilio",
  "slackhq",
  "dropbox",
  "airbnb",
  "uber",
  "lyft",
  "spotify",
  "netflix",
  "apple",
  "nvidia",
  "intel",
  "oracle",
  "salesforce",
  "adobe",
  "ibm",
  "redhat",
  "canonical",
  "mozilla",
  "wikimedia",
  "w3c",
  "ietf",
  "kubernetes-sigs",
  "homebrew",
  "brew",
]);

const GITHUB_ORG_BRAND_SIGNALS = [
  /\bReact(?:\.js|JS)?\b/i,
  /\bNode\.?js\b/i,
  /\bMicrosoft\b/i,
  /\bFacebook\b/i,
  /\bMeta\b/i,
  /\bVercel\b/i,
  /\bOpenJS\b/i,
  /\bAngular\b/i,
  /\bVue\.?js\b/i,
  /\bSvelte\b/i,
  /\bOpen\s+Source\b/i,
  /\bFoundation\b/i,
];

const GITHUB_ORG_CONTEXT_PATTERNS = [
  /\borganization\b/i,
  /\borg(?:anization)?\b/i,
  /\bfoundation\b/i,
  /\bopen\s+source\s+project\b/i,
  /\bofficial\s+(?:repo|repository|account)\b/i,
  /\b(?:javascript|typescript)\s+library\b/i,
  /\bframework\b/i,
  /\blibrary\b/i,
  /\brepository\b/i,
  /\bproject\b/i,
  /\bcompany\b/i,
  /\bcorporation\b/i,
  /\bteam\b/i,
  /\bmaintainers?\b/i,
  /\bcontributors?\s+to\b/i,
  /\bstars?\s+on\s+github\b/i,
  /\bforks?\s+on\s+github\b/i,
  /\bpublished\s+packages?\b/i,
  /\bpublic\s+repos?\b/i,
];

const GITHUB_PERSONAL_SIGNAL_PATTERNS = [
  /\bsoftware\s+engineer\b/i,
  /\b(?:senior|staff|principal|lead)\s+(?:software\s+)?engineer\b/i,
  /\bdeveloper\b/i,
  /\bengineer\s+at\b/i,
  /\bworks?\s+at\b/i,
  /\bemployed\s+at\b/i,
  /\bfull[\s-]stack\b/i,
  /\bbackend\b/i,
  /\bfrontend\b/i,
  /\bfollowers?\b/i,
  /\bfollowing\b/i,
  /\bcontributions?\s+in\s+the\s+last\s+year\b/i,
  /\bhe\/him\b/i,
  /\bshe\/her\b/i,
  /\bthey\/them\b/i,
  /\bportfolio\b/i,
  /\bresume\b/i,
  /\bcurriculum\s+vitae\b/i,
  /\bhire\s+me\b/i,
  /\bopen\s+to\s+work\b/i,
  /\bavailable\s+for\b/i,
];

const GITHUB_ORG_USERNAME_PATTERNS = [
  /^(?:react|vue|svelte|angular|node|deno|next|nuxt|nest|express|babel|eslint|webpack|jest)(?:js|io)?$/i,
  /^(?:openjs|linuxfoundation|cncf|w3c|ietf)$/i,
  /-foundation$/i,
  /-project$/i,
  /-org$/i,
];

export interface DiscoveryResult {
  id: string;
  name_or_title: string;
  source_url: string;
  source_type: string;
  snippet: string;
  search_query_used: string;
  rejection_reason: string;
  date_added: string;
}

export interface SearchPartitionStats {
  people_found: number;
  results_rejected: number;
  duplicate_results: number;
  credits_used?: number;
  candidates_per_credit?: number;
}

export interface SearchPartitionResult {
  candidates: Omit<CandidateProfile, "id">[];
  discovery: DiscoveryResult[];
  stats: SearchPartitionStats;
}

type CandidateLike = {
  name_or_title: string;
  current_title: string | null;
  current_company: string | null;
  location: string | null;
  source_url: string;
  source_type?: string;
  snippet: string;
};

const EXCLUDED_LISTING_URL_PATTERNS = [
  /\/jobs(?:\/|$)/i,
  /\/job(?:\/|$)/i,
  /\/role(?:\/|$)/i,
  /\/search(?:\/|$|\?)/i,
  /\/careers?(?:\/|$)/i,
  /\/hiring(?:\/|$)/i,
  /\/opportunities(?:\/|$)/i,
  /\/listings?(?:\/|$)/i,
  /\/talent(?:\/|$)/i,
  /\/people-search(?:\/|$)/i,
];

const NON_PERSON_TITLE_PATTERNS = [
  /\bJobs?\s+in\b/i,
  /\bCandidates\b/i,
  /\bDeveloper\s+Jobs?\b/i,
  /\bEngineer\s+Jobs?\b/i,
  /\bRecruiter\s+Jobs?\b/i,
  /\bManager\s+Jobs?\b/i,
  /\bDesigner\s+Jobs?\b/i,
  /\bHiring\b/i,
  /\bOpenings?\b/i,
  /\bVacancies\b/i,
  /\bJob\s+Listings?\b/i,
  /\bSearch\s+Results?\b/i,
  /Information Technology.*(?:Candidates|Jobs)/i,
  /Software Development.*Candidates/i,
  /\b(?:Developer|Engineer|Designer)\s+Jobs?\s+in\b/i,
  /\bJobs?\s+in\s+(?:Spain|Barcelona|Western Europe|Europe|LATAM|United States)/i,
];

const GENERIC_LISTING_TITLE_PATTERNS = [
  /^Information Technology\b/i,
  /^Software Development\b/i,
  /^Technology\b.*\bCandidates\b/i,
  /\bPeople\s+also\s+viewed\b/i,
  /\bTop\s+\d+\s+/i,
];

export function isExcludedListingUrl(url: string): boolean {
  if (!url?.trim()) return false;
  const lower = url.toLowerCase();
  return EXCLUDED_LISTING_URL_PATTERNS.some((pattern) => pattern.test(lower));
}

export function isNonPersonListingTitle(title: string): boolean {
  const trimmed = title.trim();
  if (!trimmed) return true;

  if (NON_PERSON_TITLE_PATTERNS.some((pattern) => pattern.test(trimmed))) {
    return true;
  }

  if (GENERIC_LISTING_TITLE_PATTERNS.some((pattern) => pattern.test(trimmed))) {
    return true;
  }

  if (/&/.test(trimmed) && /(?:technology|software|development|information)/i.test(trimmed)) {
    return true;
  }

  if (trimmed.split(/\s+/).length > 8) {
    return true;
  }

  return false;
}

export function looksLikePersonName(name: string): boolean {
  const trimmed = name.trim();
  if (!trimmed || trimmed === "Unknown" || trimmed.length < 2) return false;
  if (isNonPersonListingTitle(trimmed)) return false;

  if (/^(issues|wiki|releases|discussions|repository|project|readme)$/i.test(trimmed)) {
    return false;
  }

  const words = trimmed.split(/\s+/);
  if (words.length > 6) return false;

  const hasLetters = /[A-Za-z]{2,}/.test(trimmed);
  if (!hasLetters) return false;

  const jobRoleOnly =
    /^(?:senior\s+)?(?:software|database|react|typescript|node\.?js|full[\s-]?stack|frontend|backend|devops|data|machine learning|ml|ai)\s+(?:developer|engineer|architect|designer)$/i.test(
      trimmed,
    );
  if (jobRoleOnly) return false;

  return true;
}

function isWellfoundHost(url: string): boolean {
  return /wellfound\.com|angel\.co/i.test(url);
}

export function isWellfoundPersonUrl(url: string): boolean {
  if (!isWellfoundHost(url)) return false;
  return /\/u\/[^/?#]+/i.test(url);
}

export function isExcludedWellfoundUrl(url: string): boolean {
  if (!isWellfoundHost(url)) return false;
  if (/\/(?:role|jobs|job|search)\b/i.test(url)) return true;
  if (/\/(?:companies|company)\b/i.test(url)) return true;
  return !isWellfoundPersonUrl(url);
}

export function isTheOrgPersonUrl(url: string): boolean {
  try {
    const segments = new URL(url).pathname.split("/").filter(Boolean);
    const orgChartIndex = segments.findIndex(
      (segment) => segment.toLowerCase() === "org-chart",
    );
    return orgChartIndex >= 0 && segments.length >= orgChartIndex + 3;
  } catch {
    return false;
  }
}

export function isSparseTheOrgProfile(profile: CandidateLike): boolean {
  if (!/theorg\.com/i.test(profile.source_url)) return false;

  if (!isTheOrgPersonUrl(profile.source_url)) return true;

  const hasLocation = Boolean(profile.location?.trim());
  const hasTitle = Boolean(profile.current_title?.trim());
  const hasCompany = Boolean(profile.current_company?.trim());
  const snippetLength = profile.snippet?.trim().length ?? 0;

  if (!looksLikePersonName(profile.name_or_title)) return true;

  if (!hasLocation && !hasTitle && !hasCompany && snippetLength < 40) return true;
  if (!hasLocation && snippetLength < 60 && !hasTitle) return true;

  return false;
}

function getListingRejectionReason(profile: CandidateLike): string | null {
  if (profile.source_url && isExcludedListingUrl(profile.source_url)) {
    if (/\/jobs?\b/i.test(profile.source_url)) {
      return "Job listing page — not a person";
    }
    if (/\/role\b/i.test(profile.source_url)) {
      return "Role listing page — not a person";
    }
    if (/\/search\b/i.test(profile.source_url)) {
      return "Search results page — not a person";
    }
    return "Listing or directory page — not a person";
  }

  if (profile.source_url && isExcludedWellfoundUrl(profile.source_url)) {
    if (/\/role\b/i.test(profile.source_url)) {
      return "Wellfound role page — not a person";
    }
    if (/\/jobs?\b/i.test(profile.source_url)) {
      return "Wellfound job listing — not a person";
    }
    return "Wellfound non-profile page — not a person";
  }

  if (isNonPersonListingTitle(profile.name_or_title)) {
    if (/\bJobs?\s+in\b/i.test(profile.name_or_title)) {
      return "Job listing title (Jobs in) — not a person";
    }
    if (/\bCandidates\b/i.test(profile.name_or_title)) {
      return "Generic candidates listing — not a person";
    }
    return "Page title is not a person name";
  }

  if (/theorg\.com/i.test(profile.source_url)) {
    if (!isTheOrgPersonUrl(profile.source_url)) {
      return "The Org page is not an org-chart person profile";
    }
    if (isSparseTheOrgProfile(profile)) {
      return "The Org profile too sparse — missing location and role details";
    }
    if (!looksLikePersonName(profile.name_or_title)) {
      return "The Org page does not include a real human name";
    }
  }

  return null;
}

export function isGitHubHost(url: string): boolean {
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase().includes("github.com");
  } catch {
    return false;
  }
}

export function extractGitHubUsername(url: string): string | null {
  try {
    const parsed = new URL(url);
    const segments = parsed.pathname.split("/").filter(Boolean);
    if (segments.length !== 1) return null;
    const username = segments[0];
    if (GITHUB_RESERVED_SEGMENTS.has(username.toLowerCase())) return null;
    return username;
  } catch {
    return null;
  }
}

export function isGitHubProfileUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, "").toLowerCase();
    if (host !== "github.com") return false;

    const segments = parsed.pathname.split("/").filter(Boolean);
    if (segments.length !== 1) return false;

    const username = segments[0];
    if (GITHUB_RESERVED_SEGMENTS.has(username.toLowerCase())) return false;

    return /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/.test(username);
  } catch {
    return false;
  }
}

export function isExcludedGitHubUrl(url: string): boolean {
  if (!isGitHubHost(url)) return false;
  if (isGitHubProfileUrl(url)) return false;

  const path = url.toLowerCase();
  if (GITHUB_EXCLUDED_PATH_PATTERNS.some((pattern) => pattern.test(path))) {
    return true;
  }

  try {
    const segments = new URL(url).pathname.split("/").filter(Boolean);
    return segments.length >= 2;
  } catch {
    return true;
  }
}

function formatGitHubUsername(username: string): string {
  return username
    .replace(/[-_]/g, " ")
    .split(/\s+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}

function githubProfileText(profile: CandidateLike): string {
  return `${profile.name_or_title} ${profile.snippet}`.trim();
}

function hasGitHubPersonalSignal(profile: CandidateLike): boolean {
  const text = githubProfileText(profile);
  return GITHUB_PERSONAL_SIGNAL_PATTERNS.some((pattern) => pattern.test(text));
}

function hasGitHubOrgBrandSignal(profile: CandidateLike): boolean {
  const text = githubProfileText(profile);
  return GITHUB_ORG_BRAND_SIGNALS.some((pattern) => pattern.test(text));
}

function hasGitHubOrgContextSignal(profile: CandidateLike): boolean {
  const text = githubProfileText(profile);
  return GITHUB_ORG_CONTEXT_PATTERNS.some((pattern) => pattern.test(text));
}

function looksLikeGitHubOrgUsername(username: string): boolean {
  const lower = username.toLowerCase();
  if (KNOWN_GITHUB_ORG_USERNAMES.has(lower)) return true;
  return GITHUB_ORG_USERNAME_PATTERNS.some((pattern) => pattern.test(lower));
}

export function isGitHubOrganization(profile: CandidateLike): boolean {
  if (!isGitHubProfileUrl(profile.source_url)) return false;

  const username = extractGitHubUsername(profile.source_url);
  if (!username) return false;

  if (looksLikeGitHubOrgUsername(username)) {
    return !hasGitHubPersonalSignal(profile);
  }

  if (hasGitHubPersonalSignal(profile)) return false;

  if (hasGitHubOrgBrandSignal(profile)) return true;

  if (hasGitHubOrgContextSignal(profile)) return true;

  const normalizedName = profile.name_or_title.trim().toLowerCase();
  const normalizedUsername = username.toLowerCase();
  if (
    normalizedName === normalizedUsername ||
    normalizedName.replace(/\s+/g, "") === normalizedUsername
  ) {
    return hasGitHubOrgContextSignal(profile) || hasGitHubOrgBrandSignal(profile);
  }

  return false;
}

function isGitHubPersonalProfile(profile: CandidateLike): boolean {
  return isGitHubProfileUrl(profile.source_url) && !isGitHubOrganization(profile);
}

function hasNameOrUsername(profile: CandidateLike): boolean {
  const username = extractGitHubUsername(profile.source_url);
  if (username && username.length >= 1) return true;

  return looksLikePersonName(profile.name_or_title);
}

function hasProfilePersonUrl(profile: CandidateLike): boolean {
  const url = profile.source_url;
  if (!url?.trim()) return false;
  if (isExcludedListingUrl(url)) return false;
  if (isExcludedWellfoundUrl(url)) return false;
  if (isGitHubProfileUrl(url)) return isGitHubPersonalProfile(profile);
  if (/linkedin\.com\/in\//i.test(url)) return true;
  if (/theorg\.com/i.test(url)) {
    return isTheOrgPersonUrl(url) && !isSparseTheOrgProfile(profile);
  }
  if (isWellfoundPersonUrl(url)) return true;
  if (/crunchbase\.com\/person\//i.test(url)) return true;
  if (/(?:twitter\.com|x\.com)\/[^/]+$/i.test(url)) return true;
  return false;
}

function hasTitleCompanyOrProfileUrl(profile: CandidateLike): boolean {
  if (profile.current_title?.trim()) return true;
  if (profile.current_company?.trim()) return true;
  return hasProfilePersonUrl(profile);
}

export function getCandidateRejectionReason(profile: CandidateLike): string {
  const listingReason = getListingRejectionReason(profile);
  if (listingReason) return listingReason;

  if (profile.source_url && isExcludedGitHubUrl(profile.source_url)) {
    if (/\/issues/i.test(profile.source_url)) return "GitHub issues page — not a person";
    if (/\/wiki/i.test(profile.source_url)) return "GitHub wiki page — not a person";
    if (/\/releases/i.test(profile.source_url)) return "GitHub releases page — not a person";
    if (/\/discussions/i.test(profile.source_url)) return "GitHub discussions page — not a person";
    if (/\/projects/i.test(profile.source_url)) return "GitHub project — not a person";
    return "GitHub repository or non-profile URL — not a person";
  }

  if (profile.source_url?.includes("github.com") && !isGitHubProfileUrl(profile.source_url)) {
    return "GitHub URL is not a user profile (github.com/<username> required)";
  }

  if (isGitHubOrganization(profile)) {
    return "GitHub organization or project account — not a person";
  }

  if (!hasNameOrUsername(profile)) {
    return "Missing person name or username";
  }

  if (!hasTitleCompanyOrProfileUrl(profile)) {
    return "Missing title, company, and valid profile URL";
  }

  return "Does not meet candidate validation rules";
}

export function isValidCandidate(profile: CandidateLike): boolean {
  if (getListingRejectionReason(profile)) return false;
  if (profile.source_url && isExcludedGitHubUrl(profile.source_url)) return false;
  if (profile.source_url?.includes("github.com") && !isGitHubProfileUrl(profile.source_url)) {
    return false;
  }
  if (isGitHubOrganization(profile)) return false;

  return hasNameOrUsername(profile) && hasTitleCompanyOrProfileUrl(profile);
}

export function normalizeCandidateProfile<T extends CandidateLike>(profile: T): T {
  const username = extractGitHubUsername(profile.source_url);
  if (!username) return profile;

  const formattedName = formatGitHubUsername(username);
  const needsName =
    !profile.name_or_title?.trim() ||
    profile.name_or_title === "Unknown" ||
    profile.name_or_title.toLowerCase() === username.toLowerCase();

  const withName = {
    ...profile,
    name_or_title: needsName ? formattedName : profile.name_or_title,
  };

  if (isGitHubOrganization(withName)) return withName;

  return {
    ...withName,
    current_title: withName.current_title ?? "Software Engineer",
  };
}

export function toDiscoveryResult(
  profile: Omit<CandidateProfile, "id">,
  rejectionReason: string,
  index: number,
  dateAdded: string,
): DiscoveryResult {
  return {
    id: `discovery-${Date.now()}-${index}`,
    name_or_title: profile.name_or_title,
    source_url: profile.source_url,
    source_type: profile.source_type,
    snippet: profile.snippet,
    search_query_used: profile.search_query_used,
    rejection_reason: rejectionReason,
    date_added: dateAdded,
  };
}

export function partitionSerperResults(
  results: SerperOrganicResult[],
  searchQuery: string,
  seenUrls: Set<string>,
  dateAdded: string,
  startIndex: number,
): {
  accepted: Omit<CandidateProfile, "id">[];
  discovery: DiscoveryResult[];
  duplicates: number;
  nextIndex: number;
} {
  const accepted: Omit<CandidateProfile, "id">[] = [];
  const discovery: DiscoveryResult[] = [];
  let duplicates = 0;
  let index = startIndex;

  for (const result of results) {
    if (!result.link) continue;

    const normalized = normalizeUrl(result.link).toLowerCase();
    if (seenUrls.has(normalized)) {
      duplicates += 1;
      continue;
    }
    seenUrls.add(normalized);

    const rawProfile = inferProfileFromResult(result, searchQuery);
    const withIntelligence = applyProfileIntelligence(
      rawProfile,
      undefined,
      result.title,
    );
    const profile: Omit<CandidateProfile, "id"> = {
      ...normalizeCandidateProfile(withIntelligence),
      status: "New",
      date_added: dateAdded,
      import_source: "Serper",
    };

    if (isValidCandidate(profile)) {
      accepted.push(profile);
    } else {
      discovery.push(
        toDiscoveryResult(
          profile,
          getCandidateRejectionReason(profile),
          index,
          dateAdded,
        ),
      );
      index += 1;
    }
  }

  return { accepted, discovery, duplicates, nextIndex: index };
}

export function partitionManualCandidate(
  profile: CandidateProfile,
): { accepted: CandidateProfile | null; discovery: DiscoveryResult | null } {
  const normalized = {
    ...profile,
    ...normalizeCandidateProfile(profile),
  };

  if (isValidCandidate(normalized)) {
    return { accepted: normalized, discovery: null };
  }

  return {
    accepted: null,
    discovery: toDiscoveryResult(
      normalized,
      getCandidateRejectionReason(normalized),
      0,
      normalized.date_added,
    ),
  };
}
