import { NextResponse } from "next/server";
import type { CandidateProfile } from "@/lib/candidates";
import { applyProfileIntelligenceToCandidates } from "@/lib/profile-intelligence";
import {
  mergeRankingsIntoCandidates,
  rankCandidates,
  type RankRequestBody,
} from "@/lib/ranking";

export async function POST(request: Request) {
  const apiKey = process.env.OPENAI_API_KEY;

  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          "OPENAI_API_KEY is not configured. Add it to .env.local to enable AI ranking.",
      },
      { status: 503 },
    );
  }

  let body: RankRequestBody;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const jobDescription = body.jobDescription?.trim();
  const candidates = body.candidates?.filter((c) => c?.id);

  if (!jobDescription) {
    return NextResponse.json(
      { error: "Job description is required." },
      { status: 400 },
    );
  }

  if (!candidates?.length) {
    return NextResponse.json(
      { error: "At least one candidate is required." },
      { status: 400 },
    );
  }

  try {
    const intelligenceCandidates = applyProfileIntelligenceToCandidates(
      candidates as CandidateProfile[],
      body.extractedCriteria,
    );

    const rankings = await rankCandidates(
      apiKey,
      jobDescription,
      body.extractedCriteria,
      intelligenceCandidates,
      body.sourcingMode,
    );

    const rankedCandidates = mergeRankingsIntoCandidates(
      intelligenceCandidates,
      rankings,
    );

    return NextResponse.json({
      candidates: rankedCandidates,
      count: rankedCandidates.length,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Ranking request failed.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
