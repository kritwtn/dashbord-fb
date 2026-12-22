import { Check, Sparkles } from "lucide-react";
import { useState } from "react";
import { setAiLabels } from "@/lib/data";
import { useToast } from "./Toast";

/**
 * "ป้าย AI" switch: turns the label on/off in Facebook and records it on our side
 * (Facebook's API can't read the label back). Saving overwrites the previous value.
 */
export function AiLabelToggle({ pageId, postId, on, onChange, size = "sm" }: {
  pageId: string; postId: string; on: boolean; onChange?: (on: boolean) => void; size?: "sm" | "lg";
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const flip = async (e: React.MouseEvent) => {
    e.preventDefault(); // inside a row that links to the post
    e.stopPropagation();
    const next = !on;
    onChange?.(next); // show it right away; roll back if saving fails
    setBusy(true);
    try {
      const r = await setAiLabels(pageId, [postId], next);
      if (r.failed.length) throw new Error(r.failed[0].message);
      toast({ kind: "success", title: next ? "เปิดป้าย AI ใน Facebook แล้ว" : "ปิดป้าย AI ใน Facebook แล้ว" });
    } catch (err: any) {
      onChange?.(!next);
      toast({ kind: "error", title: "เปลี่ยนป้าย AI ใน Facebook ไม่สำเร็จ", detail: err?.message ?? String(err) });
    } finally {
      setBusy(false);
    }
  };
  const lg = size === "lg";
  return (
    <button type="button" onClick={flip} disabled={busy} aria-pressed={on}
      title={on ? "ป้าย AI เปิดอยู่ · กดเพื่อปิดใน Facebook" : "กดเพื่อเปิดป้าย AI ใน Facebook"}
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border font-medium transition-colors disabled:opacity-60 ${
        lg ? "h-10 px-3.5 text-sm" : "h-8 px-2.5 text-xs"} ${
        on ? "border-up/40 bg-up-soft text-up" : "border-dashed border-line text-muted hover:border-primary/60 hover:text-text"}`}>
      {on ? <Check size={lg ? 16 : 13} /> : <Sparkles size={lg ? 16 : 13} />}
      {busy ? "กำลังส่งไป Facebook…" : on ? "ป้าย AI เปิดแล้ว" : "ยังไม่เปิดป้าย AI"}
    </button>
  );
}
