import os from "node:os";
import path from "node:path";

/** Resolve GROK_HOME (env override or ~/.grok). */
export function grokHome(override) {
  if (override) return path.resolve(override);
  const env = process.env.GROK_HOME;
  if (env) return path.resolve(env);
  return path.join(os.homedir(), ".grok");
}

export function sessionsRoot(home) {
  return path.join(home, "sessions");
}

/** Decode URL-encoded session project directory names. */
export function decodeProjectPath(encoded) {
  try {
    return decodeURIComponent(encoded);
  } catch {
    return encoded;
  }
}
