import { ExternalLink, RefreshCw } from "lucide-react";
import { useState } from "react";
import { fetchScheduled, type Scheduled } from "@/lib/fb";
import { useData } from "@/lib/useData";
import { Thumb, useSecret } from "./Secret";
import { EmptyState, ErrorState, TypeBadge } from "./ui";

const dayKey = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });
const dayLabel = (iso: string) =>
  new Date(iso).toLocaleDateString("th-TH", { timeZone: "Asia/Bangkok", weekday: "long", day: "numeric", month: "short" });
const timeLabel = (iso: string) =>
  new Date(iso).toLocaleTimeString("th-TH", { timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit" }) + " น.";

function countdown(iso: string, now: number) {
  const m = Math.round((Date.parse(iso) - now) / 60000);
  if (m <= 0) return "ถึงเวลาแล้ว";
  if (m < 60) return `อีก ${m} นาที`;
  const h = Math.floor(m / 60);
  if (h < 24) return `อีก ${h} ชม.${m % 60 ? ` ${m % 60} นาที` : ""}`;
  const d = Math.floor(h / 24);
  return `อีก ${d} วัน${h % 24 ? ` ${h % 24} ชม.` : ""}`;
}

const STATE: Record<string, string> = { processing: "กำลังประมวลผล", uploading: "กำลังอัปโหลด", error: "มีปัญหา" };

/** Posts / Reels waiting for their scheduled time, read live from Facebook (nothing is stored). */
export function ScheduledList({ pageId }: { pageId: string }) {
  const { on: secret } = useSecret();
  const [tick, setTick] = useState(0);
  const { data, error, loading } = useData(() => fetchScheduled(pageId), [pageId, tick]);
  const now = Date.now();
  const items = data?.items ?? [];
  const groups = new Map<string, Scheduled[]>();
  for (const it of items) groups.set(dayKey(it.at), [...(groups.get(dayKey(it.at)) ?? []), it]);

  return (
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
        <div className="text-sm text-muted">
          {loading && !data ? "กำลังดึงคิวจาก Facebook…" : <>ในคิว <b className="num text-text">{items.length}</b> รายการ · เวลาไทย</>}
        </div>
        <button className="btn ml-auto h-8 text-[13px]" onClick={() => setTick((t) => t + 1)} disabled={loading}>
          <RefreshCw size={14} className={loading ? "animate-spin" : ""} />รีเฟรช
        </button>
      </div>

      {error ? (
        <ErrorState detail={error} onRetry={() => setTick((t) => t + 1)} />
      ) : !data ? (
        <div className="space-y-3 p-4">{[0, 1, 2].map((i) => <div key={i} className="h-16 animate-pulse rounded-xl bg-subtle" />)}</div>
      ) : !items.length ? (
        <EmptyState title="ไม่มีโพสต์ที่ตั้งเวลาไว้"
          hint={data.failed.length ? `ดึงบางส่วนไม่ได้ (${data.failed.join(", ")})` : "คลิปที่ตั้งเวลาใน Facebook / Meta Business Suite จะขึ้นที่นี่"} />
      ) : (
        <div>
          {[...groups].map(([k, list]) => (
            <div key={k}>
              <div className="sticky top-0 z-[1] border-b border-line bg-subtle px-4 py-2 text-xs font-medium text-muted">
                {dayLabel(list[0].at)} · <span className="num">{list.length}</span> รายการ
              </div>
              <ul className="divide-y divide-line">
                {list.map((it, i) => (
                  <li key={it.id} className="flex items-center gap-3 px-4 py-3">
                    <div className="w-[68px] shrink-0">
                      <div className="num text-sm font-semibold">{timeLabel(it.at)}</div>
                      <div className="text-[11px] text-primary-text">{countdown(it.at, now)}</div>
                    </div>
                    <Thumb src={it.picture} type={it.kind} size={48} />
                    <div className="min-w-0 flex-1">
                      <div className="line-clamp-2 text-sm font-medium leading-snug">
                        {secret ? `คิว #${i + 1}` : it.message || "(ไม่มีข้อความ)"}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                        <TypeBadge type={it.kind === "post" ? (it.picture ? "photo" : "text") : it.kind} />
                        {it.length ? <span className="num">{Math.round(it.length)} วิ</span> : null}
                        {it.state && <span className="badge bg-subtle text-muted">{STATE[it.state] ?? it.state}</span>}
                      </div>
                    </div>
                    {it.permalink && !secret && (
                      <a href={it.permalink} target="_blank" rel="noreferrer" className="btn btn-icon h-8 w-8 shrink-0" aria-label="เปิดใน Facebook">
                        <ExternalLink size={14} />
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
