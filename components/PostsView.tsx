import { ChevronLeft, ChevronRight, Columns3, Search, X } from "lucide-react";
import Link from "@/lib/nav";
import { postsListScroll, savePostsList, usePathname, useRouter, useSearchParams } from "@/lib/nav";
import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { buildRows, dayBounds, postNumbers, type PostRow } from "@/lib/analytics";
import type { PageBundle } from "@/lib/data";
import { compact, num, thDate, thDay, TYPE_LABEL, usd } from "@/lib/format";
import { computeWindow, useRangeParam } from "@/lib/range";
import { ScheduledList } from "./ScheduledList";
import { Thumb, useSecret } from "./Secret";
import { progress } from "./TopProgress";
import { Sparkline } from "./Sparkline";
import { Dash, EmptyState, Growth, MetaDay, RangePicker, SortHeader, TypeBadge, WeekdayFilter } from "./ui";

type SortKey = "title" | "type" | "created" | "views" | "growth" | "revenue" | "totalViews" | "delta"
  | "reactions" | "comments" | "shares" | "followers" | "totalRevenue";

const COLS: { k: SortKey; label: string; optional?: boolean }[] = [
  { k: "views", label: "วิวในช่วง" },
  { k: "growth", label: "เทียบช่วงก่อน" },
  { k: "revenue", label: "รายได้ในช่วง" },
  { k: "totalViews", label: "ยอดดูรวม" },
  { k: "followers", label: "ผู้ติดตามจากโพสต์" },
  { k: "totalRevenue", label: "รายได้รวม" },
  { k: "delta", label: "Δ จาก sync ก่อน", optional: true },
  { k: "reactions", label: "ความรู้สึก", optional: true },
  { k: "comments", label: "คอมเมนต์", optional: true },
  { k: "shares", label: "แชร์", optional: true },
];
/** Filter chips: the three kinds people think in, then the finer post types ("post" = any feed post). */
const CHIPS = ["all", "reel", "post", "story", "photo", "text", "link", "video"] as const;
const FEED_POST = new Set(["photo", "text", "link", "other"]);
const matchType = (chip: string, t: string) => chip === "all" || chip === t || (chip === "post" && FEED_POST.has(t));
const chipLabel = (c: string) => (c === "all" ? "ทั้งหมด" : c === "post" ? "โพสต์" : TYPE_LABEL[c]);
const DEFAULT_SORT = "views-desc";
const PAGE_SIZE = 25;
// weekday a post was published, in Thai time (0 = Sunday)
const POST_WD = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัส", "ศุกร์", "เสาร์"];
const postWeekday = (iso: string) => new Date(Date.parse(iso) + 7 * 3600000).getUTCDay();

