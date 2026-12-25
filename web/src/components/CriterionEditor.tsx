"use client";
import type { Criterion } from "@/lib/extract";

const JV_LABEL: Record<Criterion["jv"], string> = { total: "Cộng cả liên danh", each: "Từng bên phải đạt", each_share: "Từng bên, theo phần việc" };

interface Props { criterion: Criterion; onChange: (c: Criterion) => void; onRemove: () => void }

export function CriterionEditor({ criterion: c, onChange, onRemove }: Props) {
  return (
    <div className="edit-grid">
      <label className="wide"><span>Tên tiêu chí</span><input value={c.name} onChange={(e) => onChange({ ...c, name: e.target.value })} /></label>
      {c.op === ">=" && <label><span>Mức tối thiểu (triệu đồng)</span>
        <input type="number" min={0} value={(c.value as number) / 1e6} onChange={(e) => onChange({ ...c, value: Math.max(0, Number(e.target.value)) * 1e6 })} /></label>}
      <label><span>Khi liên danh</span><select value={c.jv} onChange={(e) => onChange({ ...c, jv: e.target.value as Criterion["jv"] })}>
        {Object.entries(JV_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label><span>Trang</span><input type="number" min={1} value={c.page ?? ""} onChange={(e) => onChange({ ...c, page: e.target.value ? Number(e.target.value) : null })} /></label>
      <label className="wide"><span>Câu trích nguyên văn</span><textarea rows={3} value={c.quote} onChange={(e) => onChange({ ...c, quote: e.target.value })} /></label>
      <button type="button" className="quiet danger" onClick={onRemove}>Bỏ tiêu chí này</button>
    </div>
  );
}
