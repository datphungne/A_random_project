import type { CSSProperties } from "react";
import type { Bar, Evaluation } from "@/lib/evaluate";
import { figures, pinNote } from "@/lib/explain";
import type { Data, Tender } from "@/lib/model";
import type { Status } from "@/lib/unlock";

const TOP_LEVEL = 1.5; // mức 1,0 nằm ở 2/3 chiều cao cột
const fillOf = (level: number) => Math.max(0.04, Math.min(level / TOP_LEVEL, 1));
const markOf = (status: Status, bar: Bar) => (status === "unclear" ? "?" : bar.level >= 1 ? "✓" : "✕");

interface Props { evaluation: Evaluation; data: Data; tender: Tender; selected: string | null; onSelect: (id: string) => void }

export function Gate({ evaluation: e, data, tender, selected, onSelect }: Props) {
  return (
    <section className="gate" data-open={e.allMet} style={{ "--count": e.criteria.length } as CSSProperties} aria-label="Các điều kiện của gói thầu">
      <div className="gate-line" aria-hidden="true"><span>Mức phải đạt</span></div>
      {e.criteria.map((c) => (
        <button key={c.id} type="button" className="pin" data-status={e.scores[c.id]} aria-pressed={selected === c.id} onClick={() => onSelect(c.id)}>
          <span className="pin-track" aria-hidden="true">
            {e.bars[c.id].map((bar, i) => (
              <span key={i} className="pin-slot" data-short={bar.level < 1}>
                <i className="pin-fill" style={{ "--fill": fillOf(bar.level) } as CSSProperties} />
                <b className="pin-mark">{markOf(e.scores[c.id], bar)}</b>
                {bar.who && <em>{bar.who}</em>}
              </span>
            ))}
          </span>
          <span className="pin-name">{c.name}</span>
          <span className="pin-status"><span className={e.scores[c.id] === "met" ? "sr-only" : undefined}>{pinNote(c, e, data, tender)}</span>{figures(c, e) && <small> {figures(c, e)}</small>}</span>
        </button>
      ))}
    </section>
  );
}

/** Bản thu nhỏ dùng trong danh sách. */
export function MiniGate({ evaluation: e }: { evaluation: Evaluation }) {
  const count = (s: Status) => Object.values(e.scores).filter((x) => x === s).length;
  return (
    <span className="mini" role="img" aria-label={`${count("met")} đạt, ${count("blocked")} thiếu, ${count("unclear")} chưa rõ`}>
      {e.criteria.map((c) => <i key={c.id} data-status={e.scores[c.id]} style={{ "--fill": fillOf(Math.min(...e.bars[c.id].map((b) => b.level))) } as CSSProperties} />)}
    </span>
  );
}
