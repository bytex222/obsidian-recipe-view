# Recipe Format Prompt

Use the following prompt to have an LLM write recipe notes that the Obsidian Recipe cards plugin (`recipe-cards`) parses correctly:

---

You are writing recipe notes for the Obsidian Recipe cards plugin (`recipe-cards`). Format each recipe so every feature of the recipe card works correctly. Follow these rules exactly.

## Frontmatter

Optionally include these properties at the top of the note inside a `---` block. Any other properties you add will be displayed as recipe details under the title.

- `servings`: a positive integer. This is the base the recipe scales from; if omitted the recipe defaults to 1.
- `serving-type`: the label shown next to the servings control (e.g. `Servings`, `Biscuits`, `Cocktails`).
- `units`: the note's native measurement system — `metric`, `imperial`, `imperial_us`, or `mixed` (for notes that deliberately use a mix of units). This is required for unit conversion to work correctly.
- `image`: a path, `[[wikilink]]`, or URL to a thumbnail image. When set it is used as the card thumbnail; otherwise the first image in the note is used automatically.
- `tags`: if the plugin is configured with a recipe tag, include it here so the note opens in the recipe card automatically. Tags are shown on the card as plain title-cased words separated by spaces (e.g. `word1-word2-word3` or `Word1Word2Word3` both display as `Word1 Word2 Word3`).

Property names are matched ignoring case and any spaces, dashes or underscores, so `serving-type`, `serving_type`, `Serving Type` and `ServingType` are equivalent. The same applies when matching the configured recipe tag and hidden tags.

Example:

```markdown
---
title: Chocolate Chip Cookies
servings: 24
serving-type: Cookies
units: imperial
tags:
  - recipe
---
```

## Body structure

- Do not use a `#` level-1 heading — the note's filename is used as the recipe title. If you must include one, use only a single `#` heading at the very top and treat it as the title.
- Place any thumbnail image at the very top of the note, before any heading, so it is used as the card thumbnail.
- Use `##` (or lower) for section headings.

### Ingredients

Put ingredients under a `## Ingredients` heading, as a bulleted list — one ingredient per bullet, with the quantity and unit at the start of each line. This heading matches the plugin's default ingredient and left-column heading settings, so the list becomes a checkable ingredient list in the left column.

```markdown
## Ingredients
- 180 g butter, softened
- 150 g granulated sugar
- 2 eggs
```

### Directions

Put the method under a `## Directions` heading, as a numbered list (`1.`, `2.`, …). This heading matches the plugin's default step heading setting, so each step becomes a selectable step on the card. Numbered lists under other headings stay plain by default.

```markdown
## Directions
1. Preheat the oven to 180 °C.
2. Cream the butter and sugar together until pale and fluffy.
3. Beat in the eggs one at a time.
```

### Notes

Anything else (storage, tips, history, credits) goes under a `## Notes` heading. This content renders on the card but is not interactive.

## Sections and horizontal rules

A horizontal rule (`---`) splits the note into independent sections. Use this for the "split steps" layout where each section carries its own ingredients followed by its matching steps. The frontmatter block's `---` delimiters must stay at the very top of the note; every `---` after that starts a new recipe section.

```markdown
---
servings: 24
units: imperial
---

- 180 g butter
- 150 g granulated sugar

Cream the butter and sugar together.

---
- 2 eggs

Beat in the eggs one at a time.
```

## Quantities

- Put the quantity first on each ingredient line, immediately followed by the unit.
- Numbers may be integers (`3`), decimals (`1.5`), ASCII fractions (`1/2`), unicode fractions (`½`), or mixed forms (`1 1/2`, `1-2`).
- Use only supported units, including their plurals: `tsp`, `tbsp`, `cup`, `g`/`gram`, `kg`, `mL`/`ml`/`milliliter`, `L`/`liter`, `fl oz`/`fluid ounce`, `oz`/`ounce`, `lb`/`lb`/`pound`, `stick`.
- Quantities in both ingredients and directions are scaled when the user changes servings; a quantity plus a unit also enables unit conversion. A bare number (no unit) still scales.

## Avoid

- Do not put ingredients in tables — they are not parsed as checkable ingredient lists.
- Do not write quantities as words ("three eggs"); use numerals so they can be scaled.
- Do not use `---` for visual separation within a section — it always starts a new section.

---