import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { FiMinus } from "react-icons/fi";
import { MdAdd, MdOutlineEdit } from "react-icons/md";
import { VscChromeClose } from "react-icons/vsc";
import { getTerm } from "../actions";
import { fieldMessages, formMessages } from "../api-errors";
import { useTermContext } from "../hooks";
import type { DeleteModalProps, Term, UpdateFormProps } from "./types";
import { DiagramField, SavedDiagram } from "./DiagramField";
import { acceptsDiagramPreview, diagramValue, svgPreview } from "./svg-preview";
import { ValidationMessages } from "./ValidationMessages";

export const TermSearchForm = () => {
  const { term } = useTermContext();
  const { setTerm, create, search } = term;
  const [lookupTerm, setLookupTerm] = useState<string>("");
  const [searchValidation, setSearchValidation] = useState<string>("");

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setLookupTerm(e.target.value);
    setSearchValidation("");
  };

  const handleSearchSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    if (search.isFetching) return;
    const query = lookupTerm.trim();
    if (!query) {
      setSearchValidation("Enter a term to search.");
      return;
    }
    setSearchValidation("");
    setTerm("");
    if (query === search.name) search.retry();
    else search.setSearchTerm(query);
    create.setStatus("inactive");
  };

  const handleSubmitClick = () => {
    search.setSearchTerm("");
    setSearchValidation("");
    create.resetError();
    create.setStatus("active");
  };

  return (
    <form className="term-search" onSubmit={handleSearchSubmit}>
      <label htmlFor="term">Search Term</label>
      <div className="term-search__controls">
        <input
          id="term"
          type="text"
          name="term"
          value={lookupTerm}
          onChange={handleChange}
          placeholder="Term"
          aria-invalid={Boolean(searchValidation)}
          aria-describedby={searchValidation ? "search-term-error" : undefined}
        />
        <button type="submit" disabled={search.isFetching}>
          {search.isFetching ? "Searching..." : "Search"}
        </button>
        <button
          aria-label="Create term"
          className="term-search__create-button"
          type="button"
          onClick={handleSubmitClick}
        >
          <MdAdd aria-hidden="true" />
        </button>
      </div>
      <ValidationMessages
        id="search-term-error"
        messages={searchValidation ? [searchValidation] : []}
      />
    </form>
  );
};

export const CreateTermForm = () => {
  const { term } = useTermContext();
  const { setTerm, create } = term;

  const [newTerm, setNewTerm] = useState<string>("");
  const [newDefinition, setNewDefinition] = useState<string>("");
  const [newDiagram, setNewDiagram] = useState<string>("");
  const preview = useMemo(() => svgPreview(newDiagram), [newDiagram]);

  const handleTermChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setNewTerm(e.target.value);
    create.resetError();
  };

  const handleDefinitionChange = (
    e: React.ChangeEvent<HTMLTextAreaElement>,
  ) => {
    setNewDefinition(e.target.value);
    create.resetError();
  };

  const handleDiagramChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setNewDiagram(e.target.value);
    create.resetError();
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (create.isPending || !acceptsDiagramPreview(e, preview)) return;
    const nextTerm = newTerm.trim();
    const nextDefinition = newDefinition.trim();
    const nextDiagram = diagramValue(newDiagram);

    create.setStatus("pending");
    create.createTerm(
      {
        name: nextTerm,
        definition: nextDefinition || undefined,
        diagram: nextDiagram || undefined,
      },
      {
        onSuccess: () => {
          setTerm(nextTerm);
          create.setStatus("complete");
        },
        onError: () => {
          create.setStatus("error");
        },
      },
    );
  };

  return (
    <form className="term-card__create-form" onSubmit={handleSubmit}>
      <div className="term-card__create-fields">
        <input
          className="term-card__update-input"
          id="create-term"
          aria-label="Term name"
          type="text"
          name="term"
          value={newTerm}
          onChange={handleTermChange}
          disabled={create.isPending}
          aria-invalid={fieldMessages(create.issues, "name").length > 0}
          aria-describedby={
            fieldMessages(create.issues, "name").length > 0
              ? "create-name-errors"
              : undefined
          }
          placeholder="add term"
        />
        <ValidationMessages
          id="create-name-errors"
          messages={fieldMessages(create.issues, "name")}
        />
        <div className="term-card__definition-editor">
          <label className="term-card__definition-label" htmlFor="definition">
            Definition
          </label>
          <textarea
            className="term-card__definition-input"
            id="definition"
            name="definition"
            value={newDefinition}
            onChange={handleDefinitionChange}
            disabled={create.isPending}
            aria-invalid={fieldMessages(create.issues, "definition").length > 0}
            aria-describedby={
              fieldMessages(create.issues, "definition").length > 0
                ? "create-definition-errors"
                : undefined
            }
            placeholder="No definition saved yet."
            rows={3}
          />
          <ValidationMessages
            id="create-definition-errors"
            messages={fieldMessages(create.issues, "definition")}
          />
        </div>
        <DiagramField
          id="create-diagram"
          value={newDiagram}
          preview={preview}
          onChange={handleDiagramChange}
          disabled={create.isPending}
          issues={fieldMessages(create.issues, "diagram")}
        />
      </div>
      <ValidationMessages
        messages={formMessages(create.issues, create.errorMessage)}
      />
      <div className="term-card__create-actions">
        <button
          className="term-card__update-button"
          type="submit"
          disabled={create.isPending || Boolean(preview?.omittedElements.length)}
        >
          {create.isPending ? "Creating..." : "Create"}
        </button>
      </div>
    </form>
  );
};

