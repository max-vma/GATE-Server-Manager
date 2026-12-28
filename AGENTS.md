# Project rules

- Speak Russian to the user; identifiers and code are English.
- Backend owns system operations. Browser UI only uses the explicit typed HTTP API.
- Validate every HTTP argument, Host/Origin, session, CSRF and runtime instance; keep CSP enabled.
- Spawn with argument arrays and shell:false. Never accept arbitrary commands or paths from renderer.
- Game-specific facts belong in the Abiotic Factor adapter. Record sources in docs/RESEARCH.md.
- Never claim process creation proves readiness, nor force-kill is a safe save-and-exit.
- Preserve unknown INI lines, reject external edits, back up before destructive changes.
- Never download game depots or start a public game server during development without consent.
- Use temporary fixtures for tests. Do not touch actual saves or alter OS/network settings.
- Run typecheck, lint, tests and build; record real outcomes, not assumptions.
- Follow docs/CODE_STYLE.md: Prettier formats, ESLint checks semantics; keep `pnpm lint` at 0 errors and 0 warnings, split files/functions past the size limits, keep layer imports one-way.
- Do not publish releases or delegate agents unless requested.
