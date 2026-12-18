# Specification Quality Checklist: Minimum-Stock Re-ordering MVP

**Purpose**: Validate specification completeness and quality before proceeding to planning
**Created**: 2026-11-05
**Feature**: [spec.md](../spec.md)

## Content Quality

- [x] No implementation details (languages, frameworks, APIs)
- [x] Focused on user value and business needs
- [x] Written for non-technical stakeholders
- [x] All mandatory sections completed

## Requirement Completeness

- [x] No [NEEDS CLARIFICATION] markers remain
- [x] Requirements are testable and unambiguous
- [x] Success criteria are measurable
- [x] Success criteria are technology-agnostic (no implementation details)
- [x] All acceptance scenarios are defined
- [x] Edge cases are identified
- [x] Scope is clearly bounded
- [x] Dependencies and assumptions identified

## Feature Readiness

- [x] All functional requirements have clear acceptance criteria
- [x] User scenarios cover primary flows
- [x] Feature meets measurable outcomes defined in Success Criteria
- [x] No implementation details leak into specification

## Bilingual Requirements (added 2026-11-06)

- [x] German default and English selectable are stated (FR-022, FR-023, US8)
- [x] Locale-specific formatting and number entry are testable (FR-024, US8 scenario 4)
- [x] Supplier order language is separate from app language (FR-025, US8 scenario 3)
- [x] Brief, push and alerts follow the owner's language (FR-026)
- [x] German and English order message and email subject wording are specified (FR-009, FR-011)
- [x] No sign-in; language is chosen in setup and stored per business (FR-001, FR-019, FR-023)
- [x] Missing-translation guard is defined (FR-027, SC-008)

## PIN Access (added 2026-11-08)

- [x] One installation PIN protects every screen and API call; no accounts, sign-in or setup (FR-028, FR-019, US9)
- [x] First PIN comes from a deployment setting, not an in-app setup (FR-029)
- [x] Unlock lifetime, Lock, lockout after wrong attempts and PIN change are testable (FR-030 to FR-032, US9 scenarios 3 to 6)
- [x] PIN screen text is defined in German and English (US9, FR-033)

## Updated Design (added 2026-11-08)

- [x] Setup after the first PIN unlock, with required fields and re-run from Settings (FR-001, US1 scenarios 1, 5 to 7)
- [x] Alerts go to the chosen alert channel with a defined fallback (FR-034, US6 scenario 4)
- [x] Order message carries delivery address and contact person in both languages (FR-009, US4 scenario 6)
- [x] Ask tab from the design is explicitly out of scope (Assumptions, Clarifications)

## Notes

- Web Push and the WhatsApp Business Platform are named because they are product dependencies in
  the PRD (§10), not implementation choices.
- Open product decisions were resolved as documented assumptions (Ask deferred, deep-link
  WhatsApp first, nightly estimate off by default, suppliers archived). Revisit with
  `/speckit-clarify` if the owner disagrees.
