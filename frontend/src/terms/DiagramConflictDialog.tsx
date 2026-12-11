import { useEffect, useId, useMemo, useRef, useState } from "react";
import { VscChromeClose } from "react-icons/vsc";
import { svgPreview } from "./svg-preview";

type DiagramChoice = "submitted" | "stored";

type ConflictPreviewProps = {
  choice: DiagramChoice;
  group: string;
  label: string;
  preview: string | undefined;
  selected: boolean;
  onSelect: (choice: DiagramChoice) => void;
};

function ConflictPreview({ choice, group, label, preview, selected, onSelect }: ConflictPreviewProps) {
  return (
    <label className="diagram-field__conflict-preview" data-selected={selected}>
      <span className="diagram-field__preview-heading">
        <span>{label}</span>
        <input
          type="radio"
          name={group}
          value={choice}
          checked={selected}
          onChange={() => onSelect(choice)}
          aria-label={label}
        />
      </span>
      <span className="diagram-field__preview">
        {preview ? <img src={preview} alt={label} /> : <span>Preview unavailable.</span>}
      </span>
    </label>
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
  const choiceGroup = useId();
  const [choice, setChoice] = useState<DiagramChoice | null>(null);
  const submittedImage = useMemo(() => svgPreview(submitted)?.image, [submitted]);
  const storedImage = useMemo(() => svgPreview(stored)?.image, [stored]);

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
        <div className="diagram-field__conflict-header">
          <h3 id={titleId}>SVG conflict</h3>
          <button type="button" aria-label="Cancel" className="diagram-field__conflict-close" onClick={onDismiss}>
            <VscChromeClose aria-hidden="true" />
          </button>
        </div>
        <p className="diagram-field__conflict-banner" id={descriptionId}>
          {"The stored and submitted SVGs differ. Choose which one you'd like to save"}
        </p>
        <fieldset className="diagram-field__versions" aria-label="SVG to save">
          <ConflictPreview choice="submitted" group={choiceGroup} label="Submitted SVG" preview={submittedImage} selected={choice === "submitted"} onSelect={setChoice} />
          <ConflictPreview choice="stored" group={choiceGroup} label="Stored SVG" preview={storedImage} selected={choice === "stored"} onSelect={setChoice} />
        </fieldset>
        <div className="diagram-field__choices diagram-field__conflict-actions">
          {choice && (
            <button type="button" data-primary onClick={choice === "stored" ? onKeepStored : onSaveSubmitted}>
              Save
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}
