import { NextResponse } from "next/server";
import type {
  CandidateEnrichment,
  CandidateProfile,
  ExtractedCriteria,
} from "@/lib/candidates";
import { enrichCandidate } from "@/lib/enrichment";
import { sortCandidatesForEnrichment } from "@/lib/profile-intelligence";

export async function POST(request: Request) {
  const apiKey = process.env.OPENAI_API_KEY;

  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          "OPENAI_API_KEY is not configured. Add it to .env.local to enable candidate enrichment.",
      },
      { status: 503 },
    );
  }

  let body: {
    candidates?: CandidateProfile[];
    extractedCriteria?: ExtractedCriteria;
  };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const candidates = body.candidates?.filter((c) => c?.id);

  if (!candidates?.length) {
    return NextResponse.json(
      { error: "At least one candidate is required." },
      { status: 400 },
    );
  }

  try {
    const prioritizedCandidates = sortCandidatesForEnrichment(
      candidates as CandidateProfile[],
      body.extractedCriteria,
    );
    const enrichments: { id: string; enrichment: CandidateEnrichment }[] = [];

    for (const candidate of prioritizedCandidates) {
      const enrichment = await enrichCandidate(apiKey, candidate);
      enrichments.push({ id: candidate.id, enrichment });
    }

    return NextResponse.json({
      enrichments,
      count: enrichments.length,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Enrichment request failed.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
