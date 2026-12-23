/**
 * Turns a recipe and a card design into the layers of each exported card:
 * text lines, dividers, corner accent, title and text, coloured and styled as
 * the design says. The same layers make the PNG (`drawLayers`) and the PSD
 * (`card-psd.ts`). No DOM or Obsidian imports, so it runs in tests.
 */
import { CornerArt, accentBounds, accentBox, drawAccent } from "./card-accent";
import { AccentLocation, CardDesign, DividerStyle, LINES_RANGE, LineStyle, TEXT_SIZE_RANGE } from "./card-design";
import { INDEX, IndexCardLayout, IndexLayoutOptions, IndexTextBlock, indexTitleBaseline, layoutIndexCards, tabbedSegments } from "./card-index";
import { BodyMetrics, CardContent, CardLayoutOptions, CardTextBlock, Measure, layoutCards, psdText } from "./card-layout";
import {
	Bounds, CardLayer, Ctx, FontInfo, cardFont, drawStyledLine, drawText, onCard,
} from "./card-render";
import {
	BODY, CARD_HEIGHT, CARD_WIDTH, FONT_FAMILY, FONT_PS_NAME, LEFT_COLUMN, ORNAMENTS, PLAIN, RIGHT_COLUMN, TITLE,
} from "./card-template";

/** Family the handwriting font is registered under for canvas drawing. */
export const SWANKY_FAMILY = "RecipeCardSwanky";

/** The font a design asks for. An installed font with no name falls back to Adamina. */
export function resolveFont(font: CardDesign["font"]): FontInfo {
	if (font.type === "swanky") {
		return { family: SWANKY_FAMILY, psName: "SwankyandMooMoo", color: font.color, weight: 0.025 };
	}
	if (font.type === "custom" && font.custom) {
		return { family: font.custom, psName: font.custom.replace(/\s+/g, ""), color: font.color, weight: 0 };
	}
	return { family: FONT_FAMILY, psName: FONT_PS_NAME, color: font.color, weight: 0 };
}

/** A recipe to preview card designs with when no recipe is open. */
export const SAMPLE_RECIPE: CardContent = {
	title: "Lemon Blueberry Loaf",
	ingredients: [
		{ kind: "heading", text: "Loaf:" },
		...["1 1/2 cups flour", "1 tsp baking powder", "1/2 tsp salt", "1/2 cup butter, softened", "1 cup sugar", "2 eggs",
			"1/2 cup milk", "1 cup blueberries"].map((text) => ({ kind: "item" as const, marker: "\u2022", text })),
		{ kind: "heading", text: "Glaze:" },
		...["1 cup icing sugar", "2 tbsp lemon juice"].map((text) => ({ kind: "item" as const, marker: "\u2022", text })),
	],
	steps: [
		"Heat the oven to 350°F and grease a loaf pan.",
		"Mix the flour, baking powder and salt. Cream the butter and sugar, then beat in the eggs.",
		"Stir in the flour mixture and milk, then fold in the blueberries. Bake for 55 min.",
		"Whisk the icing sugar and lemon juice, and drizzle over the cooled loaf.",
	].map((text, i) => ({ kind: "item" as const, marker: `${i + 1}.`, text })),
	notes: ["Frozen blueberries work too; don't thaw them first."],
};

export interface ComposeOptions {
	design: CardDesign;
	/** Measures text in the design's font. */
	measure: Measure;
	/** The accent image or scan, if the design uses one and it loaded. */
	art: CornerArt | null;
}

/** Lay the recipe out and build every card's layers, bottom to top. */
export function composeCards(content: CardContent, options: ComposeOptions): CardLayer[][] {
	return options.design.layout === "index" ? composeIndex(content, options) : composeColumns(content, options);
}

const isTop = (location: AccentLocation) => location.startsWith("top");
const isLeft = (location: AccentLocation) => location.endsWith("left");

/** Line widths, in card px. */
const WIDTHS = {
	columns: { title: 8, divider: 8, text: 6 },
	/** The title and text rules as printed on Mom's card. */
	index: { title: 35, divider: 20, text: 13, underline: 14 },
};