type SaveCheck =
  | { status: "checking" | "missing" | "unavailable" }
  | { status: "conflict"; submitted: string; stored: Term };

const UpdateTermForm = ({ onEditMode, onSaveConfirmed }: UpdateFormProps) => {
  const { term } = useTermContext();
  const { name, get, setTerm, update } = term;
  const queryClient = useQueryClient();
  const [saveCheck, setSaveCheck] = useState<SaveCheck | null>(null);
  const isBusy = update.isPending || saveCheck?.status === "checking";

  const [newTerm, setNewTerm] = useState<string>(name);
  const [newDefinition, setNewDefinition] = useState<string | undefined>(
    get.term?.definition ?? "",
  );
  const [newDiagram, setNewDiagram] = useState(get.term?.diagram ?? "");
  const preview = useMemo(() => svgPreview(newDiagram), [newDiagram]);
  const inputRef = useRef<HTMLInputElement>(null); // refers to the input field

  useEffect(() => {
    const input = inputRef.current; // input element

    if (!input) {
      return;
    }

    input.focus(); // put keyboard focus on the input element
    input.setSelectionRange(input.value.length, input.value.length); // moves the cursor only within the range of the term
  }, []);

  const handleTermChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setNewTerm(e.target.value);
    setSaveCheck(null);
    update.resetUpdateSuccess();
  };

  const handleDefinitionChange = (
    e: React.ChangeEvent<HTMLTextAreaElement>,
  ) => {
    setNewDefinition(e.target.value);
    setSaveCheck(null);
    update.resetUpdateSuccess();
  };

  const handleDiagramChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setNewDiagram(e.target.value);
    setSaveCheck(null);
    update.resetUpdateSuccess();
  };

  function finishUpdate(nextTerm: string) {
    setTerm(nextTerm);
    onEditMode(false);
    update.resetUpdateSuccess();
  }

  async function checkSavedDiagram(source: string) {
    setSaveCheck({ status: "checking" });
    update.resetUpdateSuccess();
    try {
      const stored = await getTerm(name, {
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
      if (stored.diagram === source) {
        queryClient.setQueryData(["term", name], stored);
        onSaveConfirmed(stored.id);
        finishUpdate(name);
      } else if (!stored.diagram) {
        setSaveCheck({ status: "missing" });
      } else {
        setSaveCheck({ status: "conflict", submitted: source, stored });
      }
    } catch {
      setSaveCheck({ status: "unavailable" });
    }
  }

  function saveDiagram(source: string) {
    setSaveCheck(null);
    update.updateTerm(
      { term: name, diagram: source, confirmDiagramOnTimeout: true },
      {
        onSuccess: () => finishUpdate(name),
        onError: (error) => {
          if (error instanceof TypeError || error.name === "TimeoutError") {
            void checkSavedDiagram(source);
          }
        },
      },
    );
  }

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isBusy || saveCheck?.status === "conflict" || !acceptsDiagramPreview(e, preview)) return;
    const nextTerm = newTerm.trim();
    const nextDefinition = newDefinition?.trim();
    const nextDiagram = diagramValue(newDiagram);
    if (preview && nextTerm === name && nextDefinition === (get.term?.definition ?? "")) {
      saveDiagram(nextDiagram);
      return;
    }

    update.updateTerm(
      {
        term: name,
        newTerm: nextTerm,
        definition: nextDefinition,
        diagram: nextDiagram,
      },
      { onSuccess: () => finishUpdate(nextTerm) },
    );
  };

  function keepStoredDiagram(stored: Term) {
    queryClient.setQueryData(["term", name], stored);
    finishUpdate(name);
  }

  const handleCancelUpdate = () => {
    update.resetUpdateSuccess();
    onEditMode(false);
  };

  return (
    <form className="term-card__edit-form" onSubmit={handleSubmit}>
      <div className="term-card__edit-title-row">
        <div className="term-card__name-editor">
          <input
            className="term-card__update-input"
            id="update-term"
            aria-label="Term name"
            ref={inputRef}
            type="text"
            name="term"
            value={newTerm}
            onChange={handleTermChange}
            disabled={isBusy}
            aria-invalid={fieldMessages(update.issues, "name").length > 0}
            aria-describedby={
              fieldMessages(update.issues, "name").length > 0
                ? "update-name-errors"
                : undefined
            }
            placeholder="update term"
          />
          <ValidationMessages
            id="update-name-errors"
            messages={fieldMessages(update.issues, "name")}
          />
        </div>
        <button
          className="term-card__update-button"
          type="submit"
          disabled={isBusy || saveCheck?.status === "conflict" || Boolean(preview?.omittedElements.length)}
        >
          {update.isPending ? "Updating..." : "Update"}
        </button>
        <button
          aria-label="Cancel update"
          className="term-card__icon-button"
          type="button"
          onClick={handleCancelUpdate}
          disabled={isBusy}
        >
          <VscChromeClose aria-hidden="true" />
        </button>
      </div>
      <ValidationMessages
        messages={formMessages(update.issues, update.errorMessage)}
      />
      <div className="term-card__definition-editor">
        <label className="term-card__definition-label" htmlFor="definition">
          Definition
        </label>
        <textarea
          className="term-card__definition-input"
          id="definition"
          name="definition"
          value={newDefinition}
          onChange={handleDefinitionChange}
          disabled={isBusy}
          aria-invalid={fieldMessages(update.issues, "definition").length > 0}
          aria-describedby={
            fieldMessages(update.issues, "definition").length > 0
              ? "update-definition-errors"
              : undefined
          }
          placeholder="No definition saved yet."
          rows={3}
        />
        <ValidationMessages
          id="update-definition-errors"
          messages={fieldMessages(update.issues, "definition")}
        />
      </div>
      <DiagramField
        id="update-diagram"
        value={newDiagram}
        preview={preview}
        onChange={handleDiagramChange}
        disabled={isBusy}
        issues={fieldMessages(update.issues, "diagram")}
      />
      {saveCheck?.status === "checking" && <p role="status">Checking the saved SVG…</p>}
      {saveCheck?.status === "missing" && <p role="alert">No SVG is stored for this term.</p>}
      {saveCheck?.status === "unavailable" && <p role="alert">The app could not confirm the save. Your draft is still open.</p>}
      {saveCheck?.status === "conflict" && (
        <section className="diagram-field__conflict" aria-label="SVG conflict">
          <p role="alert">The stored SVG differs from the one you submitted.</p>
          <div className="diagram-field__versions">
            <div>
              <p>Submitted SVG</p>
              <pre aria-label="Submitted SVG" className="diagram-field__saved-code">{saveCheck.submitted}</pre>
            </div>
            <div>
              <p>Stored SVG</p>
              <pre aria-label="Stored SVG" className="diagram-field__saved-code">{saveCheck.stored.diagram}</pre>
            </div>
          </div>
          <div className="diagram-field__choices">
            <button type="button" onClick={() => keepStoredDiagram(saveCheck.stored)}>Keep stored SVG</button>
            <button type="button" data-primary onClick={() => saveDiagram(saveCheck.submitted)}>Save submitted SVG</button>
          </div>
        </section>
      )}
    </form>
  );
};

