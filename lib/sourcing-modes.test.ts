import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_SOURCING_MODE,
  detectSourcingModeHint,
  getSourcingModeLabel,
  isEngineeringSourcingMode,
  isLegalSourcingMode,
  normalizeSourcingMode,
} from "./sourcing-modes.ts";
import type { ExtractedCriteria } from "./candidates.ts";

const ENGINEERING_CRITERIA: ExtractedCriteria = {
  jobTitle: "Mid-Level Software Engineer",
  seniority: "Mid-Level",
  location: "Santiago",
  locations: ["Santiago"],
  skills: ["TypeScript", "React"],
  required_skills: ["TypeScript"],
  preferred_skills: ["React"],
  industries: ["SaaS"],
  target_companies: ["Buk"],
  years_experience: "3+",
  keywords: [],
};

const LEGAL_CRITERIA: ExtractedCriteria = {
  jobTitle: "Corporate Counsel",
  seniority: "Senior",
  location: "New York",
  locations: ["New York"],
  skills: ["Litigation", "M&A"],
  required_skills: ["Litigation"],
  preferred_skills: ["M&A"],
  industries: ["Finance"],
  target_companies: [],
  years_experience: "5+",
  keywords: ["bar admission"],
};

describe("normalizeSourcingMode", () => {
  it("defaults unknown values to general", () => {
    assert.equal(normalizeSourcingMode(undefined), DEFAULT_SOURCING_MODE);
    assert.equal(normalizeSourcingMode("invalid"), "general");
  });

  it("preserves valid modes", () => {
    assert.equal(normalizeSourcingMode("engineering"), "engineering");
    assert.equal(normalizeSourcingMode("legal"), "legal");
  });
});

describe("detectSourcingModeHint", () => {
  it("detects engineering from job title", () => {
    assert.equal(detectSourcingModeHint(ENGINEERING_CRITERIA), "engineering");
  });

  it("detects legal from job title and keywords", () => {
    assert.equal(detectSourcingModeHint(LEGAL_CRITERIA), "legal");
  });

  it("detects legal from M&A attorney JD with technology transactions", () => {
    const techTransactionsCriteria: ExtractedCriteria = {
      jobTitle: "Technology Transactions Associate",
      seniority: "Mid-Level",
      location: "New York",
      locations: ["New York"],
      skills: ["Software Licensing", "Technology Transactions"],
      required_skills: ["Technology Transactions"],
      preferred_skills: ["Software Licensing"],
      industries: ["Technology"],
      target_companies: ["AmLaw 100 firm"],
      years_experience: "3+",
      keywords: [],
    };
    const attorneyJd = `
      We are seeking an M&A attorney with experience in technology transactions,
      software licensing, and corporate associate work at a BigLaw AmLaw Vault firm.
      JD required. Bar admission in New York.
    `;

    assert.equal(
      detectSourcingModeHint(techTransactionsCriteria, attorneyJd),
      "legal",
    );
  });

  it("prefers legal over engineering when JD contains attorney and software", () => {
    const criteria: ExtractedCriteria = {
      jobTitle: "Associate",
      seniority: "Mid-Level",
      location: "Chicago",
      locations: ["Chicago"],
      skills: ["Software", "M&A"],
      required_skills: ["M&A"],
      preferred_skills: ["Software"],
      industries: ["Technology"],
      target_companies: [],
      years_experience: "4+",
      keywords: [],
    };
    const jd =
      "Corporate associate attorney for M&A and technology transactions at a law firm.";

    assert.equal(detectSourcingModeHint(criteria, jd), "legal");
  });
});

describe("explicit mode overrides hint detection", () => {
  it("uses engineering when explicitly selected", () => {
    assert.equal(
      isEngineeringSourcingMode(LEGAL_CRITERIA, "engineering"),
      true,
    );
    assert.equal(isLegalSourcingMode(LEGAL_CRITERIA, "engineering"), false);
  });

  it("uses legal when explicitly selected", () => {
    assert.equal(
      isLegalSourcingMode(ENGINEERING_CRITERIA, "legal"),
      true,
    );
    assert.equal(
      isEngineeringSourcingMode(ENGINEERING_CRITERIA, "legal"),
      false,
    );
  });

  it("general mode disables engineering and legal calibration", () => {
    assert.equal(
      isEngineeringSourcingMode(ENGINEERING_CRITERIA, "general"),
      false,
    );
    assert.equal(isLegalSourcingMode(LEGAL_CRITERIA, "general"), false);
  });
});

describe("getSourcingModeLabel", () => {
  it("returns human-readable labels", () => {
    assert.equal(getSourcingModeLabel("general"), "General");
    assert.equal(getSourcingModeLabel("engineering"), "Engineering");
    assert.equal(getSourcingModeLabel("legal"), "Legal");
  });
});
