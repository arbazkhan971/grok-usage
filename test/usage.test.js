import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  createUsage,
  addUsage,
  uncachedInput,
  totalTokens,
  costUsd,
  COST_TICKS_PER_USD,
  mergeUsage,
} from "../src/usage.js";

describe("usage math", () => {
  it("computes uncached input", () => {
    const u = createUsage();
    addUsage(u, {
      input: 1000,
      output: 50,
      cacheRead: 800,
      cacheCreate: 0,
      reasoning: 10,
      costTicks: 0,
      model: "grok-4.5-build",
      sessionId: "s1",
      projectPath: "/tmp",
      ts: 1,
    });
    assert.equal(uncachedInput(u), 200);
    assert.equal(totalTokens(u), 1050);
    assert.equal(u.turns, 1);
    assert.ok(u.models.has("grok-4.5-build"));
  });

  it("converts cost ticks", () => {
    const u = createUsage();
    u.costTicks = COST_TICKS_PER_USD; // $1
    assert.equal(costUsd(u), 1);
  });

  it("merges buckets", () => {
    const a = createUsage();
    const b = createUsage();
    addUsage(a, {
      input: 10,
      output: 1,
      cacheRead: 0,
      cacheCreate: 0,
      reasoning: 0,
      costTicks: 0,
      model: "a",
      sessionId: "1",
      projectPath: "/p",
      ts: 100,
    });
    addUsage(b, {
      input: 20,
      output: 2,
      cacheRead: 5,
      cacheCreate: 0,
      reasoning: 1,
      costTicks: 0,
      model: "b",
      sessionId: "2",
      projectPath: "/q",
      ts: 200,
    });
    mergeUsage(a, b);
    assert.equal(a.inputTokens, 30);
    assert.equal(a.outputTokens, 3);
    assert.equal(a.sessions.size, 2);
    assert.equal(a.firstTs, 100);
    assert.equal(a.lastTs, 200);
  });
});
