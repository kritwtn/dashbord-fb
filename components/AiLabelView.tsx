import { Check, ChevronLeft, ChevronRight, ExternalLink, Search, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { postNumbers } from "@/lib/analytics";
import { setAiLabels, type PageBundle } from "@/lib/data";
import { compact, num, thDate, TYPE_LABEL } from "@/lib/format";
import Link, { usePathname, useRouter, useSearchParams } from "@/lib/nav";
import { AiLabelToggle } from "./AiLabel";
import { Thumb, useSecret } from "./Secret";
import { useToast } from "./Toast";
import { progress } from "./TopProgress";
import { EmptyState, SortHeader, TypeBadge } from "./ui";

type SortKey = "title" | "type" | "created" | "views" | "label";
const PAGE_SIZE = 25;
const CHIPS = [["video", "Reels + วิดีโอ"], ["reel", "Reels"], ["video_only", "วิดีโอ"], ["post", "โพสต์"], ["all", "ทั้งหมด"]] as const;
const PERIODS = [["all", "ทุกช่วง"], ["7", "7 วันล่าสุด"], ["30", "30 วันล่าสุด"], ["90", "90 วันล่าสุด"]] as const;
const FEED_POST = new Set(["photo", "text", "link", "other"]);
const matchType = (chip: string, t: string) =>
  chip === "all" || (chip === "video" ? t === "reel" || t === "video" : chip === "video_only" ? t === "video" : chip === "post" ? FEED_POST.has(t) : t === chip);

/**
 * AI label table: turn Facebook's "AI info" label on/off per clip or in bulk. Facebook can't report the label
 * back, so the state shown is our own record of what was sent.
 */
export function AiLabelView({ b }: { b: PageBundle }) {
  const { on: secret } = useSecret();
  const sp = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const toast = useToast();
  const nos = useMemo(() => postNumbers(b), [b]);
  const [labels, setLabels] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(Object.entries(b.aiLabel).map(([k, v]) => [k, !!v?.on])));
  // clips changed on this visit stay in the list, so a mis-tap can be undone right there
  const [touched, setTouched] = useState<Set<string>>(new Set());
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);

  // filters, sort and page live in the URL like the posts table
  const show = (["todo", "done", "all"] as const).find((s) => s === sp.get("show")) ?? "all";
  const type = CHIPS.some(([c]) => c === sp.get("type")) ? sp.get("type")! : "video";
  const period = PERIODS.some(([p]) => p === sp.get("when")) ? sp.get("when")! : "all";
  const urlQ = sp.get("q") ?? "";
  const [q, setQ] = useState(urlQ);
  useEffect(() => setQ(urlQ), [urlQ]);
  const [sortKey, sortDir] = (sp.get("sort") ?? "created-desc").split("-") as [SortKey, "asc" | "desc"];
  const patch = (p: Record<string, string | null>) => {
    const q = new URLSearchParams(sp.toString());
    if (!("page" in p)) { q.delete("page"); setTouched(new Set()); setSel(new Set()); }
    for (const [k, v] of Object.entries(p)) v == null ? q.delete(k) : q.set(k, v);
    router.replace(q.toString() ? `${pathname}?${q}` : pathname);
    progress.pulse();
  };

  // the list filters as you type; the URL follows once typing pauses
  useEffect(() => {
    if (q === urlQ) return;
    const t = setTimeout(() => patch({ q: q || null }), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, sp]);

  const title = (k: string) => (secret ? `โพสต์ #${nos[k]}` : b.posts[k].message || "(ไม่มีข้อความ)");
  const since = period === "all" ? "" : new Date(Date.now() - Number(period) * 864e5).toISOString();
  const ql = secret ? "" : q.trim().toLowerCase();
  // stories can't carry the label; type chips count within the other filters
  const all = useMemo(() => Object.entries(b.posts).filter(([, p]) => p.type !== "story"
    && (!since || p.createdTime >= since) && (!ql || (p.message || "").toLowerCase().includes(ql))), [b.posts, since, ql]);
  const inType = all.filter(([, p]) => matchType(type, p.type));
  const done = inType.filter(([k]) => labels[k]).length;
  const counts = Object.fromEntries(CHIPS.map(([c]) => [c, all.filter(([, p]) => matchType(c, p.type)).length]));

  const list = (() => {
    const rows = inType.filter(([k]) => show === "all" || touched.has(k) || (show === "done") === !!labels[k]);
    const dir = sortDir === "asc" ? 1 : -1;
    const get = ([k, p]: (typeof rows)[number]): number | string => {
      switch (sortKey) {
        case "title": return secret ? nos[k] : (p.message || "").toLowerCase();
        case "type": return p.type;
        case "views": return b.latest[k]?.views ?? 0;
        case "label": return labels[k] ? 1 : 0;
        default: return p.createdTime;
      }
    };
    return rows.sort((x, y) => {
      const a = get(x), c = get(y);
      return (typeof a === "string" ? a.localeCompare(String(c), "th") : a - (c as number)) * dir;
    });
  })();

  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  const page = Math.min(pages, Math.max(1, Number(sp.get("page")) || 1));
  const view = list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const pageAllSel = view.length > 0 && view.every(([k]) => sel.has(k));
  const toggleRow = (k: string) => setSel((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; });
  const togglePage = () => setSel((s) => {
    const n = new Set(s);
    view.forEach(([k]) => (pageAllSel ? n.delete(k) : n.add(k)));
    return n;
  });
  const flipOne = (k: string, v: boolean) => { setLabels((l) => ({ ...l, [k]: v })); setTouched((t) => new Set(t).add(k)); };

  const applyBulk = async (on: boolean) => {
    const keys = [...sel];
    const idOf = (k: string) => b.posts[k].id;
    setSaving(true);
    try {
      const r = await setAiLabels(b.page.id, keys.map(idOf), on);
      const okKeys = keys.filter((k) => r.ok.includes(idOf(k)));
      setLabels((l) => ({ ...l, ...Object.fromEntries(okKeys.map((k) => [k, on])) }));
      setTouched((t) => new Set([...t, ...okKeys]));
      const what = on ? "เปิดป้าย AI" : "ปิดป้าย AI";
      if (r.failed.length) {
        toast({ kind: "error", title: `${what}ใน Facebook ได้ ${num(r.ok.length)} จาก ${num(keys.length)} คลิป`,
          detail: `ไม่สำเร็จ ${num(r.failed.length)} คลิป (ยังเลือกค้างไว้ กดซ้ำได้) · ${r.failed[0].message}` });
        setSel(new Set(keys.filter((k) => !r.ok.includes(idOf(k)))));
      } else {
        toast({ kind: "success", title: `${what}ใน Facebook แล้ว ${num(keys.length)} คลิป` });
        setSel(new Set());
      }
    } catch (err: any) {
      toast({ kind: "error", title: "ส่งไป Facebook ไม่สำเร็จ", detail: err?.message ?? String(err) });
    } finally {
      setSaving(false);
    }
  };

  const th = (k: SortKey, label: string, align: "left" | "right" = "left") => (
    <SortHeader label={label} align={align} active={sortKey === k} dir={sortDir}
      onSort={(dir) => patch({ sort: `${k}-${dir}` === "created-desc" ? null : `${k}-${dir}` })} />
  );
  const fbLink = (permalink: string) => (
    <a href={permalink} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}
      className="btn btn-icon h-8 w-8" aria-label="เปิดใน Facebook" title="เปิดใน Facebook"><ExternalLink size={14} /></a>
  );

  return (
    <div className="fade-in mx-auto max-w-[1280px] space-y-5 px-4 pb-12 pt-6 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">ป้าย AI</h1>
          <p className="mt-1 text-sm text-muted">
            กดแล้วระบบจะเปิด/ปิดป้าย AI ใน Facebook ให้ · Facebook ไม่ให้อ่านสถานะกลับ สถานะในตารางคือสิ่งที่ระบบส่งไป
          </p>
        </div>
        <div className="w-full sm:w-72">
          <div className="flex items-baseline justify-between text-sm">
            <span className="text-muted">เปิดป้ายแล้ว</span>
            <span className="num"><b className="font-semibold text-text">{num(done)}</b> / {num(inType.length)}</span>
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-subtle">
            <div className="h-full rounded-full bg-up transition-[width]" style={{ width: `${inType.length ? (done / inType.length) * 100 : 0}%` }} />
          </div>
        </div>
      </div>

      <section className="card overflow-hidden">
        {/* toolbar */}
        <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
          <div className="no-scrollbar -mx-1 flex max-w-full gap-1 overflow-x-auto px-1">
            {CHIPS.filter(([c]) => c === type || counts[c]).map(([c, label]) => (
              <button key={c} onClick={() => patch({ type: c === "video" ? null : c })}
                className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium transition-colors sm:h-8 ${
                  type === c ? "bg-text text-bg" : "text-muted hover:bg-hover hover:text-text"}`}>
                {label}<span className={`num text-xs ${type === c ? "opacity-70" : "text-faint"}`}>{counts[c]}</span>
              </button>
            ))}
          </div>
          <div className="seg ml-auto" aria-label="สถานะป้าย">
            <button data-active={show === "all"} onClick={() => patch({ show: null })}>ทั้งหมด</button>
            <button data-active={show === "todo"} onClick={() => patch({ show: "todo" })}>ยังไม่เปิด <span className="num opacity-70">{inType.length - done}</span></button>
            <button data-active={show === "done"} onClick={() => patch({ show: "done" })}>เปิดแล้ว <span className="num opacity-70">{done}</span></button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5">
          <div className="relative min-w-0 flex-1 sm:max-w-xs">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
            <input className="input w-full pl-9 pr-8" placeholder={secret ? "ปิดใน Secret mode" : "ค้นหา caption…"} disabled={secret}
              value={q} onChange={(e) => setQ(e.target.value)} aria-label="ค้นหา caption" />
            {q && !secret && (
              <button className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-faint hover:text-text" onClick={() => { setQ(""); patch({ q: null }); }} aria-label="ล้างคำค้น"><X size={14} /></button>
            )}
          </div>
          <select className="input" value={period} onChange={(e) => patch({ when: e.target.value === "all" ? null : e.target.value })} aria-label="ช่วงที่โพสต์">
            {PERIODS.map(([p, label]) => <option key={p} value={p}>{p === "all" ? "โพสต์ทุกช่วง" : `โพสต์ ${label}`}</option>)}
          </select>
          {(q || period !== "all" || show !== "all" || type !== "video") && (
            <button className="text-sm font-medium text-muted hover:text-text" onClick={() => { setQ(""); patch({ q: null, when: null, show: null, type: null }); }}>ล้างตัวกรอง</button>
          )}
        </div>

        {/* selection banner */}
        {sel.size > 0 && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line bg-primary-soft px-4 py-2 text-sm">
            <span>เลือก <b className="num">{num(sel.size)}</b> คลิป</span>
            {sel.size < list.length && (
              <button className="font-medium text-primary-text hover:underline" onClick={() => setSel(new Set(list.map(([k]) => k)))}>
                เลือกทั้งหมด {num(list.length)} คลิปในรายการนี้
              </button>
            )}
            <button className="font-medium text-muted hover:text-text" onClick={() => setSel(new Set())}>ล้างที่เลือก</button>
          </div>
        )}

        {!view.length ? (
          <EmptyState title={show === "todo" ? "เปิดป้ายครบทุกคลิปแล้ว" : "ไม่มีคลิปในรายการนี้"} />
        ) : (
          <>
            {/* mobile: cards */}
            <ul className="divide-y divide-line md:hidden">
              <li className="flex items-center gap-3 bg-subtle px-4 py-2.5 text-sm">
                <button className="flex items-center gap-3 font-medium" onClick={togglePage}>
                  <Box on={pageAllSel} part={!pageAllSel && view.some(([k]) => sel.has(k))} />
                  {pageAllSel ? "ไม่เลือกหน้านี้" : `เลือก ${num(view.length)} คลิปในหน้านี้`}
                </button>
              </li>
              {view.map(([k, p]) => (
                <li key={k} className={`flex items-start gap-3 p-4 ${sel.has(k) ? "bg-primary-soft" : ""}`}>
                  <button onClick={() => toggleRow(k)} aria-label="เลือกคลิปนี้" className="-m-2 p-2 pt-5"><Box on={sel.has(k)} /></button>
                  <div className="min-w-0 flex-1">
                    <Link href={`/p/${b.page.id}/post/${k}`} className="flex gap-3">
                      <Thumb src={p.picture} type={p.type} size={56} />
                      <div className="min-w-0 flex-1">
                        <div className="line-clamp-2 text-sm font-medium leading-snug">{title(k)}</div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                          <TypeBadge type={p.type} />{thDate(p.createdTime)}
                          {b.latest[k] ? <span className="num">· {compact(b.latest[k].views)} วิว</span> : null}
                        </div>
                      </div>
                    </Link>
                    <div className="mt-2.5 flex items-center justify-end gap-2">
                      {p.permalink && !secret && fbLink(p.permalink)}
                      <AiLabelToggle pageId={b.page.id} postId={p.id} on={!!labels[k]} onChange={(v) => flipOne(k, v)} />
                    </div>
                  </div>
                </li>
              ))}
            </ul>

            {/* desktop: table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-sm">
                <thead className="bg-subtle text-xs font-medium text-muted">
                  <tr className="border-b border-line">
                    <th className="w-12 px-4 py-3 text-left">
                      <button onClick={togglePage} aria-label={pageAllSel ? "ไม่เลือกหน้านี้" : "เลือกทั้งหน้า"} className="flex">
                        <Box on={pageAllSel} part={!pageAllSel && view.some(([k]) => sel.has(k))} />
                      </button>
                    </th>
                    <th className="w-10 px-2 py-3 text-left font-medium">#</th>
                    <th className="min-w-[280px] px-3 py-3 text-left font-medium">{th("title", "โพสต์")}</th>
                    <th className="px-3 py-3 text-left font-medium">{th("type", "ประเภท")}</th>
                    <th className="px-3 py-3 text-left font-medium">{th("created", "วันที่โพสต์ (เวลาไทย)")}</th>
                    <th className="px-3 py-3 text-right font-medium">{th("views", "ยอดดูรวม", "right")}</th>
                    <th className="px-3 py-3 text-left font-medium">{th("label", "ป้าย AI")}</th>
                    <th className="w-12 px-3 py-3" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {view.map(([k, p], i) => (
                    <tr key={k} onClick={() => toggleRow(k)}
                      className={`group cursor-pointer transition-colors ${sel.has(k) ? "bg-primary-soft" : "hover:bg-hover"}`}>
                      <td className="px-4 py-2.5"><Box on={sel.has(k)} /></td>
                      <td className="num whitespace-nowrap px-2 py-2.5 text-xs text-faint">{(page - 1) * PAGE_SIZE + i + 1}</td>
                      <td className="px-3 py-2.5">
                        <Link href={`/p/${b.page.id}/post/${k}`} onClick={(e) => e.stopPropagation()} className="flex max-w-[420px] items-center gap-3">
                          <Thumb src={p.picture} type={p.type} size={42} />
                          <span className="truncate font-medium transition-colors group-hover:text-primary-text">{title(k)}</span>
                        </Link>
                      </td>
                      <td className="px-3 py-2.5"><TypeBadge type={p.type} /></td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-muted">{thDate(p.createdTime)}</td>
                      <td className="num whitespace-nowrap px-3 py-2.5 text-right">{b.latest[k] ? compact(b.latest[k].views) : "–"}</td>
                      <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
                        <AiLabelToggle pageId={b.page.id} postId={p.id} on={!!labels[k]} onChange={(v) => flipOne(k, v)} />
                      </td>
                      <td className="px-3 py-2.5">{p.permalink && !secret && fbLink(p.permalink)}</td>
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
            แสดง <b className="num text-text">{list.length ? (page - 1) * PAGE_SIZE + 1 : 0}–{Math.min(page * PAGE_SIZE, list.length)}</b> จาก <b className="num text-text">{list.length}</b>
          </span>
          <div className="flex items-center gap-1">
            <button className="btn btn-icon h-8 w-8" disabled={page <= 1} onClick={() => patch({ page: page - 1 > 1 ? String(page - 1) : null })} aria-label="หน้าก่อน"><ChevronLeft size={16} /></button>
            {Array.from({ length: pages }, (_, i) => i + 1).filter((n) => n === 1 || n === pages || Math.abs(n - page) <= 1).map((n, i, arr) => (
              <span key={n} className="flex items-center">
                {i > 0 && n - arr[i - 1] > 1 && <span className="px-1 text-faint">…</span>}
                <button onClick={() => patch({ page: n > 1 ? String(n) : null })}
                  className={`num h-8 min-w-8 rounded-lg px-2 text-[13px] font-medium transition-colors ${n === page ? "bg-text text-bg" : "hover:bg-hover hover:text-text"}`}>{n}</button>
              </span>
            ))}
            <button className="btn btn-icon h-8 w-8" disabled={page >= pages} onClick={() => patch({ page: String(page + 1) })} aria-label="หน้าถัดไป"><ChevronRight size={16} /></button>
          </div>
        </div>
      </section>

      {sel.size > 0 && (
        <div className="sticky bottom-3 z-20 flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface p-3 shadow-[var(--shadow-pop)]">
          <span className="text-sm">เลือก <b className="num">{num(sel.size)}</b> คลิป</span>
          <button className="btn btn-icon ml-auto h-9 w-9 sm:order-last sm:ml-0" onClick={() => setSel(new Set())} aria-label="ล้างที่เลือก"><X size={16} /></button>
          <div className="flex w-full gap-2 sm:ml-auto sm:w-auto">
            <button className="btn h-10 flex-1 sm:flex-none" disabled={saving} onClick={() => applyBulk(false)}>ปิดป้าย AI</button>
            <button className="btn btn-primary h-10 flex-1 sm:flex-none" disabled={saving} onClick={() => applyBulk(true)}>
              <Check size={15} />{saving ? "กำลังส่งไป Facebook…" : "เปิดป้าย AI"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const Box = ({ on, part }: { on: boolean; part?: boolean }) => (
  <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
    on || part ? "border-primary bg-primary text-primary-ink" : "border-line bg-surface"}`}>
    {on ? <Check size={13} strokeWidth={3} /> : part ? <span className="h-0.5 w-2.5 rounded bg-current" /> : null}
  </span>
);
