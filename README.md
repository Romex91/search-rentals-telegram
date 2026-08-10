# search-rentals-telegram

Turns Telegram channel exports of Yerevan apartment listings into a local web app
with filters (district, price, rooms, area, dishwasher & co), photo galleries and
a Google Map. Fields are extracted from the Russian free-text posts by AI parsers
(`claude -p`, one parser per field group, cached by text hash). Vibe coded with
Claude Code — read before you trust.

## Setup

```sh
npm install
cp .env.example .env   # put your GOOGLE_MAPS_API_KEY (Maps JavaScript API + Geocoding API)
```

Requires Node ≥ 20 and the [Claude Code CLI](https://claude.com/claude-code)
(`claude`) logged in — extraction runs through it.

## Use

1. Export a chat from Telegram Desktop (HTML or JSON) into
   `~/Downloads/Telegram Desktop/` — any `ChatExport*` folder is picked up.
2. `npm start` → http://localhost:3000

That's it: the server watches for export changes and re-runs the pipeline
automatically (parse → dedupe → AI extract → assemble); progress is shown in
the app. Geocoding happens in the browser and is cached in localStorage.
Manual run: `npm run pipeline`. Stages: `parse`, `dedupe`,
`extract` (`-- --limit 5` to sample), `assemble`.

## License

MIT
