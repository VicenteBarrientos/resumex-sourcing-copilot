import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeMatchFactors,
  formatMatchBreakdown,
} from "./ranking-factors.ts";

const TA_CRITERIA = {
  jobTitle: "Senior Talent Acquisition Partner",
  seniority: "Senior",
  location: "LATAM",
  locations: ["LATAM", "Remote"],
  skills: ["technical recruiting", "SaaS", "startup"],
  industries: ["SaaS", "startup"],
  required_skills: ["technical recruiting"],
  preferred_skills: ["LinkedIn Recruiter"],
  target_companies: [],
  years_experience: "5+",
  keywords: ["LATAM", "Remote", "SaaS"],
};

describe("computeMatchFactors", () => {
  it("differentiates strong BairesDev technical recruiter profile", () => {
    const result = computeMatchFactors(
      {
        name_or_title: "Carlos Ramirez",
        current_title: "Senior Technical Recruiter",
        current_company: "BairesDev",
        location: "Remote LATAM",
        snippet:
          "Carlos Ramirez — Senior Technical Recruiter — BairesDev — Remote LATAM",
        search_query_used: "",
      },
      TA_CRITERIA,
    );

    assert.ok(result.match_score >= 75);
    assert.ok(result.match_score <= 95);
    assert.ok(result.confidence_score >= 40);
    assert.ok(result.confidence_score <= 65);
    assert.ok(result.factors.title_alignment >= 15);
    assert.ok(result.factors.technical_recruiting >= 12);
    assert.ok(result.factors.company_relevance >= 12);
    assert.ok(result.factors.location_relevance >= 6);
    assert.ok(result.factors.seniority_match >= 10);
  });

  it("scores startup SaaS company higher than unknown company", () => {
    const betterfly = computeMatchFactors(
      {
        name_or_title: "Maria Gonzalez",
        current_title: "Talent Acquisition Partner",
        current_company: "Betterfly",
        location: "Santiago",
        snippet:
          "Maria Gonzalez — Talent Acquisition Partner — Betterfly — Santiago",
        search_query_used: "",
      },
      TA_CRITERIA,
    );

    const unknown = computeMatchFactors(
      {
        name_or_title: "Jane Doe",
        current_title: "Talent Acquisition Partner",
        current_company: "Unknown Corp",
        location: "Santiago",
        snippet: "Jane Doe — Talent Acquisition Partner — Unknown Corp — Santiago",
        search_query_used: "",
      },
      TA_CRITERIA,
    );

    assert.ok(betterfly.match_score > unknown.match_score);
    assert.ok(betterfly.factors.saas_experience > unknown.factors.saas_experience);
    assert.ok(
      betterfly.factors.company_relevance > unknown.factors.company_relevance,
    );
  });

  it("gives GitLab profile stronger remote experience weighting", () => {
    const gitlab = computeMatchFactors(
      {
        name_or_title: "John Smith",
        current_title: "Senior Recruiter",
        current_company: "GitLab",
        location: "Remote",
        snippet: "John Smith — Senior Recruiter — GitLab — Remote",
        search_query_used: "",
      },
      TA_CRITERIA,
    );

    assert.ok(gitlab.factors.remote_experience >= 8);
    assert.ok(gitlab.factors.company_relevance >= 12);
  });

  it("lowers confidence for sparse evidence", () => {
    const sparse = computeMatchFactors(
      {
        name_or_title: "Recruiter",
        current_title: null,
        current_company: null,
        location: null,
        snippet: "Recruiter profile",
        search_query_used: "",
      },
      TA_CRITERIA,
    );

    const rich = computeMatchFactors(
      {
        name_or_title: "Carlos Ramirez",
        current_title: "Senior Technical Recruiter",
        current_company: "BairesDev",
        location: "Remote LATAM",
        snippet:
          "Carlos Ramirez — Senior Technical Recruiter — BairesDev — Remote LATAM with extensive technical recruiting background in software engineering hiring across LATAM markets.",
        search_query_used: "site:linkedin.com/in technical recruiter",
      },
      TA_CRITERIA,
    );

    assert.ok(sparse.confidence_score < rich.confidence_score);
    assert.ok(sparse.match_score < rich.match_score);
  });

  it("formats factor breakdown for display", () => {
    const result = computeMatchFactors(
      {
        name_or_title: "Carlos Ramirez",
        current_title: "Senior Technical Recruiter",
        current_company: "BairesDev",
        location: "Remote LATAM",
        snippet:
          "Carlos Ramirez — Senior Technical Recruiter — BairesDev — Remote LATAM",
        search_query_used: "",
      },
      TA_CRITERIA,
    );

    const breakdown = formatMatchBreakdown(result.factors);
    assert.match(breakdown, /Title Alignment/);
    assert.match(breakdown, /Technical Recruiting/);
    assert.match(breakdown, /Company Relevance/);
  });
});

