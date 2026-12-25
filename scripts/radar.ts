/**
 * Content radar CLI.
 *   npx tsx --env-file=.env scripts/radar.ts list            → saved topics (id | date | cat | title)
 *   npx tsx --env-file=.env scripts/radar.ts add <file.json> → add topics from a JSON array, skipping duplicates
 *
 * A topic counts as a duplicate (and is NOT saved) when an existing one has the same id, the same
 * normalised title, or the same category with a start date within 3 days and mostly the same title words.
 * Existing topics are never overwritten, so manual edits in the web app are kept.
 */
import { readFileSync } from "fs";
import { useAdminDb } from "../lib/firebase";

useAdminDb();
import { daysUntil, loadRadar, type RadarItem } from "../lib/radar";
import { db } from "../lib/store";

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
// generic words shared by many titles say nothing about whether two topics are the same event
const STOP = new Set(["แผนที่", "ปีใหม่", "ช่วง", "และ", "the", "map"]);
const words = (s: string) => new Set(norm(s).split(" ").filter((w) => w.length > 2 && !/^\d+$/.test(w) && !STOP.has(w)));
const overlap = (a: string, b: string) => {
  const A = words(a), B = words(b);
  if (!A.size || !B.size) return 0;
  let n = 0;
  for (const w of A) if (B.has(w)) n++;
  return n / Math.min(A.size, B.size);
};

function dupOf(it: Partial<RadarItem>, list: RadarItem[]) {
  return list.find((x) =>
    x.id === it.id ||
    norm(x.title) === norm(it.title ?? "") ||
    (x.cat === it.cat && it.date && Math.abs(daysUntil(it.date, x.date)) <= 3 && overlap(x.title, it.title ?? "") >= 0.6));
}

async function main() {
  const [cmd, file] = process.argv.slice(2);
  const list = await loadRadar();
  if (cmd === "list") {
    for (const x of list.sort((a, b) => a.date.localeCompare(b.date))) console.log(`${x.id} | ${x.date}${x.dateEnd ? `..${x.dateEnd}` : ""} | ${x.engine ?? "trending"}${x.evergreen ? "/evergreen" : ""} | ${x.cat} | ${x.title}${x.relatedTo ? ` ↳ ${x.relatedTo}` : ""}${x.inspiredBy ? ` [จากเพจ ${x.inspiredBy.name}]` : ""} | ${x.stage}`);
    console.log(`total ${list.length}`);
    return;
  }
  if (cmd !== "add" || !file) throw new Error("usage: radar.ts list | add <file.json>");
  const incoming: Partial<RadarItem>[] = JSON.parse(readFileSync(file, "utf8"));
  const up: Record<string, unknown> = {};
  const now = Date.now();
  const seen = [...list];
  for (const raw of incoming) {
    if (!raw.title || !raw.date || !raw.cat || !raw.scores) { console.log(`SKIP invalid: ${raw.title ?? "?"}`); continue; }
    const id = raw.id || `r${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const it = { ...raw, id } as RadarItem;
    const d = dupOf(it, seen);
    if (d) { console.log(`DUP  ${it.title}  ≈ ${d.title}`); continue; }
    const { id: _, ...rest } = it;
    up[`radar/${id}`] = JSON.parse(JSON.stringify({ ...rest, stage: "idea", createdAt: now, updatedAt: now }));
    seen.push(it);
    console.log(`ADD  ${it.date} ${it.title}`);
  }
  if (Object.keys(up).length) await db().ref().update(up);
  console.log(`added ${Object.keys(up).length}, total ${seen.length}`);
}

main().then(() => process.exit(0), (e) => { console.error(e.message); process.exit(1); });
