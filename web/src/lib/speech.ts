"use client";
/** Đọc thành tiếng bằng giọng có sẵn trên máy. Có máy chủ thì thay bằng VNPT SmartVoice. */
export async function speak(text: string): Promise<"ok" | "no-voice"> {
  if (!("speechSynthesis" in window)) return "no-voice";
  const synth = window.speechSynthesis;
  const find = () => synth.getVoices().find((v) => v.lang.toLowerCase().startsWith("vi") && v.localService) ?? null;
  // Danh sách giọng có thể tới muộn sau lần gọi đầu
  if (!synth.getVoices().length) await new Promise<void>((done) => { const t = setTimeout(done, 1200); synth.addEventListener("voiceschanged", () => { clearTimeout(t); done(); }, { once: true }); });
  const voice = find();
  if (!voice) return "no-voice";
  synth.cancel();
  synth.speak(Object.assign(new SpeechSynthesisUtterance(text), { voice, lang: voice.lang }));
  return "ok";
}
export const hush = () => { if ("speechSynthesis" in window) window.speechSynthesis.cancel(); };
