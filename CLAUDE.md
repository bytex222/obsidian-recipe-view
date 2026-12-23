# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Obsidian community plugin (id `recipe-cards`, "Recipe cards"; a fork of lachsh/obsidian-recipe-view, which is published as `recipe-view`) that renders markdown notes as interactive recipe cards. TypeScript + Svelte 4, bundled by esbuild to `main.js` (CJS, gitignored). Tested with Jest (ts-jest).

## Commands

- `npm run dev`: esbuild watch mode. There is no hot reload, so reload the plugin in Obsidian to see changes.
- `npm run lint`: ESLint over `src`.
- `npm run build`: `svelte-check`, then `tsc -noEmit`, then the production bundle. This is the only type-check; there is no standalone script.
- `npm run deploy`: builds, then copies `main.js`, `manifest.json` and `styles.css` into the test vault set by `OBSIDIAN_VAULT` or `deploy.config.json` (gitignored). `-- --no-build` skips the build. Leaves the vault's `data.json` alone.
- `npm run test`: all Jest tests.
- `npm run test -- --testNamePattern="pattern"`: tests matching a name.
- `npx jest src/quantities.test.ts`: a single test file.

CI runs build, lint and test on pushes and PRs to `master`. Pushing a tag creates a draft GitHub release containing `main.js`, `manifest.json` and `styles.css`.

To release, use `npm version <bump>`, which runs `version-bump.mjs` to keep `package.json`, `manifest.json` and `versions.json` in sync. It does not touch `manifest-beta.json`.

## Architecture

### Render pipeline

`RecipeView.renderRecipe()` (`src/recipe-view.ts`) is the single entry point and rebuilds the card from scratch on every call:

1. Reads the note text and frontmatter, then resolves the recipe's unit standard: frontmatter `units:`, else the global setting, then constrained to the enabled systems.
2. Resets the display stores.
3. Calls `parseRecipeMarkdown` (`src/parsing.ts`).
4. Mounts a new `RecipeCard.svelte`.

Parsing works on **rendered DOM, not markdown text**. Obsidian's `MarkdownRenderer` renders the note into a detached element, and the parser walks its top-level children to assign each to a section (`<hr>` starts a new one) and, via `HeadingRouter` (`src/headings.ts`), a column and display type from the four heading regex settings and the uncategorized settings. Left maps to `sideComponents`, right to `mainComponents`. Each child becomes a `ParsedRecipeComponent`: `CheckableIngredientList`, `SelectableStepList`, or `RecipeLeaf`.

`RecipeLeaf` **moves** rendered nodes into the component and returns them on destroy. Never clone them, because callout icons and transclusions would be lost. This lets the layout switch without re-parsing.

`RecipeCard.svelte` picks the layout: one column if narrower than `singleColumnMaxWidth` or if either column is empty, two columns for up to 3 sections, otherwise split steps.

Each render creates a child `Component` that owns everything `MarkdownRenderer` creates. Pass it, not the view, as the render component; the previous one is unloaded once the new card mounts. A render token discards renders superseded by a newer call. The view re-renders when the metadata cache reports a change to its file's text, so edits made elsewhere show up.

Tagged recipes open in the view because `main.ts` wraps `WorkspaceLeaf.prototype.setViewState` and rewrites `markdown` to the recipe view type. Switching afterwards would drop the `eState` (search match, heading subpath) that `RecipeView.setEphemeralState` uses to reveal the target. Toggling a leaf to markdown pins it for that file.

### Quantities and temperatures

After sectioning, the parser walks text nodes and mounts `ScaledQuantity` / `ScaledTemperature` components imperatively into the rendered DOM.

- Temperatures are injected first, and only when `convertCookingTemps` is on, so the quantity matcher can't split tokens like `350°F`. Their spans carry `data-qty-no-parse`, which the quantity pass skips.
- Text is NFKD-normalised before matching, so unicode fractions are expanded by then.
- Temperatures convert between °C and °F but do not scale with servings, despite the component name.

