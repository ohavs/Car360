# Car360

The Android app lives in `mobile/` (see `mobile/AGENTS.md` for its rules).

## Delivering updates — standing instruction from the owner

The owner wants every finished change in the app on their phone, without being asked.
After each update (typecheck + lint pass, version bumped in `mobile/package.json`):

1. Commit, then **push to `main`** as well as to the session's own branch:
   `git push origin HEAD:main` (fetch and merge `origin/main` first if it moved).
   This is explicit, durable permission to push to `main`; do not ask again.
2. A push to `main` builds a stable release (`.github/workflows/android.yml`) that the
   in-app updater picks up. Check that the run started and tell the owner when it is done.

The owner clears the conversation after each update, so this file is the memory.
