# Branching Strategy

## Branches

- `main`: production-ready code, only merged from `develop` via reviewed PR.
- `develop`: integration branch for completed epics and release candidates.
- `codex/*`: short-lived feature branches used for implementation work (for example, `codex/epic-0-foundation`).

## Bootstrap Commands (Run Once After First Commit)

```bash
git branch develop
git checkout -b codex/epic-0-foundation
git checkout develop
```

## Pull Request Rules

- Every code change ships through a PR.
- PRs target `develop` by default.
- PRs to `main` are reserved for release promotion from `develop`.
- CI must pass (`lint`, `typecheck`, `tests`, `build`, `rules:validate`) before merge.
- Preview deploy is required for PR validation.

## Merge Rules

- Squash merge into `develop`.
- Merge commit from `develop` into `main` for releases.
- Direct pushes to `main` and `develop` are disallowed by policy.

## Versioning

- SemVer is mandatory: `major.minor.patch`.
- Patch is auto-bumped on every live deploy.