export function PostsView({ b }: { b: PageBundle }) {
  const { on: secret } = useSecret();
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [firstDay, lastDay] = useMemo(() => dayBounds(b), [b]);
  const range = useRangeParam(lastDay);
  const win = computeWindow(range.key, firstDay, lastDay, range.pickDay);
  const nos = useMemo(() => postNumbers(b), [b]);

  // Filters, sorting and page live in the URL, so opening a post and coming back (or reloading) keeps them.
  const type = (CHIPS as readonly string[]).includes(sp.get("type") ?? "") ? sp.get("type")! : "all";
  const wd = /^[0-6]$/.test(sp.get("pd") ?? "") ? Number(sp.get("pd")) : null;
  const sortParam = sp.get("sort") ?? DEFAULT_SORT;
  const sort = useMemo(() => {
    const [key, dir] = sortParam.split("-");
    const ok = ["title", "type", "created", ...COLS.map((c) => c.k)].includes(key);
    return { key: (ok ? key : "views") as SortKey, dir: dir === "asc" ? ("asc" as const) : ("desc" as const) };
  }, [sortParam]);
  const more = sp.get("cols") === "1";
  /** Set (or with null, drop) URL params; anything but a page change goes back to page 1. */
  const patch = (p: Record<string, string | null>) => {
    const n = new URLSearchParams(sp.toString());
    if (!("cols" in p)) n.delete("page");
    for (const [k, v] of Object.entries(p)) v == null ? n.delete(k) : n.set(k, v);
    router.replace(n.toString() ? `${pathname}?${n}` : pathname);
  };
  const [q, setQ] = useState(sp.get("q") ?? "");
  const urlQ = sp.get("q") ?? "";
  useEffect(() => setQ(urlQ), [urlQ]);
  // the list filters as you type; the URL follows once typing pauses
  useEffect(() => {
    if (q === urlQ) return;
    const t = setTimeout(() => patch({ q: q || null }), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, sp]);
  const pick = (t: string) => { patch({ type: t === "all" ? null : t }); progress.pulse(); };
  const here = sp.toString() ? `${pathname}?${sp}` : pathname;
  useLayoutEffect(() => {
    const y = postsListScroll(here);
    if (y != null) window.scrollTo(0, y);
    // only when the list first appears
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => savePostsList(here), [here]);
  const leaving = () => savePostsList(here, window.scrollY);
  const scheduled = sp.get("tab") === "scheduled";
  const setTab = (s: boolean) => {
    const n = new URLSearchParams(sp.toString());
    s ? n.set("tab", "scheduled") : n.delete("tab");
    router.replace(n.toString() ? `${pathname}?${n}` : pathname);
  };

  const title = (r: PostRow) => (secret ? `โพสต์ #${nos[r.key]}` : r.p.message || "(ไม่มีข้อความ)");
  const rows = useMemo(() => buildRows(b, win, lastDay, range.allow), [b, win, lastDay, range.allow]);
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: rows.length };
    for (const r of rows) {
      c[r.p.type] = (c[r.p.type] ?? 0) + 1;
      if (FEED_POST.has(r.p.type)) c.post = (c.post ?? 0) + 1;
    }
    return c;
  }, [rows]);

  const filtered = useMemo(() => {
    const ql = secret ? "" : q.trim().toLowerCase();
    const list = rows.filter((r) => matchType(type, r.p.type) && (wd == null || postWeekday(r.p.createdTime) === wd)
      && (!ql || r.p.message.toLowerCase().includes(ql)));
    const dir = sort.dir === "asc" ? 1 : -1;
    const get = (r: PostRow): number | string => {
      switch (sort.key) {
        case "title": return secret ? nos[r.key] : (r.p.message || "").toLowerCase();
        case "type": return r.p.type;
        case "created": return r.p.createdTime;
        case "growth": return r.growth === null ? Infinity : r.growth ?? -Infinity;
        case "delta": return r.delta ?? -Infinity;
        default: return (r as any)[sort.key] as number;
      }
    };
    return list.sort((a, c) => {
      const x = get(a), y = get(c);
      return (typeof x === "string" ? x.localeCompare(String(y), "th") : x - (y as number)) * dir;
    });
  }, [rows, type, wd, q, sort, secret, nos]);
  const wdCounts = useMemo(() => {
    const c = [0, 0, 0, 0, 0, 0, 0];
    for (const r of rows) if (matchType(type, r.p.type)) c[postWeekday(r.p.createdTime)]++;
    return c;
  }, [rows, type]);

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const page = Math.min(pages, Math.max(1, Number(sp.get("page")) || 1));
  const setPage = (n: number) => patch({ page: n > 1 ? String(n) : null });
  const view = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const maxViews = Math.max(...filtered.map((r) => r.views), 1);
  const totals = filtered.reduce((t, r) => ({ v: t.v + r.views, r: t.r + r.revenue }), { v: 0, r: 0 });
  // hide the comparison column when it carries no information (all posts are new in this window)
  const growthUseful = filtered.some((r) => typeof r.growth === "number");
  const cols = COLS.filter((c) => (more || !c.optional) && (c.k !== "growth" || growthUseful));

  const clearQ = () => {
    setQ("");
    patch({ q: null });
  };

  const cell = (r: PostRow, k: SortKey) => {
    switch (k) {
      case "views":
        return (
          <div className="flex items-center justify-end gap-3">
            <div className="hidden h-1.5 w-14 overflow-hidden rounded-full bg-subtle xl:block">
              <div className="h-full rounded-full bg-primary" style={{ width: `${(r.views / maxViews) * 100}%` }} />
            </div>
            <span className="num font-semibold text-text">{num(r.views)}</span>
          </div>
        );
      case "growth": return <Growth g={r.growth} pill />;
      case "revenue": return r.revenue ? <span className="num text-up">{usd(r.revenue)}</span> : <Dash />;
      case "totalViews": return <span className="num">{compact(r.totalViews)}</span>;
      case "followers": return r.followers ? <span className="num text-text">+{num(r.followers)}</span> : <Dash />;
      case "totalRevenue": return r.totalRevenue ? <span className="num font-medium text-text">{usd(r.totalRevenue)}</span> : <Dash />;
      case "delta": return r.delta == null ? <Dash /> : <span className="num">{r.delta > 0 ? "+" : ""}{num(r.delta)}</span>;
      default: return <span className="num">{num((r as any)[k])}</span>;
    }
  };
  const th = (k: SortKey, label: string, align: "left" | "right" = "right") => (
    <SortHeader label={label} align={align} active={sort.key === k} dir={sort.dir} onSort={(dir) => patch({ sort: `${k}-${dir}` === DEFAULT_SORT ? null : `${k}-${dir}` })} />
  );

  return (
    <div className="fade-in mx-auto max-w-[1280px] space-y-5 px-4 pb-12 pt-6 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">โพสต์ทั้งหมด</h1>
          <p className="mt-1 text-sm text-muted">
            {thDay(win.from)}{win.from !== win.to ? ` – ${thDay(win.to)}` : ""} · รวม <b className="num font-semibold text-text">{num(totals.v)}</b> วิว
            · <b className="num font-semibold text-up">{usd(totals.r)}</b>
           <MetaDay className="ml-1 align-middle" />
          </p>
        </div>
        <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
          <RangePicker value={range.key} onChange={(r) => range.set({ r })} pickDay={range.pickDay} onPickDay={(d) => range.set({ d })} min={firstDay} max={lastDay} />
          <WeekdayFilter mask={range.mask} onChange={(w) => range.set({ w })} />
        </div>
      </div>

      <div className="seg" aria-label="สถานะโพสต์">
        <button data-active={!scheduled} onClick={() => setTab(false)}>เผยแพร่แล้ว</button>
        <button data-active={scheduled} onClick={() => setTab(true)}>กำหนดเวลา</button>
      </div>

      {scheduled ? <ScheduledList pageId={b.page.id} /> : (
      <section className="card overflow-hidden">
        {/* toolbar */}
        <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
          <div className="no-scrollbar -mx-1 flex max-w-full gap-1 overflow-x-auto px-1">
            {CHIPS.filter((t) => t === "all" || t === type || counts[t]).map((t) => (
              <button key={t} onClick={() => pick(t)}
                className={`inline-flex h-9 shrink-0 items-center gap-1.5 sm:h-8 rounded-lg px-3 text-[13px] font-medium transition-colors ${
                  type === t ? "bg-text text-bg" : "text-muted hover:bg-hover hover:text-text"}`}>
                {chipLabel(t)}
                <span className={`num text-xs ${type === t ? "opacity-70" : "text-faint"}`}>{counts[t] ?? 0}</span>
              </button>
            ))}
          </div>
          <div className="ml-auto flex w-full items-center gap-2 sm:w-auto">
            <div className="relative flex-1 sm:flex-none">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
              <input className="input w-full pl-9 pr-8 sm:w-60" placeholder={secret ? "ปิดใน Secret mode" : "ค้นหา caption…"} disabled={secret}
                value={q} onChange={(e) => setQ(e.target.value)} aria-label="ค้นหา caption" />
              {q && !secret && (
                <button className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-faint hover:text-text" onClick={clearQ} aria-label="ล้างคำค้น"><X size={14} /></button>
              )}
            </div>
            <button className={`btn hidden md:inline-flex ${more ? "border-primary/60 bg-primary-soft" : ""}`} onClick={() => patch({ cols: more ? null : "1" })} aria-pressed={more}>
              <Columns3 size={15} />{more ? "คอลัมน์หลัก" : "คอลัมน์เพิ่ม"}
            </button>
          </div>
        </div>

        {/* weekday the post was published (Thai time) */}
        <div className="flex items-center gap-2 border-b border-line px-4 py-2.5">
          <span className="shrink-0 text-xs text-muted">วันที่โพสต์</span>
          <div className="no-scrollbar -mx-1 flex max-w-full gap-1 overflow-x-auto px-1">
            {[null, 0, 1, 2, 3, 4, 5, 6].map((d) => (
              <button key={d ?? "all"} onClick={() => { patch({ pd: d == null ? null : String(d) }); progress.pulse(); }}
                className={`inline-flex h-9 shrink-0 items-center gap-1 rounded-lg px-3 text-[13px] sm:h-7 sm:px-2.5 font-medium transition-colors ${
                  wd === d ? "bg-text text-bg" : "text-muted hover:bg-hover hover:text-text"}`}>
                {d == null ? "ทุกวัน" : POST_WD[d]}
                {d != null && <span className={`num text-xs ${wd === d ? "opacity-70" : "text-faint"}`}>{wdCounts[d]}</span>}
              </button>
            ))}
          </div>
        </div>

        {!view.length ? (
          <EmptyState title="ไม่พบโพสต์" hint={q ? "ลองเปลี่ยนคำค้น หรือเลือกประเภทอื่น" : "ยังไม่มีข้อมูล — กด Sync เพื่อดึงข้อมูล"} />
        ) : (
          <>
            {/* mobile: cards */}
            <ul className="divide-y divide-line md:hidden">
              {view.map((r) => (
                <li key={r.key}>
                  <Link href={`/p/${b.page.id}/post/${r.key}`} onClick={leaving} className="flex gap-3 p-4 transition-colors hover:bg-hover active:bg-hover">
                    <Thumb src={r.p.picture} type={r.p.type} size={56} />
                    <div className="min-w-0 flex-1">
                      <div className="line-clamp-2 text-sm font-medium leading-snug">{title(r)}</div>
                      <div className="mt-1 flex items-center gap-2 text-xs text-muted"><TypeBadge type={r.p.type} />{thDate(r.p.createdTime)}</div>
                      <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
                        <div><div className="text-muted">วิวในช่วง</div><div className="num font-semibold text-text">{compact(r.views)}</div></div>
                        <div><div className="text-muted">รายได้</div><div className="num font-semibold text-up">{r.revenue ? usd(r.revenue) : "–"}</div></div>
                        <div><div className="text-muted">เทียบก่อน</div><Growth g={r.growth} size="xs" /></div>
                      </div>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>

            {/* desktop: table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-sm">
                <thead className="bg-subtle text-xs font-medium text-muted">
                  <tr className="border-b border-line">
                    <th className="w-12 px-4 py-3 text-left font-medium">#</th>
                    <th className="sticky left-0 z-10 min-w-[280px] bg-subtle px-3 py-3 text-left font-medium">{th("title", "โพสต์", "left")}</th>
                    <th className="px-3 py-3 text-left font-medium">{th("type", "ประเภท", "left")}</th>
                    <th className="px-3 py-3 text-left font-medium">{th("created", "วันที่โพสต์ (เวลาไทย)", "left")}</th>
                    <th className="px-3 py-3 text-left font-medium">14 วันล่าสุด</th>
                    {cols.map((c) => <th key={c.k} className="px-3 py-3 text-right font-medium">{th(c.k, c.label)}</th>)}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {view.map((r, i) => (
                    <tr key={r.key} className="group cursor-pointer transition-colors hover:bg-hover" onClick={() => { leaving(); router.push(`/p/${b.page.id}/post/${r.key}`); }}>
                      <td className="num whitespace-nowrap px-4 py-3 text-xs text-faint">{(page - 1) * PAGE_SIZE + i + 1}</td>
                      <td className="sticky left-0 bg-surface px-3 py-2.5 transition-colors group-hover:bg-hover">
                        <Link href={`/p/${b.page.id}/post/${r.key}`} className="flex max-w-[380px] items-center gap-3" onClick={(e) => { e.stopPropagation(); leaving(); }}>
                          <Thumb src={r.p.picture} type={r.p.type} size={42} />
                          <div className="min-w-0">
                            <div className="truncate font-medium transition-colors group-hover:text-primary-text">{title(r)}</div>
                            {r.p.length ? <div className="num text-xs text-muted">{r.p.length} วินาที</div> : null}
                          </div>
                        </Link>
                      </td>
                      <td className="px-3 py-2.5"><TypeBadge type={r.p.type} /></td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-muted">{thDate(r.p.createdTime)}</td>
                      <td className="px-3 py-2.5"><Sparkline values={r.spark} width={80} height={22} /></td>
                      {cols.map((c) => <td key={c.k} className="whitespace-nowrap px-3 py-2.5 text-right text-muted">{cell(r, c.k)}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* pagination */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-sm text-muted">
          <span>
            แสดง <b className="num text-text">{filtered.length ? (page - 1) * PAGE_SIZE + 1 : 0}–{Math.min(page * PAGE_SIZE, filtered.length)}</b> จาก <b className="num text-text">{filtered.length}</b>
          </span>
          <div className="flex items-center gap-1">
            <button className="btn btn-icon h-8 w-8" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="หน้าก่อน"><ChevronLeft size={16} /></button>
            {Array.from({ length: pages }, (_, i) => i + 1).filter((n) => n === 1 || n === pages || Math.abs(n - page) <= 1).map((n, i, arr) => (
              <span key={n} className="flex items-center">
                {i > 0 && n - arr[i - 1] > 1 && <span className="px-1 text-faint">…</span>}
                <button onClick={() => { setPage(n); progress.pulse(); }} className={`num h-8 min-w-8 rounded-lg px-2 text-[13px] font-medium transition-colors ${n === page ? "bg-text text-bg" : "hover:bg-hover hover:text-text"}`}>{n}</button>
              </span>
            ))}
            <button className="btn btn-icon h-8 w-8" disabled={page >= pages} onClick={() => setPage(page + 1)} aria-label="หน้าถัดไป"><ChevronRight size={16} /></button>
          </div>
        </div>
      </section>
      )}
    </div>
  );
}
