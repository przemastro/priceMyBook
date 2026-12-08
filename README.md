# Aestilibrum / Price My Book

Aestilibrum is a React progressive web app for identifying and valuing books, reviewing their condition, managing a personal library, and tracking sales and finances.

## Get started


npm ci
npm test
npm run build

Create a local .env from .env.example only if you need external integrations. Keep secrets out of Git; configure deployment secrets in the hosting environment.

## Repository map

- src/ — application UI and client-side features
- app/, server/, worker/ — hosted routes and server integrations
- db/, drizzle/ — database schema and migrations
- public/ — PWA assets
- test/ — automated regression tests
- supabase/ — legacy migration and configuration files

The full application source lives directly in these directories; no archive extraction is needed.

QA Assistant and its design diagrams are maintained separately in [przemastro/Sandbox](https://github.com/przemastro/Sandbox).
