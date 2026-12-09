import { useMemo, type ChangeEvent } from "react";
import { isSvgSource, svgPreview } from "./svg-preview";
import { ValidationMessages } from "./ValidationMessages";

type DiagramFieldProps = {
  id: string;
  value: string;
  onChange: (event: ChangeEvent<HTMLTextAreaElement>) => void;
  disabled: boolean;
  issues: string[];
};

export function DiagramField({ id, value, onChange, disabled, issues }: DiagramFieldProps) {
  const preview = useMemo(() => svgPreview(value), [value]);
  const error = isSvgSource(value) && !preview
    ? "Use complete SVG with an SVG namespace, no document type, and at most 100,000 characters."
    : "";
  const messages = error ? [error, ...issues] : issues;

  return (
    <div className="term-card__definition-editor">
      <label className="term-card__definition-label" htmlFor={id}>Diagram</label>
      <div className={preview ? "diagram-field__split" : undefined}>
        <textarea
          aria-describedby={messages.length ? id + "-errors" : undefined}
          aria-invalid={messages.length > 0}
          className="term-card__definition-input diagram-field__source"
          disabled={disabled}
          id={id}
          name="diagram"
          onChange={onChange}
          placeholder="Paste SVG code or enter diagram text."
          ref={(input) => { input?.setCustomValidity(error); }}
          rows={preview ? 8 : 3}
          spellCheck={false}
          value={value}
        />
        {preview && (
          <figure className="diagram-field__preview">
            <figcaption>SVG preview</figcaption>
            <img alt="Draft SVG diagram" src={preview} />
          </figure>
        )}
      </div>
      <ValidationMessages id={id + "-errors"} messages={messages} />
    </div>
  );
}

export function SavedDiagram({ value }: { value: string | null | undefined }) {
  const preview = useMemo(() => svgPreview(value ?? ""), [value]);
  if (!preview) return <p>{value ?? "No diagram saved yet."}</p>;

  return (
    <>
      <figure className="diagram-field__preview">
        <img alt="Saved SVG diagram" src={preview} />
      </figure>
      <details className="diagram-field__saved-code">
        <summary>View SVG code</summary>
        <pre aria-label="Original SVG code">{value}</pre>
      </details>
    </>
  );
}
