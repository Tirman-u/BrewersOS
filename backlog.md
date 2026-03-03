# BrewerOS Master Backlog

Last updated: 2026-03-03

## Design Source of Truth (Non-Negotiable)

- UI must match approved Figma design 1:1 (layout, spacing, typography, colors, states, component behavior).
- No visual or UX deviation is allowed without an explicit new design handoff.
- If implementation and design conflict, design is the source of truth.
- Latest approved design references:
- Figma Make file: `https://www.figma.com/make/u52QLmzFlip37wiI51J8sm/Design-BrewerOS-PWA?t=u8VsZRLXaqoDz329-1&preview-route=%2Fbrew`
- Local design bundle: `/Users/oscartirman/Downloads/Design BrewerOS PWA`
- Update rule: when user provides a new design, replace references and re-baseline all open Epic chats against the new design before development continues.

## Chat Starter (copy into every new Epic chat)

- Read and follow the Master Prompt before any action.
- Do not develop anything until user explicitly says: "Start development."
- Scope of this chat: Epic X only.
- Target stack is fixed: React + TypeScript + Vite + Tailwind + shadcn/ui + Firebase.

## Epic 0 - Foundation, Repo, Environments, Release Versioning

- Initialize Git repository and branching rules (`main`, `develop`, `codex/*`).
- Define Definition of Ready / Definition of Done for all epics.
- Create Firebase projects/environments: `dev`, `test`, `live` (Auth, Firestore, Storage, Hosting enabled in each).
- Configure environment separation (`.env` strategy, project aliases, deploy targets).
- Setup Firebase security rules baseline (ownerId isolation, no cross-user access).
- Setup CI pipeline: lint, typecheck, tests, build, preview deploy for PR, live deploy for main.
- Add deploy gates: no deploy on failing tests or failing rules validation.
- Version management policy: SemVer (`major.minor.patch`).
- Auto-bump version on every deploy (at minimum `patch` increment).
- Generate and publish build metadata on deploy (version, git commit SHA, deployedAt).
- Show app version in UI (Settings/About + footer) and include it in error logs.
- Create rollback procedure and release checklist.

## Epic 1 - Authentication & Core Infrastructure

- Firebase Auth configuration.
- Email/password login flow.
- Protected route handling.
- Session persistence.
- Logout functionality.
- Mobile bottom navigation.
- Desktop sidebar layout.
- Dark/light theme toggle.
- Global toast/notification system.
- Global error boundary implementation.

## Epic 2 - Equipment Profiles

- Equipment profile CRUD (create/edit/delete).
- Boil-off rate configuration.
- Mash loss and trub loss configuration.
- Efficiency parameters per profile.
- Instrument calibration fields (hydrometer offset, refractometer WCF, default gravity unit).

## Epic 3 - Inventory Management

- Inventory item CRUD (malt/hop/yeast/chem).
- Track `onHand`, `reserved`, `available`.
- Storage location tracking.
- Expiry date tracking.
- Cost per unit tracking.
- Inventory transaction ledger: purchase.
- Inventory transaction ledger: reserve.
- Inventory transaction ledger: consume.
- Inventory transaction ledger: return.
- Inventory transaction ledger: waste.
- Undo transaction functionality with safe rollback.

## Epic 4 - Recipe Management

- Recipe CRUD (create/edit/delete).
- Style tagging and filtering.
- Batch size scaling.
- Real-time OG calculation.
- IBU calculation (Tinseth).
- EBC/SRM calculation.
- Cost per batch and per liter calculation.
- Brewability status indicator.

## Epic 5 - Substitution Engine

- Class-based ingredient matching.
- EBC delta threshold filtering.
- AA% delta threshold filtering.
- Form compatibility filtering.
- Closeness scoring.
- Freshness scoring.
- Cost weighting.
- Ranked substitution suggestion output with transparent delta view.

## Epic 6 - Brew & Batch Workflow

- Batch initialization with recipe snapshot.
- Reserve inventory on batch start.
- Brew stepper: Mash logging.
- Brew stepper: Boil logging.
- Brew stepper: gravity input (SG/Plato/Brix).
- Brew stepper: pH logging.
- Brew stepper: temperature logging.
- Brew stepper: volume tracking.
- Mash efficiency computation.
- Brewhouse efficiency computation.
- Expected vs actual comparison.
- Batch finalization consume flow.
- Auto-return unused reserved amounts.

## Epic 7 - Yeast Bank

- Harvest yeast from batch to jar.
- Manual jar creation.
- Generation tracking.
- Viability estimation.
- Storage tracking (fridge/freezer/deep-freeze).
- Reserve jar for batch.
- Mark jar as used.
- Prevent double reservation.

## Epic 8 - Shopping Cart

- Compare recipe requirements vs inventory.
- Calculate missing quantities.
- Group missing items by ingredient type.
- Calculate total estimated cart cost.
- Export cart as CSV.
- Export cart as PDF.
- Convert cart lines to purchase transactions.

## Epic 9 - Calculators

- SG <-> Plato conversion.
- SG <-> Brix conversion.
- Refractometer correction.
- Carbonation calculator: keg pressure.
- Carbonation calculator: temperature-based carbonation.
- Dilution calculator: water addition.
- Blending calculator: gravity blend result.
- Unit tests for all calculator domain functions with reference values.

## Epic 10 - BeerXML Integration

- BeerXML import file upload.
- Ingredient mapping wizard (best-effort inventory matching).
- Conflict resolution handling on import.
- BeerXML export from recipe.
- Compatibility validation before export.

## Cross-Epic Quality Backlog

- Domain-first architecture enforcement (`/src/domain` pure and fully tested).
- No business logic in UI components.
- Zod validation for all critical input boundaries.
- Firestore repository layer with typed mappers.
- PWA installability and offline-safe behavior for critical views.
- Performance budget and mobile-first QA checklist.
- Seed data for dev only.
- README: setup, envs, test, deploy, rollback, release/version policy.
