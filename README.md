# Energy Challenge

Energy Challenge is a small bilingual habit challenge app. It started as a way to track days without buying energy drinks and turn each skipped can into progress toward personal goals. The project is now prepared for open source contributions around other challenges, triggers, goals, streaks, and positive habit incentives.

The app currently ships in English by default and includes an internal English/Portuguese language switch.

## Features

- Track each day as skipped or consumed.
- Count streaks, best streaks, total saved, and monthly saved amount.
- Create monthly goals beyond money, such as health, learning, travel, therapy, sports, or personal milestones.
- Edit past days from the calendar.
- Change the tracked item value inside the app per user.
- Generate a shareable progress image.
- Switch the UI between English and Portuguese inside the app.
- Run automated tests with Node's built-in test runner.

## Tech Stack

- Node.js
- Express
- MySQL for challenge records and goals
- PostgreSQL for authentication users
- Plain HTML, CSS, and JavaScript in `public/index.html`

## Getting Started

Requirements:

- Node.js 20 or newer
- MySQL
- PostgreSQL

Install dependencies:

```bash
npm ci
```

Create a local environment file:

```bash
cp .env.example .env
```

Then edit `.env` with your local database credentials and a strong `JWT_SECRET`.

Create the database tables using [docs/schema.sql](docs/schema.sql). The public schema uses generic item tracking fields and includes per-user challenge settings.

Run the app:

```bash
npm start
```

Open `http://localhost:50010`.

## Tests

Run the full test suite:

```bash
npm test
```

Run syntax checks plus tests:

```bash
npm run check
```

Every pull request runs `npm ci` and `npm test` through GitHub Actions.

## Contributing Ideas

Good first areas for contribution:

- Challenge presets for caffeine, alcohol, smoking, doomscrolling, workouts, reading, meditation, study, or sleep.
- Goal types that are not only money-based, such as time, streaks, sessions, health markers, or custom units.
- A fuller settings screen for changing the tracked item label, currency, and monthly target.
- Better onboarding for new users.
- More tests around API behavior, language switching, and database queries.
- Accessibility improvements.
- Mobile PWA refinements.

See [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

## Security And Privacy

Do not commit `.env`, local backups, database dumps, logs, private keys, or personal data. The repository includes tests that check for known leaked local secrets and sensitive copy regressions.

If you discover a vulnerability, follow [SECURITY.md](SECURITY.md).

## License

MIT. See [LICENSE](LICENSE).
