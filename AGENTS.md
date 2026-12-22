# AGENTS.md

## Project

Obsidian community plugin (`recipe-cards`, "Recipe cards"; fork of `recipe-view`). Converts markdown notes into interactive recipe cards. Single-package repo — no workspaces.

Stack: TypeScript + Svelte 4, bundled with esbuild, tested with Jest (ts-jest).

## Commands

- `npm run dev` — esbuild watch mode (dev server, no hot reload)
- `npm run build` — full production build: `svelte-check` then `tsc -noEmit` then esbuild production bundle
- `npm run lint` — `npx eslint src`
- `npm run test` — Jest

Recommended verification order: `lint -> build -> test`. The `build` script runs type-checking (`svelte-check` + `tsc`); there is no standalone `typecheck` script.

## Structure

- `src/main.ts` — plugin entrypoint (Obsidian `Plugin` subclass)
- `src/quantities.ts` — quantity parsing/scaling logic (the core non-UI code)
- `src/parsing.ts` — recipe markdown parsing
- `src/recipe-view.ts` — the custom Obsidian view (view type `recipe-cards`); find bar, search-result reveal, re-render on external edits
- `src/find.ts` / `src/FindBar.svelte` — find-in-recipe matching and highlighting (CSS Custom Highlight API; never mutates the DOM)
- `src/*.svelte` — UI components (recipe cards, selectors, ingredient lists)
- `src/store.ts` — Svelte writable store holding plugin reference
- `src/quantities.test.ts` and `src/frontmatter.test.ts` — test files covering quantity matching/formatting and frontmatter rewriting
- `esbuild.config.mjs` — build config; entry `src/main.ts`, output `main.js`
- `styles.css` — plugin stylesheet (injected by Obsidian)

## Build gotchas

- esbuild bundles to CJS (`main.js` at repo root). The `obsidian` module is external.
- Svelte components are compiled via `esbuild-svelte` with `svelte-preprocess` (CSS injected into JS, not extracted).
- `npm run build` runs `svelte-check` first — Svelte component errors will fail the build before TypeScript is even checked.
- `manifest.json`, `versions.json`, and `package.json` version must stay in sync. Use `npm version <bump>` which triggers `version-bump.mjs` to update them together.
- `tsconfig.json` has `skipLibCheck: true` and `strict: true`. The build script passes `-skipLibCheck` to `tsc` as well.

## Testing

- Jest with `ts-jest` preset, node environment.
- Two test files: `src/quantities.test.ts` and `src/frontmatter.test.ts`. No integration tests, no Obsidian API mocking.
- To run a single test: `npm run test -- --testNamePattern="pattern"`

## Style notes

- ESLint uses `@typescript-eslint` + `plugin:svelte/recommended`. Notable rule overrides: `no-undef` off for `.ts`/`.svelte`, `@typescript-eslint/ban-ts-comment` off, unused vars only error if not an argument.
- Tabs for indentation in TS/JS; Svelte files use mixed conventions.
- `@ts-ignore` comments are permitted (see `src/main.ts:116`).
