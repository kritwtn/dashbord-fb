import { db } from "./store";

/**
 * Content radar: upcoming natural phenomena / events saved as clip ideas. Shared by every page
 * (one list at `radar/`), edited by hand in the web app.
 */
export const RADAR_CATS = [
  ["astro", "ดาราศาสตร์"],
  ["sky", "บรรยากาศ/ท้องฟ้า"],
  ["geo", "ภูเขาไฟ/ธรณี"],
  ["water", "ทะเล/น้ำ"],
  ["life", "สัตว์/พืช"],
  ["rare", "แปลก/หายาก"],
  ["weather", "พยากรณ์อากาศ"],
  ["news", "ข่าวด่วนไทย"],
  ["world", "ข่าวโลก/ภูมิรัฐศาสตร์"],
  ["science", "วิทยาศาสตร์/อวกาศ"],
  ["history", "วันครบรอบ/ประวัติศาสตร์"],
  ["trend", "กระแส/อีเวนต์"],
  ["guide", "เรื่องเกี่ยวเนื่อง/ไกด์"],
  ["border", "พรมแดน/ดินแดนแปลก"],
  ["project", "โครงการ/สิ่งก่อสร้าง"],
  ["thailand", "ไทยที่ไม่ค่อยมีคนรู้"],
] as const;
export type RadarCat = (typeof RADAR_CATS)[number][0];

export const RADAR_STAGES = [
  ["idea", "ไอเดีย"],
  ["making", "กำลังทำ"],
  ["posted", "ทำแล้ว"],
  ["skip", "ข้าม"],
] as const;
export type RadarStage = (typeof RADAR_STAGES)[number][0];

/**
 * Three engines (target share of new topics, a starting point to tune):
 * trending = ride upcoming events · untold = stories people don't know yet · debate = conflicting data / comparisons.
 */
export const RADAR_ENGINES = [
  ["trending", "เกาะกระแส", 30],
  ["untold", "เรื่องไม่เคยรู้", 50],
  ["debate", "ชวนถกเถียง", 20],
] as const;
export type RadarEngine = (typeof RADAR_ENGINES)[number][0];
export const engineOf = (it: Pick<RadarItem, "engine">): RadarEngine => it.engine ?? "trending";

export const FIRST_MOVER = [["high", "สูง"], ["medium", "กลาง"], ["low", "ต่ำ"]] as const;

export const SCORE_KEYS = [
  ["visual", "ภาพ"],
  ["rarity", "ความหายาก"],
  ["curiosity", "ความอยากรู้"],
  ["viral", "โอกาสไวรัล"],
  ["map", "เล่าด้วยแผนที่"],
  ["timely", "จังหวะเวลา"],
] as const;
export type ScoreKey = (typeof SCORE_KEYS)[number][0];

export type RadarItem = {
  id: string;
  title: string;
  cat: RadarCat;
  /** first day of the event, YYYY-MM-DD (Thai date) */
  date: string;
  /** last day for events that span a window */
  dateEnd?: string;
  /** free text, Thai time (UTC+7) */
  time?: string;
  place: string;
  /** visible from Thailand */
  thai: "yes" | "partial" | "no";
  thaiNote?: string;
  freq?: string;
  why?: string;
  media?: string;
  /** confirmed date vs forecast / estimate */
  confirmed: boolean;
  confirmNote?: string;
  sources?: { name: string; url: string }[];
  /** publish the clip this many days before the event */
  leadDays?: number;
  hook?: string;
  note?: string;
  /** spin-off topic: the main event it hangs off (free text, e.g. "สงกรานต์ 2027") */
  relatedTo?: string;
  scores: Record<ScoreKey, number>;
  /** which radar engine found it (missing = trending, the original kind) */
  engine?: RadarEngine;
  /** not tied to a date: can be made any time (untold / debate topics) */
  evergreen?: boolean;
  /** the question the clip answers, one people never thought to ask */
  question?: string;
  /** how much Thai pages already covered it: 0 none found … 5 every page did it */
  saturation?: number;
  /** 1–10 how new our angle is */
  originality?: number;
  /** what our angle does that existing content doesn't */
  differentiation?: string;
  /** existing clips/posts on the topic we found */
  competitorEvidence?: { name: string; url: string }[];
  firstMover?: "high" | "medium" | "low";
  /** the page/channel that gave us the idea (tag shown on the topic) */
  inspiredBy?: { name: string; url?: string };
  stage: RadarStage;
  /** when it was ticked as done */
  doneAt?: number;
  createdAt: number;
  updatedAt: number;
};

export const scoreOf = (it: Pick<RadarItem, "scores">) => {
  const v = SCORE_KEYS.map(([k]) => Number(it.scores?.[k]) || 0);
  return Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10;
};

/** today in Thailand, YYYY-MM-DD */
export const thaiToday = (now = Date.now()) => new Date(now).toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });

export const daysUntil = (day: string, today = thaiToday()) =>
  Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);

