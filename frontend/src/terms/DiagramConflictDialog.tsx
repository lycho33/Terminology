import { useEffect, useId, useMemo, useRef, useState } from "react";
import { VscChromeClose } from "react-icons/vsc";
import { DiagramImage } from "./DiagramField";
import { readDiagramDraft } from "./svg-preview";

type DiagramChoice = "submitted" | "stored";

type DiagramConflictDialogProps = {
  submittedImage: string;
  storedSource: string;
  onDismiss: () => void;
  onSave: (choice: DiagramChoice) => void;
};

export function DiagramConflictDialog({
  submittedImage,
  storedSource,
  onDismiss,
  onSave,
}: DiagramConflictDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const choiceGroup = useId();
  const [choice, setChoice] = useState<DiagramChoice | null>(null);
  const stored = useMemo(() => readDiagramDraft(storedSource), [storedSource]);
  const options = [
    { value: "submitted", label: "Submitted SVG", image: submittedImage },
    { value: "stored", label: "Stored SVG", image: stored.preview?.image },
  ] as const;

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
          <button type="button" aria-label="Cancel" className="term-card__icon-button" onClick={onDismiss}>
            <VscChromeClose aria-hidden="true" />
          </button>
        </div>
        <p className="diagram-field__conflict-banner" id={descriptionId}>
          The stored and submitted SVGs differ. Choose which one you'd like to save
        </p>
        <fieldset className="diagram-field__versions" aria-label="SVG to save">
          {options.map(({ value, label, image }) => (
            <label className="diagram-field__conflict-preview" key={value}>
              <span className="diagram-field__preview-heading">
                <span>{label}</span>
                <input
                  aria-label={label}
                  type="radio"
                  name={choiceGroup}
                  checked={choice === value}
                  onChange={() => setChoice(value)}
                />
              </span>
              <DiagramImage image={image} label={label} />
            </label>
          ))}
        </fieldset>
        {choice && (
          <div className="diagram-field__conflict-actions">
            <button className="term-card__update-button" type="button" onClick={() => onSave(choice)}>
              Save
            </button>
          </div>
        )}
      </div>
    </dialog>
  );
}
