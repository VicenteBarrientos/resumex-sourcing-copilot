import { NextResponse } from "next/server";
import {
  parseJobDescriptionWithAi,
  parsedToExtractedCriteria,
} from "@/lib/jd-parse";

export async function POST(request: Request) {
  const apiKey = process.env.OPENAI_API_KEY?.trim();

  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          "OPENAI_API_KEY is not configured. Add it to .env.local and restart the dev server to enable AI job description parsing.",
        configured: false,
      },
      { status: 503 },
    );
  }

  let body: { jobDescription?: string };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const jobDescription = body.jobDescription?.trim();

  if (!jobDescription) {
    return NextResponse.json(
      { error: "Job description is required." },
      { status: 400 },
    );
  }

  try {
    const parsed = await parseJobDescriptionWithAi(apiKey, jobDescription);
    const criteria = parsedToExtractedCriteria(parsed, "ai");

    return NextResponse.json({
      parsed,
      criteria,
      parse_source: "ai" as const,
      configured: true,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Job description parsing failed.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
