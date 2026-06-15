import {
  RECOMMENDED_ACTIONS,
  type CandidateProfile,
  type ExtractedCriteria,
  type RecommendedAction,
} from "@/lib/candidates";
import {
  analyzeCandidateHeuristics,
  buildHeuristicsContext,
} from "@/lib/ranking-heuristics";
import {
  computeMatchFactors,
  formatMatchBreakdown,
} from "@/lib/ranking-factors";
import type { SourcingMode } from "@/lib/sourcing-modes";
import {
  isEngineeringSourcingMode,
  isLegalSourcingMode,
} from "@/lib/sourcing-modes";

const OPENAI_ENDPOINT = "https://api.openai.com/v1/chat/completions";
const MODEL = "gpt-4o-mini";
const BATCH_SIZE = 5;

export interface RankCandidateInput {
  id: string;
  name_or_title: string;
  current_title: string | null;
  current_company: string | null;
  location: string | null;
  source_url: string;
  source_type: string;
  snippet: string;
  search_query_used: string;
  status: CandidateProfile["status"];
  date_added: string;
}

export interface RankRequestBody {
  jobDescription: string;
  extractedCriteria?: ExtractedCriteria;
  sourcingMode?: SourcingMode;
  candidates: RankCandidateInput[];
}

export interface EvidenceRanking {
  id: string;
  match_score: number;
  confidence_score: number;
  match_breakdown: string;
  confirmed_evidence: string;
  inferred_evidence: string;
  missing_information: string;
  negative_evidence: string;
  reasoning_summary: string;
  recommended_action: RecommendedAction;
  match_summary: string;
  must_have_matches: string;
  nice_to_have_matches: string;
  concerns: string;
}

interface OpenAiRanking {
  id: string;
  match_score: number;
  confidence_score: number;
  confirmed_evidence: string;
  inferred_evidence: string;
  missing_information: string;
  negative_evidence: string;
  reasoning_summary: string;
  recommended_action: RecommendedAction;
}

interface OpenAiResponsePayload {
  rankings: OpenAiRanking[];
}

function clampScore(score: number): number {
  return Math.max(0, Math.min(100, Math.round(score)));
}

function normalizeAction(action: string): RecommendedAction {
  const normalized = RECOMMENDED_ACTIONS.find(
    (a) => a.toLowerCase() === action.trim().toLowerCase(),
  );
  return normalized ?? "Maybe";
}

function joinEvidence(items: string[]): string {
  if (items.length === 0) return "None identified";
  return items.join("; ");
}

function mergeEvidenceField(existing: string, additions: string[]): string {
  const parts = new Set<string>();
  for (const chunk of [existing, ...additions]) {
    if (!chunk || chunk === "None identified" || chunk === "None found") continue;
    chunk.split(/[;,]/).forEach((part) => {
      const trimmed = part.trim();
      if (trimmed) parts.add(trimmed);
    });
  }
  return parts.size > 0 ? [...parts].join("; ") : "None identified";
}

function hasStrongNegativeEvidence(negativeEvidence: string): boolean {
  return (
    negativeEvidence !== "None identified" &&
    /wrong profession|clear mismatch|not a recruiter|different profession|adjacent but different/i.test(
      negativeEvidence,
    )
  );
}

function deriveRecommendedAction(
  matchScore: number,
  confidenceScore: number,
  negativeEvidence: string,
  criteria?: ExtractedCriteria,
  sourcingMode?: SourcingMode,
): RecommendedAction {
  const engineering = isEngineeringSourcingMode(criteria, sourcingMode);
  const legal = isLegalSourcingMode(criteria, sourcingMode);
  const calibrated = engineering || legal;
  const strongReviewThreshold = calibrated ? 72 : 82;
  const reviewThreshold = calibrated ? 58 : 65;
  const maybeThreshold = calibrated ? 40 : 45;
  const hasStrongNegative = hasStrongNegativeEvidence(negativeEvidence);

  if (hasStrongNegative && matchScore < maybeThreshold) return "Reject";
  if (matchScore >= strongReviewThreshold && confidenceScore >= 55) {
    return "Strong Review";
  }
  if (matchScore >= reviewThreshold && !hasStrongNegative) return "Review";
  if (matchScore >= maybeThreshold) return "Maybe";
  if (hasStrongNegative) return "Reject";
  return "Maybe";
}

