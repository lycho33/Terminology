import { useMemo, useRef, useState, type ChangeEvent } from "react";
import { isSvgSource, saveOriginal, svgPreview, type SvgPreview } from "./svg-preview";
import { ValidationMessages } from "./ValidationMessages";

type DiagramView = "code" | "preview";

function DiagramViewToggle({ view, onChange }: {
  view: DiagramView;
  onChange: (view: DiagramView) => void;
}) {
  return (
    <div aria-label="Diagram view" className="diagram-field__views" role="group">
      <button aria-pressed={view === "code"} onClick={() => onChange("code")} type="button">
        Code
      </button>
      <button aria-pressed={view === "preview"} onClick={() => onChange("preview")} type="button">
        Preview
      </button>
    </div>
  );
}

function PreviewWarning({ tags }: { tags: string[] }) {
  return (
    <p role="status">
      Preview is incomplete. Omitted elements{" "}
      <code>{tags.map((tag) => "<" + tag + ">").join(", ")}</code>
    </p>
  );
}

type DiagramFieldProps = {
  id: string;
  value: string;
  preview: SvgPreview | null;
  onChange: (event: ChangeEvent<HTMLTextAreaElement>) => void;
  disabled: boolean;
  issues: string[];
};

export function DiagramField({ id, value, preview, onChange, disabled, issues }: DiagramFieldProps) {
  const [view, setView] = useState<DiagramView>("code");
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const activeView = preview ? view : "code";
  const error = isSvgSource(value) && !preview
    ? "Use complete SVG with an SVG namespace, no document type, and at most 100,000 characters."
    : "";
  const messages = error ? [error, ...issues] : issues;

  function pasteDifferentSvg() {
    setView("code");
    requestAnimationFrame(() => inputRef.current?.focus());
  }

  return (
    <div className="term-card__definition-editor">
      <div className="diagram-field__heading">
        <label className="term-card__definition-label" htmlFor={id}>Diagram</label>
        {preview && <DiagramViewToggle view={activeView} onChange={setView} />}
      </div>
      <textarea
        aria-describedby={messages.length ? id + "-errors" : undefined}
        aria-invalid={messages.length > 0}
        className="term-card__definition-input diagram-field__source"
        disabled={disabled}
        hidden={activeView === "preview"}
        id={id}
        name="diagram"
        onChange={onChange}
        placeholder="Paste SVG code or enter diagram text."
        ref={(input) => {
          inputRef.current = input;
          input?.setCustomValidity(error);
        }}
        rows={preview ? 8 : 3}
        spellCheck={false}
        value={value}
      />
      {activeView === "preview" && preview && (
        <figure className="diagram-field__preview">
          <img alt="Draft SVG diagram" src={preview.image} />
        </figure>
      )}
      {preview && preview.omittedElements.length > 0 && (
        <div className="diagram-field__notice">
          <PreviewWarning tags={preview.omittedElements} />
          <div className="diagram-field__choices">
            <button type="button" onClick={pasteDifferentSvg} disabled={disabled}>Paste a different SVG</button>
            <button type="submit" value={saveOriginal} disabled={disabled}>Save original SVG</button>
          </div>
        </div>
      )}
      <ValidationMessages id={id + "-errors"} messages={messages} />
    </div>
  );
}

export function SavedDiagram({ value }: { value: string | null | undefined }) {
  const [view, setView] = useState<DiagramView>("preview");
  const preview = useMemo(() => svgPreview(value ?? ""), [value]);
  return (
    <div className="diagram-field__saved">
      <div className="diagram-field__heading">
        <h3>Diagram</h3>
        {preview && <DiagramViewToggle view={view} onChange={setView} />}
      </div>
      {preview ? (
        view === "preview" ? (
          <>
            <figure className="diagram-field__preview">
              <img alt="Saved SVG diagram" src={preview.image} />
            </figure>
            {preview.omittedElements.length > 0 && <PreviewWarning tags={preview.omittedElements} />}
          </>
        ) : (
          <pre aria-label="Original SVG code" className="diagram-field__saved-code">{value}</pre>
        )
      ) : (
        <p>{value ?? "No diagram saved yet."}</p>
      )}
    </div>
  );
}
