# Security Policy

## Supported Versions

The project is in early open source development. Security fixes should target the default branch.

## Reporting A Vulnerability

Please do not open a public issue with exploit details, secrets, private database content, or personal data.

If the repository has GitHub private vulnerability reporting enabled, use that. Otherwise, contact a maintainer privately and include:

- A short description of the issue.
- Steps to reproduce.
- Impact.
- Suggested fix, if you have one.

## Secret Handling

- Never commit `.env`, `.env.*`, local backups, logs, database dumps, private keys, or tokens.
- Use `.env.example` for documentation only.
- Rotate any credential that was ever committed to a private or public repository.
- Before publishing an existing private history, rewrite or replace the history so leaked secrets and personal Git metadata are not exposed.
