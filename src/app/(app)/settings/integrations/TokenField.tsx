"use client";

import { useState } from "react";

// A token Hifi One and another service share (for example the search feed): made in the browser from crypto.getRandomValues and shown
// once so it can be copied to the other side before saving. Never sent anywhere but this form.
export default function TokenField({ id }: { id: string }) {
  const [value, setValue] = useState("");
  const [copied, setCopied] = useState(false);
  const make = () => {
    const b = new Uint8Array(24);
    crypto.getRandomValues(b);
    setValue(Array.from(b, (x) => x.toString(16).padStart(2, "0")).join(""));
    setCopied(false);
  };
  const copy = async () => { try { await navigator.clipboard.writeText(value); setCopied(true); } catch { setCopied(false); } };
  return (
    <div className="space-y-2">
      <input id={id} name="value" type="text" value={value} onChange={(e) => { setValue(e.target.value); setCopied(false); }} autoComplete="off" spellCheck={false} required minLength={32} maxLength={400} placeholder="Make a token or paste one" className="input font-mono" />
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-ghost" onClick={make}>Make a token</button>
        {value && <button type="button" className="btn-ghost" onClick={copy}>{copied ? "Copied" : "Copy"}</button>}
      </div>
    </div>
  );
}
