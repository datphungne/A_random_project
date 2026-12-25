"use client";
import type { Tender } from "@/lib/model";
import { PRECEDENTS } from "@/lib/precedents";
import { LEADS } from "@/lib/radar";
import { updateTender } from "@/lib/store";

/** Tin về bên mời thầu, chỉ để tham khảo, không ảnh hưởng kết luận. Có máy chủ thì lấy thêm từ vnSocial. */
export function Buyer({ tender }: { tender: Tender }) {
  const real = [...new Map(PRECEDENTS.filter((p) => tender.name.toLowerCase().includes(p.tender.toLowerCase())).map((p) => [p.url, p])).values()];
  const sample = LEADS.some((l) => l.id === tender.id);
  return (
    <div className="buyer">
      <label><span>Tên bên mời thầu</span><input value={tender.buyer} onChange={(e) => updateTender(tender.id, (t) => ({ ...t, buyer: e.target.value }))} /></label>
      {real.length > 0 && <ul>{real.map((p) => <li key={p.url}><a href={p.url} target="_blank" rel="noopener noreferrer">Báo Đấu thầu viết về gói {p.tender}</a><span>Có tiêu chí từng bị phản ánh, kết quả: {p.result}.</span></li>)}</ul>}
      {sample && <><p className="sim"><b>Tin mẫu</b> Minh họa phần theo dõi tin bằng vnSocial.</p><ul><li><b>Công bố kế hoạch mua sắm năm tới</b><span>Trang tin của đơn vị, 3 ngày trước</span></li><li><b>Hỏi đáp về thủ tục nộp hồ sơ</b><span>Diễn đàn nhà thầu, 1 tuần trước</span></li></ul></>}
      {!real.length && !sample && <p>Chưa có tin nào. Bản có máy chủ sẽ tìm bằng vnSocial và luôn kèm nguồn.</p>}
      <p className="fine">Chỉ để tham khảo, không ảnh hưởng kết luận.</p>
    </div>
  );
}
