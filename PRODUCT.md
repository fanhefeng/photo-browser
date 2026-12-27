# Photo Browser product principles

Photo Browser is a local-first, single-directory desktop media browser for Apple Silicon Macs. Photos and videos stay at their existing paths; the app indexes metadata and thumbnails locally. Its primary job is: open a folder → find media by filename or category → open the exact item → inspect or play it.

- Keep browsing fast at large media counts. Virtualized square previews are the visual subject; no unnecessary dashboards or fake multi-selection.
- Opening/rescanning, search/sort, categories, and settings are distinct control groups. Keep the full selected directory path accessible.
- Distinguish scanning, updating an old result, a confirmed empty result, failed list, partial/cancelled scan, and missing facet counts. If counts fail, retain the valid media list and show a retry. Never present an old list as a new filter's result.
- Scan readiness is command settlement, not the notification emitted just before it. Do not start a new scan until the old one settles. Record successful recent folders, not failed or incomplete scans.
- Opening the exact file matters more than keeping the viewer populated. If the intended file disappears or becomes a directory, show a recoverable error. Never choose a different file as a silent replacement for a destructive action.
- Preserve real metadata, natural sort and original pixel viewing; avoid synthetic metadata. Keyboard, bilingual controls, three themes and saved settings remain supported.

Acceptance: successful, empty, partially processed, cancelled, unavailable, stale and recovered outcomes remain distinguishable; the viewer opens the intended item; UI is useful at normal and minimum window sizes; no original media mutation during scan or browse. Separate synthetic tests from real OS behavior and downloaded release.
