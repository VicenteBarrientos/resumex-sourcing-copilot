import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildExportSummary,
  filterCandidatesForExport,
} from "./candidate-export.ts";
import type { CandidateProfile } from "./candidates.ts";

function makeCandidate(
  overrides: Partial<CandidateProfile> = {},
): CandidateProfile {
  return {
    id: "candidate-1",
    name_or_title: "Jane Doe",
    current_title: "Software Engineer",
    current_company: "Acme",
    location: "Remote",
    source_url: "https://www.linkedin.com/in/janedoe",
    source_type: "LinkedIn Profiles",
    snippet: "Engineer at Acme",
    search_query_used: "engineer",
    status: "New",
    date_added: "2026-06-14",
    import_source: "Serper",
    ...overrides,
  };
}

describe("candidate export filtering", () => {
  it("exports only Strong Review, Review, or Shortlisted by default", () => {
    const candidates = [
      makeCandidate({
        id: "1",
        recommended_action: "Strong Review",
        match_score: 90,
      }),
      makeCandidate({
        id: "2",
        recommended_action: "Review",
        match_score: 75,
      }),
      makeCandidate({
        id: "3",
        status: "Shortlisted",
        recommended_action: "Maybe",
        match_score: 60,
      }),
      makeCandidate({
        id: "4",
        recommended_action: "Maybe",
        match_score: 55,
      }),
      makeCandidate({
        id: "5",
        recommended_action: "Reject",
        match_score: 20,
      }),
    ];

    const exported = filterCandidatesForExport(candidates, "default");
    assert.equal(exported.length, 3);
    assert.deepEqual(
      exported.map((candidate) => candidate.id),
      ["1", "2", "3"],
    );
  });

  it("exports reviewed and shortlisted candidates in reviewed mode", () => {
    const candidates = [
      makeCandidate({ id: "1", status: "Reviewed" }),
      makeCandidate({ id: "2", status: "Shortlisted" }),
      makeCandidate({ id: "3", status: "Contacted" }),
      makeCandidate({ id: "4", status: "New" }),
    ];

    const exported = filterCandidatesForExport(candidates, "reviewed");
    assert.equal(exported.length, 3);
  });

  it("exports only shortlisted candidates in shortlisted mode", () => {
    const candidates = [
      makeCandidate({ id: "1", status: "Shortlisted" }),
      makeCandidate({ id: "2", status: "Reviewed" }),
      makeCandidate({ id: "3", status: "New", recommended_action: "Review" }),
    ];

    const exported = filterCandidatesForExport(candidates, "shortlisted");
    assert.equal(exported.length, 1);
    assert.equal(exported[0]?.id, "1");
  });

  it("never exports job listing pages", () => {
    const candidates = [
      makeCandidate({
        id: "job-page",
        name_or_title: "React Developer Jobs in Spain",
        source_url: "https://wellfound.com/jobs/react-developer-spain",
        recommended_action: "Review",
        match_score: 80,
      }),
      makeCandidate({
        id: "person",
        recommended_action: "Review",
        match_score: 80,
      }),
    ];

    const exported = filterCandidatesForExport(candidates, "default");
    assert.equal(exported.length, 1);
    assert.equal(exported[0]?.id, "person");
  });

  it("builds export warning message with excluded counts", () => {
    const candidates = [
      makeCandidate({ id: "1", recommended_action: "Review", match_score: 80 }),
      makeCandidate({ id: "2", recommended_action: "Maybe", match_score: 50 }),
      makeCandidate({ id: "3", recommended_action: "Reject", match_score: 10 }),
    ];

    const summary = buildExportSummary(candidates, "default");
    assert.equal(summary.exportCount, 1);
    assert.equal(summary.excludedCount, 2);
    assert.match(summary.warningMessage, /exporting 1 candidate/i);
    assert.match(summary.warningMessage, /2 unranked or rejected candidates are excluded/i);
  });
});