`src/quantities.ts` holds all matching, conversion, formatting and baking logic. Values are exact `Fraction`s (fraction.js). It has **module-level state** (`setUnitConfig`): `plugin.applyUnitConfig()` must be called after any cup/spoon or enabled-system setting changes, and tests must set the config explicitly.

### Display state

`src/store.ts` holds module-level writables: the plugin instance, `unitSystem`, `displayMode` (a `UnitSystem` or `"mixed"`, meaning as written), and per-item `ingredientOverrides` / `temperatureOverrides`. Overrides are keyed by parse-order keys such as `c3-7`. These stores are global (`globalDisplay`), so all open recipe leaves share them, and every `renderRecipe()` resets them; off-screen export renders use their own `DisplayStores` instead. A recipe's defaults (servings, unit standard, initial display mode) come from `recipeDefaults` in `recipe-meta.ts`. Servings scale is per-card, via `parsedRecipe.qtyScaleStore`.

### Writing back to the note ("Set as default")

`RecipeCard.setAsDefault()` rewrites the markdown source so the displayed state becomes the new base. `bakeScaledQuantities` and `bakeScaledTemperatures` map entries parsed from the DOM back to raw text by pairing each entry's `matchText`, **in document order**, with raw regex matches. `normToRawMap` translates normalised offsets to raw ones.

- Anything that changes what the DOM pass matches, or the order it visits components, can break this mapping. Components are sorted by `origIndex` for that reason.
- Never mutate the card DOM for highlighting: find (`src/find.ts`, `FindBar.svelte`) uses the CSS Custom Highlight API for this reason.
- If any quantity can't be located, the bake returns `text: null` and the file must be left unmodified.
- Frontmatter edits go through the string-based helpers in `src/frontmatter.ts`.
- After `vault.modify`, the card waits for the metadata cache `changed` event (200 ms timeout) before re-rendering, so it reads the fresh `servings`.

### Export (PNG / PSD cards, PDF page)

`RecipeView.exportCard()` saves the card as 6 × 4 inch cards (7200 × 4800 at 1200 PPI), recreating the user's reference PSD.

