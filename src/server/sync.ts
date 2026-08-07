import { spawn } from "node:child_process";
import { exportsSignature } from "../pipeline/lib/discover.js";
import { ROOT } from "../pipeline/lib/paths.js";
import type { SyncStatus } from "../shared/types.js";

const STAGES = ["parse", "dedupe", "extract", "assemble"] as const;

/**
 * Watches the export scan roots and reruns the pipeline when they change.
 * Change detection: cheap file signature polled every `intervalMs`; a change
 * must be stable across two consecutive polls before syncing, so a half-copied
 * export never triggers a run. Failures are surfaced in the status (and the
 * UI), never swallowed.
 */
export class SyncManager {
  private status: SyncStatus = {
    state: "idle",
    stage: null,
    lastSyncAt: null,
    lastError: null,
  };
  private syncedSignature: string | null = null;
  private pendingSignature: string | null = null;
  private stableTicks = 0;
  private running = false;

  getStatus(): SyncStatus {
    return { ...this.status };
  }

  start(intervalMs = 5000): void {
    void this.tick();
    setInterval(() => void this.tick(), intervalMs).unref();
  }

  /** Force a full pipeline run regardless of the exports signature. */
  async runNow(): Promise<void> {
    if (this.running) return;
    await this.sync(exportsSignature());
  }

  private async tick(): Promise<void> {
    if (this.running) return;
    const sig = exportsSignature();
    if (sig === this.syncedSignature) {
      this.pendingSignature = null;
      this.stableTicks = 0;
      return;
    }
    if (sig !== this.pendingSignature) {
      this.pendingSignature = sig;
      this.stableTicks = 1;
      return;
    }
    this.stableTicks++;
    // Telegram Desktop writes exports with long pauses — require 30s of
    // quiet (6 ticks × 5s) before treating the change as complete.
    if (this.stableTicks < 6) return;
    await this.sync(sig);
  }

  private async sync(signature: string): Promise<void> {
    this.running = true;
    this.status = { ...this.status, state: "syncing", lastError: null };
    console.log(`sync: exports changed — running pipeline`);
    try {
      for (const stage of STAGES) {
        this.status.stage = stage;
        console.log(`sync: ${stage}…`);
        await this.runStage(stage);
      }
      this.syncedSignature = signature;
      this.status = {
        state: "idle",
        stage: null,
        lastSyncAt: new Date().toISOString(),
        lastError: null,
      };
      console.log(`sync: done`);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.status = { ...this.status, state: "error", lastError: message };
      console.error(`✗ sync FAILED at stage "${this.status.stage}": ${message}`);
    } finally {
      this.running = false;
      this.pendingSignature = null;
      this.stableTicks = 0;
    }
  }

  private runStage(stage: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const child = spawn("npm", ["run", stage], { cwd: ROOT });
      let tail = "";
      const keep = (chunk: Buffer) => {
        tail = (tail + chunk.toString()).slice(-2000);
      };
      child.stdout.on("data", keep);
      child.stderr.on("data", keep);
      child.on("error", reject);
      child.on("close", (code) => {
        if (code === 0) resolve();
        else reject(new Error(`stage ${stage} exited ${code}: …${tail.slice(-500)}`));
      });
    });
  }
}