function refineRanking(
  ranking: OpenAiRanking,
  candidate: RankCandidateInput,
  criteria?: ExtractedCriteria,
  sourcingMode?: SourcingMode,
): EvidenceRanking {
  const engineering = isEngineeringSourcingMode(criteria, sourcingMode);
  const legal = isLegalSourcingMode(criteria, sourcingMode);
  const heuristics = analyzeCandidateHeuristics(candidate, criteria, sourcingMode);
  const factorResult = computeMatchFactors(candidate, criteria, sourcingMode);
  const negative = mergeEvidenceField(
    ranking.negative_evidence?.trim() || "",
    heuristics.negative_signals,
  );

  let matchScore = factorResult.match_score;
  if (negative !== "None identified" && /wrong profession|clear mismatch/i.test(negative)) {
    matchScore = Math.max(0, matchScore - 30);
  }

  let confidenceScore = factorResult.confidence_score;
  if (heuristics.missing_signals.length > 3) {
    confidenceScore = Math.max(20, confidenceScore - 5);
  }

  const confirmed = mergeEvidenceField(
    ranking.confirmed_evidence?.trim() || "",
    heuristics.confirmed_signals,
  );
  const inferred = mergeEvidenceField(
    ranking.inferred_evidence?.trim() || "",
    [
      ...heuristics.inferred_signals,
      ...factorResult.company_signals.map((signal) => `company: ${signal}`),
    ],
  );
  const missing = mergeEvidenceField(
    ranking.missing_information?.trim() || "",
    heuristics.missing_signals,
  );

  matchScore = clampScore(matchScore);
  confidenceScore = clampScore(confidenceScore);

  const matchBreakdown = formatMatchBreakdown(factorResult.factors, {
    engineering,
    legal,
  });
  const reasoning =
    ranking.reasoning_summary?.trim() ||
    buildFactorReasoning(factorResult, candidate, negative);

  const recommended = deriveRecommendedAction(
    matchScore,
    confidenceScore,
    negative,
    criteria,
    sourcingMode,
  );

  return {
    id: ranking.id,
    match_score: matchScore,
    confidence_score: confidenceScore,
    match_breakdown: matchBreakdown,
    confirmed_evidence: confirmed,
    inferred_evidence: inferred,
    missing_information: missing,
    negative_evidence: negative,
    reasoning_summary: reasoning,
    recommended_action: recommended,
    match_summary: reasoning,
    must_have_matches: confirmed,
    nice_to_have_matches: inferred,
    concerns: missing !== "None identified" ? missing : negative,
  };
}

function buildFactorReasoning(
  factorResult: ReturnType<typeof computeMatchFactors>,
  candidate: RankCandidateInput,
  negative: string,
): string {
  const title = candidate.current_title ?? "unknown title";
  const company = candidate.current_company ?? "unknown company";
  const parts = [
    `${title} at ${company} scores ${factorResult.match_score} across calibrated factors.`,
    factorResult.company_signals.length
      ? `Company signals: ${factorResult.company_signals.join(", ")}.`
      : null,
    factorResult.evidence_signal_count <= 3
      ? "Limited evidence quantity keeps confidence moderate."
      : null,
    negative !== "None identified" ? `Concerns: ${negative}.` : null,
  ].filter(Boolean);

  return parts.join(" ") || "Profile shows partial alignment; manual review recommended.";
}

function buildSystemPrompt(): string {
  return `You are an evidence-based recruiter intelligence assistant (Version 9: Ranking Calibration).

Core principle: Lack of evidence is NOT evidence of lack. Missing information lowers confidence, not match.

Your job is to extract evidence and reasoning. Match scores are computed separately via calibrated factor weighting — do NOT cluster all candidates around the same score.

Score each candidate using ONLY text provided (title, company, location, snippet, URL, search query).

## Your focus
- confirmed_evidence: explicit facts from snippet/title/company/location
- inferred_evidence: reasonable recruiter inferences (company environment, recruiting specialty)
- missing_information: gaps that lower confidence only
- negative_evidence: clear mismatches only, or "None identified"
- reasoning_summary: 1-2 sentence recruiter-style summary referencing specific signals

## Company heuristics for inference
- BairesDev → technical recruiting, software engineers, LATAM
- GitLab → remote-first, software engineers
- Betterfly/Buk → startup, SaaS
- Globant → technical recruiting

## Recommended Action guidance
- Strong Review: strong multi-factor alignment with decent evidence
- Review: good title/company fit with incomplete evidence
- Maybe: weak or ambiguous fit
- Reject: ONLY clear mismatch or wrong profession

Return valid JSON only:
{
  "rankings": [
    {
      "id": "candidate id",
      "match_score": 0-100,
      "confidence_score": 0-100,
      "confirmed_evidence": "string",
      "inferred_evidence": "string",
      "missing_information": "string",
      "negative_evidence": "string",
      "reasoning_summary": "string",
      "recommended_action": "Strong Review|Review|Maybe|Reject"
    }
  ]
}`;
}

