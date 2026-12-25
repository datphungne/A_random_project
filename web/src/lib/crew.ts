import type { Data, Tender } from "./model";

/** Gói còn giữ người: chưa có kết quả, hoặc đã trúng. */
const holds = (t: Tender) => t.result !== "lost";
export interface CrewIssue { personId: string; text: string }
export function crewIssues(data: Data, tender: Tender, today: string): CrewIssue[] {
  return tender.crew.flatMap((id) => {
    const p = data.company.people.find((x) => x.id === id);
    if (!p) return [];
    const clash = data.tenders.filter((t) => t.id !== tender.id && holds(t) && t.crew.includes(id));
    const until = tender.closing ?? today;
    return [
      ...clash.map((t) => ({ personId: id, text: `${p.name} đang được xếp ở gói “${t.name}”.` })),
      ...(p.expires && p.expires < until ? [{ personId: id, text: `${p.certificate || "Chứng chỉ"} của ${p.name} hết hạn trước ngày đóng thầu.` }] : []),
    ];
  });
}
