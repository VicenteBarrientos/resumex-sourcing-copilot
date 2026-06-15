import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatCredits } from "./format-credits.ts";

describe("formatCredits", () => {
  it("uses singular credit for one", () => {
    assert.equal(formatCredits(1), "1 credit");
  });

  it("uses plural credits for zero and many", () => {
    assert.equal(formatCredits(0), "0 credits");
    assert.equal(formatCredits(4), "4 credits");
  });
});