function buildUserPrompt(
  jobDescription: string,
  extractedCriteria: ExtractedCriteria | undefined,
  candidates: RankCandidateInput[],
  sourcingMode?: SourcingMode,
): string {
  return JSON.stringify(
    {
      jobDescription,
      extractedCriteria: extractedCriteria ?? null,
      sourcingMode: sourcingMode ?? "general",
      candidates: candidates.map((c) => {
        const heuristics = analyzeCandidateHeuristics(
          c,
          extractedCriteria,
          sourcingMode,
        );
        const factors = computeMatchFactors(c, extractedCriteria, sourcingMode);
        const engineering = isEngineeringSourcingMode(extractedCriteria, sourcingMode);
        const legal = isLegalSourcingMode(extractedCriteria, sourcingMode);
        return {
          id: c.id,
          name_or_title: c.name_or_title,
          current_title: c.current_title,
          current_company: c.current_company,
          location: c.location,
          source_url: c.source_url,
          source_type: c.source_type,
          snippet: c.snippet,
          search_query_used: c.search_query_used,
          recruiter_heuristics: buildHeuristicsContext(c, heuristics),
          calibrated_factor_preview: formatMatchBreakdown(factors.factors, {
            engineering,
            legal,
          }),
        };
      }),
    },
    null,
    2,
  );
}

async function rankBatch(
  apiKey: string,
  jobDescription: string,
  extractedCriteria: ExtractedCriteria | undefined,
  candidates: RankCandidateInput[],
  sourcingMode?: SourcingMode,
): Promise<EvidenceRanking[]> {
  const response = await fetch(OPENAI_ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: MODEL,
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: buildSystemPrompt() },
        {
          role: "user",
          content: buildUserPrompt(
            jobDescription,
            extractedCriteria,
            candidates,
            sourcingMode,
          ),
        },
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
    throw new Error("OpenAI returned an empty response.");
  }

  let parsed: OpenAiResponsePayload;
  try {
    parsed = JSON.parse(content) as OpenAiResponsePayload;
  } catch {
    throw new Error("OpenAI returned invalid JSON.");
  }

  if (!Array.isArray(parsed.rankings)) {
    throw new Error("OpenAI response missing rankings array.");
  }

  const candidateMap = new Map(candidates.map((c) => [c.id, c]));

  return parsed.rankings.map((ranking) => {
    const candidate = candidateMap.get(ranking.id);
    const normalized: OpenAiRanking = {
      id: ranking.id,
      match_score: clampScore(Number(ranking.match_score) || 0),
      confidence_score: clampScore(Number(ranking.confidence_score) || 30),
      confirmed_evidence:
        ranking.confirmed_evidence?.trim() || "None identified",
      inferred_evidence:
        ranking.inferred_evidence?.trim() || "None identified",
      missing_information:
        ranking.missing_information?.trim() || "None identified",
      negative_evidence:
        ranking.negative_evidence?.trim() || "None identified",
      reasoning_summary:
        ranking.reasoning_summary?.trim() || "No summary provided.",
      recommended_action: normalizeAction(ranking.recommended_action ?? "Maybe"),
    };

    if (!candidate) return fallbackRanking(normalized.id);

    return refineRanking(normalized, candidate, extractedCriteria, sourcingMode);
  });
}