export const BUCKETS = [
  ["now", "1–7 วัน", "รีบทำ"],
  ["soon", "8–30 วัน", "เริ่มเตรียม"],
  ["plan", "31–90 วัน", "วางแผน"],
  ["watch", "91–180 วัน", "จับตา"],
  ["later", "เกิน 180 วัน", "ไกลออกไป"],
  ["anytime", "ไม่จำกัดเวลา", "ทำได้ตลอด"],
  ["past", "ผ่านไปแล้ว", ""],
] as const;
export type Bucket = (typeof BUCKETS)[number][0];

/** urgency bucket; an event still running (inside its window) counts as "now" */
export function bucketOf(it: Pick<RadarItem, "date" | "dateEnd" | "evergreen">, today = thaiToday()): Bucket {
  if (it.evergreen) return "anytime";
  const end = daysUntil(it.dateEnd || it.date, today);
  if (end < 0) return "past";
  const d = daysUntil(it.date, today);
  if (d <= 7) return "now";
  if (d <= 30) return "soon";
  if (d <= 90) return "plan";
  if (d <= 180) return "watch";
  return "later";
}

export async function loadRadar(): Promise<RadarItem[]> {
  const v = (await db().ref("radar").get()).val() ?? {};
  return Object.entries<RadarItem>(v).map(([id, it]) => ({ ...it, id }));
}

export async function saveRadar(it: RadarItem) {
  const { id, ...rest } = it;
  await db().ref().update({ [`radar/${id}`]: JSON.parse(JSON.stringify({ ...rest, updatedAt: Date.now() })) });
}

export async function deleteRadar(id: string) {
  await db().ref().update({ [`radar/${id}`]: null });
}

export const newRadarId = () => `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const addDay = (day: string, n: number) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
/** day the clip should be out by */
export const postByOf = (it: Pick<RadarItem, "date" | "leadDays">) => addDay(it.date, -(it.leadDays ?? 0));

export type PlanPick = { it: RadarItem; reason: string; late: boolean };
export type PlanDay = { day: string; picks: PlanPick[] };

/**
 * Suggested posting plan for the next `days` days: every open topic goes on the first day it should be
 * out (event date minus lead days, never before today), spilling to a later day when that day is full —
 * but only while the event hasn't started yet (or is still running), so nothing is scheduled too late.
 */
export function planPosts(items: RadarItem[], today = thaiToday(), days = 7, perDay = 2): PlanDay[] {
  const last = addDay(today, days - 1);
  const open = items
    .filter((it) => (it.stage === "idea" || it.stage === "making") && (it.dateEnd || it.date) >= today)
    .map((it) => {
      const earliest = postByOf(it) < today ? today : postByOf(it);
      // latest useful day: before a one-off event starts, or any day while a long window is still running
      const latest = it.dateEnd && it.dateEnd !== it.date ? it.dateEnd : it.date;
      return { it, s: scoreOf(it), earliest, latest };
    })
    .filter((x) => x.earliest <= last)
    // most time-critical first (closing window soonest), then the better topic; long-running topics fill gaps
    .sort((a, b) => a.latest.localeCompare(b.latest) || b.s - a.s);
  const plan: PlanDay[] = Array.from({ length: days }, (_, i) => ({ day: addDay(today, i), picks: [] }));
  for (const x of open) {
    const { latest } = x;
    const slot = plan.find((d) => d.day >= x.earliest && d.day <= latest && d.picks.length < perDay)
      ?? plan.find((d) => d.day >= x.earliest && d.day <= latest)
      ?? null;
    if (!slot) continue;
    slot.picks.push({ it: x.it, reason: reasonFor(x.it, slot.day, today), late: postByOf(x.it) < today && x.it.date > today });
  }
  for (const d of plan) d.picks.sort((a, b) => scoreOf(b.it) - scoreOf(a.it));
  return plan;
}

function reasonFor(it: RadarItem, day: string, today: string) {
  const start = daysUntil(it.date, day);
  const end = daysUntil(it.dateEnd || it.date, day);
  if (it.cat === "news") return "ข่าวกำลังเป็นกระแส โพสต์เร็วได้เปรียบ";
  if (postByOf(it) < today && it.date > today) return `เลยกำหนดโพสต์ล่วงหน้าแล้ว (ควรโพสต์ก่อน ${it.leadDays} วัน) — รีบโพสต์`;
  if (start < 0 && end >= 0) return end === 0 ? "กำลังเกิด วันสุดท้าย" : end > 14 ? "กำลังเกิดอยู่ช่วงนี้ — โพสต์วันไหนก็ได้ ใช้เติมวันว่าง" : `กำลังเกิดอยู่ อีก ${end} วันจบ`;
  if (start === 0 && end > 14) return "เริ่มวันนี้ และยาวต่อเนื่อง";
  if (start === 0) return "เกิดวันนี้";
  if (start === 1) return "เกิดพรุ่งนี้ — โพสต์ก่อนคนจะค้นหา";
  return `อีก ${start} วันจะเกิด — โพสต์ล่วงหน้า${it.leadDays ? ` ${it.leadDays} วัน` : ""}`;
}
