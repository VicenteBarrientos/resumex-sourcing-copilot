import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  getCandidateRejectionReason,
  isExcludedGitHubUrl,
  isGitHubOrganization,
  isGitHubProfileUrl,
  isValidCandidate,
  partitionSerperResults,
} from "./candidate-validation.ts";

describe("GitHub URL validation", () => {
  it("accepts github.com/<username> profile URLs", () => {
    assert.equal(isGitHubProfileUrl("https://github.com/octocat"), true);
    assert.equal(isGitHubProfileUrl("https://github.com/johndoe/"), true);
  });

  it("rejects github repositories and non-profile paths", () => {
    assert.equal(
      isExcludedGitHubUrl("https://github.com/facebook/react"),
      true,
    );
    assert.equal(
      isExcludedGitHubUrl("https://github.com/org/repo/issues/123"),
      true,
    );
    assert.equal(
      isExcludedGitHubUrl("https://github.com/org/repo/wiki/Home"),
      true,
    );
    assert.equal(
      isExcludedGitHubUrl("https://github.com/org/repo/releases/tag/v1"),
      true,
    );
    assert.equal(
      isExcludedGitHubUrl("https://github.com/org/repo/discussions/1"),
      true,
    );
    assert.equal(isExcludedGitHubUrl("https://github.com/org/repo/projects/1"), true);
  });
});

describe("candidate validation", () => {
  it("accepts LinkedIn profiles with a name and URL", () => {
    assert.equal(
      isValidCandidate({
        name_or_title: "Jane Doe",
        current_title: null,
        current_company: null,
        location: null,
        source_url: "https://www.linkedin.com/in/janedoe",
        snippet: "Software engineer",
      }),
      true,
    );
  });

  it("rejects job listing titles and URLs", () => {
    const jobListing = {
      name_or_title: "Database Developer Jobs in Western Europe",
      current_title: null,
      current_company: null,
      location: null,
      source_url: "https://www.linkedin.com/jobs/database-developer-jobs",
      snippet: "Find database developer jobs",
    };
    const candidatesListing = {
      name_or_title: "Information Technology & Software Development Candidates",
      current_title: null,
      current_company: null,
      location: null,
      source_url: "https://example.com/search?role=developer",
      snippet: "Browse candidates",
    };
    const wellfoundRole = {
      name_or_title: "React Developer",
      current_title: null,
      current_company: null,
      location: null,
      source_url: "https://wellfound.com/role/react-developer",
      snippet: "Role listing",
    };

    assert.equal(isValidCandidate(jobListing), false);
    assert.match(getCandidateRejectionReason(jobListing), /job listing|not a person/i);

    assert.equal(isValidCandidate(candidatesListing), false);
    assert.match(getCandidateRejectionReason(candidatesListing), /not a person/i);

    assert.equal(isValidCandidate(wellfoundRole), false);
    assert.match(getCandidateRejectionReason(wellfoundRole), /wellfound|role|not a person/i);
  });

  it("rejects sparse The Org pages without location", () => {
    const sparseOrg = {
      name_or_title: "Jane Doe",
      current_title: null,
      current_company: null,
      location: null,
      source_url: "https://theorg.com/org-chart/acme/jane-doe",
      snippet: "Org chart profile",
    };

    assert.equal(isValidCandidate(sparseOrg), false);
    assert.match(
      getCandidateRejectionReason(sparseOrg),
      /too sparse|missing location/i,
    );
  });

  it("accepts GitHub profiles with username and profile URL", () => {
    assert.equal(
      isValidCandidate({
        name_or_title: "Octocat",
        current_title: null,
        current_company: null,
        location: null,
        source_url: "https://github.com/octocat",
        snippet: "GitHub profile",
      }),
      true,
    );
  });

  it("rejects GitHub repository results", () => {
    const profile = {
      name_or_title: "react",
      current_title: null,
      current_company: null,
      location: null,
      source_url: "https://github.com/facebook/react",
      snippet: "A JavaScript library",
    };

    assert.equal(isValidCandidate(profile), false);
    assert.match(getCandidateRejectionReason(profile), /repository|not a person/i);
  });

  it("rejects GitHub organization accounts", () => {
    const reactOrg = {
      name_or_title: "React",
      current_title: null,
      current_company: null,
      location: null,
      source_url: "https://github.com/reactjs",
      snippet: "The React GitHub organization",
    };
    const nodeOrg = {
      name_or_title: "Node.js",
      current_title: null,
      current_company: null,
      location: null,
      source_url: "https://github.com/nodejs",
      snippet: "Node.js JavaScript runtime — OpenJS Foundation",
    };
    const vercelOrg = {
      name_or_title: "Vercel",
      current_title: null,
      current_company: null,
      location: null,
      source_url: "https://github.com/vercel",
      snippet: "Develop. Preview. Ship. Vercel company repositories.",
    };

    assert.equal(isGitHubOrganization(reactOrg), true);
    assert.equal(isValidCandidate(reactOrg), false);
    assert.match(
      getCandidateRejectionReason(reactOrg),
      /organization|project account|not a person/i,
    );

    assert.equal(isGitHubOrganization(nodeOrg), true);
    assert.equal(isValidCandidate(nodeOrg), false);

    assert.equal(isGitHubOrganization(vercelOrg), true);
    assert.equal(isValidCandidate(vercelOrg), false);
  });

  it("accepts GitHub personal profiles with engineer signals", () => {
    const personal = {
      name_or_title: "Jane Developer",
      current_title: null,
      current_company: null,
      location: null,
      source_url: "https://github.com/janedev",
      snippet: "Software engineer at Acme. Full-stack developer.",
    };

    assert.equal(isGitHubOrganization(personal), false);
    assert.equal(isValidCandidate(personal), true);
  });

  it("partitions serper results into candidates and discovery", () => {
    const seenUrls = new Set<string>();
    const { accepted, discovery, duplicates } = partitionSerperResults(
      [
        {
          title: "Jane Doe - Software Engineer",
          link: "https://www.linkedin.com/in/janedoe",
          snippet: "Engineer at Acme",
        },
        {
          title: "facebook/react: A declarative...",
          link: "https://github.com/facebook/react",
          snippet: "Repository",
        },
        {
          title: "React · GitHub",
          link: "https://github.com/reactjs",
          snippet: "The React GitHub organization and open source project",
        },
        {
          title: "Jane Doe - Software Engineer",
          link: "https://www.linkedin.com/in/janedoe",
          snippet: "Duplicate",
        },
      ],
      "site:linkedin.com/in engineer",
      seenUrls,
      "2026-06-14",
      0,
    );

    assert.equal(accepted.length, 1);
    assert.equal(discovery.length, 2);
    assert.equal(duplicates, 1);
  });
});
