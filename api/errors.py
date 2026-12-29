"""Application-owned error codes. Do not expose package errors or input values."""

from fastapi import Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from neo4j.exceptions import ServiceUnavailable, SessionExpired


class ErrorDetail(BaseModel):
    code: str
    field: str | None
    message: str


class ErrorResponse(BaseModel):
    detail: str
    errors: list[ErrorDetail]


class ApiProblem(Exception):
    def __init__(self, status: int, code: str, message: str, field: str | None = None):
        self.status = status
        self.code = code
        self.message = message
        self.field = field


def term_name_conflict() -> ApiProblem:
    return ApiProblem(
        409, "TERM_ALREADY_EXISTS", "A term with this name already exists.", "name"
    )


def error_response(status: int, message: str, errors: list[dict]) -> JSONResponse:
    return JSONResponse(
        status_code=status, content={"detail": message, "errors": errors}
    )


async def api_problem_handler(request: Request, exc: ApiProblem) -> JSONResponse:
    return error_response(
        exc.status,
        exc.message,
        [{"code": exc.code, "field": exc.field, "message": exc.message}],
    )


def validation_issue(error_type: str, location: tuple[str | int, ...]) -> dict:
    """Map a validation failure to a public issue without reading the input value."""
    messages = {
        "missing": ("FIELD_REQUIRED", "This field is required."),
        "blank_text": ("FIELD_BLANK", "Enter a value that is not blank."),
        "string_type": ("INVALID_TYPE", "Enter text for this field."),
        "json_invalid": ("INVALID_JSON", "The request must contain valid JSON."),
    }
    code, message = messages.get(error_type, ("INVALID_VALUE", "Check this value."))
    # The first item is the input source. A JSON parse offset is not a field.
    field = None
    if error_type != "json_invalid" and len(location) > 1:
        field = ".".join(str(part) for part in location[1:]) or None
    return {"code": code, "field": field, "message": message}


async def validation_error_handler(
    request: Request, exc: RequestValidationError
) -> JSONResponse:
    errors = [validation_issue(error["type"], error["loc"]) for error in exc.errors()]
    return error_response(422, "Check the submitted fields.", errors)


async def database_error_handler(request: Request, exc: Exception) -> JSONResponse:
    unavailable = isinstance(exc, (ServiceUnavailable, SessionExpired))
    code = "DATABASE_UNAVAILABLE" if unavailable else "DATABASE_ERROR"
    message = (
        "The database is unavailable. Try again."
        if unavailable
        else "The database operation failed."
    )
    return error_response(
        503 if unavailable else 500,
        message,
        [{"code": code, "field": None, "message": message}],
    )
