"""Neo4j operations for terms. The order of returned columns is part of the API."""

from neo4j import Driver

from .database import query_rows
from .nodes import TermNode


def ensure_name_constraint(driver: Driver) -> None:
    driver.execute_query(
        "CREATE CONSTRAINT term_name_unique IF NOT EXISTS FOR (t:Term) REQUIRE t.name IS UNIQUE"
    )


def search_by_name(driver: Driver, query: str) -> list[dict]:
    return query_rows(
        driver,
        """
        MATCH (t:Term)
        WHERE toLower(t.name) CONTAINS toLower($name)
        RETURN t.id AS id, t.name AS name, t.definition AS definition, t.diagram AS diagram
        """,
        {"name": query},
    )


def find_by_name(driver: Driver, name: str) -> list[dict]:
    return query_rows(
        driver,
        """
        MATCH (t:Term {name: $name})
        RETURN t.id AS id, t.name AS name, t.definition AS definition, t.diagram AS diagram
        """,
        {"name": name},
    )


def insert_term(driver: Driver, term: TermNode) -> list[dict]:
    return query_rows(
        driver,
        """
        CREATE (t:Term {id: $id, name: $name, definition: $definition, diagram: $diagram})
        RETURN t.id AS id, t.name AS name, t.definition AS definition, t.diagram AS diagram
        """,
        term.model_dump(),
    )


def update_by_name(
    driver: Driver,
    current_name: str,
    *,
    new_name: str | None,
    definition: str | None,
    diagram: str | None,
) -> list[dict]:
    return query_rows(
        driver,
        """
        MATCH (t:Term {name: $current_name})
        SET t.name = CASE WHEN $updated_name IS NOT NULL THEN $updated_name ELSE t.name END,
            t.definition = CASE WHEN $updated_definition IS NOT NULL THEN $updated_definition ELSE t.definition END,
            t.diagram = CASE WHEN $updated_diagram IS NOT NULL THEN $updated_diagram ELSE t.diagram END
        RETURN t.name AS name, t.definition AS definition, t.diagram AS diagram
        """,
        {
            "current_name": current_name,
            "updated_name": new_name,
            "updated_definition": definition,
            "updated_diagram": diagram,
        },
    )


def delete_by_id(driver: Driver, term_id: str) -> list[dict]:
    return query_rows(
        driver,
        """
        MATCH (t:Term {id: $term_id})
        DETACH DELETE t
        RETURN count(t) AS deleted_count
        """,
        {"term_id": term_id},
    )
