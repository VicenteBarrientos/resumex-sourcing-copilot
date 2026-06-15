import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildEngineeringTitleVariants,
  buildLegalTitleVariants,
  detectLegalEmployerIntent,
  generateSearches,
  stripSeniorityFromTitle,
} from "./search-generator.ts";

const ENGINEERING_CRITERIA = {
  jobTitle: "Mid-Level Software Engineer",
  seniority: "Mid-Level",
  location: "Santiago",
  locations: ["Santiago"],
  skills: ["TypeScript", "JavaScript", "React", "Next.js", "Node.js"],
  required_skills: ["TypeScript", "React"],
  preferred_skills: ["Next.js", "Node.js"],
  industries: ["SaaS", "startup"],
  target_companies: ["Buk", "Betterfly", "AgendaPro", "Fintual", "Mercado Libre"],
  years_experience: "3+",
  keywords: ["TypeScript", "React", "Santiago", "SaaS"],
};

describe("buildEngineeringTitleVariants", () => {
  it("expands Mid-Level Software Engineer into searchable title variants", () => {
    const variants = buildEngineeringTitleVariants("Mid-Level Software Engineer");

    assert.ok(variants.includes("Software Engineer"));
    assert.ok(variants.includes("Full Stack Engineer"));
    assert.ok(variants.includes("Full Stack Developer"));
    assert.ok(variants.includes("Backend Engineer"));
    assert.ok(variants.includes("Frontend Engineer"));
    assert.ok(variants.includes("Product Engineer"));
    assert.equal(variants.includes("Mid-Level Software Engineer"), false);
  });

  it("strips seniority prefixes from titles", () => {
    assert.equal(
      stripSeniorityFromTitle("Mid-Level Software Engineer"),
      "Software Engineer",
    );
    assert.equal(
      stripSeniorityFromTitle("Senior Backend Engineer"),
      "Backend Engineer",
    );
  });
});

describe("generateSearches for engineering roles", () => {
  it("generates company-based LinkedIn search with title variants and target companies", () => {
    const searches = generateSearches(ENGINEERING_CRITERIA, "engineering");
    const companySearch = searches.find(
      (s) => s.searchLabel === "LinkedIn Company Search",
    );

    assert.ok(companySearch);
    assert.match(companySearch!.query, /site:linkedin\.com\/in/);
    assert.match(companySearch!.query, /"Software Engineer" OR "Full Stack Engineer"/);
    assert.match(companySearch!.query, /"Buk" OR "Betterfly"/);
    assert.match(companySearch!.query, /"Mercado Libre"/);
    assert.match(companySearch!.query, /"Santiago"/);
    assert.doesNotMatch(companySearch!.query, /Mid-Level Software Engineer/);
  });

  it("generates skills-based LinkedIn search with OR groups", () => {
    const searches = generateSearches(ENGINEERING_CRITERIA, "engineering");
    const skillsSearch = searches.find(
      (s) => s.searchLabel === "LinkedIn Skills Search",
    );

    assert.ok(skillsSearch);
    assert.match(skillsSearch!.query, /\(TypeScript OR JavaScript\)/);
    assert.match(skillsSearch!.query, /React OR Next\.js/);
    assert.match(skillsSearch!.query, /"Santiago"/);
  });

  it("generates startup LinkedIn search with SaaS and Startup terms", () => {
    const searches = generateSearches(ENGINEERING_CRITERIA, "engineering");
    const startupSearch = searches.find(
      (s) => s.searchLabel === "LinkedIn Startup Search",
    );

    assert.ok(startupSearch);
    assert.match(startupSearch!.query, /"Software Engineer"/);
    assert.match(startupSearch!.query, /"SaaS" OR "Startup"/);
    assert.match(startupSearch!.query, /"Santiago"/);
  });

  it("generates GitHub searches focused on TypeScript, React, and Node.js", () => {
    const searches = generateSearches(ENGINEERING_CRITERIA, "engineering");
    const githubSearches = searches.filter((s) => s.sourceType === "GitHub");

    assert.equal(githubSearches.length, 3);
    assert.ok(githubSearches.some((s) => s.query.includes("TypeScript")));
    assert.ok(githubSearches.some((s) => s.query.includes("React")));
    assert.ok(githubSearches.some((s) => s.query.includes("Node.js")));
    assert.ok(githubSearches.every((s) => s.query.startsWith("site:github.com")));
  });

  it("groups engineering searches under Talent Pool Searches", () => {
    const searches = generateSearches(ENGINEERING_CRITERIA, "engineering");
    assert.ok(
      searches.every((s) => s.section === "Talent Pool Searches"),
    );
  });
});

const LEGAL_CRITERIA = {
  jobTitle: "Corporate Counsel",
  seniority: "Senior",
  location: "New York",
  locations: ["New York"],
  skills: ["Litigation", "M&A"],
  required_skills: ["Litigation"],
  preferred_skills: ["M&A"],
  industries: ["Finance"],
  target_companies: ["Kirkland & Ellis"],
  years_experience: "5+",
  keywords: ["bar admission"],
};

