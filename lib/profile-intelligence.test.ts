import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  applyProfileIntelligence,
  extractProfileIntelligence,
  formatProfileQuality,
  parseLinkedInSearchTitle,
} from "./profile-intelligence.ts";

describe("parseLinkedInSearchTitle", () => {
  it("parses title @ company from LinkedIn title line", () => {
    const parsed = parseLinkedInSearchTitle(
      "Software Engineer L2 @ Buk",
      "Buenos Aires, Argentina",
    );

    assert.equal(parsed.title, "Software Engineer L2");
    assert.equal(parsed.company, "Buk");
  });

  it("parses senior title @ multi-word company", () => {
    const parsed = parseLinkedInSearchTitle(
      "Senior Software Engineer @ Mercado Libre",
      "Argentina",
    );

    assert.equal(parsed.title, "Senior Software Engineer");
    assert.equal(parsed.company, "Mercado Libre");
  });

  it("parses slash title with @ company", () => {
    const parsed = parseLinkedInSearchTitle(
      "Sr Software Engineer / TL @ Globant",
      "Remote",
    );

    assert.equal(parsed.title, "Sr Software Engineer / TL");
    assert.equal(parsed.company, "Globant");
  });

  it("parses name - title @ company pattern", () => {
    const parsed = parseLinkedInSearchTitle(
      "Jane Doe - Software Engineer L2 @ Buk | LinkedIn",
      "Greater Buenos Aires Area",
    );

    assert.equal(parsed.name, "Jane Doe");
    assert.equal(parsed.title, "Software Engineer L2");
    assert.equal(parsed.company, "Buk");
    assert.equal(parsed.location, "Greater Buenos Aires Area");
  });
});

describe("profile intelligence scoring", () => {
  it("scores high quality when title, company, location, and skills are found", () => {
    const intelligence = extractProfileIntelligence(
      "Jane Doe - Senior Software Engineer @ Mercado Libre | LinkedIn",
      "TypeScript · React · Node.js · Buenos Aires, Argentina",
      {
        jobTitle: "Software Engineer",
        location: "Argentina",
        skills: ["TypeScript", "React", "Node.js"],
        seniority: "Senior",
        industries: [],
        locations: [],
        required_skills: ["TypeScript"],
        preferred_skills: ["React"],
        target_companies: ["Mercado Libre"],
        years_experience: "",
        keywords: [],
      },
    );

    assert.equal(intelligence.structured_title_found, true);
    assert.equal(intelligence.company_found, true);
    assert.equal(intelligence.location_found, true);
    assert.ok(intelligence.skills_detected.length >= 2);
    assert.ok(intelligence.candidate_quality_score >= 70);
    assert.equal(intelligence.profile_quality, "High");
    assert.equal(intelligence.seniority, "Senior");
  });

  it("applies intelligence fields onto candidate profiles", () => {
    const enriched = applyProfileIntelligence(
      {
        name_or_title: "John Smith - Sr Software Engineer / TL @ Globant | LinkedIn",
        current_title: null,
        current_company: null,
        location: null,
        source_url: "https://www.linkedin.com/in/johnsmith",
        source_type: "LinkedIn Profiles",
        snippet: "Remote · React · TypeScript",
      },
      {
        jobTitle: "Software Engineer",
        location: "Remote",
        skills: ["React", "TypeScript"],
        seniority: "Senior",
        industries: [],
        locations: [],
        required_skills: [],
        preferred_skills: [],
        target_companies: ["Globant"],
        years_experience: "",
        keywords: [],
      },
    );

    assert.equal(enriched.name_or_title, "John Smith");
    assert.equal(enriched.current_title, "Sr Software Engineer / TL");
    assert.equal(enriched.current_company, "Globant");
    assert.equal(enriched.detected_seniority, "Senior");
    assert.ok(enriched.skills_detected.includes("React"));
    assert.equal(formatProfileQuality(enriched.candidate_quality_score), enriched.profile_quality);
  });
});
