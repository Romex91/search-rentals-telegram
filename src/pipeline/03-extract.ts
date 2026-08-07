import fs from "node:fs";
import type { RawListing } from "../shared/types.js";
import { ClaudeCliBackend } from "./lib/llm/claude-cli.js";
import { AnthropicSdkBackend } from "./lib/llm/anthropic-sdk.js";
import { runParser, type AIParser } from "./lib/llm/run-parser.js";
import { mapWithConcurrency } from "./lib/pool.js";
import { env } from "./lib/env.js";
import {
  EXTRACT_FAILURES_JSON,
  EXTRACT_PROGRESS_JSON,
  LISTINGS_EXTRACTED_JSON,
  LISTINGS_RAW_JSON,
  SOURCES_JSON,
} from "./lib/paths.js";
import type { ExtractProgress, SourceInfo } from "../shared/types.js";
import { addressParser, type AddressResult } from "./parsers/address.js";
import { amenitiesParser, type AmenitiesResult } from "./parsers/amenities.js";
import { dealTypeParser, type DealTypeResult } from "./parsers/deal-type.js";
import { priceParser, type PriceResult } from "./parsers/price.js";
import { rafParser, type RafResult } from "./parsers/rooms-area-floor.js";

export interface ExtractedListing {
  id: string;
  address: AddressResult | null;
  price: PriceResult | null;
  raf: RafResult | null;
  amenities: AmenitiesResult | null;
  dealType: DealTypeResult | null;
}

const PARSERS: AIParser<unknown>[] = [
  addressParser,
  priceParser,
  rafParser,
  amenitiesParser,
  dealTypeParser,
];

const CONCURRENCY = 10;

interface Failure {
  listingId: string;
  parser: string;
  error: string;
}

function parseArgs(): { limit: number | null; parser: string | null } {
  const args = process.argv.slice(2);
  let limit: number | null = null;
  let parser: string | null = null;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--limit") limit = Number(args[++i]);
    if (args[i] === "--parser") parser = args[++i] ?? null;
  }
  return { limit, parser };
}

async function main(): Promise<void> {
  const { limit, parser: onlyParser } = parseArgs();
  const backend =
    env("LLM_BACKEND") === "sdk"
      ? new AnthropicSdkBackend()
      : new ClaudeCliBackend();

  const listings = (
    JSON.parse(fs.readFileSync(LISTINGS_RAW_JSON, "utf8")) as RawListing[]
  ).slice(0, limit ?? undefined);

  const parsers = PARSERS.filter((p) => !onlyParser || p.name === onlyParser);
  if (parsers.length === 0) {
    throw new Error(`unknown parser "${onlyParser}"`);
  }

  const tasks = listings.flatMap((l) => parsers.map((p) => ({ l, p })));
  console.log(
    `extracting: ${listings.length} listings × ${parsers.length} parsers = ${tasks.length} tasks (concurrency ${CONCURRENCY})`,
  );

  const results = new Map<string, Record<string, unknown>>();
  for (const l of listings) results.set(l.id, {});
  const failures: Failure[] = [];
  let done = 0;
  let cacheHits = 0;
  const started = Date.now();
  const startedIso = new Date().toISOString();

  // Per-source progress: each task belongs to its listing's source.
  let sourceNames = new Map<string, string>();
  try {
    sourceNames = new Map(
      (JSON.parse(fs.readFileSync(SOURCES_JSON, "utf8")) as SourceInfo[]).map(
        (s) => [s.id, s.name],
      ),
    );
  } catch {
    // sources.json missing — per-source names degrade to ids
  }
  const perSource: NonNullable<ExtractProgress["perSource"]> = {};
  const listingSource = new Map<string, string>();
  for (const l of listings) {
    listingSource.set(l.id, l.sourceId ?? "unknown");
    const sid = l.sourceId ?? "unknown";
    perSource[sid] ??= {
      name: sourceNames.get(sid) ?? sid,
      done: 0,
      total: 0,
      failed: 0,
    };
    perSource[sid].total += parsers.length;
  }

  const writeProgress = (running: boolean) => {
    const p: ExtractProgress = {
      running,
      total: tasks.length,
      done,
      failed: failures.length,
      cacheHits,
      startedAt: startedIso,
      updatedAt: new Date().toISOString(),
      perSource,
    };
    fs.writeFileSync(EXTRACT_PROGRESS_JSON, JSON.stringify(p));
  };
  writeProgress(true);

  await mapWithConcurrency(
    tasks,
    CONCURRENCY,
    async ({ l, p }) => {
    const r = await runParser(p, l.text, backend);
    results.get(l.id)![p.name] = r.value;
    done++;
    if (r.fromCache) cacheHits++;
    const src = perSource[listingSource.get(l.id) ?? "unknown"];
    if (src) {
      src.done++;
      if (r.error) src.failed++;
    }
    if (done % 5 === 0 || done === tasks.length) writeProgress(true);
    if (r.error) {
      failures.push({ listingId: l.id, parser: p.name, error: r.error });
      console.log(`[${p.name} ${done}/${tasks.length}] ${l.id} FAIL: ${r.error.slice(0, 120)}`);
    } else if (!r.fromCache) {
      const el = ((Date.now() - started) / 1000).toFixed(0);
      console.log(
        `[${p.name} ${done}/${tasks.length}] ${l.id} ok${r.retried ? " (retried)" : ""} (${el}s elapsed)`,
      );
    }
    },
    400, // ramp worker starts to avoid claude CLI startup stampede
  );

  const extracted: ExtractedListing[] = listings.map((l) => {
    const r = results.get(l.id)!;
    return {
      id: l.id,
      address: (r["address"] ?? null) as AddressResult | null,
      price: (r["price"] ?? null) as PriceResult | null,
      raf: (r["rooms-area-floor"] ?? null) as RafResult | null,
      amenities: (r["amenities"] ?? null) as AmenitiesResult | null,
      dealType: (r["deal-type"] ?? null) as DealTypeResult | null,
    };
  });

  // Only write full outputs when not scoped to a single parser subset.
  fs.writeFileSync(LISTINGS_EXTRACTED_JSON, JSON.stringify(extracted, null, 1));
  fs.writeFileSync(EXTRACT_FAILURES_JSON, JSON.stringify(failures, null, 1));
  writeProgress(false);

  const cov = (fn: (e: ExtractedListing) => boolean) =>
    extracted.length === 0
      ? "n/a"
      : `${((extracted.filter(fn).length / extracted.length) * 100).toFixed(0)}%`;

  console.log(`\ndone in ${((Date.now() - started) / 60000).toFixed(1)} min`);
  console.log(`cache hits: ${cacheHits}/${tasks.length}, failures: ${failures.length}`);
  console.log(`coverage over ${extracted.length} listings:`);
  console.log(`  price amount: ${cov((e) => e.price?.amount != null)}`);
  console.log(`  rooms:        ${cov((e) => e.raf?.rooms != null)}`);
  console.log(`  area:         ${cov((e) => e.raf?.area_m2 != null)}`);
  console.log(`  district:     ${cov((e) => e.address?.district != null)}`);
  console.log(`  address:      ${cov((e) => e.address?.normalized_address != null)}`);
  console.log(
    `  dishwasher known: ${cov((e) => e.amenities?.dishwasher != null)} (true: ${extracted.filter((e) => e.amenities?.dishwasher === true).length})`,
  );
  console.log(`\nwrote ${LISTINGS_EXTRACTED_JSON}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
