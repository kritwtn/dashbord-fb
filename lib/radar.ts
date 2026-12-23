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
] as const;
export type RadarCat = (typeof RADAR_CATS)[number][0];

export const RADAR_STAGES = [
  ["idea", "ไอเดีย"],
  ["making", "กำลังทำ"],
  ["posted", "ทำแล้ว"],
  ["skip", "ข้าม"],
] as const;
export type RadarStage = (typeof RADAR_STAGES)[number][0];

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
  scores: Record<ScoreKey, number>;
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
  ["past", "ผ่านไปแล้ว", ""],
] as const;
export type Bucket = (typeof BUCKETS)[number][0];

/** urgency bucket; an event still running (inside its window) counts as "now" */
export function bucketOf(it: Pick<RadarItem, "date" | "dateEnd">, today = thaiToday()): Bucket {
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
