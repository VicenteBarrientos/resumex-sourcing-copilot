import {
  inferSourceTypeFromUrl,
  type CandidateProfile,
} from "@/lib/candidates";
import {
  normalizeCandidateProfile,
  partitionManualCandidate,
  type DiscoveryResult,
} from "@/lib/candidate-validation";
import {
  applyProfileIntelligence,
  parseLinkedInSearchTitle,
} from "@/lib/profile-intelligence";

const URL_PATTERN = /^https?:\/\/[^\s]+$/i;

function isUrlLine(line: string): boolean {
  return URL_PATTERN.test(line.trim());
}

function nameFromUrlPath(url: string): string | null {
  try {
    const parsed = new URL(url.trim());
    const segments = parsed.pathname.split("/").filter(Boolean);
    const slug = segments[segments.length - 1];
    if (!slug || slug.length < 2) return null;

    const cleaned = decodeURIComponent(slug)
      .replace(/[_+]/g, " ")
      .replace(/-/g, " ")
      .trim();

    if (!cleaned || /^\d+$/.test(cleaned)) return null;

    return cleaned
      .split(/\s+/)
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
      .join(" ");
  } catch {
    return null;
  }
}

export interface ParsedManualCandidate {
  name_or_title: string;
  current_title: string | null;
  current_company: string | null;
  location: string | null;
  snippet: string;
}

export function parseManualTextLine(line: string): ParsedManualCandidate {
  const parts = line
    .split(/\s*(?:—|–)\s*|\s+-\s+/)
    .map((part) => part.trim())
    .filter(Boolean);

  const name_or_title = parts[0] ?? line.trim();
  let current_title: string | null = null;
  let current_company: string | null = null;
  let location: string | null = null;

  if (parts.length === 1) {
    return {
      name_or_title,
      current_title,
      current_company,
      location,
      snippet: line.trim(),
    };
  }

  if (parts.length === 2) {
    const linkedInParsed = parseLinkedInSearchTitle(line);
    if (linkedInParsed.title && linkedInParsed.company) {
      return {
        name_or_title: linkedInParsed.name ?? name_or_title,
        current_title: linkedInParsed.title,
        current_company: linkedInParsed.company,
        location: linkedInParsed.location,
        snippet: line.trim(),
      };
    }

    const titlePart = parts[1];
    const atMatch = titlePart.match(/^(.+?)\s+at\s+(.+)$/i);
    if (atMatch) {
      current_title = atMatch[1].trim();
      current_company = atMatch[2].trim();
    } else {
      current_title = titlePart;
    }

    return {
      name_or_title,
      current_title,
      current_company,
      location,
      snippet: line.trim(),
    };
  }

  if (parts.length === 3) {
    return {
      name_or_title,
      current_title: parts[1],
      current_company: parts[2],
      location,
      snippet: line.trim(),
    };
  }

  current_title = parts[1];
  current_company = parts[2];
  location = parts[3];

  const extra = parts.slice(4);
  const snippet =
    extra.length > 0
      ? `${line.trim()} · Keywords: ${extra.join(", ")}`
      : line.trim();

  return {
    name_or_title,
    current_title,
    current_company,
    location,
    snippet,
  };
}

function buildManualCandidate(
  line: string,
  index: number,
  dateAdded: string,
): CandidateProfile | null {
  const trimmed = line.trim();

  if (isUrlLine(trimmed)) {
    const inferredName = nameFromUrlPath(trimmed);
    return normalizeCandidateProfile({
      id: `manual-url-${Date.now()}-${index}`,
      name_or_title: inferredName ?? "Unknown",
      current_title: null,
      current_company: null,
      location: null,
      source_url: trimmed,
      source_type: inferSourceTypeFromUrl(trimmed, ""),
      snippet: `Manually imported URL: ${trimmed}`,
      search_query_used: "",
      status: "New",
      date_added: dateAdded,
      import_source: "Manual",
    }) as CandidateProfile;
  }

  const parsed = parseManualTextLine(trimmed);
  const profile: CandidateProfile = {
    id: `manual-note-${Date.now()}-${index}`,
    name_or_title: parsed.name_or_title,
    current_title: parsed.current_title,
    current_company: parsed.current_company,
    location: parsed.location,
    source_url: "",
    source_type: "Manual",
    snippet: parsed.snippet,
    search_query_used: "",
    status: "New",
    date_added: dateAdded,
    import_source: "Manual",
  };

  return normalizeCandidateProfile(profile);
}

export interface ManualImportResult {
  candidates: CandidateProfile[];
  discovery: DiscoveryResult[];
}

export function parseManualImport(
  text: string,
  existingCandidates: CandidateProfile[] = [],
): ManualImportResult {
  const lines = text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length === 0) return { candidates: [], discovery: [] };

  const dateAdded = new Date().toISOString().split("T")[0];
  const existingUrls = new Set(
    existingCandidates
      .map((c) => c.source_url.trim().toLowerCase())
      .filter(Boolean),
  );
  const existingSnippets = new Set(
    existingCandidates
      .filter((c) => !c.source_url.trim())
      .map((c) => c.snippet.trim().toLowerCase()),
  );

  const imported: CandidateProfile[] = [];
  const rejected: DiscoveryResult[] = [];

  lines.forEach((line, index) => {
    const candidate = buildManualCandidate(line, index, dateAdded);
    if (!candidate) return;

    const { accepted, discovery } = partitionManualCandidate(candidate);

    if (discovery) {
      rejected.push(discovery);
      return;
    }

    if (!accepted) return;

    if (accepted.source_url) {
      const normalized = accepted.source_url.trim().toLowerCase();
      if (existingUrls.has(normalized)) return;
      existingUrls.add(normalized);
    } else {
      const normalizedSnippet = accepted.snippet.trim().toLowerCase();
      if (existingSnippets.has(normalizedSnippet)) return;
      existingSnippets.add(normalizedSnippet);
    }

    imported.push(applyProfileIntelligence(accepted, undefined, line));
  });

  return { candidates: imported, discovery: rejected };
}