const DeleteModal = ({
  deleteErrorMessage,
  termName,
  handleConfirmDelete,
  handleCancelDelete,
  isDeleting,
}: DeleteModalProps) => {
  return (
    <div className="term-card__modal-backdrop">
      <div
        aria-describedby="delete-term-description"
        aria-labelledby="delete-term-title"
        aria-modal="true"
        className="term-card__delete-dialog"
        role="dialog"
      >
        <h3 id="delete-term-title">Delete term?</h3>
        <p id="delete-term-description">
          This will delete <strong>{termName}</strong> from your knowledge base.
        </p>
        {deleteErrorMessage && (
          <p className="term-card__delete-error" role="alert">
            {deleteErrorMessage}
          </p>
        )}
        <div className="term-card__delete-actions">
          <button
            className="term-card__delete-cancel"
            type="button"
            onClick={handleCancelDelete}
            disabled={isDeleting}
          >
            Cancel
          </button>
          <button
            className="term-card__delete-confirm"
            type="button"
            onClick={handleConfirmDelete}
            disabled={isDeleting}
          >
            {isDeleting ? "Deleting..." : "Delete"}
          </button>
        </div>
      </div>
    </div>
  );
};

export const TermsList = () => {
  const { term } = useTermContext();
  const { search } = term;
  const terms = search.terms;

  if (!search.name) return null;
  if (search.isFetching)
    return (
      <p className="term-search__feedback" role="status">
        Searching...
      </p>
    );

  const noMatches =
    (search.errorStatus === 404 && search.errorCode === "TERM_NOT_FOUND") ||
    (search.isSuccess && terms?.length === 0);
  if (noMatches)
    return (
      <p className="term-search__feedback" role="status">
        No terms match “{search.name}”. Try a different search.
      </p>
    );

  if (search.isError)
    return (
      <div className="term-search__feedback term-search__feedback--error">
        <div role="alert">
          <p>
            <strong>Search failed</strong>
          </p>
          <p>
            {search.errorMessage ?? "Unable to search for terms. Try again."}
          </p>
        </div>
        <button
          className="term-search__retry"
          type="button"
          onClick={search.retry}
        >
          Retry search
        </button>
      </div>
    );

  return (
    search.isSuccess && (
      <div className="terms-list" aria-label="Matching terms">
        {terms?.map((t) => (
          <BasicTermCard key={`${t.id}-${t.name}`} searchTerm={t.name} />
        ))}
      </div>
    )
  );
};

