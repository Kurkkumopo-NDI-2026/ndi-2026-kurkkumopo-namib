# AGENT.md — rules for every AI agent (and human) on this repo

Nuit de l'Info 2026, team Kurkkumopo. Challenge: **"Développez façon TPS"** (Toyota).
We are scored on *how* we build: SonarCloud Quality Gate, coverage, security, commit regularity.
Reference: https://github.com/Haingue/nuitdelinfo2026

## Layout

- `backend/` — TypeScript + Node HTTP API (Hono), tests with Vitest (`npm test`), Dockerfile.
- `frontend/` — TypeScript + Vite, tests with Vitest (`npm test`), Dockerfile.
- `.github/workflows/appeler-tps-challenge.yml` — Toyota quality factory (DO NOT TOUCH).
- `.github/workflows/ci.yml` — our CI: typecheck + Docker builds of both apps.

## Commits

- **Never commit or push unless a human explicitly asks for it.**
- **No `Co-authored-by:` trailer**, and no AI mention (no "Generated with…", no robot emoji). The author is the human committing.
- Conventional Commits: `feat:`, `fix:`, `test:`, `refactor:`, `chore:`, `docs:`, `ci:`. Subject ≤ 72 chars, imperative mood, English.
- Small, frequent commits, one topic each. Scoring rewards a steady pace through the night (Heijunka): no big final commit.
- Every commit keeps CI green: tests pass, no new code smell, no new security hotspot.

## Untouchable

- **The Toyota workflow** `.github/workflows/appeler-tps-challenge.yml`: never edit, rename or reformat it. Any change = disqualification.
- No `sonar.exclusions`, `sonar.coverage.exclusions` or any other SonarCloud exclusion: the whole codebase must be scanned.
- No secrets in code (`SONAR_TOKEN` lives in GitHub secrets). Never commit `.env`.

## Quality (this is what scores points)

- SonarCloud Quality Gate **green** on `main` at all times. If it turns red, fix it in the very next commit, before anything else (Jidoka).
- Coverage ≥ 60 %: new code ships with its tests in the same commit.
- The Toyota factory only measures coverage for Java, JS/TS (Vitest LCOV) and Python. Stay in TS: any other language is scanned but counts as 0 % covered and turns the Quality Gate red.
- The Quality Gate requires ≥ 80 % coverage on new code: keep entry points tiny and tested too.
- Maintainability and security rated A: no dead code, no duplication, no huge functions, no debug `console.log`, no lingering TODOs.
- Pin GitHub Actions to a full commit SHA (with the tag as comment). Docker images run as non-root.
- Dependencies: zero critical/high vulnerability. Add one only when needed, recent version, lockfile committed.
- The last scan must never regress compared to the previous one.

## Code

- Simplest thing that works. No abstraction "for later".
- Read existing code before writing, follow its conventions.
- Run tests locally before proposing a commit: `npm test` and `npm run typecheck` in `backend/` and `frontend/`.
- Validate user input, never log sensitive data.
