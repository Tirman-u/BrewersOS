# Definition of Ready (DoR) and Definition of Done (DoD)

## Global Definition of Ready (All Epics)

- Figma reference is explicitly linked and marked approved.
- Scope boundaries are written (what is in / out).
- Required data model changes are identified.
- Firebase impacts (Auth/Firestore/Storage/Hosting/Rules) are listed.
- Acceptance criteria are testable.
- Edge cases and failure states are documented.

## Global Definition of Done (All Epics)

- UI implementation matches approved Figma 1:1.
- Domain logic covered by automated tests.
- Lint, typecheck, unit tests, rules validation, and build pass.
- Security and data isolation constraints are enforced.
- Documentation is updated (README + relevant epic docs).
- Release notes/checklist entries are prepared.

## Epic-Specific Ready/Done Checklist

### Epic 0
- Ready: environment plan, CI requirements, and release policy are approved.
- Done: repo/branch strategy, env isolation, CI/CD, version bumping, build metadata, and rollback docs are complete.

### Epic 1
- Ready: auth flows, protected route behavior, and session rules are defined.
- Done: login/logout/session persistence and shell navigation/theme/toast/error boundary are verified.

### Epic 2
- Ready: equipment schema and validation rules are approved.
- Done: equipment CRUD and calibration parameters persist correctly per user.

### Epic 3
- Ready: inventory transaction model and ledger semantics are approved.
- Done: inventory CRUD, ledger operations, and safe undo are validated.

### Epic 4
- Ready: recipe formula rules and scaling constraints are finalized.
- Done: recipe CRUD + calculations (OG/IBU/EBC/cost/brewability) are tested.

### Epic 5
- Ready: substitution scoring rules and thresholds are agreed.
- Done: ranked substitutions with transparent deltas are reproducible and tested.

### Epic 6
- Ready: brew workflow states and expected/actual calculations are defined.
- Done: full brew lifecycle, reservation/consumption/return flow, and logs are stable.

### Epic 7
- Ready: yeast lifecycle model (generation/viability/storage) is approved.
- Done: yeast jar lifecycle and reservation safety rules are enforced.

### Epic 8
- Ready: cart derivation and export requirements are approved.
- Done: missing items, grouped cart output, cost totals, and CSV/PDF export are validated.

### Epic 9
- Ready: calculator formulas and reference data are approved.
- Done: all calculators ship with reference-based unit tests.

### Epic 10
- Ready: BeerXML compatibility constraints and conflict strategy are defined.
- Done: import mapping wizard and export validation are tested on representative files.