function lineLayer(name: string, draw: (ctx: Ctx) => void): CardLayer {
	return { kind: "pixels", name, bounds: { left: 0, top: 0, right: CARD_WIDTH, bottom: CARD_HEIGHT }, draw };
}

function accentLayer(design: CardDesign, box: Bounds, art: CornerArt | null): CardLayer {
	const { style, color, location } = design.accent;
	const b = accentBounds(style, box, location, art);
	// Room for strokes that reach a little past the shapes.
	const pad = 40;
	return {
		kind: "pixels",
		name: "Corner Accent",
		bounds: onCard({ left: b.left - pad, top: b.top - pad, right: b.right + pad, bottom: b.bottom + pad }),
		draw: (ctx) => drawAccent(ctx, style, color, box, location, art),
	};
}

/** The title ornament, centred on `centreX`, moved down by `dy`. */
function titleOrnament(color: string, centreX: number, dy: number): CardLayer {
	const dx = centreX - 3600;
	return { kind: "shapes", name: "Title Line", shapes: ORNAMENTS["Title Line"].map((shape) => ({ shape, dx, dy, color })) };
}

function lineStyleOf(style: DividerStyle): LineStyle {
	return style === "none" || style === "ornament" ? "solid" : style;
}

// --- Two columns ---

// --- Line spacing ---

/** Whether a two-column card keeps the template's own baselines, which line up with its ornament. */
function templateBaselines(design: CardDesign): boolean {
	return design.ingredientsDivider.style === "ornament" && design.textLines.style === "none";
}

/**
 * The height a full card's lines are counted over (first to last baseline,
 * or the back of an index card's rules), and the line spacing at 100% text.
 */
function lineGrid(design: CardDesign): { span: number; base: number } {
	if (design.layout === "index") return { span: INDEX.lastRule - INDEX.backFirstRule, base: INDEX.rules.spacing };
	const first = templateBaselines(design) ? RIGHT_COLUMN.firstBaseline : PLAIN.firstBaseline;
	return { span: BODY.lastBaseline - first, base: BODY.lineHeight };
}

/**
 * Distance between lines: scaled with the text size when linked, otherwise
 * spaced so a full card has the design's number of lines.
 */
export function lineSpacing(design: CardDesign): number {
	const { span, base } = lineGrid(design);
	if (design.font.linesLinked) return base * design.font.size / 100;
	// A hair under the exact spacing, so the last line isn't lost to rounding.
	return (span / (design.font.lines - 1)) * (1 - 1e-9);
}

/** How many lines a full card of the design has. */
export function linesPerCard(design: CardDesign): number {
	return Math.floor(lineGrid(design).span / lineSpacing(design)) + 1;
}

/**
 * The text size (a whole percentage) whose linked spacing gives a full card
 * `lines` lines, as near as the size range allows.
 */
export function textSizeForLines(design: CardDesign, lines: number): number {
	const { span, base } = lineGrid(design);
	const n = Math.min(LINES_RANGE.max, Math.max(LINES_RANGE.min, Math.round(lines)));
	const count = (size: number) => Math.floor(span / (base * size / 100)) + 1;
	let size = Math.floor((span / (n - 1) / base) * 100);
	size = Math.min(TEXT_SIZE_RANGE.max, Math.max(TEXT_SIZE_RANGE.min, size));
	// Largest size that still fits the lines.
	while (size > TEXT_SIZE_RANGE.min && count(size) < n) size--;
	return size;
}

// --- Two columns ---

/** The two-column body text: the design's text size and line spacing. */
export function columnsBody(design: CardDesign): BodyMetrics {
	return { size: BODY.size * design.font.size / 100, lineHeight: lineSpacing(design) };
}

function columnsTextLayer(name: string, block: CardTextBlock, font: FontInfo, measure: Measure, m: BodyMetrics): CardLayer {
	const widest = Math.max(0, ...block.lines.map((l) => l.tabs * BODY.tab + measure(l.text, m.size)));
	const last = block.firstBaseline + (block.lines.length - 1) * m.lineHeight;
	return {
		kind: "text",
		name,
		text: psdText(block),
		x: block.x,
		baseline: block.firstBaseline,
		align: "left",
		size: m.size,
		leading: m.lineHeight,
		font,
		underlined: [],
		bounds: onCard({
			left: block.x - m.size * 0.2,
			top: block.firstBaseline - m.size * 1.1,
			right: block.x + widest + m.size * 0.2,
			bottom: last + m.size * 0.5,
		}),
		draw: (ctx) => {
			ctx.font = cardFont(m.size, font.family);
			ctx.textAlign = "left";
			ctx.textBaseline = "alphabetic";
			block.lines.forEach((line, i) => {
				if (line.text) drawText(ctx, line.text, block.x + line.tabs * BODY.tab, block.firstBaseline + i * m.lineHeight, font, m.size);
			});
		},
	};
}

