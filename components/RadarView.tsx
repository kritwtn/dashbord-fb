import { CalendarCheck, Check, ExternalLink, Plus, Radar, Search, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { num } from "@/lib/format";
import { usePathname, useRouter, useSearchParams } from "@/lib/nav";
import {
  BUCKETS, bucketOf, daysUntil, deleteRadar, newRadarId, RADAR_CATS, RADAR_STAGES, saveRadar, SCORE_KEYS, scoreOf, thaiToday,
  engineOf, FIRST_MOVER, RADAR_ENGINES, type Bucket, type RadarEngine, type RadarItem, type RadarStage,
} from "@/lib/radar";
import { Drawer } from "./Drawer";
import { useToast } from "./Toast";
import { progress } from "./TopProgress";
import { EmptyState, SortHeader } from "./ui";

/** "24 ธ.ค. 69" (Thai calendar year, short) */
const thDay = (day: string) =>
  new Date(day + "T00:00:00Z").toLocaleDateString("th-TH", { timeZone: "UTC", day: "numeric", month: "short", year: "2-digit" });
/** when the topic was saved: "26 ธ.ค. 69 14:05" (Bangkok time) */
const addedText = (ms?: number) => ms ? new Date(ms).toLocaleString("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—";
const CAT = Object.fromEntries(RADAR_CATS) as Record<string, string>;
const STAGE = Object.fromEntries(RADAR_STAGES) as Record<string, string>;
const BUCKET = Object.fromEntries(BUCKETS.map(([k, l, h]) => [k, { label: l, hint: h }])) as Record<Bucket, { label: string; hint: string }>;
const THAI = { yes: "เห็นในไทย", partial: "เห็นบางส่วน", no: "ไม่เห็นในไทย" } as const;
/** urgency colours: orange = do it now, amber = start preparing, blue = plan, grey = just watch */
const BUCKET_STYLE: Record<Bucket, string> = {
  now: "bg-[#ea580c] text-white font-semibold",
  soon: "urg-soon",
  plan: "urg-plan",
  watch: "bg-subtle text-muted",
  later: "bg-subtle text-faint",
  anytime: "bg-primary-soft text-primary-text",
  past: "bg-subtle text-faint line-through",
};
const BUCKET_DOT: Record<Bucket, string> = {
  now: "bg-[#ea580c]", soon: "bg-[#f59e0b]", plan: "bg-[#3b82f6]", watch: "bg-[#9ca3af]", later: "bg-[#d1d5db]", anytime: "bg-primary", past: "bg-[#d1d5db]",
};
const BUCKET_TAG: Partial<Record<Bucket, string>> = { now: "ด่วน", soon: "เตรียม" };
const Urgency = ({ b, text }: { b: Bucket; text: string }) => (
  <span className={`badge whitespace-nowrap ${BUCKET_STYLE[b]}`}>{BUCKET_TAG[b] ? `${BUCKET_TAG[b]} · ${text}` : text}</span>
);
const STAGES_FILTER = [["open", "ยังไม่ทำ"], ["posted", "ทำแล้ว"], ["skip", "ข้าม"], ["all", "ทั้งหมด"]] as const;
type SortKey = "date" | "score" | "title" | "post" | "added";

const blank = (): RadarItem => ({
  id: newRadarId(), title: "", cat: "astro", date: thaiToday(), place: "", thai: "no", confirmed: true,
  scores: { visual: 5, rarity: 5, curiosity: 5, viral: 5, map: 5, timely: 5 }, stage: "idea", leadDays: 3,
  createdAt: Date.now(), updatedAt: Date.now(),
});

const ENGINE = Object.fromEntries(RADAR_ENGINES.map(([k, l]) => [k, l])) as Record<RadarEngine, string>;
const SAT = ["ยังไม่พบใครทำ", "มีข้อมูลกระจาย ยังไม่มีคลิป", "มีคนทำบ้าง", "หลายเพจทำแล้ว", "ทำกันแพร่หลาย", "แทบทุกเพจทำแล้ว"];

const whenLabel = (it: RadarItem, today: string) => {
  if (it.evergreen) return "ทำได้ตลอด";
  const d = daysUntil(it.date, today);
  const end = daysUntil(it.dateEnd || it.date, today);
  if (d > 1) return `อีก ${num(d)} วัน`;
  if (d === 1) return "พรุ่งนี้";
  if (d === 0) return "วันนี้";
  return end >= 0 ? "กำลังเกิดอยู่" : `ผ่านมา ${num(-end)} วัน`;
};
const dateText = (it: RadarItem) => it.evergreen ? "ไม่ผูกกับวันที่" : (it.dateEnd && it.dateEnd !== it.date ? `${thDay(it.date)} – ${thDay(it.dateEnd)}` : thDay(it.date));
/** day the clip should be out by */
const postBy = (it: RadarItem) => {
  const d = new Date(`${it.date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - (it.leadDays ?? 0));
  return d.toISOString().slice(0, 10);
};

/** Upcoming natural phenomena saved as clip ideas, ranked by score and urgency. */
export function RadarView({ items: initial }: { items: RadarItem[] }) {
  const sp = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const toast = useToast();
  const today = thaiToday();
  const [items, setItems] = useState(initial);
  const [edit, setEdit] = useState<RadarItem | null>(null);
  // rows ticked on this visit stay in the list, so a mis-tap can be undone right there
  const [sel, setSel] = useState<Set<string>>(new Set());
  const toggleSel = (id: string) => setSel((x) => { const n = new Set(x); n.has(id) ? n.delete(id) : n.add(id); return n; });

  // events that are over drop out of the page (kept in the database so the 12-hour search won't add them again)
  const when = (BUCKETS.map(([k]) => k) as string[]).find((k) => k !== "past" && k === sp.get("when")) ?? "upcoming";
  const cat = RADAR_CATS.some(([c]) => c === sp.get("cat")) ? sp.get("cat")! : "all";
  const vis = (["yes", "some", "no"] as const).find((v) => v === sp.get("th")) ?? "all";
  // "เห็นในไทย" only makes sense for things you look at in the sky/nature; news, trends and guides always pass
  const visOk = (it: RadarItem) => vis === "all" || (vis === "some" ? it.thai !== "no" : it.thai === vis);
  // "ทำได้ตลอด" topics have no date; this lets them be shown alone or hidden
  const ev = (["dated", "ever"] as const).find((v) => v === sp.get("ev")) ?? "all";
  const evOk = (it: RadarItem) => ev === "all" || (ev === "ever" ? !!it.evergreen : !it.evergreen);
  const engine = (RADAR_ENGINES.map(([k]) => k) as string[]).find((k) => k === sp.get("eng")) ?? "all";
  const stage = STAGES_FILTER.some(([s]) => s === sp.get("stage")) ? sp.get("stage")! : "open";
  const urlQ = sp.get("q") ?? "";
  const [q, setQ] = useState(urlQ);
  useEffect(() => setQ(urlQ), [urlQ]);
  const [sortKey, sortDir] = (sp.get("sort") ?? "score-desc").split("-") as [SortKey, "asc" | "desc"];
  const patch = (p: Record<string, string | null>) => {
    const n = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(p)) v == null ? n.delete(k) : n.set(k, v);
    router.replace(n.toString() ? `${pathname}?${n}` : pathname);
    progress.pulse();
  };
  useEffect(() => {
    if (q === urlQ) return;
    const t = setTimeout(() => patch({ q: q || null }), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const withBucket = useMemo(() => items.map((it) => ({ it, b: bucketOf(it, today), s: scoreOf(it) })), [items, today]);
  const stageOk = (s: RadarStage) => stage === "all" || (stage === "open" ? s === "idea" || s === "making" : s === stage);
  const base = withBucket.filter(({ it }) => stageOk(it.stage) && (cat === "all" || it.cat === cat) && (engine === "all" || engineOf(it) === engine) && visOk(it) && evOk(it));
  const counts = Object.fromEntries(BUCKETS.map(([k]) => [k, base.filter((x) => x.b === k).length])) as Record<Bucket, number>;
  const needle = q.trim().toLowerCase();
  const hit = (it: RadarItem) => [it.title, it.place, it.why, it.hook, it.note, it.relatedTo, it.inspiredBy?.name].some((s) => s?.toLowerCase().includes(needle));
  // typing a search looks through every upcoming topic, whatever the filters say, so nothing is ever "missing"
  const list = (needle ? withBucket.filter(({ it, b }) => b !== "past" && hit(it))
    : base.filter(({ b }) => b !== "past" && (when === "upcoming" || b === when)))
    .sort((x, y) => {
      const d = sortDir === "asc" ? 1 : -1;
      if (sortKey === "score") return (x.s - y.s) * d || x.it.date.localeCompare(y.it.date);
      if (sortKey === "title") return x.it.title.localeCompare(y.it.title, "th") * d;
      if (sortKey === "added") return ((x.it.createdAt ?? 0) - (y.it.createdAt ?? 0)) * d;
      if (sortKey === "post") return postBy(x.it).localeCompare(postBy(y.it)) * d;
      return x.it.date.localeCompare(y.it.date) * d;
    });
  const openNow = withBucket.filter(({ it, b }) => b !== "past" && (it.stage === "idea" || it.stage === "making"));
  const engCount = (e: string) => openNow.filter(({ it }) => engineOf(it) === e).length;
  const allUpcoming = withBucket.filter(({ it, b }) => b !== "past" && (it.stage === "idea" || it.stage === "making")).length;

  const persist = async (it: RadarItem) => {
    const prev = items;
    setItems((xs) => (xs.some((x) => x.id === it.id) ? xs.map((x) => (x.id === it.id ? it : x)) : [...xs, it]));
    try {
      await saveRadar(it);
    } catch (e: any) {
      setItems(prev);
      toast({ kind: "error", title: "บันทึกไม่สำเร็จ", detail: e.message });
      throw e;
    }
  };
  // a topic whose new status no longer fits the current filter leaves the list right away
  const setStage = (it: RadarItem, s: RadarStage, quiet = false) => {
    if (!quiet && !stageOk(s)) toast({ kind: "success", title: `ย้าย “${it.title.slice(0, 40)}” ไปที่ “${STAGE[s]}”` });
    persist({ ...it, stage: s, doneAt: s === "posted" ? Date.now() : undefined, updatedAt: Date.now() }).catch(() => {});
  };
  const bulkStage = (s: RadarStage) => {
    const picked = items.filter((it) => sel.has(it.id) && it.stage !== s);
    picked.forEach((it) => setStage(it, s, true));
    toast({ kind: "success", title: `ตั้ง ${sel.size} หัวข้อเป็น “${STAGE[s]}”` });
    setSel(new Set());
  };
  const remove = async (it: RadarItem) => {
    if (!confirm(`ลบ "${it.title}" ?`)) return;
    try {
      await deleteRadar(it.id);
      setItems((xs) => xs.filter((x) => x.id !== it.id));
      setEdit(null);
      toast({ kind: "success", title: "ลบหัวข้อแล้ว" });
    } catch (e: any) {
      toast({ kind: "error", title: "ลบไม่สำเร็จ", detail: e.message });
    }
  };

  const th = (k: SortKey, label: string, align: "left" | "right" = "left") => (
    <SortHeader label={label} align={align} active={sortKey === k} dir={sortDir}
      onSort={(dir) => patch({ sort: `${k}-${dir}` === "score-desc" ? null : `${k}-${dir}` })} />
  );
  const filtered = when !== "upcoming" || engine !== "all" || vis !== "all" || ev !== "all" || cat !== "all" || stage !== "open" || !!q;

  return (
    <div className="fade-in mx-auto max-w-[1280px] space-y-5 px-4 pb-12 pt-6 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">เรดาร์หัวข้อ</h1>
          <p className="mt-1 text-sm text-muted">หัวข้อที่กำลังจะเกิดหรือกำลังเป็นกระแส (ธรรมชาติ ข่าว กระแส ไกด์) เก็บไว้ทำคลิป · วันเวลาเป็นเวลาไทย · ใช้ร่วมกันทุกเพจ</p>
        </div>
        <button className="btn btn-primary h-10" onClick={() => setEdit(blank())}><Plus size={16} />เพิ่มหัวข้อ</button>
      </div>

      {/* urgency buckets double as the time filter */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {BUCKETS.filter(([k]) => k !== "past").map(([k, label, hint]) => (
          <button key={k} onClick={() => patch({ when: when === k ? null : k })}
            className={`card px-4 py-3 text-left transition-colors ${when === k ? "ring-2 ring-primary" : "hover:bg-hover"}`}>
            <div className="flex items-center gap-1.5 text-xs text-muted"><span className={`h-2.5 w-2.5 shrink-0 rounded-full ${BUCKET_DOT[k]}`} />{label}{hint && ` · ${hint}`}</div>
            <div className="num mt-0.5 text-2xl font-semibold">{counts[k]}</div>
          </button>
        ))}
      </div>

      {/* three engines: target share 30 / 50 / 20 */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <button onClick={() => patch({ eng: null })} className={`card px-4 py-3 text-left transition-colors ${engine === "all" ? "ring-2 ring-primary" : "hover:bg-hover"}`}>
          <div className="text-xs text-muted">ทุกแบบ</div>
          <div className="num mt-0.5 text-2xl font-semibold">{openNow.length}</div>
        </button>
        {RADAR_ENGINES.map(([k, label, target]) => {
          const n = engCount(k);
          const pct = openNow.length ? Math.round((n / openNow.length) * 100) : 0;
          return (
            <button key={k} onClick={() => patch({ eng: engine === k ? null : k })}
              className={`card px-4 py-3 text-left transition-colors ${engine === k ? "ring-2 ring-primary" : "hover:bg-hover"}`}>
              <div className="text-xs text-muted">{label}</div>
              <div className="mt-0.5 flex items-baseline gap-2">
                <span className="num text-2xl font-semibold">{n}</span>
                <span className="text-xs text-muted">{pct}% · เป้า {target}%</span>
              </div>
            </button>
          );
        })}
      </div>

      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
          <div className="no-scrollbar -mx-1 flex max-w-full gap-1 overflow-x-auto px-1">
            {[["all", "ทุกหมวด"] as const, ...RADAR_CATS].map(([c, label]) => (
              <button key={c} onClick={() => patch({ cat: c === "all" ? null : c })}
                className={`inline-flex h-9 shrink-0 items-center rounded-lg px-3 text-[13px] font-medium transition-colors sm:h-8 ${
                  cat === c ? "bg-text text-bg" : "text-muted hover:bg-hover hover:text-text"}`}>{label}</button>
            ))}
          </div>
          <div className="seg ml-auto" aria-label="สถานะงาน">
            {STAGES_FILTER.map(([s, label]) => (
              <button key={s} data-active={stage === s} onClick={() => patch({ stage: s === "open" ? null : s })}>{label}</button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5">
          <div className="relative min-w-0 flex-1 basis-full sm:basis-auto sm:max-w-xs">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
            <input className="input w-full pl-9 pr-8" placeholder="ค้นหาทุกหัวข้อ เช่น แคนาดา…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="ค้นหา" />
            {q && <button className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-faint hover:text-text" onClick={() => { setQ(""); patch({ q: null }); }} aria-label="ล้างคำค้น"><X size={14} /></button>}
          </div>
          <select className="input h-9 w-auto text-[13px]" aria-label="เห็นในไทย" value={vis === "yes" ? "some" : vis}
            title="ใช้กับปรากฏการณ์ธรรมชาติ ว่ามองเห็นจากไทยไหม"
            onChange={(e) => patch({ th: e.target.value === "all" ? null : e.target.value })}>
            <option value="all">เห็นในไทย: ทั้งหมด</option>
            <option value="some">เห็นในไทย</option>
            <option value="no">ไม่เห็นในไทย</option>
          </select>
          <select className="input h-9 w-auto text-[13px]" aria-label="วันที่" value={ev}
            onChange={(e) => patch({ ev: e.target.value === "all" ? null : e.target.value })}>
            <option value="all">วันที่: ทั้งหมด</option>
            <option value="dated">มีวันที่</option>
            <option value="ever">ทำได้ตลอด</option>
          </select>
          {filtered && <button className="text-sm font-medium text-muted hover:text-text" onClick={() => { setQ(""); patch({ q: null, when: null, cat: null, stage: null, th: null, eng: null, ev: null }); }}>ล้างตัวกรอง</button>}
          <span className="ml-auto text-sm text-muted"><b className="num text-text">{list.length}</b> หัวข้อ
            {!needle && filtered && allUpcoming > list.length && <> · ซ่อนอยู่ {allUpcoming - list.length} <button className="font-medium text-primary-text hover:underline" onClick={() => { setQ(""); patch({ q: null, when: null, cat: null, stage: null, th: null, eng: null, ev: null }); }}>แสดงทั้งหมด</button></>}
          </span>
        </div>

        {!list.length ? (
          <EmptyState title={needle ? `ไม่พบ “${q}”` : "ไม่มีหัวข้อในรายการนี้"} hint={filtered ? "ลองกด “ล้างตัวกรอง”" : "กด “เพิ่มหัวข้อ” เพื่อบันทึกเหตุการณ์ใหม่"} />
        ) : (
          <>
            <ul className="divide-y divide-line md:hidden">
              {list.map(({ it, b, s }) => (
                <li key={it.id} className={`p-4 ${it.stage === "posted" ? "opacity-60" : ""}`} onClick={() => setEdit(it)}>
                  <div className="flex items-start gap-3">
                    <SelectBox on={sel.has(it.id)} onClick={() => toggleSel(it.id)} />
                    <Score s={s} />
                    <div className="min-w-0 flex-1">
                      <div className={`text-sm font-medium leading-snug ${it.stage === "posted" ? "line-through" : ""}`}>{it.title}</div>
                      {it.question && <div className="mt-0.5 text-xs text-primary-text">? {it.question}</div>}
                      <div className="mt-0.5 text-xs text-muted">{it.relatedTo && <span className="text-primary-text">↳ {it.relatedTo} · </span>}{it.place}{it.inspiredBy && <> · <PageTag p={it.inspiredBy} /></>}</div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                        <Urgency b={b} text={whenLabel(it, today)} />
                        <span className="text-muted">{dateText(it)}</span>
                        <span className="text-muted">· เพิ่ม {addedText(it.createdAt)}</span>
                        {!it.confirmed && <span className="badge bg-subtle text-muted">คาดการณ์</span>}
                      </div>
                      <div className="mt-1 text-xs text-muted">{ENGINE[engineOf(it)]}{it.saturation != null && ` · ซ้ำ ${it.saturation}/5`} · {it.evergreen ? "ทำได้ตลอด" : `ควรโพสต์ภายใน ${thDay(postBy(it))}`}</div>
                    </div>
                    <StageSelect v={it.stage} onChange={(v) => setStage(it, v)} />
                  </div>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-sm">
                <thead className="bg-subtle text-xs font-medium text-muted">
                  <tr className="border-b border-line">
                    <th className="w-16 whitespace-nowrap px-4 py-3 text-left font-medium">
                      <SelectBox on={list.length > 0 && list.every(({ it }) => sel.has(it.id))} label="เลือกทั้งหมดในรายการนี้"
                        onClick={() => setSel((x) => list.every(({ it }) => x.has(it.id)) ? new Set() : new Set(list.map(({ it }) => it.id)))} />
                    </th>
                    <th className="w-16 px-3 py-3 text-left">{th("score", "คะแนน")}</th>
                    <th className="min-w-[260px] px-3 py-3 text-left">{th("title", "เหตุการณ์")}</th>
                    <th className="px-3 py-3 text-left">{th("date", "วันที่เกิด (ไทย)")}</th>
                    <th className="px-3 py-3 text-left">{th("post", "ควรโพสต์ภายใน")}</th>
                    <th className="px-3 py-3 text-left font-medium">หมวด</th>
                    <th className="px-3 py-3 text-left font-medium">ไทย</th>
                    <th className="px-3 py-3 text-left">{th("added", "เพิ่มเมื่อ")}</th>
                    <th className="px-3 py-3 text-left font-medium">สถานะงาน</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {list.map(({ it, b, s }) => (
                    <tr key={it.id} onClick={() => setEdit(it)} className={`group cursor-pointer transition-colors hover:bg-hover ${it.stage === "posted" ? "opacity-60" : ""}`}>
                      <td className="px-4 py-2.5"><SelectBox on={sel.has(it.id)} onClick={() => toggleSel(it.id)} /></td>
                      <td className="px-3 py-2.5"><Score s={s} /></td>
                      <td className="px-3 py-2.5">
                        <div className={`font-medium transition-colors group-hover:text-primary-text ${it.stage === "posted" ? "line-through" : ""}`}>{it.title}</div>
                        {it.question && <div className="mt-0.5 max-w-[460px] text-xs text-primary-text">? {it.question}</div>}
                        <div className="mt-0.5 max-w-[420px] truncate text-xs text-muted">{it.relatedTo && <span className="text-primary-text">↳ {it.relatedTo} · </span>}{it.place}{it.inspiredBy && <> · <PageTag p={it.inspiredBy} /></>}</div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        <div>{dateText(it)}</div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-xs">
                          <Urgency b={b} text={whenLabel(it, today)} />
                          {!it.confirmed && <span className="badge bg-subtle text-muted">คาดการณ์</span>}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-muted">{it.evergreen ? "ได้ตลอด" : thDay(postBy(it))}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-muted">
                        <div>{CAT[it.cat]}</div>
                        <div className="mt-0.5 text-xs">{ENGINE[engineOf(it)]}{it.saturation != null && ` · ซ้ำ ${it.saturation}/5`}</div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-muted">{THAI[it.thai]}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-xs text-muted">{addedText(it.createdAt)}</td>
                      <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}><StageSelect v={it.stage} onChange={(v) => setStage(it, v)} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {edit && <Editor key={edit.id} item={edit} isNew={!items.some((x) => x.id === edit.id)} onClose={() => setEdit(null)}
        onSave={async (it) => { await persist(it); setEdit(null); toast({ kind: "success", title: "บันทึกหัวข้อแล้ว" }); }}
        onDelete={remove} />}
      {sel.size > 0 && (
        <div className="fixed inset-x-0 bottom-4 z-40 flex justify-center px-4">
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface px-4 py-3 shadow-[var(--shadow-pop)]">
            <span className="text-sm font-medium">เลือก {sel.size} หัวข้อ · ตั้งเป็น</span>
            {RADAR_STAGES.map(([k, l]) => (
              <button key={k} className={`btn h-8 ${k === "posted" ? "btn-primary" : ""}`} onClick={() => bulkStage(k)}>{l}</button>
            ))}
            <button className="btn btn-ghost h-8 text-muted" onClick={() => setSel(new Set())}>ยกเลิก</button>
          </div>
        </div>
      )}
    </div>
  );
}

const SelectBox = ({ on, onClick, label }: { on: boolean; onClick: () => void; label?: string }) => (
  <button onClick={(e) => { e.stopPropagation(); onClick(); }} aria-pressed={on} aria-label={label ?? (on ? "ยกเลิกการเลือก" : "เลือกหัวข้อนี้")}
    title={label ?? (on ? "ยกเลิกการเลือก" : "เลือก แล้วตั้งสถานะด้านล่าง")} className="-m-2 shrink-0 p-2">
    <span className={`flex h-6 w-6 items-center justify-center rounded-md border-2 transition-colors ${
      on ? "border-primary bg-primary text-primary-ink" : "border-line bg-surface hover:border-primary"}`}>
      {on && <Check size={15} strokeWidth={3} />}
    </span>
  </button>
);

const Score = ({ s }: { s: number }) => (
  <span className={`num inline-flex h-9 w-11 items-center justify-center rounded-lg text-sm font-semibold ${
    s >= 8 ? "bg-primary text-primary-ink" : s >= 6.5 ? "bg-primary-soft text-primary-text" : "bg-subtle text-muted"}`}>{s.toFixed(1)}</span>
);

const StageSelect = ({ v, onChange }: { v: RadarStage; onChange: (v: RadarStage) => void }) => (
  <select className="input h-8 py-0 text-[13px]" value={v} onClick={(e) => e.stopPropagation()} onChange={(e) => onChange(e.target.value as RadarStage)} aria-label="สถานะงาน">
    {RADAR_STAGES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
  </select>
);

const Field = ({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) => (
  <label className={`block ${wide ? "col-span-2" : ""}`}>
    <span className="mb-1 block text-xs font-medium text-muted">{label}</span>
    {children}
  </label>
);

function PageTag({ p }: { p: NonNullable<RadarItem["inspiredBy"]> }) {
  const cls = "badge bg-subtle text-primary-text";
  return p.url
    ? <a href={p.url} target="_blank" rel="noreferrer" className={`${cls} hover:underline`} onClick={(e) => e.stopPropagation()}>จากเพจ {p.name}</a>
    : <span className={cls}>จากเพจ {p.name}</span>;
}

function Editor({ item, isNew, onClose, onSave, onDelete }: {
  item: RadarItem; isNew: boolean; onClose: () => void; onSave: (it: RadarItem) => Promise<void>; onDelete: (it: RadarItem) => void;
}) {
  const [f, setF] = useState(item);
  const [comp, setComp] = useState((item.competitorEvidence ?? []).map((s) => `${s.name} | ${s.url}`).join("\n"));
  const [insp, setInsp] = useState(item.inspiredBy ? [item.inspiredBy.name, item.inspiredBy.url].filter(Boolean).join(" | ") : "");
  const [src, setSrc] = useState((item.sources ?? []).map((s) => `${s.name} | ${s.url}`).join("\n"));
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof RadarItem>(k: K, v: RadarItem[K]) => setF((x) => ({ ...x, [k]: v }));
  const text = (k: "title" | "relatedTo" | "place" | "time" | "thaiNote" | "freq" | "media" | "confirmNote", label: string, wide = true) => (
    <Field label={label} wide={wide}><input className="input w-full" value={(f[k] as string) ?? ""} onChange={(e) => set(k, e.target.value)} /></Field>
  );
  const area = (k: "why" | "hook" | "note" | "question" | "differentiation", label: string) => (
    <Field label={label} wide><textarea className="input min-h-[72px] w-full py-2" value={f[k] ?? ""} onChange={(e) => set(k, e.target.value)} /></Field>
  );
  const save = async () => {
    if (!f.title.trim() || !f.date) return;
    const lines = (t: string) => t.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
      const [a, b] = l.includes("|") ? l.split("|").map((s) => s.trim()) : [l, l];
      return { name: a || b, url: b };
    });
    const sources = lines(src);
    const competitorEvidence = lines(comp);
    const [iName, iUrl] = insp.split("|").map((x) => x.trim());
    const inspiredBy = iName ? { name: iName, ...(iUrl ? { url: iUrl } : {}) } : undefined;
    setBusy(true);
    try { await onSave({ ...f, title: f.title.trim(), sources, competitorEvidence, inspiredBy, dateEnd: f.dateEnd || undefined, updatedAt: Date.now() }); } catch { setBusy(false); }
  };
  const links = (item.sources ?? []).filter((s) => /^https?:\/\//.test(s.url));

  return (
    <Drawer open onClose={onClose} title={isNew ? "เพิ่มหัวข้อ" : f.title || "หัวข้อ"} icon={<Radar size={18} className="mt-0.5 text-primary" />}
      subtitle={isNew ? "บันทึกเหตุการณ์ที่จะเอาไปทำคลิป" : `คะแนนรวม ${scoreOf(f).toFixed(1)} / 10`}
      footer={
        <div className="flex items-center gap-2">
          {!isNew && <button className="btn btn-icon h-10 w-10 text-down" onClick={() => onDelete(item)} aria-label="ลบหัวข้อ" title="ลบหัวข้อ"><Trash2 size={16} /></button>}
          <button className="btn ml-auto h-10" onClick={onClose}>ยกเลิก</button>
          <button className="btn btn-primary h-10" disabled={busy || !f.title.trim() || !f.date} onClick={save}>{busy ? "กำลังบันทึก…" : "บันทึก"}</button>
        </div>
      }>
      <div className="space-y-5 p-5">
        {!isNew && links.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {links.map((s) => (
              <a key={s.url} href={s.url} target="_blank" rel="noreferrer" className="btn h-8 text-xs"><ExternalLink size={13} />{s.name}</a>
            ))}
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          {text("title", "ชื่อเหตุการณ์")}
          <Field label="แบบ (เครื่องยนต์)">
            <select className="input w-full" value={engineOf(f)} onChange={(e) => set("engine", e.target.value as RadarEngine)}>
              {RADAR_ENGINES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </Field>
          <Field label="ผูกกับวันที่ไหม">
            <div className="seg">
              <button type="button" data-active={!f.evergreen} onClick={() => set("evergreen", false)}>มีวันที่</button>
              <button type="button" data-active={!!f.evergreen} onClick={() => set("evergreen", true)}>ทำได้ตลอด</button>
            </div>
          </Field>
          {area("question", "คำถามหลักของคลิป (คำถามที่คนไม่เคยคิดจะถาม)")}
          <Field label="หมวด">
            <select className="input w-full" value={f.cat} onChange={(e) => set("cat", e.target.value as RadarItem["cat"])}>
              {RADAR_CATS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </Field>
          <Field label="สถานะงาน">
            <select className="input w-full" value={f.stage} onChange={(e) => set("stage", e.target.value as RadarStage)}>
              {RADAR_STAGES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </Field>
          <Field label="วันที่เริ่ม (ไทย)"><input type="date" className="input w-full" value={f.date} onChange={(e) => set("date", e.target.value)} /></Field>
          <Field label="ถึงวันที่ (ถ้าเป็นช่วง)"><input type="date" className="input w-full" value={f.dateEnd ?? ""} onChange={(e) => set("dateEnd", e.target.value)} /></Field>
          {text("time", "เวลา (เวลาไทย UTC+7)")}
          {text("place", "สถานที่ / ประเทศ")}
          {text("relatedTo", "เกี่ยวเนื่องกับเรื่อง (ถ้ามี) เช่น สงกรานต์ 2027")}
          <Field label="ได้ไอเดียจากเพจ (ชื่อ | ลิงก์)" wide><input className="input w-full" value={insp} onChange={(e) => setInsp(e.target.value)} placeholder="Geoglobetales | https://www.facebook.com/..." /></Field>
          <Field label="เห็นจากไทยไหม">
            <select className="input w-full" value={f.thai} onChange={(e) => set("thai", e.target.value as RadarItem["thai"])}>
              {Object.entries(THAI).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </Field>
          <Field label="ควรโพสต์ก่อนกี่วัน">
            <input type="number" min={0} className="input w-full" value={f.leadDays ?? 0} onChange={(e) => set("leadDays", Math.max(0, Number(e.target.value) || 0))} />
          </Field>
          {text("thaiNote", "รายละเอียดการมองเห็นในไทย")}
          {text("freq", "เกิดบ่อยแค่ไหน")}
          <Field label="สถานะวันที่" wide>
            <div className="seg">
              <button type="button" data-active={f.confirmed} onClick={() => set("confirmed", true)}>ยืนยันแล้ว</button>
              <button type="button" data-active={!f.confirmed} onClick={() => set("confirmed", false)}>คาดการณ์ / ยังไม่ยืนยัน</button>
            </div>
          </Field>
          {text("confirmNote", "หมายเหตุความน่าเชื่อถือ")}
          {area("why", "ทำไมน่าสนใจ")}
          {text("media", "ภาพ/วิดีโอจริงหาได้จากไหน")}
          {area("hook", "Hook / ชื่อคลิป")}
          <Field label="ความซ้ำในไทย (0–5)">
            <select className="input w-full" value={f.saturation ?? ""} onChange={(e) => set("saturation", e.target.value === "" ? undefined : Number(e.target.value))}>
              <option value="">ยังไม่ตรวจ</option>
              {SAT.map((l, i) => <option key={i} value={i}>{i} · {l}</option>)}
            </select>
          </Field>
          <Field label="โอกาสเป็นคนแรก">
            <select className="input w-full" value={f.firstMover ?? ""} onChange={(e) => set("firstMover", (e.target.value || undefined) as RadarItem["firstMover"])}>
              <option value="">ยังไม่ประเมิน</option>
              {FIRST_MOVER.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </Field>
          <Field label={`ความใหม่ของมุม (1–10): ${f.originality ?? "-"}`} wide>
            <input type="range" min={1} max={10} value={f.originality ?? 5} className="w-full accent-[var(--color-primary)]" onChange={(e) => set("originality", Number(e.target.value))} />
          </Field>
          {area("differentiation", "มุมของเราต่างจากที่มีอยู่ตรงไหน")}
          <Field label="เนื้อหาที่มีคนทำแล้ว (บรรทัดละ 1: ชื่อ | URL)" wide>
            <textarea className="input min-h-[60px] w-full py-2 font-mono text-xs" value={comp} onChange={(e) => setComp(e.target.value)} />
          </Field>
          {area("note", "โน้ต")}
          <Field label="แหล่งอ้างอิง (บรรทัดละ 1: ชื่อ | URL)" wide>
            <textarea className="input min-h-[72px] w-full py-2 font-mono text-xs" value={src} onChange={(e) => setSrc(e.target.value)} />
          </Field>
        </div>
        <div>
          <div className="mb-2 flex items-baseline justify-between">
            <span className="text-xs font-medium text-muted">คะแนน 1–10</span>
            <span className="text-sm">รวม <b className="num">{scoreOf(f).toFixed(1)}</b></span>
          </div>
          <div className="space-y-2">
            {SCORE_KEYS.map(([k, l]) => (
              <label key={k} className="flex items-center gap-3 text-sm">
                <span className="w-28 shrink-0 text-muted">{l}</span>
                <input type="range" min={1} max={10} value={f.scores[k]} className="flex-1 accent-[var(--color-primary)]"
                  onChange={(e) => set("scores", { ...f.scores, [k]: Number(e.target.value) })} />
                <span className="num w-6 text-right font-medium">{f.scores[k]}</span>
              </label>
            ))}
          </div>
        </div>
      </div>
    </Drawer>
  );
}
