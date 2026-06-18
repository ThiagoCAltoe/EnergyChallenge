# Contributing

Thanks for helping make Energy Challenge useful beyond one personal challenge.

## Development Flow

1. Fork the repository.
2. Create a branch from `main` or `master`.
3. Install dependencies with `npm ci`.
4. Copy `.env.example` to `.env` and configure local databases.
5. Make a focused change.
6. Add or update tests when behavior changes.
7. Run `npm test` before opening a pull request.

## Pull Request Expectations

- Keep changes focused and explain the user-facing behavior.
- Do not commit `.env`, backups, logs, dumps, or generated dependency folders.
- Use English for public documentation and code comments.
- Keep the UI bilingual when adding visible text.
- Prefer small tests that can grow with the feature.

## Areas We Want To Grow

- More challenge categories and presets.
- Goals beyond money, including custom units and progress models.
- Better localization and translation coverage.
- Database migrations and a more generic schema.
- Accessibility, keyboard navigation, and screen reader improvements.
- API tests and browser-level UI tests.

## Reporting Issues

When reporting a bug, include:

- What you expected to happen.
- What actually happened.
- Steps to reproduce.
- Browser and Node.js versions when relevant.

Never include real secrets, tokens, private database content, or personal data in an issue.
