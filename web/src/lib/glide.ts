/** Trượt một số từ from tới to; trả về hàm dừng. Tôn trọng thiết lập giảm chuyển động. */
export function glide(from: number, to: number, ms: number, set: (value: number) => void): () => void {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { set(to); return () => undefined; }
  const began = performance.now();
  let last = from;
  let frame = requestAnimationFrame(function step(now) {
    const t = Math.min(1, Math.max(0, (now - began) / ms));
    const value = Math.round(from + (to - from) * (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2));
    if (value !== last) set((last = value));
    if (t < 1) frame = requestAnimationFrame(step);
  });
  return () => cancelAnimationFrame(frame);
}
