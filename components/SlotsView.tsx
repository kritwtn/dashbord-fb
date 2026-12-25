import { Search, X } from "lucide-react";
import { useMemo, useState } from "react";
import { postNumbers } from "@/lib/analytics";
import type { PageBundle } from "@/lib/data";
import { compact, thDate } from "@/lib/format";
import Link from "@/lib/nav";
import type { PostInfo } from "@/lib/types";
import { Thumb, useSecret } from "./Secret";

/** The four posting slots the user works with (Bangkok time, inclusive); other times are ignored. */
const SLOTS = [
  { key: "morning", label: "เช้า", range: "05:00–09:00", from: 5 * 60, to: 9 * 60 },
  { key: "noon", label: "เที่ยง", range: "11:45–12:30", from: 11 * 60 + 45, to: 12 * 60 + 30 },
  { key: "evening", label: "เย็น", range: "17:00–18:00", from: 17 * 60, to: 18 * 60 },
  { key: "night", label: "ดึก", range: "19:30–22:00", from: 19 * 60 + 30, to: 22 * 60 },
] as const;
type SlotKey = (typeof SLOTS)[number]["key"];

/** Rough topic type from the caption (keyword based, so some clips land in the catch-all). */
function topicOf(m: string) {
  if (/มหาวิทยาลัย/.test(m)) return "มหาลัย";
  if (/ตำนาน|น้ำบ่อผี|โลงผี|มีจริงไหม|พระธาตุประจำปีเกิด/.test(m)) return "ตำนาน/ความเชื่อ";
  if (/พอไหม|งบ|ได้ไหม\?/.test(m)) return "งบเที่ยว";
  if (/^\s*\d+\s|\d+\s*อันดับ|\d+\s*(แยก|ถนน|สะพาน|น้ำตก|ดอย|สถานที่|งาน|โค้ง|จุด|ที่)/.test(m)) return "ลิสต์ N อันดับ";
  if (/เสื้อกันหนาว|รางวัลที่ 1|กลับบ้าน|ค่าแรง|เรือสำราญ|PM2\.5|ฝุ่น|ปีใหม่|สงคราม|ด่วน/.test(m)) return "ใกล้ตัว/ข่าว/กระแส";
  return "แนะนำจังหวัด/สถานที่";
}

