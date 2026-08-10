# grok-usage

Analyze **Grok Build / Grok CLI** token usage and (experimental) costs from local session data — in the style of [ccusage](https://github.com/ccusage/ccusage).

`ccusage` does not support Grok yet. This tool fills that gap by reading the per-turn usage Grok already writes under `~/.grok`.

## Install

```bash
npm install -g grok-usage
# or one-shot:
npx grok-usage daily
```

Requires **Node.js 18+**.

## Usage

```bash
grok-usage                 # daily report (default)
grok-usage daily
grok-usage monthly
grok-usage session

grok-usage daily -z Asia/Kolkata
grok-usage daily -s 2026-08-01 -u 2026-08-10
grok-usage monthly --json
grok-usage session -n 20
grok-usage --no-cost
```

### Options

| Flag | Description |
|------|-------------|
| `-s, --since <date>` | From date (`YYYY-MM-DD` or `YYYYMMDD`) |
| `-u, --until <date>` | Until date (inclusive) |
| `-z, --timezone <tz>` | IANA timezone for day/month grouping |
| `-j, --json` | JSON output |
| `-n, --limit <n>` | Max sessions (`session` only, default 30) |
| `--no-cost` | Hide experimental cost column |
| `--grok-home <path>` | Override data dir (default `$GROK_HOME` or `~/.grok`) |
| `-h, --help` | Help |
| `-v, --version` | Version |

## Data source

```
$GROK_HOME/sessions/**/updates.jsonl
```

Events used:

- `sessionUpdate == "turn_completed"`
- `usage` / `usage.modelUsage` with:
  - `inputTokens`, `outputTokens`
  - `cachedReadTokens`, `cacheCreationTokens`
  - `reasoningTokens`
  - `costUsdTicks` (optional, experimental)

Override the home directory:

```bash
export GROK_HOME=/path/to/.grok
# or
grok-usage --grok-home /path/to/.grok
```

## How to read the numbers

- **Input** is cache-inclusive (similar to provider “prompt tokens”).
- **Uncached** ≈ `Input − Cache Read` — closer to newly billed input.
- **Total** = `Input + Output`.
- **Cost\*** is derived from local `costUsdTicks` and is **experimental / not invoice-grade**. Prefer the xAI console for billing.

## Example

```text
Grok CLI Usage — Daily
Source: /Users/you/.grok/sessions/**/updates.jsonl
────────────────────────────────────────────────────────
Date        Models           Input  Uncached  Output  ...
2026-08-09  grok-4.5-build    215M     12.5M    2.4M  ...
2026-08-10  grok-4.5-build    177M      9.6M    1.8M  ...
```

## Why not ccusage?

[ccusage](https://github.com/ccusage/ccusage) currently documents Grok CLI as unsupported (historical SQLite check). Community adapters have been proposed but not shipped. Until then, use `grok-usage` alongside `ccusage`:

```bash
npx ccusage daily      # Claude, Codex, OpenCode, ...
npx grok-usage daily   # Grok Build / Grok CLI
```

## Development

```bash
git clone https://github.com/arbazkhan971/grok-usage.git
cd grok-usage
node bin/grok-usage.js daily
npm test
```

## License

MIT
