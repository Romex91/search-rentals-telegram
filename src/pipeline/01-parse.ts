import fs from "node:fs";
import path from "node:path";
import { parse as parseHtml } from "node-html-parser";
import type { RawMessage } from "../shared/types.js";
import { BUILD_DIR, EXPORT_DIR, MESSAGES_JSON } from "./lib/paths.js";

function exportFiles(): string[] {
  return fs
    .readdirSync(EXPORT_DIR)
    .filter((f) => /^messages\d*\.html$/.test(f))
    .sort((a, b) => {
      const na = Number(/messages(\d*)\.html/.exec(a)![1] || "1");
      const nb = Number(/messages(\d*)\.html/.exec(b)![1] || "1");
      return na - nb;
    })
    .map((f) => path.join(EXPORT_DIR, f));
}

/** "01.07.2026 09:58:02 UTC+04:00" → "2026-07-01T09:58:02+04:00" */
function parseTitleDate(title: string): string | null {
  const m =
    /^(\d{2})\.(\d{2})\.(\d{4}) (\d{2}:\d{2}:\d{2}) UTC([+-]\d{2}):(\d{2})$/.exec(
      title.trim(),
    );
  if (!m) return null;
  return `${m[3]}-${m[2]}-${m[1]}T${m[4]}${m[5]}:${m[6]}`;
}

function extractText(innerHtml: string): string {
  const withBreaks = innerHtml.replace(/<br\s*\/?>/gi, "\n");
  const text = parseHtml(withBreaks).text;
  return text
    .split("\n")
    .map((l) => l.trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function extractHashtags(innerHtml: string): string[] {
  const tags: string[] = [];
  const re = /ShowHashtag\((?:&quot;|")(.+?)(?:&quot;|")\)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(innerHtml))) tags.push(m[1]!);
  return tags;
}

function main(): void {
  fs.mkdirSync(BUILD_DIR, { recursive: true });
  const messages: RawMessage[] = [];
  let serviceCount = 0;

  for (const file of exportFiles()) {
    const root = parseHtml(fs.readFileSync(file, "utf8"));
    for (const el of root.querySelectorAll("div.message")) {
      const cls = el.getAttribute("class") ?? "";
      if (cls.includes("service")) {
        serviceCount++;
        continue;
      }
      if (!cls.includes("default")) continue;

      const idAttr = el.getAttribute("id") ?? "";
      const idMatch = /^message(\d+)$/.exec(idAttr);
      if (!idMatch) continue;
      const id = Number(idMatch[1]);

      const title =
        el.querySelector(".pull_right.date")?.getAttribute("title") ?? "";
      const date = parseTitleDate(title);
      if (!date) {
        throw new Error(`Unparsable timestamp "${title}" in message ${id}`);
      }

      const photos = el.querySelectorAll("a.photo_wrap").map((a) => ({
        full: a.getAttribute("href") ?? "",
        thumb: a.querySelector("img.photo")?.getAttribute("src") ?? "",
      }));

      const textEl = el.querySelector("div.text");
      const innerHtml = textEl?.innerHTML ?? null;

      const links = (textEl?.querySelectorAll("a[href]") ?? [])
        .map((a) => a.getAttribute("href") ?? "")
        .filter((h) => h && h !== "");

      messages.push({
        id,
        date,
        joined: /\bjoined\b/.test(cls),
        text: innerHtml ? extractText(innerHtml) : null,
        photos,
        hashtags: innerHtml ? extractHashtags(innerHtml) : [],
        links,
      });
    }
    console.log(`parsed ${path.basename(file)} (running total: ${messages.length})`);
  }

  messages.sort((a, b) => a.id - b.id);

  const withText = messages.filter((m) => m.text && m.text.length > 0);
  const photoCount = messages.reduce((n, m) => n + m.photos.length, 0);

  console.log(`\nmessages: ${messages.length}`);
  console.log(`service separators skipped: ${serviceCount}`);
  console.log(`with text: ${withText.length}`);
  console.log(`photo references: ${photoCount}`);

  // Hard sanity gates (numbers verified during exploration).
  if (messages.length !== 13879) {
    throw new Error(`expected 13879 messages, got ${messages.length}`);
  }
  if (withText.length !== 1562) {
    throw new Error(`expected 1562 text messages, got ${withText.length}`);
  }

  fs.writeFileSync(MESSAGES_JSON, JSON.stringify(messages));
  console.log(`\nwrote ${MESSAGES_JSON}`);

  // Spot-check output for eyeballing.
  const sample = withText[Math.floor(withText.length / 2)]!;
  console.log(`\n--- sample message ${sample.id} (${sample.date}) ---`);
  console.log(sample.text!.slice(0, 600));
  console.log(`hashtags: ${sample.hashtags.join(", ")}`);
  console.log(`photos: ${sample.photos.length}, links: ${sample.links.length}`);
}

main();
