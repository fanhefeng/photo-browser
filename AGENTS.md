# Photo Browser agent guide

- [PRODUCT.md](PRODUCT.md): product goals, task flow and acceptance criteria.
- [DESIGN.md](DESIGN.md): actual UI, semantic colors, accessibility and layout rules.
- [CLAUDE.md](CLAUDE.md): architecture, build commands, release mechanics.
- [docs/SECURITY.md](docs/SECURITY.md): local-data and destructive-action boundaries.
- [.claude/skills/verify/SKILL.md](.claude/skills/verify/SKILL.md): isolated verification plan.

Keep changes scoped to observed failure and user outcome. Use existing tests and add a regression for behavior. Validate with an isolated sample folder and do not reuse the user's live photo index, photos, WebView profile or Trash. Distinguish build/tests, actual app verification, published installer and website. Version changes must use `pnpm bump`; never bump or publish until review and verification pass.
