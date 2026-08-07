import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { sha256 } from "./cache.js";
import { ROOT } from "./paths.js";

/** Directories scanned for Telegram exports (dirs whose name starts with "ChatExport"). */
export const SCAN_ROOTS = [
  path.join(ROOT, "data"),
  path.join(os.homedir(), "Downloads", "Telegram Desktop"),
];

export interface DiscoveredExport {
  dir: string;
  format: "html" | "json";
}

export function discoverExports(): DiscoveredExport[] {
  const found: DiscoveredExport[] = [];
  for (const root of SCAN_ROOTS) {
    if (!fs.existsSync(root)) continue;
    for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
      if (!entry.isDirectory() || !entry.name.startsWith("ChatExport")) continue;
      const dir = path.join(root, entry.name);
      if (fs.existsSync(path.join(dir, "result.json"))) {
        found.push({ dir, format: "json" });
      } else if (fs.existsSync(path.join(dir, "messages.html"))) {
        found.push({ dir, format: "html" });
      }
    }
  }
  return found;
}

export function sourceIdFor(dir: string): string {
  return `src-${sha256(dir).slice(0, 8)}`;
}

/**
 * Cheap change signature over all discovered exports: paths + mtime/size of
 * the primary data files. Two equal signatures ⇒ nothing to re-sync.
 */
export function exportsSignature(): string {
  const parts: string[] = [];
  for (const ex of discoverExports()) {
    const primary =
      ex.format === "json"
        ? [path.join(ex.dir, "result.json")]
        : fs
            .readdirSync(ex.dir)
            .filter((f) => /^messages\d*\.html$/.test(f))
            .sort()
            .map((f) => path.join(ex.dir, f));
    for (const f of primary) {
      try {
        const st = fs.statSync(f);
        parts.push(`${f}:${st.mtimeMs}:${st.size}`);
      } catch {
        parts.push(`${f}:gone`);
      }
    }
  }
  return sha256(parts.sort().join("|"));
}
