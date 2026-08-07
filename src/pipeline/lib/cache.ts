import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export function sha256(s: string): string {
  return crypto.createHash("sha256").update(s, "utf8").digest("hex");
}

/** One JSON file per key under a directory. */
export class DiskCache {
  constructor(private dir: string) {
    fs.mkdirSync(dir, { recursive: true });
  }

  private file(key: string): string {
    return path.join(this.dir, `${key}.json`);
  }

  get<T>(key: string): T | undefined {
    const f = this.file(key);
    if (!fs.existsSync(f)) return undefined;
    try {
      return JSON.parse(fs.readFileSync(f, "utf8")) as T;
    } catch {
      return undefined;
    }
  }

  set(key: string, value: unknown): void {
    fs.writeFileSync(this.file(key), JSON.stringify(value, null, 2));
  }
}
