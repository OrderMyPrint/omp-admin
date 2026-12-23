import { api } from "./api";
import { putFile, type UploadTarget } from "./uploads";

export type ArtworkStatus =
  | "MISSING"
  | "UPLOADING"
  | "CHECK_FAILED"
  | "IN_REVIEW"
  | "APPROVED"
  | "REVISION_REQUESTED"
  | "REJECTED"
  | "SUPERSEDED"
  | "WAIVED";

export const ARTWORK_STATUS: Record<ArtworkStatus, [string, string]> = {
  MISSING: ["badge badge-warning", "Waiting for file"],
  UPLOADING: ["badge", "Uploading"],
  CHECK_FAILED: ["badge badge-error", "File not accepted"],
  IN_REVIEW: ["badge badge-info", "In review"],
  APPROVED: ["badge badge-success", "Approved"],
  REVISION_REQUESTED: ["badge badge-warning", "Change requested"],
  REJECTED: ["badge badge-error", "Rejected"],
  SUPERSEDED: ["badge", "Replaced"],
  WAIVED: ["badge badge-success", "No file needed"],
};

export type Warning = { code: string; message: string };
export type ArtworkVersion = {
  id: string;
  version: number | null;
  status: ArtworkStatus;
  fileName: string;
  extension: string;
  sizeBytes: number;
  detectedType: string | null;
  checks: {
    warnings?: Warning[];
    failure?: string | null;
    cleaned?: string[];
    width?: number;
    height?: number;
    dpi?: number;
    pageMm?: { width: number; height: number };
    [key: string]: unknown;
  };
  scanStatus: string;
  uploadedByKind: "staff" | "customer";
  uploadedBy: string;
  note: string | null;
  submittedAt: string | null;
  reviewedAt: string | null;
  reviewedBy: string | null;
  reasons: { code: string; label: string }[];
  reviewMessage: string | null;
  openedInEditor: boolean;
  hasFile: boolean;
};
export type ArtworkSlotView = {
  key: string;
  label: string;
  printArea: string;
  bleedMm: string | null;
  safeMm: string | null;
  acceptedTypes: string[];
  maxMb: number;
  status: ArtworkStatus;
  versions: ArtworkVersion[];
};
export type ArtworkItemView = {
  orderItemId: string;
  product: string;
  quantity: number;
  spec: string;
  status: "ACTIVE" | "CANCELLED";
  job: { id: string; number: string } | null;
  ready: boolean;
  slots: ArtworkSlotView[];
};
export type SlotState = { key: string; label: string; status: ArtworkStatus };

/** Uploads a file staff received another way (email, WhatsApp, pen drive) and puts it in the review queue. */
export async function uploadArtwork(
  input: { orderItemId: string; slotKey: string; note?: string },
  file: File,
  onProgress?: (percent: number) => void,
) {
  const started = await api<{ id: string; upload: UploadTarget }>("/admin/artwork/uploads", {
    method: "POST",
    body: { ...input, fileName: file.name, sizeBytes: file.size },
  });
  await putFile(started.upload, file, onProgress);
  return api<ArtworkVersion>(`/admin/artwork/uploads/${started.id}/complete`, { method: "POST" });
}

/** Saves a file to this computer. The link works for a few minutes and the download is audited. */
export async function downloadArtwork(id: string) {
  const { url } = await api<{ url: string }>(`/admin/artwork/${id}/file`, {
    method: "POST",
    body: { mode: "download" },
  });
  window.location.assign(url);
}