const BasicTermCard = ({ searchTerm }: { searchTerm: string }) => {
  const { term } = useTermContext();
  const { setTerm, search } = term;

  const handleClick = () => {
    setTerm(searchTerm);
    search.setSearchTerm("");
  };

  return (
    <article className="term-card term-card--compact">
      <div className="term-card__topline">
        <span>Term</span>
      </div>
      <h2>
        <button
          className="term-card__select"
          type="button"
          onClick={handleClick}
        >
          {searchTerm}
        </button>
      </h2>
    </article>
  );
};

export const TermCard = () => {
  const { term } = useTermContext();
  const { name, setTerm, get, create, update, remove: deleteTermById } = term;
  const dataTerm = get.term;
  const { deleteTerm, deleteErrorMessage, isDeletePending, resetDeleteError } =
    deleteTermById;

  const [isEdit, setIsEdit] = useState<boolean>(false);
  const [confirmedSvgTerm, setConfirmedSvgTerm] = useState<string | null>(null);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState<boolean>(false);

  const handleDeleteTerm = (term_id: string) => {
    deleteTerm(term_id, {
      onSuccess: () => {
        setTerm("");
        setIsDeleteModalOpen(false);
      },
    });
  };

  const handleOpenDeleteModal = () => {
    resetDeleteError();
    setIsDeleteModalOpen(true);
  };

  const handleCancelDelete = () => {
    resetDeleteError();
    setIsDeleteModalOpen(false);
  };

  const handleOpenEdit = () => {
    setConfirmedSvgTerm(null);
    update.resetUpdateSuccess();
    setIsEdit(true);
  };

  if (
    create.status === "active" ||
    create.status === "pending" ||
    create.status === "error"
  ) {
    return (
      <div className="term-card term-card--empty" role="status">
        <p className="eyebrow">Create a Term</p>
        <CreateTermForm />
      </div>
    );
  }

  if (get.isLoading) {
    return <TermCardSkeleton />;
  }

  if (get.isError) {
    const isMissingTerm = get.errorStatus === 404;

    return (
      <div
        className="term-card term-card--empty"
        role={isMissingTerm ? "status" : "alert"}
      >
        <p className="eyebrow">
          {isMissingTerm ? "Not found" : "Lookup failed"}
        </p>
        <h2>{name}</h2>
        <p>
          {isMissingTerm
            ? "No term card is available for this lookup yet."
            : (get.errorMessage ?? "Unable to reach the Terminology API.")}
        </p>
      </div>
    );
  }

  if (name.length == 0 || !dataTerm) {
    return null;
  }

  return (
    get.isSuccess && (
      <article className="term-card">
        <div className="term-card__topline">
          <span>Term</span>
          <span>Glossary</span>
        </div>
        {isEdit && !update.isSuccess ? (
          <UpdateTermForm onEditMode={setIsEdit} onSaveConfirmed={setConfirmedSvgTerm} />
        ) : (
          <>
            <div className="term-card__title-row">
              <h2>{dataTerm?.name}</h2>
              <button
                aria-label={`Edit ${dataTerm?.name}`}
                className="term-card__title-row-edit-btn"
                type="button"
                onClick={handleOpenEdit}
              >
                <MdOutlineEdit aria-hidden="true" />
              </button>
              <button
                aria-label={`Delete ${dataTerm?.name}`}
                className="term-card__icon-button term-card__delete-button"
                type="button"
                onClick={handleOpenDeleteModal}
                disabled={isDeletePending}
              >
                <FiMinus aria-hidden="true" />
              </button>
            </div>

            <div className="term-card__section">
              <h3>Definition</h3>
              <p>{dataTerm?.definition ?? "No definition saved yet."}</p>
            </div>

            <div className="term-card__section">
              {confirmedSvgTerm === dataTerm.id && <p role="status">SVG save confirmed.</p>}
              <SavedDiagram value={dataTerm.diagram} />
            </div>
          </>
        )}

        {isDeleteModalOpen && dataTerm && (
          <DeleteModal
            deleteErrorMessage={deleteErrorMessage}
            termName={dataTerm.name}
            handleConfirmDelete={() =>
              dataTerm.id && handleDeleteTerm(dataTerm.id)
            }
            handleCancelDelete={handleCancelDelete}
            isDeleting={isDeletePending}
          />
        )}

        <div className="term-card__meta" aria-label="Term details">
          <div>
            <span>Source</span>
            <strong>Terminology API</strong>
          </div>
          <div>
            <span>Status</span>
            <strong>Active</strong>
          </div>
        </div>
      </article>
    )
  );
};

export const TermCardSkeleton = () => {
  return (
    <div className="term-card term-card--loading" role="status">
      <span className="skeleton skeleton--short" />
      <span className="skeleton skeleton--title" />
      <span className="skeleton" />
      <span className="skeleton" />
    </div>
  );
};
