/**
 * READ-ONLY รายงานยอดเพจหลักรายวัน → พิมพ์ข้อความ (ให้ wrapper ส่งเข้า Telegram)
 * ใช้ตามรอยยอดวิวตกหลัง Facebook ล่ม 14 ธ.ค. 2569  ·  ไม่เขียน DB
 * รัน: npx tsx --env-file=.env scripts/daily_fb_report.ts
 */
import { useAdminDb } from "../lib/firebase";
useAdminDb();
import { db } from "../lib/store";

const PID = "1332068919991975"; // มุมโลกที่ไม่เคยรู้ - Untold Corners
const NAME = "มุมโลกที่ไม่เคยรู้";

const fmt = (x: number | undefined) => (x == null ? "-" : Math.round(x).toLocaleString());

async function main() {
  const daily = (await db().ref(`pageDaily/${PID}`).get()).val() ?? {};
  const keys = Object.keys(daily).sort();
  if (!keys.length) { console.log(`[${NAME}] ไม่มีข้อมูลใน DB`); return; }
  const win = keys.slice(-9);
  const cur = win[win.length - 1];              // วันปัจจุบัน (ยังไม่ครบ · Meta day เริ่ม 15:00)
  const lastFull = win[win.length - 2];         // วันเต็มล่าสุด
  const views = (k: string) => Number(daily[k]?.mediaViews ?? 0);

  // baseline = ค่ามัธยฐานของวันก่อนตก (ใช้ 7 วันแรกในหน้าต่าง)
  const base = win.slice(0, 7).map(views).filter((v) => v > 0).sort((a, b) => a - b);
  const median = base.length ? base[Math.floor(base.length / 2)] : 0;
  const lf = views(lastFull);
  const pctOfNormal = median ? Math.round((lf / median) * 100) : 0;

  // แนวโน้ม: วันเต็มล่าสุด vs วันเต็มก่อนหน้า
  const prevFull = win[win.length - 3];
  const trend = views(prevFull) ? Math.round(((lf - views(prevFull)) / views(prevFull)) * 100) : 0;
  const verdict =
    pctOfNormal >= 80 ? "✅ กลับปกติแล้ว" :
    trend > 15 ? `📈 กำลังไต่กลับ (+${trend}% จากวันก่อน)` :
    trend < -15 ? `📉 ยังตกต่อ (${trend}% จากวันก่อน)` :
    "➖ ยังนิ่งที่พื้น";

  const L: string[] = [];
  L.push(`📊 ยอดเพจ ${NAME} (ติดตามหลัง FB ล่ม 14 ธ.ค.)`);
  L.push("");
  L.push("วัน · ยอดดู · reach · engage · follow+");
  for (const k of win) {
    const d = daily[k] ?? {};
    const tag = k === cur ? " ⏳ยังไม่ครบวัน" : "";
    L.push(`${k.slice(5)} · ${fmt(d.mediaViews)} · ${fmt(d.reach)} · ${fmt(d.engagements)} · ${fmt(d.newFollows)}${tag}`);
  }
  L.push("");
  L.push(`วันเต็มล่าสุด ${lastFull.slice(5)} = ${fmt(lf)} วิว = ${pctOfNormal}% ของปกติ (~${fmt(median)})`);
  L.push(verdict);
  console.log(L.join("\n"));
}
main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
