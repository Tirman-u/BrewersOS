# Firebase Environments

## Provisioned Projects

- `dev`: `breweros-dev-oscartirman`
- `test`: `breweros-test-oscartirman`
- `live`: `breweros-live-oscartirman`

Each project already has a Firebase Web app configured and `.env` files are prefilled.

## Firestore Activation

Enable Firestore API for each project (Google Cloud service-level enablement):

- `breweros-dev-oscartirman`: https://console.developers.google.com/apis/api/firestore.googleapis.com/overview?project=breweros-dev-oscartirman
- `breweros-test-oscartirman`: https://console.developers.google.com/apis/api/firestore.googleapis.com/overview?project=breweros-test-oscartirman
- `breweros-live-oscartirman`: https://console.developers.google.com/apis/api/firestore.googleapis.com/overview?project=breweros-live-oscartirman

Then create the default Firestore database in `eur3`:

```bash
firebase --project breweros-dev-oscartirman firestore:databases:create "(default)" --location eur3
firebase --project breweros-test-oscartirman firestore:databases:create "(default)" --location eur3
firebase --project breweros-live-oscartirman firestore:databases:create "(default)" --location eur3
```

## Service Coverage

- Auth: available at project level (provider setup is Epic 1).
- Firestore: `dev` default DB created; `test/live` pending.
- Storage: intentionally disabled in MVP phase (`VITE_FEATURE_STORAGE_ENABLED=false`) to avoid billing lock-in.
- Hosting: enabled and mapped to `dev`/`test`/`live` targets.
