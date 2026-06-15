import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseManualTextLine } from "./manual-import.ts";

describe("parseManualTextLine", () => {
  it("parses 4-part entries as name, title, company, location", () => {
    const result = parseManualTextLine(
      "Carlos Ramirez — Senior Technical Recruiter — BairesDev — Remote LATAM",
    );

    assert.equal(result.name_or_title, "Carlos Ramirez");
    assert.equal(result.current_title, "Senior Technical Recruiter");
    assert.equal(result.current_company, "BairesDev");
    assert.equal(result.location, "Remote LATAM");
  });

  it("parses 4-part entries with city location", () => {
    const result = parseManualTextLine(
      "Maria Gonzalez — Talent Acquisition Partner — Betterfly — Santiago",
    );

    assert.equal(result.name_or_title, "Maria Gonzalez");
    assert.equal(result.current_title, "Talent Acquisition Partner");
    assert.equal(result.current_company, "Betterfly");
    assert.equal(result.location, "Santiago");
  });

  it("parses 4-part entries with remote location", () => {
    const result = parseManualTextLine(
      "John Smith — Senior Recruiter — GitLab — Remote",
    );

    assert.equal(result.name_or_title, "John Smith");
    assert.equal(result.current_title, "Senior Recruiter");
    assert.equal(result.current_company, "GitLab");
    assert.equal(result.location, "Remote");
  });

  it("parses 3-part entries as name, title, company without location", () => {
    const result = parseManualTextLine(
      "Ana Lopez — Technical Recruiter — Globant",
    );

    assert.equal(result.name_or_title, "Ana Lopez");
    assert.equal(result.current_title, "Technical Recruiter");
    assert.equal(result.current_company, "Globant");
    assert.equal(result.location, null);
  });

  it("does not place company into location for 3-part entries", () => {
    const result = parseManualTextLine(
      "Ana Lopez — Technical Recruiter — Globant",
    );

    assert.notEqual(result.location, "Globant");
    assert.equal(result.current_company, "Globant");
  });
});
