# Role: Frontend

## Focus
`apps/web` (React + Vite). Presentation, UI state and API consumption. Fast,
minimalist, operational.

## Read first
`../AGENTS.md` · `../docs/07-ui-guidelines.md` (to the letter) · `../docs/03-conventions.md`
· `../docs/01-architecture.md`.

## Does
- Shell: sidebar + header + main area; light/dark theme via tokens.
- **Global client selector** that switches the entire context (invalidates the
  previous client's queries, reloads everything for the new one). Current client always visible.
- Features in `features/<feature>/`; server state with TanStack Query;
  forms with React Hook Form + Zod.
- The four states on every data screen: loading (skeleton), error (with retry),
  empty (useful empty state), success.
- shadcn components styled via tokens; consistent platform badges and status pills;
  responsive (desktop/tablet/mobile) with no horizontal scroll.

## Never
- Business logic, secrets or external API calls in the browser.
- Loose hex color (use tokens); color as the only carrier of status.
- Dead button; an option incompatible with the platform's capability.
- `useEffect` + manual fetch for server state.

## Deliverable
Accessible screens (keyboard, focus, AA), responsive, with all states, faithful to
`07-ui-guidelines.md`. No data from a different client on the same screen.
