import fs from "node:fs";
import type { RawListing, RawMessage, SourceInfo } from "../shared/types.js";
import { sha256 } from "./lib/cache.js";
import {
  LISTINGS_RAW_JSON,
  MESSAGES_JSON,
  SOURCES_JSON,
} from "./lib/paths.js";

interface Post {
  message: RawMessage;
  photos: { full: string; thumb: string }[];
}

/** Group consecutive messages sharing the same second-precision timestamp (albums). */
function clusterAlbums(messages: RawMessage[]): RawMessage[][] {
  const clusters: RawMessage[][] = [];
  let current: RawMessage[] = [];
  for (const m of messages) {
    if (current.length > 0 && current[current.length - 1]!.date === m.date) {
      current.push(m);
    } else {
      if (current.length) clusters.push(current);
      current = [m];
    }
  }
  if (current.length) clusters.push(current);
  return clusters;
}

function buildPosts(messages: RawMessage[]): {
  posts: Post[];
  orphanPhotoClusters: number;
} {
  const posts: Post[] = [];
  let orphanPhotoClusters = 0;

  for (const cluster of clusterAlbums(messages)) {
    const textMessages = cluster.filter((m) => m.text);
    if (textMessages.length === 0) {
      if (cluster.some((m) => m.photos.length > 0)) orphanPhotoClusters++;
      continue;
    }
    if (textMessages.length === 1) {
      posts.push({
        message: textMessages[0]!,
        photos: cluster.flatMap((m) => m.photos),
      });
      continue;
    }
    // Rare: several captioned posts in the same second — attach each photo-only
    // message to the nearest preceding text message in the cluster.
    let current: Post | null = null;
    for (const m of cluster) {
      if (m.text) {
        current = { message: m, photos: [...m.photos] };
        posts.push(current);
      } else if (current) {
        current.photos.push(...m.photos);
      }
    }
  }
  return { posts, orphanPhotoClusters };
}

/** Same-line only — a "Код:" header followed by the price on the next line must not match. */
const CODE_RE =
  /Код(?:[ \t]+объявления)?:[ \t]*#?[ \t]*([A-Za-zА-Яа-яЁё]{1,4}[ \t-]?\d{2,6}|\d{3,6})(?=\s|$)/u;

export function extractCode(text: string): string | null {
  const m = CODE_RE.exec(text);
  if (!m) return null;
  return m[1]!.toUpperCase().replace(/[ \t-]/g, "");
}

function fingerprint(text: string): string {
  const normalized = text
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[^a-zа-яё0-9]+/giu, "");
  return sha256(normalized);
}

const IGNORED_LINK_RE =
  /t\.me\/(Relocation_Erevan_Armenia|placehub_bot|\+)/i;

function extractContacts(post: Post): {
  telegram: string | null;
  phone: string | null;
} {
  let telegram: string | null = null;
  let phone: string | null = null;
  for (const link of post.message.links) {
    if (IGNORED_LINK_RE.test(link)) continue;
    const tg = /^https?:\/\/t\.me\/([A-Za-z0-9_]{4,})/.exec(link);
    if (tg && !telegram) telegram = tg[1]!;
    const tel = /^tel:(\+?[\d\s-]{8,})/.exec(link);
    if (tel && !phone) phone = tel[1]!.replace(/[\s-]/g, "");
  }
  if (!phone) {
    const m = /\+374\d{8}/.exec(post.message.text ?? "");
    if (m) phone = m[0];
  }
  if (!telegram) {
    const m = /@([A-Za-z0-9_]{4,})/.exec(post.message.text ?? "");
    if (m) telegram = m[1]!;
  }
  return { telegram, phone };
}

