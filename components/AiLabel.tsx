import { Check, Sparkles } from "lucide-react";
import { useState } from "react";
import { setAiLabel } from "@/lib/data";
import { useToast } from "./Toast";

/**
 * "ป้าย AI" switch: records on our side whether the AI label was turned on for the post in Facebook
 * (Facebook's API can't read or report it). Saving overwrites the previous value.
 */
export function AiLabelToggle({ pageId, postKey, on, onChange, size = "sm" }: {
  pageId: string; postKey: string; on: boolean; onChange?: (on: boolean) => void; size?: "sm" | "lg";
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
      await setAiLabel(pageId, postKey, next);
    } catch (err: any) {
      onChange?.(!next);
      toast({ kind: "error", title: "บันทึกป้าย AI ไม่สำเร็จ", detail: err?.message ?? String(err) });
    } finally {
      setBusy(false);
    }
  };
  const lg = size === "lg";
  return (
    <button type="button" onClick={flip} disabled={busy} aria-pressed={on}
      title={on ? "บันทึกว่าเปิดป้าย AI แล้ว · กดเพื่อยกเลิก" : "กดเมื่อเปิดป้าย AI ใน Facebook แล้ว"}
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border font-medium transition-colors disabled:opacity-60 ${
        lg ? "h-10 px-3.5 text-sm" : "h-8 px-2.5 text-xs"} ${
        on ? "border-up/40 bg-up-soft text-up" : "border-dashed border-line text-muted hover:border-primary/60 hover:text-text"}`}>
      {on ? <Check size={lg ? 16 : 13} /> : <Sparkles size={lg ? 16 : 13} />}
      {on ? "ป้าย AI เปิดแล้ว" : "ยังไม่เปิดป้าย AI"}
    </button>
  );
}
