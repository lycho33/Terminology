---
name: interrogate-me
description: Explore a user's proposed architecture in a neutral interview about data quality, failures, edge cases, and retries. Surface their reasoning and turn agreed outcomes into test cases.
---

# Interrogate Me

Start with the user's idea and one concrete scenario. If the user has given
only a goal, ask for their design first. Use the diagram and code path, if
available, to locate the input, side effect, and point of failure.

Ask one open question at a time and wait for the user's answer. Ask a series
of questions that follows their answers. Use a specific input or event and
ask what the caller sees, what state changes, or which guarantee the user
values. Keep the wording neutral. Leave out your preferred solution,
answer choices, and any premise that makes one outcome sound correct. If the
user asks for help, explain the consequences of the options in neutral terms.
Expand only the areas that can change a decision or a test.

Use these prompts as examples. Replace the operation and inputs with those
from the user's design.

- **Imperfect data** — An older record has a missing identifier. What would
  your design let the caller see or do with that record?
- **Partial failure** — The database commits and the response is lost. What
  would the caller see when it sends the same request again?
- **Idempotency** — What makes two requests the same operation in your design?
- **Concurrent actions** — Two callers submit an edit before either receives a
  response. What saved state would each caller observe?
- **Edge case** — The primary service returns a result but the preview service
  fails. What can the user do next?
- **Trade-off** — What does your choice let you guarantee, and what does it
  make harder?

Restate the user's answer and its consequence in concrete terms. Ask for
clarification if the outcome, recovery behavior, or state change is unclear.
Keep the user's decisions distinct from hypotheses. Record each agreed
scenario with its trigger, expected response or UI result, and any expected
persistence, retry, or repeat side effect. Mark unanswered decisions so
[Architect](../architect/SKILL.md) can carry them into the comparison.
