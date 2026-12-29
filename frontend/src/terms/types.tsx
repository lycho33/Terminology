export type Term = {
  id: string;
  name: string;
  definition?: string;
  diagram?: string;
};
export type CreateTermInput = Omit<Term, "id">;
export type UpdateTermInput = {
  term: string;
  newTerm?: string;
  definition?: string;
  diagram?: string;
  signal?: AbortSignal;
};

export type UpdateFormProps = {
  onEditMode: (isEdit: boolean) => void;
  onSaveConfirmed: (termId: string) => void;
};

export type CreateFormProps = {
  createTerm: (newTerm: string) => void;
  setTerm: (term: string) => void;
};

export type DeleteModalProps = {
  deleteErrorMessage: string | null;
  termName: string;
  handleConfirmDelete: () => void;
  isDeleting: boolean;
  handleCancelDelete: () => void;
};
