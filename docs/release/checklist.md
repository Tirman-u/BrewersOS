# Release Checklist

## Pre-Release

1. Confirm release source branch is `develop` and target branch is `main`.
2. Confirm approved Figma baseline for included epics.
3. Confirm CI success on latest commit (`lint`, `typecheck`, `test`, `build`, `rules:validate`).
4. Confirm Firebase rules changes were reviewed.
5. Confirm migration/seed impact (if any) is documented.

## Release Execution

1. Merge `develop` into `main`.
2. Wait for `Live Deploy` workflow.
3. Verify patch version auto-bump commit on `main`.
4. Verify Hosting deploy succeeded for `live` target.
5. Verify `dist/build-meta.json` artifact was published.

## Post-Release Validation

1. Open live app and verify version in Settings/About and footer.
2. Verify build metadata fields: `version`, `commitSha`, `deployedAt`.
3. Verify Firebase rules were deployed successfully.
4. Smoke test critical path: load app, auth shell, and baseline data access.
5. Announce release with version and commit SHA.