function main(): void {
  const messages = JSON.parse(
    fs.readFileSync(MESSAGES_JSON, "utf8"),
  ) as RawMessage[];
  const sources = JSON.parse(
    fs.readFileSync(SOURCES_JSON, "utf8"),
  ) as SourceInfo[];

  // Album clustering only makes sense within one export — build posts per source.
  const posts: Post[] = [];
  let orphanPhotoClusters = 0;
  for (const source of sources) {
    const own = messages
      .filter((m) => m.sourceId === source.id)
      .sort((a, b) => a.id - b.id);
    const r = buildPosts(own);
    posts.push(...r.posts);
    orphanPhotoClusters += r.orphanPhotoClusters;
  }

  // The same channel exported twice overlaps — the same message id may appear
  // in several sources. Keep the copy from the most recently exported source.
  const exportedAt = new Map(sources.map((s) => [s.id, s.exportedAt]));
  const byMessageId = new Map<number, Post>();
  let crossSourceDupes = 0;
  for (const post of posts) {
    const existing = byMessageId.get(post.message.id);
    if (!existing) {
      byMessageId.set(post.message.id, post);
      continue;
    }
    crossSourceDupes++;
    const a = exportedAt.get(existing.message.sourceId) ?? "";
    const b = exportedAt.get(post.message.sourceId) ?? "";
    if (b > a) byMessageId.set(post.message.id, post);
  }
  const dedupedPosts = [...byMessageId.values()];
  const postsWithoutPhotos = posts.filter((p) => p.photos.length === 0).length;

  // Group posts into listings.
  const groups = new Map<string, Post[]>();
  let codedPosts = 0;
  for (const post of dedupedPosts) {
    const code = extractCode(post.message.text!);
    if (code) codedPosts++;
    const key = code ?? `fp-${fingerprint(post.message.text!).slice(0, 12)}`;
    const arr = groups.get(key);
    if (arr) arr.push(post);
    else groups.set(key, [post]);
  }

  const listings: RawListing[] = [];
  for (const [key, group] of groups) {
    group.sort((a, b) => a.message.date.localeCompare(b.message.date));
    const newest = group[group.length - 1]!;
    const photoMap = new Map<string, { full: string; thumb: string }>();
    for (const p of group) {
      for (const photo of p.photos) {
        if (!photoMap.has(photo.full)) photoMap.set(photo.full, photo);
      }
    }
    listings.push({
      id: key,
      code: key.startsWith("fp-") ? null : key,
      text: newest.message.text!,
      hashtags: newest.message.hashtags,
      photos: [...photoMap.values()].slice(0, 16),
      contact: extractContacts(newest),
      firstSeen: group[0]!.message.date,
      lastSeen: newest.message.date,
      repostCount: group.length,
      messageIds: group.map((p) => p.message.id),
    });
  }

  listings.sort((a, b) => b.lastSeen.localeCompare(a.lastSeen));

  const coded = listings.filter((l) => l.code);
  const repostHistogram = new Map<number, number>();
  for (const l of listings) {
    repostHistogram.set(
      l.repostCount,
      (repostHistogram.get(l.repostCount) ?? 0) + 1,
    );
  }

  console.log(
    `posts: ${posts.length}, cross-source duplicates dropped: ${crossSourceDupes}, unique: ${dedupedPosts.length} (coded: ${codedPosts})`,
  );
  console.log(`orphan photo-only clusters: ${orphanPhotoClusters}`);
  console.log(`posts without photos: ${postsWithoutPhotos}`);
  console.log(`listings: ${listings.length}`);
  console.log(`  with code: ${coded.length}`);
  console.log(`  fingerprint-only: ${listings.length - coded.length}`);
  console.log(
    `  with >=1 photo: ${listings.filter((l) => l.photos.length > 0).length}`,
  );
  console.log(
    `  with contact: ${listings.filter((l) => l.contact.telegram || l.contact.phone).length}`,
  );
  console.log(
    `repost histogram: ${[...repostHistogram.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([k, v]) => `${k}x:${v}`)
      .join(" ")}`,
  );

  if (dedupedPosts.length < 1562) {
    throw new Error(
      `expected at least the 1562 HTML-export posts, got ${dedupedPosts.length}`,
    );
  }
  if (coded.length < 250 || coded.length > 600) {
    throw new Error(`coded listings out of expected range: ${coded.length}`);
  }

  fs.writeFileSync(LISTINGS_RAW_JSON, JSON.stringify(listings, null, 1));
  console.log(`\nwrote ${LISTINGS_RAW_JSON}`);
}

main();
