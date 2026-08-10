import { createRequire } from "node:module";
import { grokHome, sessionsRoot } from "./paths.js";
import { loadEvents, aggregate, usageToJson } from "./usage.js";
import { printTable, printSessions } from "./format.js";

const require = createRequire(import.meta.url);
const pkg = require("../package.json");

const COMMANDS = new Set(["daily", "monthly", "session", "help"]);

function parseDate(value, flag) {
  if (value == null) return null;
  const raw = String(value).trim().replace(/-/g, "");
  if (!/^\d{8}$/.test(raw)) {
    throw new Error(`Invalid ${flag}: ${value} (use YYYY-MM-DD or YYYYMMDD)`);
  }
  return `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`;
}

function printHelp() {
  console.log(`grok-usage v${pkg.version}

Analyze Grok Build / Grok CLI token usage from local session data (ccusage-style).

USAGE:
  grok-usage [daily] [options]
  grok-usage <command> [options]

COMMANDS:
  daily      Show usage grouped by date (default)
  monthly    Show usage grouped by month
  session    Show usage grouped by session
  help       Show this help

OPTIONS:
  -s, --since <date>       Filter from date (YYYY-MM-DD or YYYYMMDD)
  -u, --until <date>       Filter until date (inclusive)
  -z, --timezone <tz>      IANA timezone for date grouping (default: local / UTC)
  -j, --json               JSON output
  -n, --limit <n>          Max sessions for session report (default: 30)
  --no-cost                Hide experimental cost column
  --grok-home <path>       Override GROK_HOME (default: $GROK_HOME or ~/.grok)
  -h, --help               Show help
  -v, --version            Show version

EXAMPLES:
  grok-usage
  grok-usage daily -z Asia/Kolkata
  grok-usage monthly --json
  grok-usage session -n 20
  grok-usage daily -s 2026-08-01 -u 2026-08-10

DATA SOURCE:
  $GROK_HOME/sessions/**/updates.jsonl
  Events: sessionUpdate == "turn_completed" with usage / modelUsage
`);
}

function parseArgs(argv) {
  const args = {
    command: "daily",
    since: null,
    until: null,
    timezone: process.env.TZ || undefined,
    json: false,
    noCost: false,
    grokHome: null,
    limit: 30,
    help: false,
    version: false,
  };

  let i = 0;
  if (argv[0] && COMMANDS.has(argv[0])) {
    args.command = argv[0];
    i = 1;
  }

  while (i < argv.length) {
    const a = argv[i];
    const next = () => {
      i += 1;
      if (i >= argv.length) throw new Error(`Missing value for ${a}`);
      return argv[i];
    };

    switch (a) {
      case "-h":
      case "--help":
        args.help = true;
        break;
      case "-v":
      case "--version":
        args.version = true;
        break;
      case "-s":
      case "--since":
        args.since = parseDate(next(), a);
        break;
      case "-u":
      case "--until":
        args.until = parseDate(next(), a);
        break;
      case "-z":
      case "--timezone":
        args.timezone = next();
        break;
      case "-j":
      case "--json":
        args.json = true;
        break;
      case "--no-cost":
        args.noCost = true;
        break;
      case "--grok-home":
        args.grokHome = next();
        break;
      case "-n":
      case "--limit":
        args.limit = Number(next());
        if (!Number.isFinite(args.limit) || args.limit < 0) {
          throw new Error(`Invalid --limit: ${argv[i]}`);
        }
        break;
      default:
        if (!a.startsWith("-") && i === 0) {
          throw new Error(`Unknown command: ${a}`);
        }
        throw new Error(`Unknown option: ${a}`);
    }
    i += 1;
  }

  return args;
}

/** Format day key in a timezone using Intl (en-CA → YYYY-MM-DD). */
function makeDayKey(timeZone) {
  const tz = timeZone || undefined;
  const dtf = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return (ts) => dtf.format(new Date(ts * 1000));
}

function makeMonthKey(timeZone) {
  const dayKey = makeDayKey(timeZone);
  return (ts) => dayKey(ts).slice(0, 7);
}

function validateTimezone(tz) {
  if (!tz) return;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz }).format(new Date());
  } catch {
    throw new Error(`Invalid timezone: ${tz}`);
  }
}

/**
 * Normalize argv: default command is daily.
 * `grok-usage`, `grok-usage -z X` → daily
 * `grok-usage daily|monthly|session|help` → as given
 */
function normalizeArgv(argv) {
  if (argv.length === 0) return ["daily"];
  if (argv[0] === "-v" || argv[0] === "--version") return argv;
  if (argv[0] === "-h" || argv[0] === "--help") return ["help"];
  if (COMMANDS.has(argv[0])) return argv;
  if (argv[0].startsWith("-")) return ["daily", ...argv];
  return argv;
}

export async function main(argv) {
  const normalized = normalizeArgv(argv);

  if (normalized.length === 1 && (normalized[0] === "-v" || normalized[0] === "--version")) {
    console.log(`grok-usage ${pkg.version}`);
    return 0;
  }

  let args;
  try {
    args = parseArgs(normalized);
  } catch (err) {
    console.error(String(err.message || err));
    return 2;
  }

  if (args.help || args.command === "help") {
    printHelp();
    return 0;
  }
  if (args.version) {
    console.log(`grok-usage ${pkg.version}`);
    return 0;
  }

  try {
    validateTimezone(args.timezone);
  } catch (err) {
    console.error(String(err.message || err));
    return 2;
  }

  const home = grokHome(args.grokHome);
  const source = sessionsRoot(home);
  const dayKey = makeDayKey(args.timezone);
  const monthKey = makeMonthKey(args.timezone);

  const events = loadEvents({
    home,
    since: args.since,
    until: args.until,
    dayKey,
  });

  const showCost = !args.noCost;
  const tzLabel = args.timezone || "local";

  if (args.command === "daily") {
    const buckets = aggregate(events, (e) => dayKey(e.ts));
    const rows = [...buckets.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    if (args.json) {
      const days = {};
      for (const [k, u] of rows) days[k] = usageToJson(u);
      console.log(JSON.stringify({ timezone: tzLabel, days }, null, 2));
      return 0;
    }
    printTable({
      title: "Grok CLI Usage — Daily",
      source,
      rows,
      label: "Date",
      showCost,
    });
    return 0;
  }

  if (args.command === "monthly") {
    const buckets = aggregate(events, (e) => monthKey(e.ts));
    const rows = [...buckets.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    if (args.json) {
      const months = {};
      for (const [k, u] of rows) months[k] = usageToJson(u);
      console.log(JSON.stringify({ timezone: tzLabel, months }, null, 2));
      return 0;
    }
    printTable({
      title: "Grok CLI Usage — Monthly",
      source,
      rows,
      label: "Month",
      showCost,
    });
    return 0;
  }

  if (args.command === "session") {
    const buckets = aggregate(events, (e) => e.sessionId);
    let rows = [...buckets.entries()].sort(
      (a, b) => (b[1].lastTs || 0) - (a[1].lastTs || 0),
    );
    if (args.limit > 0) rows = rows.slice(0, args.limit);

    if (args.json) {
      const sessions = rows.map(([sid, u]) => ({
        session_id: sid,
        ...usageToJson(u),
      }));
      console.log(JSON.stringify({ timezone: tzLabel, sessions }, null, 2));
      return 0;
    }
    printSessions({ source, rows, showCost });
    return 0;
  }

  printHelp();
  return 0;
}
