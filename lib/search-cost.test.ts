import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SourcingSearch } from "./projects.ts";
import {
  applySearchPreset,
  buildSearchEffectiveness,
  estimateSearchCost,
  filterSelectedSearches,
  getSearchId,
  summarizeSearchEffectiveness,
} from "./search-cost.ts";

const ENGINEERING_SEARCHES: SourcingSearch[] = [
  {
    section: "Talent Pool Searches",
    searchLabel: "LinkedIn Title Search",
    sourceType: "LinkedIn X-Ray",
    query: 'site:linkedin.com/in "Software Engineer"',
  },
  {
    section: "Talent Pool Searches",
    searchLabel: "LinkedIn Company Search",
    sourceType: "LinkedIn X-Ray",
    query: 'site:linkedin.com/in "Software Engineer" "Globant"',
  },
  {
    section: "Talent Pool Searches",
    searchLabel: "LinkedIn Skills Search",
    sourceType: "LinkedIn X-Ray",
    query: "site:linkedin.com/in TypeScript React",
  },
  {
    section: "Talent Pool Searches",
    searchLabel: "LinkedIn Startup Search",
    sourceType: "LinkedIn X-Ray",
    query: 'site:linkedin.com/in "Software Engineer" SaaS',
  },
  {
    section: "Talent Pool Searches",
    searchLabel: "GitHub TypeScript Search",
    sourceType: "GitHub",
    query: "site:github.com TypeScript",
  },
];

describe("search cost estimation", () => {
  it("estimates one credit per selected search", () => {
    const selected = new Set(
      ENGINEERING_SEARCHES.map((search, index) => getSearchId(search, index)),
    );
    const estimate = estimateSearchCost(ENGINEERING_SEARCHES, selected);

    assert.equal(estimate.selectedCount, 5);
    assert.equal(estimate.totalCredits, 5);
    assert.equal(estimate.items[0]?.credits, 1);
    assert.match(estimate.items[0]?.label ?? "", /LinkedIn Title Search/);
  });

  it("supports linkedin-only preset", () => {
    const selected = applySearchPreset(ENGINEERING_SEARCHES, "linkedin");
    assert.equal(selected.size, 4);
    assert.equal(
      filterSelectedSearches(ENGINEERING_SEARCHES, selected).every((item) =>
        /linkedin/i.test(item.sourceType),
      ),
      true,
    );
  });

  it("supports company-only preset", () => {
    const selected = applySearchPreset(ENGINEERING_SEARCHES, "company");
    assert.equal(selected.size, 1);
    assert.match(
      filterSelectedSearches(ENGINEERING_SEARCHES, selected)[0]?.label ?? "",
      /Company Search/,
    );
  });

  it("supports skip-github preset", () => {
    const selected = applySearchPreset(ENGINEERING_SEARCHES, "no-github");
    assert.equal(selected.size, 4);
    assert.equal(
      filterSelectedSearches(ENGINEERING_SEARCHES, selected).some((item) =>
        /github/i.test(item.sourceType),
      ),
      false,
    );
  });
});

describe("search effectiveness", () => {
  it("tracks candidates found per credit", () => {
    const effectiveness = buildSearchEffectiveness([
      {
        id: "1",
        label: "LinkedIn Title Search",
        sourceType: "LinkedIn X-Ray",
        query: "site:linkedin.com/in engineer",
        candidatesFound: 3,
        rejectedFound: 1,
        duplicatesFound: 0,
      },
      {
        id: "2",
        label: "GitHub TypeScript Search",
        sourceType: "GitHub",
        query: "site:github.com TypeScript",
        candidatesFound: 0,
        rejectedFound: 2,
        duplicatesFound: 0,
      },
    ]);

    assert.equal(effectiveness[0]?.candidatesPerCredit, 3);
    assert.equal(effectiveness[0]?.effectiveness, "High");
    assert.equal(effectiveness[1]?.effectiveness, "None");

    const summary = summarizeSearchEffectiveness(effectiveness, 2, 3);
    assert.equal(summary.candidatesPerCredit, 1.5);
  });
});
