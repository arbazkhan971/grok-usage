import {
  costUsd,
  mergeUsage,
  createUsage,
  totalTokens,
  uncachedInput,
  fmtTs,
} from "./usage.js";

function fmtInt(n) {
  return Number(n).toLocaleString("en-US");
}

function fmtCost(u) {
  const c = costUsd(u);
  if (c == null) return "-";
  if (c < 0.01) return `$${c.toFixed(4)}`;
  return `$${c.toFixed(2)}`;
}

function pad(cell, width, right) {
  const s = String(cell);
  if (s.length >= width) return s;
  return right ? s.padStart(width) : s.padEnd(width);
}

/**
 * Print a ccusage-like daily/monthly table.
 */
export function printTable({ title, source, rows, label, showCost }) {
  if (!rows.length) {
    console.log(`No Grok usage found under ${source}`);
    return;
  }

  const headers = [
    label,
    "Models",
    "Input",
    "Uncached",
    "Output",
    "Cache Read",
    "Reason",
    "Total",
    "Turns",
    "Sess",
  ];
  if (showCost) headers.push("Cost*");

  const table = [];
  const total = createUsage();

  for (const [name, u] of rows) {
    mergeUsage(total, u);
    let models = [...u.models].sort().join(", ") || "-";
    if (models.length > 28) models = models.slice(0, 25) + "...";
    const row = [
      name,
      models,
      fmtInt(u.inputTokens),
      fmtInt(uncachedInput(u)),
      fmtInt(u.outputTokens),
      fmtInt(u.cacheRead),
      fmtInt(u.reasoning),
      fmtInt(totalTokens(u)),
      fmtInt(u.turns),
      fmtInt(u.sessions.size),
    ];
    if (showCost) row.push(fmtCost(u));
    table.push(row);
  }

  const totRow = [
    "Total",
    "",
    fmtInt(total.inputTokens),
    fmtInt(uncachedInput(total)),
    fmtInt(total.outputTokens),
    fmtInt(total.cacheRead),
    fmtInt(total.reasoning),
    fmtInt(totalTokens(total)),
    fmtInt(total.turns),
    fmtInt(total.sessions.size),
  ];
  if (showCost) totRow.push(fmtCost(total));
  table.push(totRow);

  const widths = headers.map((h) => h.length);
  for (const row of table) {
    row.forEach((cell, i) => {
      widths[i] = Math.max(widths[i], String(cell).length);
    });
  }

  const fmtRow = (row) =>
    row
      .map((cell, i) => pad(cell, widths[i], i >= 2))
      .join("  ");

  const bar = "─".repeat(widths.reduce((a, b) => a + b, 0) + 2 * (widths.length - 1));

  console.log(title);
  console.log(`Source: ${source}/**/updates.jsonl`);
  console.log(bar);
  console.log(fmtRow(headers));
  console.log(bar);
  for (const row of table.slice(0, -1)) console.log(fmtRow(row));
  console.log(bar);
  console.log(fmtRow(table[table.length - 1]));
  console.log(bar);
  if (showCost) {
    console.log("* Cost from local costUsdTicks (experimental; not invoice-grade).");
  }
  console.log("Note: Input includes cache; Uncached ≈ Input − Cache Read.");
}

export function printSessions({ source, rows, showCost }) {
  if (!rows.length) {
    console.log(`No Grok usage found under ${source}`);
    return;
  }
  console.log("Grok CLI Usage — Sessions");
  console.log(`Source: ${source}/**/updates.jsonl`);
  console.log("─".repeat(100));
  for (const [sid, u] of rows) {
    const projects = [...u.projectPaths].sort();
    let project = projects[0] || "-";
    if (project.length > 48) project = "…" + project.slice(-47);
    const models = [...u.models].sort().join(", ") || "-";
    const cost = showCost ? fmtCost(u).padStart(10) : "";
    console.log(
      `${sid.slice(0, 8)}…  turns=${String(u.turns).padEnd(4)}  ` +
        `in=${fmtInt(u.inputTokens).padStart(12)}  out=${fmtInt(u.outputTokens).padStart(10)}  ` +
        `cache=${fmtInt(u.cacheRead).padStart(12)}  total=${fmtInt(totalTokens(u)).padStart(12)}  ` +
        `${cost}  ${models}`,
    );
    console.log(`         ${project}`);
    console.log(`         ${fmtTs(u.firstTs)} → ${fmtTs(u.lastTs)}`);
  }
  console.log("─".repeat(100));
  if (showCost) {
    console.log("* Cost from local costUsdTicks (experimental; not invoice-grade).");
  }
}
