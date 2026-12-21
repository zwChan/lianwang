"use client";
import { uploadImage } from "@/lib/shrink-image";
import { useTr } from "@/i18n/client";
/* eslint-disable @next/next/no-img-element */
import { useState } from "react";

/** One optional picture, uploaded as soon as it is chosen. The form carries its address. */
export function ImageField({ name, initial, uploadTo, label }: { name: string; initial?: string | null; uploadTo: string; label: string }) {
  const tr = useTr();
  const [src, setSrc] = useState(initial ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function pick(file: File) {
    setBusy(true);
    setError("");
    try {
      setSrc(await uploadImage(file, uploadTo, tr));
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("common.upload_failed"));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      <span className="label">{label}</span>
      <input type="hidden" name={name} value={src} />
      {src && <img src={src} alt="" className="mb-2 max-h-40 rounded-lg border object-cover" style={{ borderColor: "var(--line)" }} />}
      <div className="flex gap-2">
        <label className="btn btn-ghost btn-sm" data-uploading={busy || undefined}>
          {busy ? tr("common.uploading") : src ? tr("ui.change_picture") : tr("ui.choose_picture")}
          <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={(e) => e.target.files?.[0] && pick(e.target.files[0])} />
        </label>
        {src && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSrc("")}>{tr("ui.remove")}</button>}
      </div>
      {error && <div className="text-sm mt-1" role="alert" style={{ color: "#8f2020" }}>{error}</div>}
    </div>
  );
}
