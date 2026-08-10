/**
 * Load and aggregate Grok CLI turn_completed usage records.
 *
 * Source: $GROK_HOME/sessions/&lt;project&gt;/&lt;session&gt;/updates.jsonl
 * Event:  sessionUpdate === "turn_completed" with usage / modelUsage
 */

import fs from "node:fs";
import path from "node:path";
import { decodeProjectPath, sessionsRoot } from "./paths.js";

/** costUsdTicks appears to be fixed-point USD * 1e12 (pico-dollars). Experimental. */
export const COST_TICKS_PER_USD = 1_000_000_000_000;

export function createUsage() {
  return {
    inputTokens: 0,
    outputTokens: 0,
    cacheRead: 0,
    cacheCreate: 0,
    reasoning: 0,
    turns: 0,
    costTicks: 0,
    models: new Set(),
    sessions: new Set(),
    projectPaths: new Set(),
    firstTs: null,
    lastTs: null,
  };
}

export function uncachedInput(u) {
  return Math.max(0, u.inputTokens - u.cacheRead);
}

export function totalTokens(u) {
  return u.inputTokens + u.outputTokens;
}

export function costUsd(u) {
  if (!u.costTicks || u.costTicks <= 0) return null;
  return u.costTicks / COST_TICKS_PER_USD;
}

function touchTs(u, ts) {
  if (ts == null) return;
  if (u.firstTs == null || ts < u.firstTs) u.firstTs = ts;
  if (u.lastTs == null || ts > u.lastTs) u.lastTs = ts;
}

export function addUsage(u, parts) {
  u.inputTokens += parts.input || 0;
  u.outputTokens += parts.output || 0;
  u.cacheRead += parts.cacheRead || 0;
  u.cacheCreate += parts.cacheCreate || 0;
  u.reasoning += parts.reasoning || 0;
  u.costTicks += parts.costTicks || 0;
  u.turns += 1;
  if (parts.model) u.models.add(parts.model);
  if (parts.sessionId) u.sessions.add(parts.sessionId);
  if (parts.projectPath) u.projectPaths.add(parts.projectPath);
  touchTs(u, parts.ts);
}

export function mergeUsage(into, other) {
  into.inputTokens += other.inputTokens;
  into.outputTokens += other.outputTokens;
  into.cacheRead += other.cacheRead;
  into.cacheCreate += other.cacheCreate;
  into.reasoning += other.reasoning;
  into.costTicks += other.costTicks;
  into.turns += other.turns;
  for (const m of other.models) into.models.add(m);
  for (const s of other.sessions) into.sessions.add(s);
  for (const p of other.projectPaths) into.projectPaths.add(p);
  touchTs(into, other.firstTs);
  touchTs(into, other.lastTs);
}

export function usageToJson(u) {
  return {
    input_tokens: u.inputTokens,
    uncached_input_tokens: uncachedInput(u),
    output_tokens: u.outputTokens,
    cache_read_tokens: u.cacheRead,
    cache_create_tokens: u.cacheCreate,
    reasoning_tokens: u.reasoning,
    total_tokens: totalTokens(u),
    turns: u.turns,
    sessions: u.sessions.size,
    models: [...u.models].sort(),
    cost_usd: costUsd(u),
    cost_ticks: u.costTicks,
    first_activity: fmtTs(u.firstTs),
    last_activity: fmtTs(u.lastTs),
    project_paths: [...u.projectPaths].sort(),
  };
}

export function fmtTs(ts) {
  if (ts == null) return null;
  return new Date(ts * 1000).toISOString().replace(/\.\d{3}Z$/, "Z");
}

