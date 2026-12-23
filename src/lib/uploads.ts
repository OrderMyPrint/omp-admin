import { api } from "./api";

export type UploadTarget = { url: string; method: string; headers: Record<string, string>; expiresAt: string };

/** Sends a file straight to storage with the link the API issued. The API then checks what arrived. */
export function putFile(target: UploadTarget, file: File, onProgress?: (percent: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(target.method, target.url);
    for (const [name, value] of Object.entries(target.headers)) xhr.setRequestHeader(name, value);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolve()
        : reject(new Error(`The file couldn't be stored (${xhr.status}). Try again.`));
    xhr.onerror = () => reject(new Error("The upload was interrupted. Check your connection and try again."));
    xhr.send(file);
  });
}

export type MediaItem = { id: string; url: string; fileName: string; mimeType: string; alt: string };

/** Adds an image to the media library. */
export async function uploadImage(file: File, alt: string, onProgress?: (percent: number) => void) {
  const started = await api<{ key: string; upload: UploadTarget }>("/admin/content/media/uploads", {
    method: "POST",
    body: { fileName: file.name, sizeBytes: file.size },
  });
  await putFile(started.upload, file, onProgress);
  return api<MediaItem>("/admin/content/media/uploads/complete", {
    method: "POST",
    body: { key: started.key, fileName: file.name, alt },
  });
}

export const IMAGE_TYPES = ".png,.jpg,.jpeg,.webp";

export const fileSize = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/** "3 h", "2 days" since a time. */
export function age(since: string | null, now = Date.now()) {
  if (!since) return null;
  const hours = Math.floor((now - Date.parse(since)) / 3600_000);
  if (hours < 1) return "under 1 h";
  return hours < 48 ? `${hours} h` : `${Math.floor(hours / 24)} days`;
}
