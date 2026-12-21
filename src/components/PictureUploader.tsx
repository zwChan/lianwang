"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTr } from "@/i18n/client";
import { uploadImage } from "@/lib/shrink-image";

/** Uploads one or several pictures into the site's library, then shows the refreshed list. */
export function PictureUploader({ uploadTo, onUploaded }: { uploadTo: string; onUploaded?: (p: { url: string; name: string }) => void }) {
  const tr = useTr();
  const router = useRouter();
  const [busy, setBusy] = useState(0);
  const [error, setError] = useState("");
  async function upload(files: FileList) {
    setError("");
    setBusy(files.length);
    for (const file of Array.from(files)) {
      try {
        const url = await uploadImage(file, uploadTo, tr);
        onUploaded?.({ url, name: file.name });
      } catch (e) {
        setError(`${file.name}: ${e instanceof Error ? e.message : tr("common.upload_failed")}`);
      }
      setBusy((n) => n - 1);
    }
    router.refresh();
  }
  return (
    <div className="grid gap-2 justify-items-start">
      <label className="btn">
        {busy > 0 ? tr("editor.uploading_to_go", [busy]) : tr("editor.upload_a_picture")}
        <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple hidden disabled={busy > 0} onChange={(e) => e.target.files?.length && upload(e.target.files)} />
      </label>
      {error && <div className="text-sm" role="alert" style={{ color: "#8f2020" }}>{error}</div>}
    </div>
  );
}
