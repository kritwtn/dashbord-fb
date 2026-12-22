import { ExternalLink } from "lucide-react";
import { useMemo, useState } from "react";
import { postNumbers } from "@/lib/analytics";
import type { PageBundle } from "@/lib/data";
import { compact, num, thDate, TYPE_LABEL } from "@/lib/format";
import Link, { usePathname, useRouter, useSearchParams } from "@/lib/nav";
import { AiLabelToggle } from "./AiLabel";
import { Thumb, useSecret } from "./Secret";
import { EmptyState, TypeBadge } from "./ui";

type Show = "todo" | "done" | "all";
const STEP = 30;

/** Checklist of clips: which ones already have the AI label turned on in Facebook (recorded by hand). */
export function AiLabelView({ b }: { b: PageBundle }) {
  const { on: secret } = useSecret();
  const sp = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const [labels, setLabels] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(Object.entries(b.aiLabel).map(([k, v]) => [k, !!v?.on])));
  const [n, setN] = useState(STEP);
  // clips changed on this visit stay in the list, so a mis-tap can be undone right there
  const [touched, setTouched] = useState<Set<string>>(new Set());
  const nos = useMemo(() => postNumbers(b), [b]);
  const show = (["todo", "done", "all"] as const).find((s) => s === sp.get("show")) ?? "todo";
  const type = sp.get("type") ?? "video"; // Reels + videos by default: that's where the label matters
  const set = (k: string, v: string | null, def: string) => {
    const q = new URLSearchParams(sp.toString());
    v == null || v === def ? q.delete(k) : q.set(k, v);
    setN(STEP);
    setTouched(new Set());
    router.replace(q.toString() ? `${pathname}?${q}` : pathname);
  };

  // newest first: new clips are the ones still to do
  const all = useMemo(() => Object.entries(b.posts)
    .filter(([, p]) => type === "all" || (type === "video" ? p.type === "reel" || p.type === "video" : p.type === type))
    .sort((x, y) => y[1].createdTime.localeCompare(x[1].createdTime)), [b.posts, type]);
  const done = all.filter(([k]) => labels[k]).length;
  const list = all.filter(([k]) => show === "all" || touched.has(k) || (show === "done") === !!labels[k]);
  const types = useMemo(() => [...new Set(Object.values(b.posts).map((p) => p.type))], [b.posts]);

  return (
    <div className="fade-in mx-auto max-w-[960px] space-y-5 px-4 pb-12 pt-6 sm:px-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">ป้าย AI</h1>
        <p className="mt-1 text-sm text-muted">
          บันทึกว่าคลิปไหนเปิดป้าย AI ใน Facebook แล้ว · Facebook ไม่ให้ระบบอ่านสถานะนี้ จึงเป็นบันทึกของเราเอง
        </p>
      </div>

      <section className="card p-4 sm:p-5">
        <div className="flex items-baseline justify-between gap-3">
          <div className="text-sm text-muted">เปิดป้ายแล้ว</div>
          <div className="num text-sm"><b className="text-lg font-semibold text-text">{num(done)}</b> / {num(all.length)} คลิป</div>
        </div>
        <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-subtle">
          <div className="h-full rounded-full bg-up transition-[width]" style={{ width: `${all.length ? (done / all.length) * 100 : 0}%` }} />
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <div className="seg" aria-label="แสดง">
          <button data-active={show === "todo"} onClick={() => set("show", "todo", "todo")}>ยังไม่เปิด <span className="num opacity-70">{all.length - done}</span></button>
          <button data-active={show === "done"} onClick={() => set("show", "done", "todo")}>เปิดแล้ว <span className="num opacity-70">{done}</span></button>
          <button data-active={show === "all"} onClick={() => set("show", "all", "todo")}>ทั้งหมด</button>
        </div>
        <select className="input ml-auto" value={type} onChange={(e) => set("type", e.target.value, "video")} aria-label="ประเภทโพสต์">
          <option value="video">Reels + วิดีโอ</option>
          <option value="all">ทุกประเภท</option>
          {types.map((t) => <option key={t} value={t}>{TYPE_LABEL[t] ?? t}</option>)}
        </select>
      </div>

      <section className="card overflow-hidden">
        {!list.length ? (
          <EmptyState title={show === "todo" ? "เปิดป้ายครบทุกคลิปแล้ว" : "ยังไม่มีคลิปในรายการนี้"} />
        ) : (
          <ul className="divide-y divide-line">
            {list.slice(0, n).map(([k, p]) => (
              <li key={k} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                <Link href={`/p/${b.page.id}/post/${k}`} className="flex min-w-0 flex-1 items-center gap-3">
                  <Thumb src={p.picture} type={p.type} size={48} />
                  <div className="min-w-0 flex-1">
                    <div className="line-clamp-2 text-sm font-medium leading-snug">{secret ? `โพสต์ #${nos[k]}` : p.message || "(ไม่มีข้อความ)"}</div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                      <TypeBadge type={p.type} />{thDate(p.createdTime)}
                      {b.latest[k] ? <span className="num">· {compact(b.latest[k].views)} วิว</span> : null}
                    </div>
                  </div>
                </Link>
                {p.permalink && !secret && (
                  <a href={p.permalink} target="_blank" rel="noreferrer" className="btn btn-icon hidden h-8 w-8 sm:inline-flex" aria-label="เปิดใน Facebook" title="เปิดใน Facebook">
                    <ExternalLink size={14} />
                  </a>
                )}
                <AiLabelToggle pageId={b.page.id} postKey={k} on={!!labels[k]} onChange={(v) => { setLabels((l) => ({ ...l, [k]: v })); setTouched((t) => new Set(t).add(k)); }} />
              </li>
            ))}
          </ul>
        )}
        {list.length > n && (
          <button className="w-full border-t border-line py-3 text-sm font-medium text-primary-text hover:bg-hover" onClick={() => setN(n + STEP)}>
            ดูเพิ่ม (เหลือ {num(list.length - n)} คลิป)
          </button>
        )}
      </section>
    </div>
  );
}
