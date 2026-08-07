# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this repository is

A project for searching apartment rentals from a Telegram channel export. Currently it contains only data — no application code, build system, or tests yet. The planned direction is a React + TypeScript app with Google Maps integration for browsing/visualizing rental listings.

## Data layout

- `data/ChatExport_2026-08-07_Relocation_Erevan_Armenia/` — Telegram Desktop HTML export (~1.2 GB) of the Russian-language channel "Relocation Erevan База Квартир" (Yerevan, Armenia apartment listings).
  - `messages.html`, `messages2.html` … `messages14.html` — chat history split across 14 files, oldest first.
  - `photos/`, `video_files/`, `stickers/`, `images/` — referenced media; photo filenames encode date/time (e.g. `photo_134681@01-07-2026_09-58-02.jpg`).
  - `css/`, `js/` — Telegram's export viewer assets, not project code.

## Message structure notes

Each listing is a `div.message` with a numeric id (`message136925`). Useful fields when parsing:
- `.pull_right.date` `title` attribute — full timestamp with timezone (`01.07.2026 09:58:02 UTC+04:00`).
- `.text` — listing body; leads with Russian hashtags (`#новостройка`, `#центр`, `#двушка`, `#сдается`, …) that encode district, apartment size, and rent/sale status. These are the primary structured signal for search.
- `.media_wrap` — links to photos in `photos/`.
- `div.message.service` — date separators, not listings.