const SWE_CRITERIA = {
  jobTitle: "Mid-Level Software Engineer",
  seniority: "Mid-Level",
  location: "Santiago, Chile",
  locations: ["Santiago, Chile"],
  skills: ["TypeScript", "React", "Node.js"],
  industries: ["SaaS", "startup"],
  required_skills: ["TypeScript", "JavaScript", "React", "Node.js"],
  preferred_skills: ["Next.js"],
  target_companies: ["Buk", "Betterfly", "AgendaPro", "Fintual", "Mercado Libre"],
  years_experience: "3+",
  keywords: ["Santiago", "Chile", "SaaS"],
};

describe("computeMatchFactors for engineering roles", () => {
  it("scores target-company Santiago SWE profiles high enough for Review", () => {
    const francisco = computeMatchFactors(
      {
        name_or_title: "Francisco Alvial",
        current_title: "Senior Software Engineer",
        current_company: "BUK",
        location: null,
        snippet:
          "Currently, I work as a Software Engineer at BUK ... Provincia de Santiago, Chile. TypeScript React Node.js",
        search_query_used: "",
      },
      SWE_CRITERIA,
    );

    assert.ok(francisco.match_score >= 58);
    assert.ok(francisco.match_score <= 95);
    assert.ok(francisco.factors.title_alignment >= 16);
    assert.ok(francisco.factors.company_relevance >= 12);
    assert.ok(francisco.factors.location_relevance >= 8);
  });

  it("ranks Buk SWE II above weak unrelated profiles", () => {
    const erick = computeMatchFactors(
      {
        name_or_title: "Erick Romero",
        current_title: "Software Engineer II",
        current_company: "Buk",
        location: "Santiago",
        snippet:
          "Software Engineer II at Buk | Building Scalable products in Santiago, Chile with TypeScript and React",
        search_query_used: "",
      },
      SWE_CRITERIA,
    );

    const weak = computeMatchFactors(
      {
        name_or_title: "Hortencia Jorquera",
        current_title: "Developer",
        current_company: "Unknown GmbH",
        location: null,
        snippet: "JavaScript and React experience",
        search_query_used: "",
      },
      SWE_CRITERIA,
    );

    assert.ok(erick.match_score > weak.match_score);
    assert.ok(erick.match_score >= 58);
    assert.ok(weak.match_score < 58);
  });

  it("gives Strong Review range to Betterfly senior engineer with stack signals", () => {
    const result = computeMatchFactors(
      {
        name_or_title: "Matías Pinto V.",
        current_title: "Senior Software Engineer",
        current_company: "Betterfly",
        location: "Santiago",
        snippet:
          "Senior Software Engineer at Betterfly in Santiago, Chile. TypeScript, React, Node.js, SaaS startup.",
        search_query_used: "",
      },
      SWE_CRITERIA,
    );

    assert.ok(result.match_score >= 72);
    assert.match(formatMatchBreakdown(result.factors, { engineering: true }), /Skills Match/);
  });

  it("uses engineering calibration only when engineering mode is explicit", () => {
    const result = computeMatchFactors(
      {
        name_or_title: "Matías Pinto V.",
        current_title: "Senior Software Engineer",
        current_company: "Betterfly",
        location: "Santiago",
        snippet:
          "Senior Software Engineer at Betterfly in Santiago, Chile. TypeScript, React, Node.js.",
        search_query_used: "",
      },
      SWE_CRITERIA,
      "engineering",
    );

    assert.match(formatMatchBreakdown(result.factors, { engineering: true }), /Skills Match/);
  });
});

const LEGAL_CRITERIA = {
  jobTitle: "Corporate Counsel",
  seniority: "Senior",
  location: "New York",
  locations: ["New York"],
  skills: ["Litigation", "M&A"],
  industries: ["Finance"],
  required_skills: ["Litigation"],
  preferred_skills: ["M&A"],
  target_companies: ["Kirkland & Ellis"],
  years_experience: "5+",
  keywords: ["bar admission", "New York"],
};

describe("computeMatchFactors for legal roles", () => {
  it("scores in-house counsel with practice area and jurisdiction signals", () => {
    const result = computeMatchFactors(
      {
        name_or_title: "Jane Smith",
        current_title: "Corporate Counsel",
        current_company: "Goldman Sachs",
        location: "New York, NY",
        snippet:
          "Corporate Counsel at Goldman Sachs in New York. Litigation and M&A practice. Admitted to New York bar.",
        search_query_used: "",
      },
      LEGAL_CRITERIA,
      "legal",
    );

    assert.ok(result.match_score >= 50);
    assert.match(
      formatMatchBreakdown(result.factors, { legal: true }),
      /Practice Area/,
    );
    assert.match(formatMatchBreakdown(result.factors, { legal: true }), /Jurisdiction/);
  });
});
