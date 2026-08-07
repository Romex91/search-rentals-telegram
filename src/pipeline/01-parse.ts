import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parse as parseHtml } from "node-html-parser";
import type { RawMessage, SourceInfo } from "../shared/types.js";
import { sha256 } from "./lib/cache.js";
import { BUILD_DIR, MESSAGES_JSON, ROOT, SOURCES_JSON } from "./lib/paths.js";

/** Directories scanned for Telegram exports (dirs whose name starts with "ChatExport"). */
const SCAN_ROOTS = [
  path.join(ROOT, "data"),
  path.join(os.homedir(), "Downloads", "Telegram Desktop"),
];

interface DiscoveredExport {
  dir: string;
  format: "html" | "json";
}

function discoverExports(): DiscoveredExport[] {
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

function photoUrl(sourceId: string, exportRelative: string): string {
  return `/photos/${sourceId}/${encodeURIComponent(path.basename(exportRelative))}`;
}

// ---------------------------------------------------------------------------
// HTML export format (Telegram Desktop "HTML" export)
// ---------------------------------------------------------------------------

function htmlFiles(dir: string): string[] {
  return fs
    .readdirSync(dir)
    .filter((f) => /^messages\d*\.html$/.test(f))
    .sort((a, b) => {
      const na = Number(/messages(\d*)\.html/.exec(a)![1] || "1");
      const nb = Number(/messages(\d*)\.html/.exec(b)![1] || "1");
      return na - nb;
    })
    .map((f) => path.join(dir, f));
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

function extractTextFromHtml(innerHtml: string): string {
  const withBreaks = innerHtml.replace(/<br\s*\/?>/gi, "\n");
  const text = parseHtml(withBreaks).text;
  return text
    .split("\n")
    .map((l) => l.trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function extractHashtagsFromHtml(innerHtml: string): string[] {
  const tags: string[] = [];
  const re = /ShowHashtag\((?:&quot;|")(.+?)(?:&quot;|")\)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(innerHtml))) tags.push(m[1]!);
  return tags;
}

function parseHtmlExport(dir: string, sourceId: string): {
  messages: RawMessage[];
  name: string;
  mtime: Date;
} {
  const messages: RawMessage[] = [];
  let name = path.basename(dir);
  for (const file of htmlFiles(dir)) {
    const root = parseHtml(fs.readFileSync(file, "utf8"));
    const header = root.querySelector(".page_header .text")?.text.trim();
    if (header) name = header;
    for (const el of root.querySelectorAll("div.message")) {
      const cls = el.getAttribute("class") ?? "";
      if (!cls.includes("default")) continue;

      const idMatch = /^message(\d+)$/.exec(el.getAttribute("id") ?? "");
      if (!idMatch) continue;
      const id = Number(idMatch[1]);

      const title =
        el.querySelector(".pull_right.date")?.getAttribute("title") ?? "";
      const date = parseTitleDate(title);
      if (!date) throw new Error(`unparsable timestamp "${title}" (msg ${id})`);

      const photos = el.querySelectorAll("a.photo_wrap").map((a) => ({
        full: photoUrl(sourceId, a.getAttribute("href") ?? ""),
        thumb: photoUrl(
          sourceId,
          a.querySelector("img.photo")?.getAttribute("src") ??
            a.getAttribute("href") ??
            "",
        ),
      }));

      const textEl = el.querySelector("div.text");
      const innerHtml = textEl?.innerHTML ?? null;
      const links = (textEl?.querySelectorAll("a[href]") ?? [])
        .map((a) => a.getAttribute("href") ?? "")
        .filter(Boolean);

      messages.push({
        sourceId,
        id,
        date,
        joined: /\bjoined\b/.test(cls),
        text: innerHtml ? extractTextFromHtml(innerHtml) : null,
        photos,
        hashtags: innerHtml ? extractHashtagsFromHtml(innerHtml) : [],
        links,
      });
    }
  }
  const mtime = fs.statSync(path.join(dir, "messages.html")).mtime;
  return { messages, name, mtime };
}

// ---------------------------------------------------------------------------
// JSON export format (Telegram Desktop "machine-readable JSON" export)
// ---------------------------------------------------------------------------

type JsonTextPart = string | { type: string; text: string; href?: string };

interface JsonMessage {
  id: number;
  type: string;
  date_unixtime: string;
  text: string | JsonTextPart[];
  text_entities?: { type: string; text: string; href?: string }[];
  photo?: string;
}

interface JsonExport {
  name: string;
  messages: JsonMessage[];
}

/** Unix seconds → ISO in the channel's timezone (Yerevan, UTC+4). */
function unixToYerevanIso(unix: string): string {
  const shifted = new Date((Number(unix) + 4 * 3600) * 1000);
  return `${shifted.toISOString().slice(0, 19)}+04:00`;
}

function flattenJsonText(text: string | JsonTextPart[]): string {
  const parts = typeof text === "string" ? [text] : text;
  const flat = parts
    .map((p) => (typeof p === "string" ? p : p.text))
    .join("");
  return flat
    .split("\n")
    .map((l) => l.trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function parseJsonExport(dir: string, sourceId: string): {
  messages: RawMessage[];
  name: string;
  mtime: Date;
} {
  const data = JSON.parse(
    fs.readFileSync(path.join(dir, "result.json"), "utf8"),
  ) as JsonExport;

  const messages: RawMessage[] = [];
  for (const m of data.messages) {
    if (m.type !== "message") continue;
    const text = flattenJsonText(m.text);
    const entities = m.text_entities ?? [];
    messages.push({
      sourceId,
      id: m.id,
      date: unixToYerevanIso(m.date_unixtime),
      joined: false,
      text: text.length > 0 ? text : null,
      photos: m.photo
        ? [
            {
              full: photoUrl(sourceId, m.photo),
              // JSON exports ship full-size photos only — no *_thumb files.
              thumb: photoUrl(sourceId, m.photo),
            },
          ]
        : [],
      hashtags: entities
        .filter((e) => e.type === "hashtag")
        .map((e) => e.text.replace(/^#/, "")),
      links: entities
        .filter((e) => e.type === "link" || e.type === "text_link")
        .map((e) => e.href ?? e.text),
    });
  }
  const mtime = fs.statSync(path.join(dir, "result.json")).mtime;
  return { messages, name: data.name, mtime };
}

// ---------------------------------------------------------------------------

function main(): void {
  fs.mkdirSync(BUILD_DIR, { recursive: true });
  const exports = discoverExports();
  if (exports.length === 0) {
    throw new Error(`no Telegram exports found under: ${SCAN_ROOTS.join(", ")}`);
  }

  const allMessages: RawMessage[] = [];
  const sources: SourceInfo[] = [];

  for (const ex of exports) {
    const sourceId = sourceIdFor(ex.dir);
    const { messages, name, mtime } =
      ex.format === "json"
        ? parseJsonExport(ex.dir, sourceId)
        : parseHtmlExport(ex.dir, sourceId);

    messages.sort((a, b) => a.id - b.id);
    const posts = messages.filter((m) => m.text);
    const lastMessageAt =
      messages.length > 0 ? messages[messages.length - 1]!.date : "";

    sources.push({
      id: sourceId,
      name,
      path: ex.dir,
      format: ex.format,
      exportedAt: mtime.toISOString(),
      lastMessageAt,
      messageCount: messages.length,
      postCount: posts.length,
    });
    allMessages.push(...messages);

    console.log(
      `[${ex.format}] "${name}" (${path.basename(ex.dir)}): ${messages.length} messages, ${posts.length} posts, last ${lastMessageAt}`,
    );
  }

  // Known-source sanity gates (verified during exploration).
  const htmlSource = sources.find((s) => s.path.includes("Relocation_Erevan"));
  if (htmlSource && htmlSource.messageCount !== 13879) {
    throw new Error(
      `HTML export expected 13879 messages, got ${htmlSource.messageCount}`,
    );
  }
  if (htmlSource && htmlSource.postCount !== 1562) {
    throw new Error(
      `HTML export expected 1562 posts, got ${htmlSource.postCount}`,
    );
  }

  fs.writeFileSync(SOURCES_JSON, JSON.stringify(sources, null, 1));
  fs.writeFileSync(MESSAGES_JSON, JSON.stringify(allMessages));
  console.log(
    `\nwrote ${MESSAGES_JSON} (${allMessages.length} messages from ${sources.length} sources)`,
  );
  console.log(`wrote ${SOURCES_JSON}`);
}

main();
