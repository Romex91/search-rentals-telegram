import fs from "node:fs";
import path from "node:path";
import { ROOT } from "./paths.js";

let loaded = false;

/** Minimal .env loader — no dependency, never overrides existing env vars. */
export function loadEnv(): void {
  if (loaded) return;
  loaded = true;
  const file = path.join(ROOT, ".env");
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (!m) continue;
    const key = m[1]!;
    let value = m[2]!;
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

export function env(name: string): string | undefined {
  loadEnv();
  const v = process.env[name];
  return v === "" ? undefined : v;
}

export function usdRate(): number {
  const v = Number(env("USD_RATE") ?? 387);
  return Number.isFinite(v) && v > 0 ? v : 387;
}
