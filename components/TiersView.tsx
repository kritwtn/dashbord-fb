import { ChevronDown, Copy } from "lucide-react";
import { useMemo, useState } from "react";
import { dayBounds, postNumbers } from "@/lib/analytics";
import type { PageBundle } from "@/lib/data";
import { compact, metaDay, num, thDate, thDay, TYPE_LABEL, usd } from "@/lib/format";
import Link from "@/lib/nav";
import { computeWindow, useRangeParam } from "@/lib/range";
import type { PostInfo } from "@/lib/types";
import { Thumb, useSecret } from "./Secret";
import { useToast } from "./Toast";
import { EmptyState, InfoTip, RangePicker, TypeBadge, WeekdayFilter } from "./ui";

type Metric = "views" | "videoViews";
const TIERS = [
  { min: 1_000_000, label: "1M ขึ้นไป", tone: 100 },
  { min: 500_000, label: "500K – 1M", tone: 78 },
  { min: 100_000, label: "100K – 500K", tone: 56 },
  { min: 10_000, label: "10K – 100K", tone: 36 },
  { min: 0, label: "ต่ำกว่า 10K", tone: 18 },
];
const STEP = 20;
const swatch = (tone: number) => `color-mix(in srgb, var(--color-primary) ${tone}%, var(--color-subtle))`;

type Clip = { key: string; p: PostInfo; value: number; revenue: number; followers: number };

