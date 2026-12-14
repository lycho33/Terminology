---
name: architect
description: Ask the user to propose a Terminology design, draw it, explore its trade-offs, and compare it with three alternatives before writing tests.
---

# Architect

Use the reviewed prototype and the spec in the feature record, or the user's
stated problem when invoked directly. Trace the current entry points, data
flow, side effects, and failure boundaries. Use source evidence to ground the
discussion.

## Start with the user's design

1. Ask the user how they would design the feature. Give the agreed behavior and
   relevant constraints as context. Let the user supply the system shape before
   showing any suggested designs or ranking choices.
2. When the user offers an idea, draw their design first. Show the actor or
   caller, components, state owners, data flow, writes, and relevant failure
   boundaries. Use a diagram that fits the design. Mark open decisions and
   confirm any inference that could change what the user meant.
3. Read and run [Interrogate Me](../interrogate-me/SKILL.md) with the user's
   design, its diagram, the agreed behavior, and the relevant source. Discuss
   trade-offs before showing alternatives. Update the diagram if the user
   revises their idea.

## Compare and choose

1. Offer at least **three distinct designs** in addition to the user's design.
   Show the key data types, interfaces, component boundaries, and the owner of
   each piece of state. Use the same concrete scenario across the options.
   Explain the benefits, costs, and failure behavior of each viable design.
   Show how each handles the edge cases raised in the discussion.
2. Ask the user to choose a design or specify a combination. Wait for their
   choice and incorporate feedback as they give it. Record the chosen
   boundaries, interfaces, state owners, and diagram. State the trade-offs
   the user accepted and what a caller should observe for each agreed edge case.
3. For each selected design guarantee and agreed edge case, record a stable
   case ID, setup, action or injected failure, expected result, and expected
   side effects. Record unresolved choices separately.
4. In the feature playbook, always hand the chosen design, cases, and open
   decisions back to [Feature Prototype](../feature-prototype/SKILL.md) for
   its second pass. Wait for the user's direction at the handoff. Once the
   user approves the second pass, give the approved behavior and cases to
   [TDD](../tdd/SKILL.md). If the second pass sends back a material
   architecture decision, resume from the recorded design and revisit that
   decision. Then hand the revised design back to Feature Prototype.

Inspired by the [Pstack Architect skill](https://github.com/cursor/plugins/blob/main/pstack/skills/architect/SKILL.md).
