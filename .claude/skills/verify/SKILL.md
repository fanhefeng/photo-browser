---
name: verify
description: Safely verify Photo Browser using isolated fixture media, deterministic tests and actual Tauri UI.
---

# Photo Browser verification

Use repository scripts rather than changing the user's global tools. Never scan the user's existing library or mutate their files, profile, cache, Trash, installed app or file associations.

## Fast and deterministic checks

- Use `pnpm build` (lint, TypeScript, frontend tests, production assets).
- In `src-tauri`, run `cargo test --locked`. Regressions must include failing behavior, not just a successful mock. Use mock paths and temporary fixture directories.
- Confirm package/Tauri/Cargo versions are synchronized with the project bump script and review the diff before release.

## Isolated native smoke test (debug only)

In a separate worktree, install pinned project dependencies and prepare the local FFmpeg/ffprobe sidecars using existing authorized binaries. Verify the identities before starting them. Do not modify the original checkout's build caches. On macOS, create a fresh directory (`mktemp -d`), set `PHOTO_BROWSER_QA_ROOT` to this absolute directory, and create marker `.photo-browser-qa` containing exactly `photo-browser-qa` (no newline). This isolates the SQLite DB, thumbnail cache, logs and incognito WebView. Do not reuse a prior QA directory or real index.

Build `cargo build --locked` and start `pnpm dev` on the configured local port (if occupied, don't terminate unrelated processes). Launch the debug binary with the QA environment inherited. For non-interactive IPC smoke testing only, set PHOTO_BROWSER_QA_IMPORT_SAMPLE=1 and place disposable test files in the QA root's sample-library subdirectory; the debug frontend will open that folder on startup. No other folder is auto-imported. Test both the main browser and the independent viewer with existing disposable sample files (argv simulates Finder open-with). For GUI interaction and screenshots use only the test app window and current user authorization; never target a personal window. Don't assume historical screen capture/control approvals apply now.

Suggested synthetic fixtures: JPG/PNG with distinct names and dimensions, a valid HEIC if available, a short MP4, empty directory, missing file, long bilingual filename. Use only originally generated or documented authorized media. Verify exact paths, format groups/count, search/no-match/reset, sort direction, square grid sizes, viewer close/navigation, info state, settings (three themes, keyboard), minimum/normal/wide windows. Use mock or temp-dir verification for failure/cancel, stale requests, partial and missing-file states. No real user-data deletion.

## Evidence and release

Record what was observed (commands/results, screenshots with sample data, actual app version); do not label mocks, prior screenshots or untested OS versions as native acceptance. Test apps must be terminated by their own PID; stop only the local server started for this work. For website screenshot, use a fresh actual app image and describe sample origin accurately. Publish only by the existing authorized workflow and verify published installer, updater metadata and site version/link. CI completion alone does not establish notarization or installed-app/upgrade behavior. Avoid extra paid/scheduled checks.
