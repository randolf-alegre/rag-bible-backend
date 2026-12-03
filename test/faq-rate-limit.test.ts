import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { consumeRateLimit } from "../src/services/rateLimit.service.js";

describe("FAQ rate limit", () => {
  it("allows 10 FAQ reads per minute and blocks the next one", () => {
    const now = Date.now();
    const bucket = `faqs-${now}`;

    for (let attempt = 0; attempt < 10; attempt += 1) {
      const result = consumeRateLimit(bucket, "reader", 10, now);
      assert.equal(result.allowed, true);
      assert.equal(result.remaining, 9 - attempt);
    }

    const blocked = consumeRateLimit(bucket, "reader", 10, now);
    assert.equal(blocked.allowed, false);
    assert.equal(blocked.limit, 10);
    assert.equal(blocked.retryAfterSeconds, 60);
  });

  it("does not share the FAQ allowance with asking a question", () => {
    const now = Date.now();
    const reader = `reader-${now}`;

    for (let attempt = 0; attempt < 10; attempt += 1) {
      consumeRateLimit(`faqs-${now}`, reader, 10, now);
    }

    const question = consumeRateLimit(`questions-${now}`, reader, 3, now);
    assert.equal(question.allowed, true);
    assert.equal(question.remaining, 2);
  });
});