export function TiersView({ b }: { b: PageBundle }) {
  const { on: secret } = useSecret();
  const toast = useToast();
  const [firstDay, lastDay] = useMemo(() => dayBounds(b), [b]);
  const range = useRangeParam(lastDay);
  const win = computeWindow(range.key, firstDay, lastDay, range.pickDay);
  const all = range.key === "all"; // every clip, including ones older than the daily data
  const [metric, setMetric] = useState<Metric>("views");
  const [type, setType] = useState("all");
  const [open, setOpen] = useState<Record<number, boolean>>({ 0: true, 1: true });
  const [shown, setShown] = useState<Record<number, number>>({});
  const nos = useMemo(() => postNumbers(b), [b]);
  const title = (c: Clip) => (secret ? `โพสต์ #${nos[c.key]}` : c.p.message || "(ไม่มีข้อความ)");

  // clips posted inside the range, valued by their lifetime total
  const clips: Clip[] = useMemo(() => {
    const out: Clip[] = [];
    for (const [key, p] of Object.entries(b.posts)) {
      if (type !== "all" && p.type !== type) continue;
      const d = metaDay(p.createdTime);
      if (!all && (d < win.from || d > win.to)) continue;
      if (range.allow && !range.allow(d)) continue;
      const L = b.latest[key];
      out.push({ key, p, value: L?.[metric] ?? 0, revenue: L?.revenue ?? 0, followers: L?.followersGained ?? 0 });
    }
    return out.sort((x, y) => y.value - x.value);
  }, [b, type, all, win.from, win.to, range.allow, metric]);

  const groups = TIERS.map((t, i) => {
    const hi = i ? TIERS[i - 1].min : Infinity;
    const list = clips.filter((c) => c.value >= t.min && c.value < hi);
    const sum = (f: (c: Clip) => number) => list.reduce((s, c) => s + f(c), 0);
    const lens = list.map((c) => c.p.length ?? 0).filter(Boolean);
    return {
      ...t, i, list,
      views: sum((c) => c.value),
      revenue: sum((c) => c.revenue),
      followers: sum((c) => c.followers),
      avgLen: lens.length ? lens.reduce((a, c) => a + c, 0) / lens.length : 0,
    };
  });
  const total = clips.length;
  const totalViews = groups.reduce((s, g) => s + g.views, 0);
  const metricLabel = metric === "views" ? "ยอดดู" : "วิดีโอวิว";
  const types = useMemo(() => [...new Set(Object.values(b.posts).map((p) => p.type))], [b]);

  const copy = async (list: Clip[], label: string) => {
    const text = list.map((c) => `${num(c.value)}\t${(c.p.message || "").replace(/\s+/g, " ").trim()}\t${c.p.permalink}`).join("\n");
    try {
      await navigator.clipboard.writeText(`${metricLabel}\tแคปชั่น\tลิงก์\n${text}`);
      toast({ kind: "success", title: `คัดลอก ${list.length} คลิปแล้ว`, detail: `${label} · วางใน Excel, Sheets หรือ ChatGPT ได้เลย` });
    } catch {
      toast({ kind: "error", title: "คัดลอกไม่สำเร็จ", detail: "เบราว์เซอร์ไม่อนุญาตให้เข้าถึงคลิปบอร์ด" });
    }
  };

  return (
    <div className="fade-in mx-auto max-w-[1280px] space-y-5 px-4 pb-12 pt-6 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">แยกตามยอดวิว</h1>
          <p className="mt-1 text-sm text-muted">
            {all ? "คลิปทั้งหมด" : `คลิปที่โพสต์ระหว่าง ${thDay(win.from)} – ${thDay(win.to)}`} · <b className="num font-semibold text-text">{num(total)}</b> คลิป · นับ{metricLabel}รวมตั้งแต่โพสต์
          </p>
        </div>
        <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
          <RangePicker value={range.key} onChange={(r) => range.set({ r })} pickDay={range.pickDay} onPickDay={(d) => range.set({ d })} min={firstDay} max={lastDay} />
          <WeekdayFilter mask={range.mask} onChange={(w) => range.set({ w })} />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="seg" aria-label="นับจาก">
          <button data-active={metric === "views"} onClick={() => setMetric("views")}>ยอดดู</button>
          <button data-active={metric === "videoViews"} onClick={() => setMetric("videoViews")}>วิดีโอวิว 3 วิ</button>
        </div>
        <InfoTip side="bottom" align="center"
          text="ยอดดู = นับทุกครั้งที่เริ่มเล่น (ตัวเลขเดียวกับหน้าแรก) · วิดีโอวิว = ดูนาน 3 วินาทีขึ้นไป" />
        <select className="input ml-auto" value={type} onChange={(e) => setType(e.target.value)} aria-label="ประเภทโพสต์">
          <option value="all">ทุกประเภท</option>
          {types.map((t) => <option key={t} value={t}>{TYPE_LABEL[t] ?? t}</option>)}
        </select>
      </div>

      {!total ? (
        <div className="card"><EmptyState title="ไม่มีคลิปในช่วงนี้" hint={'ลองเลือกช่วง "ทั้งหมด" หรือเปลี่ยนประเภท'} /></div>
      ) : (
        <>
          {/* overview */}
          <section className="card p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold">สัดส่วนคลิปแต่ละกลุ่ม</h2>
              {!secret && (
                <button className="btn h-8 text-[13px]" onClick={() => copy(clips, "ทุกกลุ่ม")}><Copy size={14} />คัดลอกทั้งหมด</button>
              )}
            </div>
            <div className="mt-4 flex h-3 overflow-hidden rounded-full bg-subtle">
              {groups.filter((g) => g.list.length).map((g) => (
                <div key={g.i} title={`${g.label}: ${g.list.length} คลิป`} style={{ width: `${(g.list.length / total) * 100}%`, background: swatch(g.tone) }} />
              ))}
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {groups.map((g) => (
                <button key={g.i} type="button" disabled={!g.list.length}
                  onClick={() => { setOpen((o) => ({ ...o, [g.i]: true })); document.getElementById(`tier-${g.i}`)?.scrollIntoView({ behavior: "smooth", block: "start" }); }}
                  className="rounded-xl border border-line p-3 text-left last:col-span-2 sm:last:col-span-1 transition-colors hover:bg-hover disabled:opacity-50 disabled:hover:bg-transparent">
                  <div className="flex items-center gap-2 text-xs text-muted">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: swatch(g.tone) }} />{g.label}
                  </div>
                  <div className="mt-1.5 flex items-baseline gap-1.5">
                    <span className="num text-2xl font-semibold">{num(g.list.length)}</span>
                    <span className="text-xs text-muted">คลิป</span>
                  </div>
                  <div className="num mt-0.5 text-xs text-faint">{((g.list.length / total) * 100).toFixed(1)}% ของคลิป</div>
                </button>
              ))}
            </div>
          </section>

          {/* tiers */}
          {groups.filter((g) => g.list.length).map((g) => {
            const isOpen = !!open[g.i];
            const n = shown[g.i] ?? STEP;
            return (
              <section key={g.i} id={`tier-${g.i}`} className="card scroll-mt-20 overflow-hidden">
                <button type="button" onClick={() => setOpen((o) => ({ ...o, [g.i]: !isOpen }))} aria-expanded={isOpen}
                  className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-hover sm:px-5">
                  <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: swatch(g.tone) }} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <span className="font-semibold">{g.label}</span>
                      <span className="num text-sm text-muted">{num(g.list.length)} คลิป</span>
                    </div>
                    <div className="num mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted">
                      <span>{metricLabel}รวม {compact(g.views)} ({totalViews ? ((g.views / totalViews) * 100).toFixed(0) : 0}%)</span>
                      <span className="text-up">รายได้ {usd(g.revenue)}</span>
                      <span>+{num(g.followers)} ผู้ติดตาม</span>
                      {g.avgLen > 0 && <span>ยาวเฉลี่ย {Math.round(g.avgLen)} วิ</span>}
                    </div>
                  </div>
                  <ChevronDown size={18} className={`shrink-0 text-faint transition-transform ${isOpen ? "rotate-180" : ""}`} />
                </button>

                {isOpen && (
                  <div className="border-t border-line">
                    {!secret && (
                      <div className="flex justify-end px-4 pt-3 sm:px-5">
                        <button className="btn h-8 text-[13px]" onClick={() => copy(g.list, g.label)}><Copy size={14} />คัดลอกรายชื่อคลิป</button>
                      </div>
                    )}
                    <ul className="divide-y divide-line">
                      {g.list.slice(0, n).map((c, idx) => (
                        <li key={c.key}>
                          <Link href={`/p/${b.page.id}/post/${c.key}`} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-hover active:bg-hover sm:px-5">
                            <span className="num hidden w-6 shrink-0 text-right text-xs text-faint sm:block">{idx + 1}</span>
                            <Thumb src={c.p.picture} type={c.p.type} size={48} />
                            <div className="min-w-0 flex-1">
                              <div className="line-clamp-2 text-sm font-medium leading-snug">{title(c)}</div>
                              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                                <TypeBadge type={c.p.type} />{thDate(c.p.createdTime)}
                                {c.p.length ? <span className="num">· {c.p.length} วิ</span> : null}
                              </div>
                            </div>
                            <div className="shrink-0 text-right">
                              <div className="num text-sm font-semibold">{compact(c.value)}</div>
                              <div className="num text-xs text-up">{c.revenue ? usd(c.revenue) : "–"}</div>
                              <div className="num hidden text-xs text-muted sm:block">{c.followers ? `+${num(c.followers)} ผู้ติดตาม` : ""}</div>
                            </div>
                          </Link>
                        </li>
                      ))}
                    </ul>
                    {g.list.length > n && (
                      <button className="w-full border-t border-line py-3 text-sm font-medium text-primary-text transition-colors hover:bg-hover"
                        onClick={() => setShown((s) => ({ ...s, [g.i]: n + STEP * 2 }))}>
                        ดูเพิ่ม (เหลือ {num(g.list.length - n)} คลิป)
                      </button>
                    )}
                  </div>
                )}
              </section>
            );
          })}
        </>
      )}
    </div>
  );
}