- `parseRecipeMarkdown` records each top-level block's routing in `exportBlocks`, and passes `exportIndex` so the mounted component carries `data-export-index`. Export reads the **mounted DOM**, so the card shows on-screen servings and units.
- `card-layout.ts` builds the card content and paginates it, adding cards titled "(cont.)". `card-render.ts` draws on any 2D context, and `card-psd.ts` writes the layered PSD with `ag-psd`. All three take canvases and measurement as parameters, so they run outside Obsidian. `card-export.ts` provides the DOM, the font and vault I/O.
- The full-page PDF (Letter, 300 DPI) is styled like the view: `page-layout.ts` turns the same source blocks plus the title block's properties and thumbnail (read from the DOM) into draw ops in two columns, and `page-pdf.ts` writes them as PDF text in the standard Helvetica fonts via the hand-written `pdf.ts`. `pdf-fonts.ts` holds Helvetica's WinAnsi widths, and layout measures with them, so line breaks match the PDF exactly. Only the thumbnail goes through a canvas, to crop it and encode it as JPEG.
- Print sheets (`print-sheet.ts`, pure): the composed cards, drawn as 600 PPI JPEGs, two to a Letter page with crop marks, via `pdf.ts`. Double-sided puts card 2n+1 behind card 2n on alternate pages, in the same slot; the cards are centred across the page so a long-edge flip lines them up. After export the PDF is opened with `app.openWithDefaultApp`, which is not public API.
- `card-template.ts` holds the template geometry and the ornament paths copied from the reference PSD; the divider shapes are relative to the divider's x.
- Card designs (`card-design.ts`, setting `cardDesign`): layout, font (with text and title size percentages, and the line spacing: linked to the text size, or `lines` per full card when `linesLinked` is off; `lineSpacing`/`linesPerCard`/`textSizeForLines` in `card-compose.ts` count over the two-column body or an index card's back), title divider, ingredients divider, text lines and corner accent, each with a style and colour; the four original styles are `CARD_PRESETS`, and `loadDesign` migrates the old `cardStyle`/`momCornerArt` settings. Named designs the user saves are in `savedCardDesigns` (`SavedCardDesign`, `saveDesignAs`/`matchSaved`), listed after the presets. `card-compose.ts` lays the recipe out (`layoutCards` for two columns, `layoutIndexCards` in `card-index.ts` for Mom's one-column index card) and turns it into `CardLayer`s (vector shapes, pixels, live text), which `drawLayers` paints for the PNG and `buildCardPsd` writes as PSD layers. Accents (`card-accent.ts`) are the blueberry sprig (drawn, or `assets/images/mom-berries.png`: the scan itself at full resolution with the paper made transparent, bundled by esbuild's binary loader and cut to the same box as the traced sprig), a flourish, or an image loaded from the vault. The sprig is vector outlines traced from 1200 PPI scans of Mom's blank card, in tone layers filled even-odd (`card-berries.ts`, generated data: don't hand-edit); the index layout's `INDEX` geometry and the accent box come from the same scans, except the back, which is ruled from y 704 (no blank band at the top). The design controls (`card-design-settings.ts`) live in a collapsible section of the export menu, not the settings tab; the menu's preview shows their effect. Index-card paired ingredients are separated by tabs that land on Photoshop's default 36 pt stops, so canvas drawing (`tabbedSegments`) and PSD text agree.
- The Adamina and Swanky and Moo Moo fonts (`assets/fonts`, OFL) are bundled through esbuild's binary loader.
- The export menu (`export-modal.ts` with `ExportSession`, `ExportMenu.svelte`) exports several recipes at once, with per-recipe servings and units and a preview (`export-preview.ts`) drawn from the same layouts the export writes. The pipeline in `card-export.ts` takes a list of `RecipeSource`s (`exportRecipes`, `prepareCards`, `preparePages`). A recipe comes from its open view's DOM (`RecipeView.exportSource`) while the view shows the servings and units asked for, otherwise from `renderRecipeOffscreen` (`recipe-render.ts`), which mounts a `RecipeCard` with `view: null` in a hidden container on `document.body`. Off-screen cards get their own `DisplayStores` (`createDisplayStores`), passed through `parseRecipeMarkdown` to `ScaledQuantity`/`ScaledTemperature`, so they never touch the global stores open views share. Combined print sheets pad each recipe to an even card count when double-sided (`printSequence`). The export folder and the full page's accent colour (`pageAccent`, blank for the theme's, applied to property names) are also set in the menu and saved to settings.

### Recipe import

`recipe-import.ts` (pure) finds the schema.org Recipe in a page's JSON-LD and writes a note in the `RECIPE_FORMAT.md` format, with the recipe tag and a guessed `units:`. The photo is downloaded to `<importFolder>/Images/<note name>.<ext>` (type sniffed from its bytes) and embedded at the top of the note as the thumbnail; if that fails the note gets the URL as `image:`. `import-modal.ts` fetches with `requestUrl` (no CORS) and saves to the `importFolder` setting. Pages without JSON-LD recipe data aren't supported.

### Conventions

- Read frontmatter with `getProperty` and compare tags with `normalizeKey` (`src/properties.ts`). Property names and tags match regardless of case, spaces, dashes and underscores.
- Keep testable logic in modules that import neither `obsidian` nor Svelte components (`quantities`, `frontmatter`, `properties`, `images`). Tests have no Obsidian mock, so `parsing.ts`, the view and components have no unit tests.
- `@ts-ignore` is permitted. ESLint turns off `no-undef` for `.ts`/`.svelte` and `ban-ts-comment`.
- Use tabs for indentation in new TS/JS, per the repo notes, though `parsing.ts` and `recipe-view.ts` use spaces; match the surrounding file.

## Documentation

- User docs are Sphinx/reStructuredText in `docs/usage/` (Read the Docs).
- `RECIPE_FORMAT.md` is a prompt describing the note format the parser supports. Update it, along with `docs/usage/formatting.rst`, when supported syntax or frontmatter changes.
