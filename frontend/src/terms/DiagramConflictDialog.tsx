import { useEffect, useId, useRef } from "react";
import { svgPreview } from "./svg-preview";

function ConflictPreview({ label, preview }: { label: string; preview: string | undefined }) {
  return (
    <figure className="diagram-field__conflict-preview">
      <figcaption>{label}</figcaption>
      <div className="diagram-field__preview">
        {preview ? <img src={preview} alt={label} /> : <p>Preview unavailable.</p>}
      </div>
    </figure>
  );
}

type DiagramConflictDialogProps = {
  submitted: string;
  stored: string;
  onDismiss: () => void;
  onKeepStored: () => void;
  onSaveSubmitted: () => void;
};

export function DiagramConflictDialog({
  submitted,
  stored,
  onDismiss,
  onKeepStored,
  onSaveSubmitted,
}: DiagramConflictDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className="diagram-field__conflict"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={(event) => {
        event.preventDefault();
        onDismiss();
      }}
    >
      <div className="diagram-field__conflict-body">
        <h3 id={titleId}>SVG conflict</h3>
        <p className="diagram-field__conflict-banner" id={descriptionId}>
          The stored SVG differs from the one you submitted.
        </p>
        <div className="diagram-field__versions">
          <ConflictPreview label="Submitted SVG" preview={svgPreview(submitted)?.image} />
          <ConflictPreview label="Stored SVG" preview={svgPreview(stored)?.image} />
        </div>
        <div className="diagram-field__choices diagram-field__conflict-actions">
          <button type="button" onClick={onDismiss}>Cancel</button>
          <button type="button" onClick={onKeepStored}>Keep stored SVG</button>
          <button type="button" data-primary onClick={onSaveSubmitted}>Save submitted SVG</button>
        </div>
      </div>
    </dialog>
  );
}