function composeColumns(content: CardContent, { design, measure, art }: ComposeOptions): CardLayer[][] {
	const font = resolveFont(design.font);
	const location = design.accent.location;
	const hasAccent = design.accent.style !== "none";
	const box = accentBox("columns", location);
	// The template's two baselines line up with its divider ornament; anything else shares one.
	const firstBaseline = templateBaselines(design) ? undefined : PLAIN.firstBaseline;

	/** Where the front card's title may go, clear of an accent beside it. */
	const frontTitle = { left: 0, right: CARD_WIDTH };
	if (hasAccent && isTop(location)) {
		if (isLeft(location)) frontTitle.left = box.right + 60;
		else frontTitle.right = box.left - 60;
	}
	const body = columnsBody(design);
	const layoutOptions: CardLayoutOptions = {
		firstBaseline, body, titleSize: TITLE.size * design.font.titleSize / 100, firstCard: {},
	};
	if (hasAccent && isTop(location)) {
		layoutOptions.firstCard = { titleMaxWidth: frontTitle.right - frontTitle.left - 200 };
	}
	if (hasAccent && !isTop(location)) {
		// The column the accent sits under ends above it.
		const last = box.top - 80;
		layoutOptions.firstCard = isLeft(location) ? { leftLastBaseline: last } : { rightLastBaseline: last };
	}

	const cards = layoutCards(content, measure, layoutOptions);
	return cards.map((card, i) => {
		const front = i === 0;
		const layers: CardLayer[] = [];
		const accentHere = front && hasAccent;
		const title = front ? frontTitle : { left: 0, right: CARD_WIDTH };
		const titleCentre = (title.left + title.right) / 2;

		const lines = design.textLines;
		if (lines.style !== "none") {
			const style = lines.style;
			const first = firstBaseline ?? RIGHT_COLUMN.firstBaseline;
			layers.push(lineLayer("Text Lines", (ctx) => {
				for (let y = first; y <= BODY.lastBaseline; y += body.lineHeight) {
					const ry = y + 40 * body.size / BODY.size;
					let left: number = LEFT_COLUMN.x, right: number = RIGHT_COLUMN.rightEdge;
					// Rules stop short of an accent at the foot of the card.
					if (accentHere && !isTop(location) && ry > box.top - 40) {
						if (isLeft(location)) left = box.right + 60;
						else right = box.left - 60;
					}
					drawStyledLine(ctx, left, ry, right, ry, WIDTHS.columns.text, lines.color, style);
				}
			}));
		}

		const td = design.titleDivider;
		if (td.style === "ornament") {
			layers.push(titleOrnament(td.color, titleCentre, 0));
		} else if (td.style !== "none") {
			const style = lineStyleOf(td.style);
			const left = Math.max(LEFT_COLUMN.x, title.left), right = Math.min(RIGHT_COLUMN.rightEdge, title.right);
			layers.push(lineLayer("Title Line", (ctx) =>
				drawStyledLine(ctx, left, PLAIN.titleRule.y, right, PLAIN.titleRule.y, WIDTHS.columns.title, td.color, style)));
		}

		const id = design.ingredientsDivider;
		const dividerX = card.dividerX;
		if (dividerX !== null && id.style === "ornament") {
			layers.push({
				kind: "shapes",
				name: "Ingredients Divider",
				shapes: ORNAMENTS["Ingredients Divider"].map((shape) => ({ shape, dx: dividerX, dy: 0, color: id.color })),
			});
		} else if (dividerX !== null && id.style !== "none") {
			const style = lineStyleOf(id.style);
			const { top, bottom } = PLAIN.separator;
			layers.push(lineLayer("Ingredients Divider", (ctx) =>
				drawStyledLine(ctx, dividerX, top, dividerX, bottom, WIDTHS.columns.divider, id.color, style)));
		}

		if (accentHere) layers.push(accentLayer(design, box, art));

		const titleWidth = measure(card.title, card.titleSize);
		layers.push({
			kind: "text",
			name: card.title,
			text: card.title,
			x: titleCentre,
			baseline: TITLE.baseline,
			align: "center",
			size: card.titleSize,
			leading: card.titleSize * 1.2,
			font,
			underlined: [],
			bounds: onCard({
				left: titleCentre - titleWidth / 2 - card.titleSize * 0.2,
				top: TITLE.baseline - card.titleSize * 1.1,
				right: titleCentre + titleWidth / 2 + card.titleSize * 0.2,
				bottom: TITLE.baseline + card.titleSize * 0.5,
			}),
			draw: (ctx) => {
				ctx.font = cardFont(card.titleSize, font.family);
				ctx.textAlign = "center";
				ctx.textBaseline = "alphabetic";
				drawText(ctx, card.title, titleCentre, TITLE.baseline, font, card.titleSize);
			},
		});
		if (card.ingredients) layers.push(columnsTextLayer("Ingredients", card.ingredients, font, measure, body));
		if (card.directions) layers.push(columnsTextLayer("Directions", card.directions, font, measure, body));
		if (card.notes) layers.push(columnsTextLayer("Notes", card.notes, font, measure, body));
		return layers;
	});
}