function fallbackRanking(id: string): EvidenceRanking {
  return {
    id,
    match_score: 0,
    confidence_score: 0,
    match_breakdown: "",
    confirmed_evidence: "None identified",
    inferred_evidence: "None identified",
    missing_information: "Ranking could not be generated",
    negative_evidence: "None identified",
    reasoning_summary:
      "Ranking could not be generated for this profile. Review manually.",
    recommended_action: "Maybe",
    match_summary:
      "Ranking could not be generated for this profile. Review manually.",
    must_have_matches: "None identified",
    nice_to_have_matches: "None identified",
    concerns: "AI ranking missing for this result.",
  };
}

function heuristicOnlyRanking(
  candidate: RankCandidateInput,
  criteria?: ExtractedCriteria,
  sourcingMode?: SourcingMode,
): EvidenceRanking {
  const engineering = isEngineeringSourcingMode(criteria, sourcingMode);
  const legal = isLegalSourcingMode(criteria, sourcingMode);
  const heuristics = analyzeCandidateHeuristics(candidate, criteria, sourcingMode);
  const factorResult = computeMatchFactors(candidate, criteria, sourcingMode);
  const matchScore = clampScore(factorResult.match_score);
  const confidenceScore = clampScore(
    Math.min(
      factorResult.confidence_score,
      heuristics.confidence_cap ?? factorResult.confidence_score,
    ),
  );
  const negative = joinEvidence(heuristics.negative_signals);
  const recommended = deriveRecommendedAction(
    matchScore,
    confidenceScore,
    negative,
    criteria,
    sourcingMode,
  );
  const matchBreakdown = formatMatchBreakdown(factorResult.factors, {
    engineering,
    legal,
  });

  const reasoning = buildFactorReasoning(factorResult, candidate, negative);

  return {
    id: candidate.id,
    match_score: matchScore,
    confidence_score: confidenceScore,
    match_breakdown: matchBreakdown,
    confirmed_evidence: joinEvidence(heuristics.confirmed_signals),
    inferred_evidence: joinEvidence([
      ...heuristics.inferred_signals,
      ...factorResult.company_signals,
    ]),
    missing_information: joinEvidence(heuristics.missing_signals),
    negative_evidence: negative,
    reasoning_summary: reasoning,
    recommended_action: recommended,
    match_summary: reasoning,
    must_have_matches: joinEvidence(heuristics.confirmed_signals),
    nice_to_have_matches: joinEvidence(heuristics.inferred_signals),
    concerns: joinEvidence(heuristics.missing_signals),
  };
}

export async function rankCandidates(
  apiKey: string,
  jobDescription: string,
  extractedCriteria: ExtractedCriteria | undefined,
  candidates: RankCandidateInput[],
  sourcingMode?: SourcingMode,
): Promise<Map<string, EvidenceRanking>> {
  const results = new Map<string, EvidenceRanking>();

  for (let i = 0; i < candidates.length; i += BATCH_SIZE) {
    const batch = candidates.slice(i, i + BATCH_SIZE);
    const rankings = await rankBatch(
      apiKey,
      jobDescription,
      extractedCriteria,
      batch,
      sourcingMode,
    );

    for (const ranking of rankings) {
      results.set(ranking.id, ranking);
    }

    for (const candidate of batch) {
      if (!results.has(candidate.id)) {
        results.set(
          candidate.id,
          heuristicOnlyRanking(candidate, extractedCriteria, sourcingMode),
        );
      }
    }
  }

  return results;
}

export function mergeRankingsIntoCandidates(
  candidates: CandidateProfile[],
  rankings: Map<string, EvidenceRanking>,
): CandidateProfile[] {
  return candidates.map((candidate) => {
    const ranking = rankings.get(candidate.id);
    if (!ranking) return candidate;

    return {
      ...candidate,
      match_score: ranking.match_score,
      confidence_score: ranking.confidence_score,
      match_breakdown: ranking.match_breakdown,
      confirmed_evidence: ranking.confirmed_evidence,
      inferred_evidence: ranking.inferred_evidence,
      missing_information: ranking.missing_information,
      negative_evidence: ranking.negative_evidence,
      reasoning_summary: ranking.reasoning_summary,
      recommended_action: ranking.recommended_action,
      match_summary: ranking.match_summary,
      must_have_matches: ranking.must_have_matches,
      nice_to_have_matches: ranking.nice_to_have_matches,
      concerns: ranking.concerns,
    };
  });
}
