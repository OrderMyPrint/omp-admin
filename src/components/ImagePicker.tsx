import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ImagePlus } from "lucide-react";
import { useState } from "react";
import { api } from "../lib/api";
import { errText } from "../lib/catalogue";
import { useSession } from "../lib/session";
import { STOREFRONT_URL } from "../lib/storefront";
import { IMAGE_TYPES, uploadImage, type MediaItem } from "../lib/uploads";
import { Dialog } from "../pages/CatalogueStructure";

/** Images that ship with the website have an address without a domain ("/images/x.png"). */
export const imageSrc = (url: string) => (url.startsWith("/") ? `${STOREFRONT_URL}${url}` : url);

/** Chooses a picture from the media library, or adds a new one to it. */
export function ImagePicker({
  id,
  label,
  value,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  disabled?: boolean;
  onChange: (url: string) => void;
}) {
  const { can } = useSession();
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const media = useQuery({
    queryKey: ["media"],
    queryFn: () => api<MediaItem[]>("/admin/content/media"),
    enabled: can("content.read") && open,
  });
  const images = (media.data ?? []).filter((m) => m.mimeType.startsWith("image/"));
  return (
    <div className="field" role="group" aria-labelledby={`${id}-label`}>
      <span id={`${id}-label`} className="label">
        {label}
      </span>
      <div className="row">
        {value ? (
          <img className="thumb" src={imageSrc(value)} alt="" />
        ) : (
          <span className="t-body-s muted">No image</span>
        )}
        <button type="button" className="btn btn-secondary btn-sm" disabled={disabled} onClick={() => setOpen(true)}>
          {value ? "Change image" : "Choose image"}
        </button>
      </div>
      {open ? (
        <Dialog title={label} onClose={() => setOpen(false)} wide>
          <div className="stack">
            {!can("content.read") ? (
              <p className="alert alert-info">Choosing an image needs the “View website content” permission.</p>
            ) : null}
            {media.error ? <p className="alert alert-error">{errText(media.error)}</p> : null}
            <ul className="image-grid">
              {images.map((m) => (
                <li key={m.id}>
                  <button
                    type="button"
                    aria-pressed={m.url === value}
                    onClick={() => {
                      onChange(m.url);
                      setOpen(false);
                    }}
                  >
                    <img src={imageSrc(m.url)} alt={m.alt} loading="lazy" />
                    <span className="t-body-xs">{m.fileName}</span>
                  </button>
                </li>
              ))}
            </ul>
            {media.data && !images.length ? <p className="t-body-s muted">The media library is empty.</p> : null}
            {can("media.write") ? (
              <button type="button" className="btn btn-secondary" onClick={() => setAdding(true)}>
                <ImagePlus size={16} aria-hidden="true" /> Upload a new image
              </button>
            ) : null}
          </div>
        </Dialog>
      ) : null}
      {adding ? (
        <UploadImageDialog
          onClose={() => setAdding(false)}
          onDone={(m) => {
            setAdding(false);
            setOpen(false);
            onChange(m.url);
          }}
        />
      ) : null}
    </div>
  );
}

export function UploadImageDialog({ onClose, onDone }: { onClose: () => void; onDone: (m: MediaItem) => void }) {
  const client = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [alt, setAlt] = useState("");
  const [progress, setProgress] = useState(0);
  const upload = useMutation({
    mutationFn: () => uploadImage(file!, alt.trim(), setProgress),
    onSuccess: (m) => {
      void client.invalidateQueries({ queryKey: ["media"] });
      onDone(m);
    },
  });
  return (
    <Dialog title="Upload an image" onClose={onClose}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setProgress(0);
          upload.mutate();
        }}
      >
        <div className="field">
          <label htmlFor="media-file">Image</label>
          <input
            id="media-file"
            type="file"
            required
            accept={IMAGE_TYPES}
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          <span className="hint">PNG, JPG or WebP · up to 10 MB. Uploaded images are public.</span>
        </div>
        <div className="field">
          <label htmlFor="media-alt">Alt text</label>
          <input
            id="media-alt"
            maxLength={300}
            placeholder="What the picture shows, for people who can’t see it"
            value={alt}
            onChange={(e) => setAlt(e.target.value)}
          />
          <span className="hint">Needed before a page with this image can be published.</span>
        </div>
        {upload.error ? <p className="alert alert-error">{errText(upload.error)}</p> : null}
        {upload.isPending ? (
          <p className="t-body-s" role="status">
            {progress < 100 ? `Uploading… ${progress}%` : "Checking the image…"}
          </p>
        ) : null}
        <div className="row" style={{ justifyContent: "flex-end" }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={!file || upload.isPending}>
            Upload
          </button>
        </div>
      </form>
    </Dialog>
  );
}
