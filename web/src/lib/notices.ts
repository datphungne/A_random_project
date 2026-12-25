import { askDates, daysUntil, showDate } from "./dates";
import { evaluate } from "./evaluate";
import type { Data } from "./model";

export interface Notice { id: string; title: string; detail: string; href: string; date: string | null; urgent: boolean }
const SOON = 7, EXPIRY = 45;
const inDays = (n: number) => (n === 0 ? "hôm nay" : n === 1 ? "ngày mai" : `còn ${n} ngày`);

/** Việc cần làm, suy thẳng từ dữ liệu nên không bao giờ lệch với trạng thái thật. */
export function notices(data: Data, today: string): Notice[] {
  const out = data.tenders.filter((t) => !t.submittedAt).flatMap((t): Notice[] => {
    const href = `/tender?id=${t.id}`, left = t.closing ? daysUntil(t.closing, today) : null;
    if (left !== null && left < 0) return [];
    const e = evaluate(data, t), list: Notice[] = [];
    const add = (id: string, title: string, date: string | null, urgent: boolean, step = "") => list.push({ id: `${t.id}-${id}`, title, detail: t.name, href: `${href}${step}`, date, urgent });
    if (t.closing && left !== null) add("close", `Đóng thầu ${inDays(left)}`, t.closing, left <= SOON, e.open ? "&step=check" : "");
    for (const c of e.criteria) {
      const status = t.asks[c.id]?.status, name = c.name.toLowerCase();
      if (status === "pending") add(`ask-${c.id}`, data.role === "director" ? `Duyệt văn bản hỏi về ${name}` : `Chờ giám đốc duyệt văn bản hỏi về ${name}`, null, data.role === "director", `&ask=${c.id}`);
      else if (status === "approved") add(`ask-${c.id}`, `Gửi văn bản hỏi về ${name}`, null, true, `&ask=${c.id}`);
      else if (status === "sent") add(`ask-${c.id}`, `Chờ trả lời về ${name}`, null, false, `&ask=${c.id}`);
      else if (e.alone[c.id] === "blocked" && c.canAsk && !status?.match(/accepted/) && t.closing && t.value) {
        const { recommended } = askDates(t.closing, t.value), days = daysUntil(recommended, today);
        if (days >= 0) add(`ask-${c.id}`, `Nên hỏi về ${name} ${inDays(days)}`, recommended, days <= 3, `&ask=${c.id}`);
      }
    }
    if (e.allMet && !e.open) add("confirm", "Đủ điều kiện, chờ chốt phương án", null, true);
    return list;
  });
  const papers = [data.company, ...data.partners].flatMap((c) => c.docs.flatMap((d): Notice[] => {
    if (!d.expires) return [];
    const n = daysUntil(d.expires, today);
    return n > EXPIRY ? [] : [{ id: `doc-${d.id}`, title: n < 0 ? `Giấy tờ hết hạn từ ${showDate(d.expires)}` : `Giấy tờ hết hạn, ${inDays(n)}`, detail: `${d.name}, ${c.name}`, href: "/vault", date: n < 0 ? null : d.expires, urgent: n <= SOON }];
  }));
  return [...out, ...papers].sort((a, b) => Number(b.urgent) - Number(a.urgent) || (a.date ?? "9999").localeCompare(b.date ?? "9999"));
}

const escape = (t: string) => t.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, "\\n");
/** Tệp lịch mở được bằng Google Calendar, Outlook và điện thoại; nhắc trước một ngày. */
export function toCalendar(list: Notice[], now: string): string {
  const stamp = now.replace(/[-:]/g, "").replace(/\.\d+/, "");
  const events = list.flatMap((n) => {
    if (!n.date) return [];
    const name = n.title.replace(/,? (?:còn \d+ ngày|hôm nay|ngày mai)$/, "");
    return ["BEGIN:VEVENT", `UID:${n.id}@we-can-bid`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${n.date.replace(/-/g, "")}`, `SUMMARY:${escape(`${name}: ${n.detail}`)}`,
      "BEGIN:VALARM", "TRIGGER:-P1D", "ACTION:DISPLAY", `DESCRIPTION:${escape(name)}`, "END:VALARM", "END:VEVENT"];
  });
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//We Can Bid//VI", ...events, "END:VCALENDAR", ""].join("\r\n");
}