// --- Index card ---

/** The index card's writing: the design's text size, and its rules spaced by the line spacing. */
export function indexText(design: CardDesign): { size: number; spacing: number } {
	return { size: INDEX.text.size * design.font.size / 100, spacing: lineSpacing(design) };
}

/** The nearest rule on the index card's grid at or below (`down`) or above (`up`) `y`. */
function gridRule(y: number, direction: "up" | "down", step: number): number {
	const k = (y - INDEX.lastRule) / step;
	return INDEX.lastRule + (direction === "down" ? Math.ceil(k) : Math.floor(k)) * step;
}

/** Room between the accent and the title rule, as on Mom's card. */
const TITLE_GAP = 255;

/** Room for the title and the front card's rules, around the accent. */
export function indexOptions(design: CardDesign): IndexLayoutOptions {
	const options: IndexLayoutOptions = {
		titleRegion: { left: INDEX.rules.left, right: INDEX.rules.right },
		frontRules: { first: INDEX.frontFirstRule, last: INDEX.lastRule },
		text: indexText(design),
		titleSize: INDEX.title.size * design.font.titleSize / 100,
	};
	const step = indexText(design).spacing;
	if (design.accent.style === "none") return options;
	const location = design.accent.location;
	const box = accentBox("index", location);
	if (isTop(location)) {
		// Mom's card: the title on a rule beside the art, the writing below it.
		if (isLeft(location)) options.titleRegion = { left: box.right + TITLE_GAP, right: INDEX.rules.right };
		else options.titleRegion = { left: INDEX.rules.left, right: box.left - TITLE_GAP };
		options.frontRules.first = gridRule(box.bottom + 20, "down", step);
	} else {
		options.frontRules.last = gridRule(box.top - 40, "up", step);
	}
	return options;
}

function headingRuns(block: IndexTextBlock): { start: number; length: number }[] {
	const runs: { start: number; length: number }[] = [];
	let at = 0;
	for (const line of block.lines) {
		const start = at + line.tabs;
		if (line.underline) runs.push({ start, length: line.text.length });
		at = start + line.text.length + 1;
	}
	return runs;
}

