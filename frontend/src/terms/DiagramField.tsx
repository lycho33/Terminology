import { useMemo, useRef, useState, type ChangeEvent } from "react";
import { readDiagramDraft, saveOriginalSvg, type DiagramDraft } from "./svg-preview";
import { ValidationMessages } from "./ValidationMessages";

type DiagramView = "Code" | "Preview";

function DiagramViewToggle({ view, onChange }: {
  view: DiagramView;
  onChange: (view: DiagramView) => void;
}) {
  const views: DiagramView[] = ["Code", "Preview"];
  return (
    <div aria-label="Diagram view" className="diagram-field__views" role="group">
      {views.map((option) => (
        <button
          aria-pressed={view === option}
          key={option}
          onClick={() => onChange(option)}
          type="button"
        >
          {option}
        </button>
      ))}
    </div>
  );
}

export function DiagramImage({ image, label }: { image?: string; label: string }) {
  return (
    <span className="diagram-field__preview">
      {image ? <img alt={label} src={image} /> : <span>Preview unavailable.</span>}
    </span>
  );
}

function PreviewWarning({ elements }: { elements: string[] }) {
  return (
    <p role="status">
      Preview is incomplete. Omitted elements{" "}
      <code>{elements.map((name) => `<${name}>`).join(", ")}</code>
    </p>
  );
}

type DiagramFieldProps = {
  id: string;
  value: string;
  draft: DiagramDraft;
  onChange: (event: ChangeEvent<HTMLTextAreaElement>) => void;
  disabled: boolean;
  issues: string[];
};

export function DiagramField({ id, value, draft, onChange, disabled, issues }: DiagramFieldProps) {
  const [view, setView] = useState<DiagramView>("Code");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const { preview, error } = draft;
  const activeView = preview ? view : "Code";
  const messages = error ? [error, ...issues] : issues;
  const errorId = `${id}-errors`;

  function pasteDifferentSvg() {
    setView("Code");
    requestAnimationFrame(() => inputRef.current?.focus());
  }

  return (
    <div className="term-card__definition-editor">
      <div className="diagram-field__heading">
        <label className="term-card__definition-label" htmlFor={id}>Diagram</label>
        {preview && <DiagramViewToggle view={activeView} onChange={setView} />}
      </div>
      <textarea
        aria-describedby={messages.length ? errorId : undefined}
        aria-invalid={messages.length > 0}
        className="term-card__definition-input diagram-field__source"
        disabled={disabled}
        hidden={activeView === "Preview"}
        id={id}
        name="diagram"
        onChange={onChange}
        placeholder="Paste SVG code or enter diagram text."
        ref={inputRef}
        rows={preview ? 8 : 3}
        spellCheck={false}
        value={value}
      />
      {activeView === "Preview" && preview && (
        <DiagramImage image={preview.image} label="Draft SVG diagram" />
      )}
      {preview && preview.omittedElements.length > 0 && (
        <div className="diagram-field__notice">
          <PreviewWarning elements={preview.omittedElements} />
          <div className="diagram-field__choices">
            <button type="button" onClick={pasteDifferentSvg} disabled={disabled}>Paste a different SVG</button>
            <button type="submit" value={saveOriginalSvg} disabled={disabled}>Save original SVG</button>
          </div>
        </div>
      )}
      <ValidationMessages id={errorId} messages={messages} />
    </div>
  );
}

export function SavedDiagram({ value }: { value: string | null | undefined }) {
  const [view, setView] = useState<DiagramView>("Preview");
  const { preview } = useMemo(() => readDiagramDraft(value ?? ""), [value]);
  return (
    <div className="diagram-field__saved">
      <div className="diagram-field__heading">
        <h3>Diagram</h3>
        {preview && <DiagramViewToggle view={view} onChange={setView} />}
      </div>
      {preview && view === "Preview" && (
        <>
          <DiagramImage image={preview.image} label="Saved SVG diagram" />
          {preview.omittedElements.length > 0 && <PreviewWarning elements={preview.omittedElements} />}
        </>
      )}
      {preview && view === "Code" && (
        <pre aria-label="Original SVG code" className="diagram-field__saved-code">{value}</pre>
      )}
      {!preview && <p>{value ?? "No diagram saved yet."}</p>}
    </div>
  );
}