const BIGLAW_ASSOCIATE_CRITERIA = {
  jobTitle: "Corporate Associate",
  seniority: "Associate",
  location: "New York",
  locations: ["New York"],
  skills: ["M&A", "Corporate"],
  required_skills: ["M&A"],
  preferred_skills: ["Private Equity"],
  industries: ["Finance"],
  target_companies: [
    "Kirkland & Ellis",
    "Latham & Watkins",
    "Skadden",
    "Sullivan & Cromwell",
  ],
  years_experience: "3+",
  keywords: ["BigLaw", "AmLaw", "practice area", "Vault"],
};

describe("detectLegalEmployerIntent", () => {
  it("detects law firm intent for BigLaw associate JDs", () => {
    assert.equal(
      detectLegalEmployerIntent(BIGLAW_ASSOCIATE_CRITERIA),
      "law_firm",
    );
  });

  it("detects in-house intent for corporate counsel JDs", () => {
    assert.equal(detectLegalEmployerIntent(LEGAL_CRITERIA), "in_house");
  });
});

describe("buildLegalTitleVariants", () => {
  it("uses BigLaw associate title variants for law firm intent", () => {
    const variants = buildLegalTitleVariants(
      "Corporate Associate",
      "law_firm",
      ["M&A", "Corporate"],
    );

    assert.ok(variants.includes("Corporate Associate"));
    assert.ok(variants.includes("M&A Associate"));
    assert.ok(variants.includes("Private Equity Associate"));
    assert.ok(variants.includes("Mergers & Acquisitions Associate"));
    assert.equal(variants.includes("Lawyer"), false);
  });
});

describe("generateSearches for legal roles", () => {
  it("generates legal sourcing searches when legal mode is selected", () => {
    const searches = generateSearches(LEGAL_CRITERIA, "legal");

    assert.ok(searches.length >= 8);
    assert.ok(
      searches.every((s) => s.section === "Legal Sourcing Searches"),
    );
  });

  it("includes firm-specific bio, bar association, and directory searches", () => {
    const searches = generateSearches(LEGAL_CRITERIA, "legal");
    const labels = searches.map((s) => s.searchLabel);

    assert.ok(labels.some((l) => l?.startsWith("Law Firm Bio Search —")));
    assert.ok(labels.some((l) => l?.includes("Bar Association")));
    assert.ok(labels.some((l) => l?.includes("Chambers") || l?.includes("Legal 500")));
    assert.ok(labels.some((l) => l?.includes("Justia") || l?.includes("Super Lawyers")));
  });

  it("prioritizes in-house LinkedIn search for corporate counsel JDs", () => {
    const searches = generateSearches(LEGAL_CRITERIA, "legal");

    assert.equal(searches[0]?.searchLabel, "LinkedIn In-House Counsel Search");
    assert.match(searches[0]!.query, /Corporate Counsel|General Counsel/);
  });

  it("prioritizes BigLaw searches for associate JDs", () => {
    const searches = generateSearches(BIGLAW_ASSOCIATE_CRITERIA, "legal");

    assert.equal(
      searches[0]?.searchLabel,
      "LinkedIn BigLaw Associate Search",
    );
    assert.match(
      searches[0]!.query,
      /Corporate Associate.*M&A Associate.*Private Equity Associate/s,
    );
    assert.match(searches[0]!.query, /Kirkland & Ellis/);
    assert.match(searches[0]!.query, /"New York"/);

    assert.equal(searches[1]?.searchLabel, "AmLaw/Vault Search");
    assert.match(searches[1]!.query, /Vault 100|AmLaw 100/);
    assert.match(searches[1]!.query, /Corporate Associate|M&A Associate/);
  });

  it("generates individual law firm bio searches for top target firms", () => {
    const searches = generateSearches(BIGLAW_ASSOCIATE_CRITERIA, "legal");
    const bioSearches = searches.filter((s) =>
      s.searchLabel?.startsWith("Law Firm Bio Search —"),
    );

    assert.equal(bioSearches.length, 4);
    assert.ok(bioSearches.some((s) => s.searchLabel?.includes("Kirkland & Ellis")));
    assert.ok(bioSearches.some((s) => s.searchLabel?.includes("Latham & Watkins")));
    assert.ok(
      bioSearches.every(
        (s) => !s.query.includes("Latham & Watkins") || s.query.includes('"Latham & Watkins"'),
      ),
    );
    assert.ok(
      bioSearches.every((s) => !s.query.match(/OR "Skadden".*OR "Sullivan/)),
    );
  });

  it("does not generate legal searches in general mode for ambiguous JD", () => {
    const searches = generateSearches(LEGAL_CRITERIA, "general");
    assert.ok(
      searches.every((s) => s.section !== "Legal Sourcing Searches"),
    );
  });
});
