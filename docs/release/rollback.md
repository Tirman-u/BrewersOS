# Rollback Procedure

## Trigger Conditions

- Production outage after deploy.
- Critical regression in auth/data isolation.
- Firestore or Storage rules cause access lockout.

## Rollback Steps

1. Identify last known-good commit SHA from `main`.
2. Redeploy previous hosting artifact:
   - `firebase hosting:clone SOURCE_SITE_ID:live TARGET_SITE_ID:live --project live`
   - or rebuild/redeploy from last known-good commit.
3. If rules caused the issue, redeploy previous rules files:
   - `firebase deploy --project live --only firestore:rules,storage`
4. Validate live app health and data access with a smoke test.
5. Record incident notes (impact window, root cause, fix plan).

## Recovery Completion

- Confirm UI loads and version/footer display expected rollback version.
- Confirm auth-protected data isolation is restored.
- Create follow-up issue before next release.
