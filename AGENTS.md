# Touch-N-Stars agent instructions

These instructions apply throughout the repository.

## Before editing

1. Read [the shared agent guidelines](docs/AGENT_GUIDELINES.md) and
   [the project guide](CLAUDE.md). The shared guidelines take precedence if they differ.
   Follow the reading list and use the [skill table](CLAUDE.md#skills-the-deep-procedures-live-outside-this-file)
   to find and read the relevant `.claude/skills/<name>/SKILL.md` files.
2. Read [the rules of the connection rebuild](docs/rebuild/GUIDELINES.md). They bind every task, and
   for connections, backend calls, polling and live state they take precedence over the documents
   above. Before work in these areas also read [the current status](docs/rebuild/STATUS.md).
3. Run `git status --short`. Preserve existing work, including untracked files.
4. Identify acceptance criteria, affected runtime modes and safety risks. Inspect
   existing implementations, shared components and design tokens before adding code.
   Use mocks or fixtures for tests. Keep live equipment out of routine verification.

## During implementation

- Keep Android, iOS and the browser working. Write code comments in English.
- Reuse shared UI components and semantic color tokens. Test input formats, boundary
  values and invalid input for new forms.
- Add new user-facing strings to `src/locales/en.json` first. Follow the
  [i18n workflow](.claude/skills/i18n/SKILL.md) and obtain approval before generating
  the remaining translations in one batch.
- Document new features and notable behavior changes under `[Unreleased]` in
  [CHANGELOG.md](CHANGELOG.md) using the [changelog procedure](.claude/skills/changelog/SKILL.md).

## Before reporting completion

- For code changes, run `npm run lint`, `npm run format:check`, `npm run i18n:check`
  and `npm run ratchet:check`. Use Node.js 22.15 or later for tests.
  Run relevant tests and build checks as described in
  [the verification guide](CLAUDE.md#verification). Use `npm run ci:verify` for the
  full CI suite. Never raise ratchet limits to make a change pass.
- For routine UI changes, review the layout at phone and tablet sizes, including
  touch targets, keyboard behavior, focus, validation feedback and overflow. State
  what you could not verify. Run `npm run test:browser` as part of release verification.
- For documentation changes, run `npx prettier --check <changed files>` with the
  actual Markdown paths and verify links and referenced commands. The project's
  `format:check` only covers `src/`.
- Review `git status --short`, `git diff` and `git diff --cached`. Read new untracked
  files separately. Repeat the review after tools modify files.
- Do not commit or push unless explicitly asked. Otherwise, suggest a commit title.
- Use the [Final Response Format](docs/AGENT_GUIDELINES.md#final-response-format).
