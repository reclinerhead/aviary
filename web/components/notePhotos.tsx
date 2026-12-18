"use client";

// Reference photos on improvement notes (#814), the browser's half: shrink a
// picture before it is sent, send it, and show it. Used by the card's note
// box and the notes page.

import { useEffect } from "react";
import {
  PHOTO_EDGE,
  PHOTO_MAX_BYTES,
  THUMB_EDGE,
  THUMB_MAX_BYTES,
  fitWithin,
  photoUrl,
  type NotePhoto,
} from "@/lib/feederNotes";

/** A picture shrunk and ready to send, with a local preview of each size. */
export type ShrunkPhoto = {
  key: string;
  photo: Blob;
  thumb: Blob;
  width: number;
  height: number;
  photoUrl: string;
  thumbUrl: string;
};

async function jpeg(bitmap: ImageBitmap, edge: number, max: number): Promise<{ blob: Blob; width: number; height: number }> {
  const { width, height } = fitWithin(bitmap.width, bitmap.height, edge);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  ctx.fillStyle = "#fff"; // a transparent PNG becomes white, not black
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  for (const quality of [0.88, 0.8, 0.7, 0.6]) {
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", quality));
    if (blob && blob.size <= max) return { blob, width, height };
  }
  throw new Error("too big");
}

/** Shrink a chosen file to a JPEG photo and thumbnail, or throw. */
export async function shrinkPhoto(file: File): Promise<ShrunkPhoto> {
  // The phone's own rotation is honoured, so a portrait shot stays upright.
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const photo = await jpeg(bitmap, PHOTO_EDGE, PHOTO_MAX_BYTES);
    const thumb = await jpeg(bitmap, THUMB_EDGE, THUMB_MAX_BYTES);
    return {
      key: `${Date.now()}-${Math.random()}`,
      photo: photo.blob,
      thumb: thumb.blob,
      width: photo.width,
      height: photo.height,
      photoUrl: URL.createObjectURL(photo.blob),
      thumbUrl: URL.createObjectURL(thumb.blob),
    };
  } finally {
    bitmap.close();
  }
}

/** Free a shrunk photo's previews. */
export function dropPreview(p: ShrunkPhoto) {
  URL.revokeObjectURL(p.photoUrl);
  URL.revokeObjectURL(p.thumbUrl);
}

/** Send one photo to a note; the stored photo, or null. */
export async function sendPhoto(noteId: number, p: ShrunkPhoto): Promise<NotePhoto | null> {
  const form = new FormData();
  form.set("photo", p.photo, "photo.jpg");
  form.set("thumb", p.thumb, "thumb.jpg");
  form.set("width", String(p.width));
  form.set("height", String(p.height));
  try {
    const r = await fetch(`/aviary/notes/${noteId}/photos`, { method: "POST", body: form });
    if (!r.ok) return null;
    return ((await r.json()) as { photo: NotePhoto }).photo;
  } catch {
    return null;
  }
}

/** What a thumbnail shows: a picture not yet sent, or a stored one. */
export type ThumbItem = { key: string; thumb: string; full: string; label: string };

export function storedThumb(p: NotePhoto, i: number): ThumbItem {
  return { key: `s${p.id}`, thumb: photoUrl(p.id, true), full: photoUrl(p.id), label: `Reference photo ${i + 1}` };
}

export function localThumb(p: ShrunkPhoto, i: number): ThumbItem {
  return { key: p.key, thumb: p.thumbUrl, full: p.photoUrl, label: `Reference photo ${i + 1}` };
}

/**
 * A row of thumbnails: tap one to see it full size; each has a Remove
 * button when `onRemove` is given. Every control is 48 px or more.
 */
export function ThumbRow({
  items,
  onOpen,
  onRemove,
  busy,
  theme = "card",
}: {
  items: ThumbItem[];
  onOpen: (item: ThumbItem) => void;
  onRemove?: (item: ThumbItem) => void;
  busy?: boolean;
  /** "page": the species page's dark outlines instead of the card's ink. */
  theme?: "card" | "page";
}) {
  const page = theme === "page";
  if (!items.length) return null;
  return (
    <ul className="flex flex-wrap gap-2">
      {items.map((it) => (
        <li key={it.key} className="flex w-24 flex-col items-stretch gap-1">
          <button
            type="button"
            onClick={() => onOpen(it)}
            className={`h-24 w-24 cursor-zoom-in overflow-hidden p-0 ${page ? "rounded-sm border border-line hover:border-linebright" : "rounded-md border-2 border-[#17212c] bg-white"}`}
            aria-label={`${it.label}, show full size`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- a private photo, served by its own route */}
            <img src={it.thumb} alt="" className="h-full w-full object-cover" />
          </button>
          {onRemove && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onRemove(it)}
              className={`min-h-12 cursor-pointer disabled:opacity-50 ${page ? "stamp rounded-sm border border-line text-[10px] text-inkdim transition-colors hover:border-linebright hover:text-ink" : "rounded-md border-2 border-[#17212c] bg-white font-mono text-base"}`}
              aria-label={`Remove ${it.label.toLowerCase()}`}
            >
              Remove
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

/** A photo full size over everything; a tap anywhere or Escape closes it. */
export function PhotoViewer({ item, onClose }: { item: ThumbItem; onClose: () => void }) {
  useEffect(() => {
    // Capture, ahead of the card's own Escape, so only the photo closes.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);
  return (
    <div
      role="dialog"
      aria-label={item.label}
      className="fixed inset-0 z-[70] flex flex-col items-center justify-center gap-3 bg-black/85 p-4"
      onClick={onClose}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- a private photo, served by its own route */}
      <img src={item.full} alt={item.label} className="max-h-[85vh] max-w-full rounded-md object-contain" />
      <button
        type="button"
        autoFocus
        onClick={onClose}
        className="min-h-12 cursor-pointer rounded-md bg-white px-5 font-mono text-lg text-[#17212c]"
      >
        Close ✕
      </button>
    </div>
  );
}
