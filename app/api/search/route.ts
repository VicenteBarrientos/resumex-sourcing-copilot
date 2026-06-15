import { NextResponse } from "next/server";
import { partitionSerperResults } from "@/lib/candidate-validation";
import {
  buildSearchEffectiveness,
  SERPER_CREDITS_PER_SEARCH,
  type SearchRunRequest,
} from "@/lib/search-cost";

const SERPER_ENDPOINT = "https://google.serper.dev/search";
const RESULTS_PER_QUERY = 5;

interface SerperOrganicResult {
  title: string;
  link: string;
  snippet: string;
  position?: number;
}

interface SerperResponse {
  organic?: SerperOrganicResult[];
}

async function searchSerper(query: string, apiKey: string): Promise<SerperOrganicResult[]> {
  const response = await fetch(SERPER_ENDPOINT, {
    method: "POST",
    headers: {
      "X-API-KEY": apiKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      q: query,
      num: RESULTS_PER_QUERY,
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Serper API error (${response.status}): ${text}`);
  }

  const data = (await response.json()) as SerperResponse;
  return (data.organic ?? []).slice(0, RESULTS_PER_QUERY);
}

function normalizeSearchRuns(body: {
  searches?: SearchRunRequest[];
  queries?: string[];
}): SearchRunRequest[] {
  if (body.searches?.length) {
    return body.searches
      .filter((search) => search?.query?.trim())
      .map((search, index) => ({
        id: search.id ?? `search-${index}`,
        query: search.query.trim(),
        label: search.label ?? "Search",
        sourceType: search.sourceType ?? "Open Web",
      }));
  }

  return (body.queries ?? [])
    .filter((query) => typeof query === "string" && query.trim())
    .map((query, index) => ({
      id: `legacy-search-${index}`,
      query: query.trim(),
      label: `Search ${index + 1}`,
      sourceType: "Open Web",
    }));
}

export async function POST(request: Request) {
  const apiKey = process.env.SERPER_API_KEY;

  if (!apiKey) {
    return NextResponse.json(
      { error: "SERPER_API_KEY is not configured on the server." },
      { status: 500 },
    );
  }

  let body: { searches?: SearchRunRequest[]; queries?: string[] };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const searchRuns = normalizeSearchRuns(body);

  if (!searchRuns.length) {
    return NextResponse.json(
      { error: "At least one search query is required." },
      { status: 400 },
    );
  }

  try {
    const seenUrls = new Set<string>();
    const candidates: ReturnType<typeof partitionSerperResults>["accepted"] = [];
    const discovery: ReturnType<typeof partitionSerperResults>["discovery"] = [];
    let duplicateResults = 0;
    let partitionIndex = 0;
    const dateAdded = new Date().toISOString().split("T")[0];
    const runMetrics: Array<{
      id: string;
      label: string;
      sourceType: string;
      query: string;
      candidatesFound: number;
      rejectedFound: number;
      duplicatesFound: number;
    }> = [];

    for (const searchRun of searchRuns) {
      const results = await searchSerper(searchRun.query, apiKey);
      const partitioned = partitionSerperResults(
        results,
        searchRun.query,
        seenUrls,
        dateAdded,
        partitionIndex,
      );

      candidates.push(...partitioned.accepted);
      discovery.push(...partitioned.discovery);
      duplicateResults += partitioned.duplicates;
      partitionIndex = partitioned.nextIndex;

      runMetrics.push({
        id: searchRun.id,
        label: searchRun.label,
        sourceType: searchRun.sourceType,
        query: searchRun.query,
        candidatesFound: partitioned.accepted.length,
        rejectedFound: partitioned.discovery.length,
        duplicatesFound: partitioned.duplicates,
      });
    }

    const effectiveness = buildSearchEffectiveness(runMetrics);
    const creditsUsed = searchRuns.length * SERPER_CREDITS_PER_SEARCH;

    return NextResponse.json({
      candidates,
      discovery,
      stats: {
        people_found: candidates.length,
        results_rejected: discovery.length,
        duplicate_results: duplicateResults,
        credits_used: creditsUsed,
        candidates_per_credit:
          creditsUsed > 0
            ? Number((candidates.length / creditsUsed).toFixed(2))
            : 0,
      },
      effectiveness,
      count: candidates.length,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Search request failed.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