const bkk = (iso: string) => new Date(new Date(iso).getTime() + 7 * 3600e3);
const slotOf = (iso: string): SlotKey | undefined => {
  const d = bkk(iso);
  const m = d.getUTCHours() * 60 + d.getUTCMinutes();
  return SLOTS.find((s) => m >= s.from && m <= s.to)?.key;
};
const median = (a: number[]) => {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  const i = Math.floor(s.length / 2);
  return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2;
};
const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const clean = (m: string) => m.replace(/#\S+/g, "").replace(/\s+/g, " ").trim();
const secs = (n: number) => (n ? `${Math.round(n)} วิ` : "–");
const TH_MONTH = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const monthLabel = (ym: string) => `${TH_MONTH[Number(ym.slice(5, 7)) - 1]} ${Number(ym.slice(0, 4)) + 543 - 2500}`;

type Row = { key: string; p: PostInfo; slot?: SlotKey; month: string; topic: string; views: number; len: number; watch: number; title: string };

export function SlotsView({ b }: { b: PageBundle }) {
  const { on: secret } = useSecret();
  const nos = useMemo(() => postNumbers(b), [b]);
  const rows = useMemo<Row[]>(() => Object.entries(b.posts).flatMap(([key, p]) => {
    const L = b.latest[key];
    const views = L?.views ?? 0;
    if (!views || !p.message?.trim()) return [];
    return [{ key, p, slot: slotOf(p.createdTime), month: bkk(p.createdTime).toISOString().slice(0, 7), topic: topicOf(p.message), views, len: p.length ?? 0, watch: (L?.avgWatchMs ?? 0) / 1000, title: clean(p.message) }];
  }), [b]);
  const months = useMemo(() => [...new Set(rows.map((r) => r.month))].sort().reverse(), [rows]);
  const [month, setMonth] = useState(months[0] ?? "all");
  const [open, setOpen] = useState<SlotKey>("noon");
  const [q, setQ] = useState("");

  const inMonth = rows.filter((r) => r.slot && (month === "all" || r.month === month));
  const stats = SLOTS.map((s) => {
    const a = inMonth.filter((r) => r.slot === s.key);
    const byTopic = Object.entries(a.reduce<Record<string, Row[]>>((g, r) => ((g[r.topic] ??= []).push(r), g), {}))
      .map(([t, x]) => ({ t, n: x.length, med: median(x.map((r) => r.views)) }))
      .sort((x, y) => y.med - x.med);
    return {
      ...s, a, byTopic,
      med: median(a.map((r) => r.views)),
      hits: a.filter((r) => r.views >= 1e5).length,
      big: a.filter((r) => r.views >= 1e6).length,
      len: mean(a.filter((r) => r.len).map((r) => r.len)),
      watch: mean(a.filter((r) => r.watch).map((r) => r.watch)),
    };
  });
  const best = Math.max(...stats.map((s) => s.med));
  const cur = stats.find((s) => s.key === open)!;
  const name = (r: Row) => (secret ? `โพสต์ #${nos[r.key]}` : r.title || "(ไม่มีข้อความ)");

  // "เคยลงแล้วหรือยัง" — searches every captioned clip, any month, any time of day
  const ql = secret ? "" : q.trim().toLowerCase();
  const found = ql ? rows.filter((r) => r.p.message.toLowerCase().includes(ql)).sort((x, y) => y.p.createdTime.localeCompare(x.p.createdTime)) : [];

  const ClipRow = ({ r }: { r: Row }) => (
    <li>
      <Link href={`/p/${b.page.id}/post/${r.key}`} className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-hover">
        <Thumb src={r.p.picture} type={r.p.type} size={40} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium">{name(r)}</div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted">
            <span>{thDate(r.p.createdTime)}</span>
            <span className="badge bg-subtle text-muted">{r.topic}</span>
            {!r.slot && <span>นอกช่วงที่นับ</span>}
            <span>ยาว {secs(r.len)}</span>
            <span>ดูเฉลี่ย {secs(r.watch)}</span>
          </div>
        </div>
        <div className={`shrink-0 text-right text-sm font-semibold tabular-nums ${r.views >= 1e6 ? "text-primary-text" : r.views < 1e4 ? "text-muted" : ""}`}>{compact(r.views)}</div>
      </Link>
    </li>
  );

  return (
    <div className="mx-auto max-w-[1280px] space-y-5 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center gap-2">
        {[...months, "all"].map((m) => (
          <button key={m} className={`btn h-8 ${month === m ? "btn-primary" : "btn-ghost"}`} onClick={() => setMonth(m)}>
            {m === "all" ? "ทั้งหมด" : monthLabel(m)}
          </button>
        ))}
        <span className="text-xs text-muted">นับเฉพาะคลิปที่มีแคปชันและยอดวิว · ยอดสะสมถึงวันนี้ (คลิปใหม่ยังเก็บยอดไม่ครบ)</span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s) => (
          <button key={s.key} onClick={() => setOpen(s.key)}
            className={`card p-4 text-left transition-colors hover:bg-hover ${open === s.key ? "ring-2 ring-primary" : ""}`}>
            <div className="flex items-baseline justify-between">
              <div className="font-semibold">{s.label}</div>
              <div className="text-xs text-muted">{s.range}</div>
            </div>
            <div className={`mt-2 text-2xl font-bold tabular-nums ${s.med === best && s.a.length ? "text-primary-text" : ""}`}>{compact(s.med)}</div>
            <div className="text-xs text-muted">ค่ากลางยอดวิว · {s.a.length} คลิป</div>
            <div className="mt-3 grid grid-cols-2 gap-y-1 text-xs">
              <span className="text-muted">≥1M / ≥100k</span><span className="text-right tabular-nums">{s.big} / {s.hits}</span>
              <span className="text-muted">ยาวเฉลี่ย</span><span className="text-right tabular-nums">{secs(s.len)}</span>
              <span className="text-muted">คนดูเฉลี่ย</span><span className="text-right tabular-nums">{secs(s.watch)}</span>
            </div>
            {s.byTopic[0] && <div className="mt-3 truncate text-xs">ปังสุด: <span className="text-primary-text">{s.byTopic[0].t}</span> ({compact(s.byTopic[0].med)})</div>}
          </button>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <div className="card overflow-hidden">
          <div className="border-b border-line px-4 py-3">
            <div className="font-semibold">ช่วง{cur.label} {cur.range} · {cur.a.length} คลิป</div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {cur.byTopic.map((t) => (
                <span key={t.t} className="badge bg-subtle text-muted">{t.t} · {t.n} คลิป · ค่ากลาง {compact(t.med)}</span>
              ))}
            </div>
          </div>
          {cur.a.length ? (
            <ul className="divide-y divide-line">{[...cur.a].sort((x, y) => y.views - x.views).map((r) => <ClipRow key={r.key} r={r} />)}</ul>
          ) : <div className="px-4 py-10 text-center text-sm text-muted">ไม่มีคลิปในช่วงนี้</div>}
        </div>

        <div className="card h-fit overflow-hidden">
          <div className="border-b border-line px-4 py-3">
            <div className="font-semibold">เคยลงเรื่องนี้แล้วหรือยัง?</div>
            <div className="mt-0.5 text-xs text-muted">ค้นแคปชันทุกคลิป ทุกเดือน ทุกเวลา</div>
            <div className="relative mt-2">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input className="input w-full pl-9 pr-8" placeholder={secret ? "ปิดใน Secret mode" : "เช่น คำชะโนด, หนองหาน"} disabled={secret}
                value={q} onChange={(e) => setQ(e.target.value)} />
              {q && !secret && <button className="absolute right-2 top-1/2 -translate-y-1/2 text-muted" onClick={() => setQ("")} aria-label="ล้าง"><X size={15} /></button>}
            </div>
          </div>
          {ql && (found.length
            ? <ul className="max-h-[520px] divide-y divide-line overflow-auto">{found.map((r) => <ClipRow key={r.key} r={r} />)}</ul>
            : <div className="px-4 py-6 text-center text-sm text-muted">ยังไม่เคยลง “{q.trim()}”</div>)}
        </div>
      </div>
    </div>
  );
}
