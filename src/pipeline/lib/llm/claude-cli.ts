import { spawn } from "node:child_process";
import os from "node:os";
import type { LLMBackend, LLMRequest } from "./backend.js";

interface CliEnvelope {
  is_error?: boolean;
  subtype?: string;
  result?: string;
}

/**
 * Runs prompts through `claude -p` (Claude Code headless mode), using the
 * user's existing Claude Code auth. Prompt goes via stdin to avoid argv
 * length/quoting issues with Cyrillic + emoji.
 */
export class ClaudeCliBackend implements LLMBackend {
  complete(req: LLMRequest): Promise<string> {
    const timeoutMs = req.timeoutMs ?? 120_000;

    // Strip Claude Code session vars so the nested CLI starts clean; run in
    // tmpdir so it does not load this project's CLAUDE.md into every call.
    const env: Record<string, string> = {};
    for (const [k, v] of Object.entries(process.env)) {
      if (v === undefined) continue;
      if (k.startsWith("CLAUDE")) continue;
      env[k] = v;
    }

    return new Promise<string>((resolve, reject) => {
      const child = spawn(
        "claude",
        ["-p", "--model", req.model, "--output-format", "json"],
        { cwd: os.tmpdir(), env, stdio: ["pipe", "pipe", "pipe"] },
      );

      let stdout = "";
      let stderr = "";
      let settled = false;

      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        child.kill("SIGKILL");
        reject(new Error(`claude -p timed out after ${timeoutMs}ms`));
      }, timeoutMs);

      child.stdout.on("data", (d: Buffer) => (stdout += d.toString()));
      child.stderr.on("data", (d: Buffer) => (stderr += d.toString()));

      child.on("error", (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err);
      });

      child.on("close", (exitCode) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (exitCode !== 0) {
          reject(
            new Error(
              `claude -p exited ${exitCode}: ${stderr.slice(0, 500) || stdout.slice(0, 500)}`,
            ),
          );
          return;
        }
        let envelope: CliEnvelope;
        try {
          envelope = JSON.parse(stdout) as CliEnvelope;
        } catch {
          reject(new Error(`claude -p produced non-JSON envelope: ${stdout.slice(0, 300)}`));
          return;
        }
        if (envelope.is_error || envelope.subtype !== "success" || typeof envelope.result !== "string") {
          reject(
            new Error(
              `claude -p unsuccessful (subtype=${envelope.subtype}): ${String(envelope.result).slice(0, 300)}`,
            ),
          );
          return;
        }
        resolve(envelope.result);
      });

      child.stdin.write(req.prompt);
      child.stdin.end();
    });
  }
}
