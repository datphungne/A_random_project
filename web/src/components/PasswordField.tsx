"use client";
import { useId, useState } from "react";
import { MIN_PASSWORD } from "@/lib/session";

interface Props { label: string; fresh: boolean; value: string; onChange: (value: string) => void }

export function PasswordField({ label, fresh, value, onChange }: Props) {
  const id = useId();
  const [shown, setShown] = useState(false);
  return (
    <div className="password"><label htmlFor={id}><span>{label}</span></label>
      <div><input id={id} required type={shown ? "text" : "password"} minLength={fresh ? MIN_PASSWORD : undefined} maxLength={200} autoComplete={fresh ? "new-password" : "current-password"} value={value} onChange={(e) => onChange(e.target.value)} />
        <button type="button" className="quiet" aria-pressed={shown} onClick={() => setShown(!shown)}>{shown ? "Ẩn" : "Hiện"}</button></div></div>
  );
}
