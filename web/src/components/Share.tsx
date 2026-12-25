"use client";
import { useEffect, useRef } from "react";
import type { PartnerOption } from "@/lib/evaluate";
import { glide } from "@/lib/glide";

interface Props { share: number; option: PartnerOption; onShare: (share: number) => void }

export function Share({ share, option, onShare }: Props) {
  const { range, partner } = option;
  const stop = useRef<() => void>(() => undefined);
  useEffect(() => () => stop.current(), []);
  const inside = range !== null && share >= range[0] && share <= range[1];
  const set = (value: number) => onShare(Math.min(99, Math.max(1, value)));
  const reason = option.pending ? "Cần chọn hợp đồng tương tự trước" : !range ? "Chia thế nào cũng chưa đủ"
    : inside ? `Cả hai bên đều đủ khi mình làm ${range[0]}-${range[1]}%` : share > range[1] ? "Mình đang nhận quá sức" : `${partner.name} đang nhận quá sức`;
  const drag = (value: number) => { stop.current(); set(value); };
  const help = () => { if (range) { stop.current(); stop.current = glide(share, Math.round((range[0] + range[1]) / 2), 600, set); } };
  return (
    <div className="share" data-ok={inside}>
      <div className="share-head"><label htmlFor="share">Mình làm</label><output htmlFor="share">{share}%</output><p>{partner.name} làm <b>{100 - share}%</b></p></div>
      <div className="share-rail">{range && <i style={{ left: `${range[0]}%`, width: `${range[1] - range[0]}%` }} />}
        <input id="share" type="range" min={1} max={99} value={share} aria-valuetext={`Mình làm ${share}%. ${reason}`} onChange={(e) => drag(Number(e.target.value))} /></div>
      <p className="share-reason">{reason}</p>
      {range && !inside && <button type="button" className="quiet flush" onClick={help}>Chia giúp tôi</button>}
    </div>
  );
}
