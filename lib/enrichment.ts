import type { CandidateEnrichment, CandidateProfile } from "@/lib/candidates";
import { fetchPageExtract, type PageExtract } from "@/lib/page-extract";

const OPENAI_ENDPOINT = "https://api.openai.com/v1/chat/completions";
const MODEL = "gpt-4o-mini";

export interface EnrichCandidateInput {
  id: string;
  name_or_title: string;
  current_title: string | null;
  current_company: string | null;
  location: string | null;
  source_url: string;
  source_type: string;
  snippet: string;
  search_query_used: string;
}

interface OpenAiEnrichmentPayload {
  candidate_name: string;
  likely_current_title: string;
  likely_current_company: string;
  likely_location: string;
  years_experience_estimate: string;
  skills_detected: string;
  industries_detected: string;
  evidence_summary: string;
  confidence_score: number;
}

function clampConfidence(score: number): number {
  return Math.max(0, Math.min(100, Math.round(score)));
}

function normalizeUnknown(value: string | undefined | null): string {
  const trimmed = value?.trim();
  if (!trimmed || trimmed.toLowerCase() === "unknown") return "Unknown";
  return trimmed;
}

function buildSystemPrompt(): string {
  return `You are a conservative recruiter enrichment assistant.

Extract candidate information ONLY from the provided page content and search snippet.
Rules:
- NEVER invent employers, titles, skills, experience, or credentials.
- If a field cannot be supported by the evidence, set it to "Unknown".
- years_experience_estimate must be "Unknown" unless explicit years are stated in the evidence.
- skills_detected and industries_detected should be comma-separated values, or "Unknown".
- evidence_summary must cite only what is present in the provided text.
- confidence_score (0-100) reflects how much reliable evidence was available. Use low scores when data is sparse or fetch failed.
- Prefer the search snippet and page title when full page text is unavailable.

Return valid JSON only:
{
  "candidate_name": "string or Unknown",
  "likely_current_title": "string or Unknown",
  "likely_current_company": "string or Unknown",
  "likely_location": "string or Unknown",
  "years_experience_estimate": "string or Unknown",
  "skills_detected": "comma-separated or Unknown",
  "industries_detected": "comma-separated or Unknown",
  "evidence_summary": "1-3 sentences",
  "confidence_score": 0-100
}`;
}

function buildUserPrompt(
  candidate: EnrichCandidateInput,
  page: PageExtract,
): string {
  return JSON.stringify(
    {
      candidate_from_search: {
        name_or_title: candidate.name_or_title,
        current_title: candidate.current_title,
        current_company: candidate.current_company,
        location: candidate.location,
        source_url: candidate.source_url,
        source_type: candidate.source_type,
        snippet: candidate.snippet,
        search_query_used: candidate.search_query_used,
      },
      fetched_page: {
        page_title: page.page_title,
        meta_description: page.meta_description,
        visible_text: page.visible_text,
        fetch_error: page.fetch_error,
      },
    },
    null,
    2,
  );
}

function fallbackEnrichment(
  candidate: EnrichCandidateInput,
  page: PageExtract,
): CandidateEnrichment {
  return {
    page_title: page.page_title,
    meta_description: page.meta_description,
    candidate_name: candidate.name_or_title || "Unknown",
    likely_current_title: candidate.current_title ?? "Unknown",
    likely_current_company: candidate.current_company ?? "Unknown",
    likely_location: candidate.location ?? "Unknown",
    years_experience_estimate: "Unknown",
    skills_detected: "Unknown",
    industries_detected: "Unknown",
    evidence_summary:
      page.fetch_error ??
      "Enrichment unavailable. Only search snippet data is present.",
    confidence_score: page.fetch_error ? 10 : 20,
    fetch_error: page.fetch_error,
    enriched_at: new Date().toISOString(),
  };
}

async function enrichWithOpenAi(
  apiKey: string,
  candidate: EnrichCandidateInput,
  page: PageExtract,
): Promise<CandidateEnrichment> {
  const response = await fetch(OPENAI_ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: MODEL,
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: buildSystemPrompt() },
        { role: "user", content: buildUserPrompt(candidate, page) },
      ],
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`OpenAI API error (${response.status}): ${text}`);
  }

  const data = (await response.json()) as {
    choices?: { message?: { content?: string } }[];
  };

  const content = data.choices?.[0]?.message?.content;
  if (!content) {
    return fallbackEnrichment(candidate, page);
  }

  let parsed: OpenAiEnrichmentPayload;
  try {
    parsed = JSON.parse(content) as OpenAiEnrichmentPayload;
  } catch {
    return fallbackEnrichment(candidate, page);
  }

  return {
    page_title: page.page_title,
    meta_description: page.meta_description,
    candidate_name: normalizeUnknown(parsed.candidate_name),
    likely_current_title: normalizeUnknown(parsed.likely_current_title),
    likely_current_company: normalizeUnknown(parsed.likely_current_company),
    likely_location: normalizeUnknown(parsed.likely_location),
    years_experience_estimate: normalizeUnknown(parsed.years_experience_estimate),
    skills_detected: normalizeUnknown(parsed.skills_detected),
    industries_detected: normalizeUnknown(parsed.industries_detected),
    evidence_summary:
      normalizeUnknown(parsed.evidence_summary) === "Unknown"
        ? "Insufficient evidence in available page content."
        : parsed.evidence_summary.trim(),
    confidence_score: clampConfidence(Number(parsed.confidence_score) || 0),
    fetch_error: page.fetch_error,
    enriched_at: new Date().toISOString(),
  };
}

export async function enrichCandidate(
  apiKey: string,
  candidate: EnrichCandidateInput,
): Promise<CandidateEnrichment> {
  const page = candidate.source_url.trim()
    ? await fetchPageExtract(candidate.source_url)
    : {
        page_title: null,
        meta_description: null,
        visible_text: candidate.snippet.slice(0, 3000),
        fetch_error: "No source URL — using manual import notes only.",
      };

  try {
    return await enrichWithOpenAi(apiKey, candidate, page);
  } catch {
    return fallbackEnrichment(candidate, page);
  }
}

export function mergeEnrichmentIntoCandidates(
  candidates: CandidateProfile[],
  enrichments: Map<string, CandidateEnrichment>,
): CandidateProfile[] {
  return candidates.map((candidate) => {
    const enrichment = enrichments.get(candidate.id);
    if (!enrichment) return candidate;
    return { ...candidate, enrichment };
  });
}
