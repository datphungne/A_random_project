const SMALL_TENDER_VND = 10_000_000_000;
const BUFFER_DAYS = 2; // giả định của nhóm
const DAY = 86_400_000;

const parse = (iso: string) => new Date(`${iso}T00:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);

export function minusWorkdays(day: string, count: number): string {
  let current = parse(day);
  for (let left = count; left > 0; ) {
    current = new Date(current.getTime() - DAY);
    if (current.getUTCDay() % 6 !== 0) left -= 1;
  }
  return iso(current);
}

/** Mốc theo Mục 7.1-7.2 của mẫu E-HSMT đã đọc. Chưa trừ ngày lễ. */
export function askDates(closing: string, valueVnd: number): { recommended: string; last: string } {
  const last = minusWorkdays(closing, 3);
  const amendBy = valueVnd <= SMALL_TENDER_VND ? last : iso(new Date(parse(closing).getTime() - 10 * DAY));
  return { recommended: minusWorkdays(amendBy, BUFFER_DAYS), last };
}

export const daysUntil = (day: string, today: string) => Math.round((parse(day).getTime() - parse(today).getTime()) / DAY);
export const todayIso = () => {
  const now = new Date();
  return iso(new Date(now.getTime() - now.getTimezoneOffset() * 60_000));
};
export const showDate = (day: string) => day.split("-").reverse().join("/");