function indexBodyLayer(
	card: IndexCardLayout, body: IndexTextBlock, font: FontInfo, measure: Measure, text: { size: number; spacing: number },
): CardLayer {
	const { size, spacing } = text;
	const scale = size / INDEX.text.size;
	const u = {
		below: INDEX.underline.below * scale,
		overhangLeft: INDEX.underline.overhangLeft * scale,
		overhangRight: INDEX.underline.overhangRight * scale,
		width: WIDTHS.index.underline * scale,
	};
	const last = body.firstBaseline + (body.lines.length - 1) * spacing;
	return {
		kind: "text",
		name: card.front ? "Recipe" : "Recipe (cont.)",
		text: psdText(body),
		x: body.x,
		baseline: body.firstBaseline,
		align: "left",
		size,
		leading: spacing,
		font,
		underlined: headingRuns(body),
		// Paired ingredients reach the second column through tabs, which measuring ignores.
		bounds: onCard({
			left: body.x - size * 0.2 - u.overhangLeft,
			top: body.firstBaseline - size * 1.1,
			right: INDEX.backRules.right + size,
			bottom: last + size * 0.5 + u.below + u.width,
		}),
		draw: (ctx) => {
			ctx.font = cardFont(size, font.family);
			ctx.textAlign = "left";
			ctx.textBaseline = "alphabetic";
			body.lines.forEach((line, i) => {
				const y = body.firstBaseline + i * spacing;
				for (const seg of tabbedSegments(line, body.x, measure, size)) drawText(ctx, seg.text, seg.x, y, font, size);
				if (line.underline) {
					// An ink underline below the rule, as Mom underlines headings.
					const x = body.x + line.tabs * INDEX.text.tab;
					const uy = y + INDEX.baselineAboveRule + u.below;
					drawStyledLine(ctx, x - u.overhangLeft, uy, x + measure(line.text, size) + u.overhangRight, uy,
						u.width, font.color, "solid");
				}
			});
		},
	};
}

function composeIndex(content: CardContent, { design, measure, art }: ComposeOptions): CardLayer[][] {
	const font = resolveFont(design.font);
	const options = indexOptions(design);
	const box = accentBox("index", design.accent.location);
	const region = options.titleRegion;
	const cards = layoutIndexCards(content, measure, options);

	return cards.map((card) => {
		const layers: CardLayer[] = [];
		const span = card.ruleSpan;
		const lines = design.textLines;
		if (lines.style !== "none") {
			const style = lines.style;
			layers.push(lineLayer("Text Lines", (ctx) => {
				for (const y of card.rules) {
					drawStyledLine(ctx, span.left, y, span.right, y, WIDTHS.index.text, lines.color, style);
				}
			}));
		}

		const td = design.titleDivider;
		if (card.front && td.style === "ornament") {
			// The ornament's line sits at y 563 in the template; put it on the title rule.
			layers.push(titleOrnament(td.color, (region.left + region.right) / 2, INDEX.titleRuleY - 563));
		} else if (card.front && td.style !== "none") {
			const style = lineStyleOf(td.style);
			layers.push(lineLayer("Title Line", (ctx) =>
				drawStyledLine(ctx, region.left, INDEX.titleRuleY, region.right, INDEX.titleRuleY, WIDTHS.index.title, td.color, style)));
		}

		const id = design.ingredientsDivider;
		const dividerLine = card.dividerLine;
		if (dividerLine !== null && id.style !== "none") {
			// One column has no room for the vertical ornament: a line across the blank row instead.
			const style = lineStyleOf(id.style);
			const y = card.rules[dividerLine];
			layers.push(lineLayer("Ingredients Divider", (ctx) =>
				drawStyledLine(ctx, span.left, y, span.right, y, WIDTHS.index.divider, id.color, style)));
		}

		if (card.front && design.accent.style !== "none") layers.push(accentLayer(design, box, art));

		if (card.title) {
			const x = region.left + INDEX.title.indent, baseline = indexTitleBaseline();
			const width = measure(card.title, card.titleSize);
			layers.push({
				kind: "text",
				name: card.title,
				text: card.title,
				x,
				baseline,
				align: "left",
				size: card.titleSize,
				leading: card.titleSize * 1.2,
				font,
				underlined: [],
				bounds: onCard({
					left: x - 40,
					top: baseline - card.titleSize * 1.2,
					right: x + width + 60,
					bottom: baseline + card.titleSize * 0.5,
				}),
				draw: (ctx) => {
					ctx.font = cardFont(card.titleSize, font.family);
					ctx.textAlign = "left";
					ctx.textBaseline = "alphabetic";
					drawText(ctx, card.title, x, baseline, font, card.titleSize);
				},
			});
		}
		if (card.body) layers.push(indexBodyLayer(card, card.body, font, measure, options.text ?? indexText(design)));
		return layers;
	});
}
