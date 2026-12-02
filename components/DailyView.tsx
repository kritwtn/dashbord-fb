import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, ListVideo } from "lucide-react";
import { useMemo, useState } from "react";
import { dayBounds, postNumbers } from "@/lib/analytics";
import type { PageBundle } from "@/lib/data";
import { addDays, daysBetween, metaDay, metaDayInBkk, num, pct, thDate, thDay, usd } from "@/lib/format";
import Link, { usePathname, useRouter, useSearchParams } from "@/lib/nav";
import type { PageDay, PostInfo } from "@/lib/types";
import { Drawer } from "./Drawer";
import { Thumb, useSecret } from "./Secret";
import { Dash, Growth, MetaDay, SortHeader, TypeBadge } from "./ui";

type ColKey = "mediaViews" | "videoViews" | "reach" | "newFollows" | "follows" | "revenue" | "revenueThb" | "engagements" | "posts";
/** Fixed conversion for the baht column (the user's rate). */
const THB_PER_USD = 34;
const thb = (n: number) => "฿" + new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
const COLS: { k: ColKey; label: string; money?: boolean; baht?: boolean; plus?: boolean; total?: "sum" | "last" }[] = [
  { k: "mediaViews", label: "ยอดดู", total: "sum" },
  { k: "videoViews", label: "วิดีโอวิว", total: "sum" },
  { k: "reach", label: "ผู้ชม", total: "sum" },
  { k: "newFollows", label: "ผู้ติดตามใหม่", plus: true, total: "sum" },
  { k: "follows", label: "ผู้ติดตามรวม", total: "last" },
  { k: "revenue", label: "รายได้ (USD)", money: true, total: "sum" },
  { k: "revenueThb", label: `รายได้ (บาท ×${THB_PER_USD})`, money: true, baht: true, total: "sum" },
  { k: "engagements", label: "การมีส่วนร่วม", total: "sum" },
  { k: "posts", label: "โพสต์ใหม่", total: "sum" },
];
const WEEKDAY = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];

const monthLabel = (m: string) =>
  new Date(`${m}-01T00:00:00Z`).toLocaleDateString("th-TH", { timeZone: "UTC", month: "long", year: "numeric" });
const addMonths = (m: string, n: number) => {
  const [y, mo] = m.split("-").map(Number);
  return new Date(Date.UTC(y, mo - 1 + n, 1)).toISOString().slice(0, 7);
};
const fmtVal = (c: (typeof COLS)[number], v: number | undefined) =>
  v == null ? null : c.baht ? thb(v) : c.money ? usd(v) : `${c.plus && v > 0 ? "+" : ""}${num(v)}`;