function extractUsageParts(usage) {
  const modelUsage = usage.modelUsage;
  if (modelUsage && typeof modelUsage === "object") {
    const out = [];
    for (const [model, u] of Object.entries(modelUsage)) {
      if (!u || typeof u !== "object") continue;
      out.push({
        model: String(model),
        input: int(u.inputTokens),
        output: int(u.outputTokens),
        cacheRead: int(u.cachedReadTokens),
        cacheCreate: int(u.cacheCreationTokens),
        reasoning: int(u.reasoningTokens),
        costTicks: int(u.costUsdTicks),
      });
    }
    if (out.length) return out;
  }
  return [
    {
      model: null,
      input: int(usage.inputTokens),
      output: int(usage.outputTokens),
      cacheRead: int(usage.cachedReadTokens),
      cacheCreate: int(usage.cacheCreationTokens),
      reasoning: int(usage.reasoningTokens),
      costTicks: int(usage.costUsdTicks),
    },
  ];
}

function int(v) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
}

/** Walk sessions root and yield turn events. */
export function* iterTurnEvents(home) {
  const root = sessionsRoot(home);
  if (!fs.existsSync(root)) return;

  const updatesFiles = [];
  walk(root, updatesFiles);

  for (const updatesPath of updatesFiles) {
    const sessionId = path.basename(path.dirname(updatesPath));
    const projectEncoded = path.basename(path.dirname(path.dirname(updatesPath)));
    const projectPath = decodeProjectPath(projectEncoded);

    let text;
    try {
      text = fs.readFileSync(updatesPath, "utf8");
    } catch {
      continue;
    }

    for (const line of text.split("\n")) {
      if (!line.includes("turn_completed") || !line.includes("usage")) continue;
      let obj;
      try {
        obj = JSON.parse(line);
      } catch {
        continue;
      }
      const params = obj?.params;
      if (!params || typeof params !== "object") continue;
      const update = params.update;
      if (!update || typeof update !== "object") continue;
      if (update.sessionUpdate !== "turn_completed") continue;
      const usage = update.usage;
      if (!usage || typeof usage !== "object") continue;

      const meta = params._meta && typeof params._meta === "object" ? params._meta : {};
      let ts = null;
      const ms = meta.agentTimestampMs;
      if (typeof ms === "number" && ms > 0) {
        ts = ms / 1000;
      } else if (typeof obj.timestamp === "number" && obj.timestamp > 0) {
        ts = obj.timestamp > 1e12 ? obj.timestamp / 1000 : obj.timestamp;
      }
      if (ts == null) continue;

      for (const parts of extractUsageParts(usage)) {
        if (
          parts.input + parts.output + parts.cacheRead + parts.reasoning ===
          0
        ) {
          continue;
        }
        yield {
          ts,
          sessionId,
          projectPath,
          model: parts.model,
          input: parts.input,
          output: parts.output,
          cacheRead: parts.cacheRead,
          cacheCreate: parts.cacheCreate,
          reasoning: parts.reasoning,
          costTicks: parts.costTicks,
        };
      }
    }
  }
}

function walk(dir, out) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const ent of entries) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      walk(full, out);
    } else if (ent.isFile() && ent.name === "updates.jsonl") {
      out.push(full);
    }
  }
}

/**
 * @param {object} opts
 * @param {string} opts.home
 * @param {string|null} opts.since YYYY-MM-DD
 * @param {string|null} opts.until YYYY-MM-DD
 * @param {(ts:number)=>string} opts.dayKey
 */
export function loadEvents({ home, since, until, dayKey }) {
  const events = [];
  for (const e of iterTurnEvents(home)) {
    const day = dayKey(e.ts);
    if (since && day < since) continue;
    if (until && day > until) continue;
    events.push(e);
  }
  return events;
}

export function aggregate(events, keyFn) {
  const buckets = new Map();
  for (const e of events) {
    const key = keyFn(e);
    let u = buckets.get(key);
    if (!u) {
      u = createUsage();
      buckets.set(key, u);
    }
    addUsage(u, {
      input: e.input,
      output: e.output,
      cacheRead: e.cacheRead,
      cacheCreate: e.cacheCreate,
      reasoning: e.reasoning,
      costTicks: e.costTicks,
      model: e.model,
      sessionId: e.sessionId,
      projectPath: e.projectPath,
      ts: e.ts,
    });
  }
  return buckets;
}