export function DailyView({ b }: { b: PageBundle }) {
  const { on: secret } = useSecret();
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [firstDay, dataLast] = useMemo(() => dayBounds(b), [b]);
  // always run up to today (Meta day), even before a sync has fetched it
  const today = metaDay(new Date().toISOString());
  const lastDay = dataLast > today ? dataLast : today;
  const firstMonth = firstDay.slice(0, 7);
  const lastMonth = lastDay.slice(0, 7);
  const qm = sp.get("m");
  const month = qm && /^\d{4}-\d{2}$/.test(qm) && qm >= firstMonth && qm <= lastMonth ? qm : lastMonth;
  const setMonth = (m: string) => {
    const n = new URLSearchParams(sp.toString());
    if (m === lastMonth) n.delete("m");
    else n.set("m", m);
    router.replace(n.toString() ? `${pathname}?${n}` : pathname);
  };

  const nos = useMemo(() => postNumbers(b), [b]);
  const title = (key: string, p: PostInfo) => (secret ? `โพสต์ #${nos[key]}` : p.message || "(ไม่มีข้อความ)");
  const postsByDay = useMemo(() => {
    const out: Record<string, number> = {};
    for (const p of Object.values(b.posts)) if (p.type !== "story") out[metaDay(p.createdTime)] = (out[metaDay(p.createdTime)] ?? 0) + 1;
    return out;
  }, [b.posts]);

  // 1st of the month → today (or the month's last day for past months)
  const monthEnd = addDays(`${addMonths(month, 1)}-01`, -1);
  const days = daysBetween(`${month}-01`, monthEnd < lastDay ? monthEnd : lastDay);
  const val = (day: string, k: ColKey): number | undefined =>
    k === "posts" ? postsByDay[day] ?? 0
    : k === "revenueThb" ? (b.pageDaily[day]?.revenue == null ? undefined : b.pageDaily[day]!.revenue! * THB_PER_USD)
    : (b.pageDaily[day] as PageDay | undefined)?.[k];

  const [sort, setSort] = useState<{ key: ColKey | "day"; dir: "asc" | "desc" }>({ key: "day", dir: "desc" });
  const rows = [...days].sort((x, y) => {
    const d = sort.dir === "asc" ? 1 : -1;
    if (sort.key === "day") return x.localeCompare(y) * d;
    return ((val(x, sort.key) ?? -Infinity) - (val(y, sort.key) ?? -Infinity)) * d;
  });
  const total = (c: (typeof COLS)[number]) => {
    if (c.total === "last") {
      for (const d of [...days].reverse()) if (val(d, c.k) != null) return val(d, c.k);
      return undefined;
    }
    const vs = days.map((d) => val(d, c.k)).filter((v): v is number => v != null);
    return vs.length ? vs.reduce((a, v) => a + v, 0) : undefined;
  };
  const missing = days.filter((d) => !b.pageDaily[d]).length;

  const [open, setOpen] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const clips = useMemo(() => {
    if (!open) return [];
    return Object.entries(b.posts)
      .map(([key, p]) => ({ key, p, v: b.postDaily[key]?.[open]?.v ?? 0, r: b.postDaily[key]?.[open]?.r ?? 0, isNew: metaDay(p.createdTime) === open }))
      .filter((x) => x.v > 0 || x.r > 0 || x.isNew)
      .sort((a, c) => c.v - a.v);
  }, [b, open]);

  const th = (k: ColKey | "day", label: string, align: "left" | "right" = "right") => (
    <SortHeader label={label} align={align} active={sort.key === k} dir={sort.dir} onSort={(dir) => setSort({ key: k, dir })} />
  );

  return (
    <div className="fade-in mx-auto max-w-[1280px] space-y-5 px-4 pb-12 pt-6 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">ยอดรายวัน</h1>
          <p className="mt-1 text-sm text-muted">ยอดของเพจแต่ละวัน ตั้งแต่ต้นเดือนถึงวันนี้ · กดแถวเพื่อดูว่ามาจากคลิปไหน</p>
        </div>
        <div className="flex items-center gap-1">
          <button className="btn btn-icon h-9 w-9" disabled={month <= firstMonth} onClick={() => setMonth(addMonths(month, -1))} aria-label="เดือนก่อนหน้า"><ChevronLeft size={16} /></button>
          <div className="flex h-9 min-w-[150px] items-center justify-center gap-2 rounded-[10px] border border-line bg-surface px-3 text-sm font-medium">
            <CalendarDays size={15} className="text-muted" />{monthLabel(month)}
          </div>
          <button className="btn btn-icon h-9 w-9" disabled={month >= lastMonth} onClick={() => setMonth(addMonths(month, 1))} aria-label="เดือนถัดไป"><ChevronRight size={16} /></button>
        </div>
      </div>

      {/* month totals */}
      <section className="card grid grid-cols-2 gap-px overflow-hidden bg-line lg:grid-cols-4">
        {COLS.filter((c) => c.k !== "posts").map((c) => (
          <div key={c.k} className="bg-surface px-5 py-4">
            <div className="text-xs font-medium text-muted">{c.label}{c.total === "last" ? " (ล่าสุด)" : " รวม"}</div>
            <div className={`num mt-1.5 text-xl font-semibold ${c.money ? "text-up" : ""}`}>{fmtVal(c, total(c)) ?? <Dash />}</div>
            {c.total === "sum" && c.k !== "posts" && days.length > 0 && total(c) != null && (
              <div className="num mt-0.5 text-xs text-muted">เฉลี่ย {c.baht ? thb(total(c)! / days.length) : c.money ? usd(total(c)! / days.length) : num(Math.round(total(c)! / days.length))}/วัน</div>
            )}
          </div>
        ))}
      </section>

      <section className="card overflow-hidden">
        <div className="card-header">
          <div>
            <div className="card-title flex items-center gap-2">{monthLabel(month)} · {days.length} วัน <MetaDay /></div>
            <div className="mt-0.5 text-xs text-muted"><span className="md:hidden">กดวันเพื่อดูยอดอื่น</span><span className="hidden md:inline">ตัวเลขเล็ก = เทียบกับวันก่อนหน้า</span></div>
          </div>
          {missing > 0 && <span className="badge bg-primary-soft text-primary-text">ยังไม่มีข้อมูล {missing} วัน · กด Sync เพื่อดึง</span>}
        </div>
        {/* mobile: date + money per row, tap to expand the rest */}
        <ul className="divide-y divide-line md:hidden">
          {rows.map((day) => {
            const prev = addDays(day, -1);
            const wd = new Date(day + "T00:00:00Z").getUTCDay();
            const thbV = val(day, "revenueThb");
            const usdV = val(day, "revenue");
            const isOpen = expanded === day;
            return (
              <li key={day}>
                <button type="button" onClick={() => setExpanded(isOpen ? null : day)} aria-expanded={isOpen}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors active:bg-hover">
                  <span className={`w-7 shrink-0 text-xs ${wd === 0 || wd === 6 ? "text-primary-text" : "text-muted"}`}>{WEEKDAY[wd]}</span>
                  <span className="flex min-w-0 flex-1 items-center gap-2 font-medium">
                    {thDay(day)}
                    {day === today && <span className="badge bg-primary-soft text-primary-text">วันนี้</span>}
                  </span>
                  <span className="text-right">
                    <span className="num block font-semibold text-up">{thbV == null ? <Dash /> : thb(thbV)}</span>
                    <span className="num block text-[11px] text-muted">{usdV == null ? "" : usd(usdV)}</span>
                  </span>
                  <ChevronDown size={16} className={`shrink-0 text-faint transition-transform ${isOpen ? "rotate-180" : ""}`} />
                </button>
                {isOpen && (
                  <div className="fade-in bg-subtle px-4 pb-4 pt-1">
                    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line">
                      {COLS.filter((c) => !c.money).map((c) => {
                        const v = val(day, c.k);
                        const pv = val(prev, c.k);
                        const g = c.k === "posts" || c.k === "follows" || v == null || pv == null ? undefined : pct(v, pv);
                        return (
                          <div key={c.k} className={`bg-surface px-3 py-2.5 ${c.k === "posts" ? "col-span-2" : ""}`}>
                            <div className="text-[11px] text-muted">{c.label}</div>
                            <div className="mt-0.5 flex items-baseline gap-1.5">
                              <span className="num font-semibold">{fmtVal(c, v) ?? <Dash />}</span>
                              {g !== undefined && <Growth g={g} size="xs" />}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    <button type="button" className="btn mt-3 h-9 w-full text-[13px]" onClick={() => setOpen(day)}>
                      <ListVideo size={15} /> ดูว่ามาจากคลิปไหน
                    </button>
                  </div>
                )}
              </li>
            );
          })}
          <li className="flex items-center gap-3 bg-subtle px-4 py-3">
            <span className="flex-1 font-semibold">รวม {days.length} วัน</span>
            <span className="text-right">
              <span className="num block font-semibold text-up">{fmtVal(COLS.find((c) => c.k === "revenueThb")!, total(COLS.find((c) => c.k === "revenueThb")!)) ?? <Dash />}</span>
              <span className="num block text-[11px] text-muted">{fmtVal(COLS.find((c) => c.k === "revenue")!, total(COLS.find((c) => c.k === "revenue")!)) ?? ""}</span>
            </span>
            <span className="w-4" />
          </li>
        </ul>

        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-sm">
            <thead className="bg-subtle text-xs text-muted">
              <tr>
                <th className="sticky left-0 z-10 min-w-[150px] bg-subtle px-4 py-3 text-left font-medium">{th("day", "วัน", "left")}</th>
                {COLS.map((c) => <th key={c.k} className="whitespace-nowrap px-4 py-3 text-right font-medium">{th(c.k, c.label)}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((day) => {
                const r = metaDayInBkk(day);
                const prev = addDays(day, -1);
                const wd = new Date(day + "T00:00:00Z").getUTCDay();
                return (
                  <tr key={day} onClick={() => setOpen(day)} className="group cursor-pointer transition-colors hover:bg-hover">
                    <td className="sticky left-0 z-10 bg-surface px-4 py-2.5 transition-colors group-hover:bg-hover">
                      <div className="flex items-center gap-2 whitespace-nowrap font-medium">
                        <span className={`w-7 text-xs ${wd === 0 || wd === 6 ? "text-primary-text" : "text-muted"}`}>{WEEKDAY[wd]}</span>
                        {thDay(day)}
                        {day === today && <span className="badge bg-primary-soft text-primary-text">วันนี้</span>}
                      </div>
                      <div className="num pl-9 text-[11px] text-muted whitespace-nowrap">{r.start.time} {thDay(r.start.day)} – {r.end.time} {thDay(r.end.day)}</div>
                    </td>
                    {COLS.map((c) => {
                      const v = val(day, c.k);
                      const pv = val(prev, c.k);
                      const g = c.k === "posts" || c.k === "follows" || v == null || pv == null ? undefined : pct(v, pv);
                      return (
                        <td key={c.k} className="whitespace-nowrap px-4 py-2.5 text-right">
                          <div className={`num font-medium ${c.money && v ? "text-up" : "text-text"}`}>{fmtVal(c, v) ?? <Dash />}</div>
                          {g !== undefined && <div className="flex justify-end"><Growth g={g} size="xs" /></div>}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="border-t-2 border-line bg-subtle">
              <tr>
                <td className="sticky left-0 z-10 bg-subtle px-4 py-3 font-semibold">รวม {days.length} วัน</td>
                {COLS.map((c) => (
                  <td key={c.k} className={`num whitespace-nowrap px-4 py-3 text-right font-semibold ${c.money ? "text-up" : ""}`}>
                    {fmtVal(c, total(c)) ?? <Dash />}{c.total === "last" && <div className="text-[11px] font-normal text-muted">ล่าสุด</div>}
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      <p className="text-xs leading-relaxed text-muted">
        1 วันของ Meta = 15:00 ถึง 15:00 ของวันถัดไปตามเวลาไทย (14:00 ช่วงเวลาออมแสงของสหรัฐฯ) · วันล่าสุดยังไม่จบวัน ตัวเลขจะเพิ่มเมื่อ sync ครั้งถัดไป · รายได้บาทคิดที่ {THB_PER_USD} บาท/USD (ประมาณ ไม่ใช่ยอดที่ Meta โอนจริง) · Meta ส่งข้อมูลบางตัว (เช่น ผู้ชม) ช้าประมาณ 1–2 วัน
      </p>

      <Drawer open={!!open} onClose={() => setOpen(null)} title={open ? `${thDay(open)} · ยอดจากแต่ละคลิป` : ""}
        subtitle={open ? `ยอดดูเพจ ${num(b.pageDaily[open]?.mediaViews ?? 0)} · วิดีโอวิว ${num(b.pageDaily[open]?.videoViews ?? 0)} · รายได้ ${usd(b.pageDaily[open]?.revenue ?? 0)}` : ""}
        icon={<span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-text"><CalendarDays size={18} /></span>}
        footer="ต่อคลิปมีเฉพาะวิดีโอวิว (ดู 3 วินาทีขึ้นไป) และรายได้รายวัน · Meta ไม่มียอดดูรวมรายวันแยกต่อคลิป">
        {clips.length ? (
          <ol className="divide-y divide-line">
            {clips.map((x) => (
              <li key={x.key}>
                <Link href={`/p/${b.page.id}/post/${x.key}`} onClick={() => setOpen(null)} className="group flex items-center gap-3 px-5 py-3 transition-colors hover:bg-hover">
                  <Thumb src={x.p.picture} type={x.p.type} size={44} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-medium group-hover:text-primary-text">{title(x.key, x.p)}</div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                      <TypeBadge type={x.p.type} />
                      {x.isNew && <span className="badge bg-primary-soft text-primary-text">โพสต์วันนี้ {thDate(x.p.createdTime)}</span>}
                    </div>
                  </div>
                  <div className="w-24 shrink-0 text-right">
                    <div className="num text-sm font-semibold">{num(x.v)}</div>
                    <div className="num text-[11px] text-up">{x.r >= 0.005 ? usd(x.r) : <span className="text-muted">วิดีโอวิว</span>}</div>
                  </div>
                </Link>
              </li>
            ))}
          </ol>
        ) : <div className="px-5 py-10 text-center text-sm text-muted">ยังไม่มีข้อมูลรายคลิปของวันนี้</div>}
      </Drawer>
    </div>
  );
}
