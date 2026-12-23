import { BODY, DIVIDER, LEFT_COLUMN, RIGHT_COLUMN, TITLE } from "./card-template";

/** How the parser routed a top-level block, recorded for card export. */
export interface ExportBlockInfo {
	/** Matches the `data-export-index` attribute on the mounted component. */
	index: number;
	role: "ingredients" | "steps" | "heading" | "text";
	column: "left" | "right";
	/** Heading level, for headings. */
	level?: number;
	/** A heading that matched a routing pattern (e.g. "Ingredients"), not a subheading. */
	structural?: boolean;
}

/** A routed block together with the text currently shown for it. */
export interface SourceBlock extends Omit<ExportBlockInfo, "index"> {
	/** One entry per list item, or the single text of a heading or paragraph. */
	texts: string[];
	/** For a plain list outside the ingredients and steps, how its items are marked. */
	list?: "bullet" | "number";
}

export type CardBlock =
	| { kind: "item"; marker: string; text: string }
	| { kind: "heading"; text: string }
	| { kind: "text"; text: string };

export interface CardContent {
	title: string;
	ingredients: CardBlock[];
	steps: CardBlock[];
	notes: string[];
}

/** Width of `text` in px when set in the card font at `size` px. */
export type Measure = (text: string, size: number) => number;

export interface CardLine {
	text: string;
	/** Leading tab stops, as in the PSD text (each is {@link BODY.tab} wide). */
	tabs: number;
}

export interface CardTextBlock {
	x: number;
	firstBaseline: number;
	lines: CardLine[];
}

export interface CardLayout {
	title: string;
	titleSize: number;
	/** Where the ingredients divider sits, or null when the card has no ingredients. */
	dividerX: number | null;
	ingredients: CardTextBlock | null;
	directions: CardTextBlock | null;
	notes: CardTextBlock | null;
}

const VULGAR_FRACTION = "[\u00BC-\u00BE\u2150-\u215E]";
const NOTES_HEADING = /\b(notes?|tips?)\b/i;

/**
 * Make displayed recipe text safe for the card font: unicode fractions
 * ("1½", "¹⁄₂") become ASCII ("1 1/2", "1/2"), and whitespace is collapsed.
 */
export function normalizeCardText(text: string): string {
	return text
		.replace(new RegExp(`(\\d)(${VULGAR_FRACTION})`, "g"), "$1 $2")
		.normalize("NFKC")
		.replace(/\u2044/g, "/")
		.replace(/\s+/g, " ")
		.trim();
}

/** Turn the routed blocks of a recipe into the content shown on the card. */
export function buildCardContent(title: string, blocks: SourceBlock[]): CardContent {
	const content: CardContent = { title: normalizeCardText(title), ingredients: [], steps: [], notes: [] };
	let notesLevel: number | null = null;
	let seenHeading = false;

	for (const block of blocks) {
		const texts = block.texts.map(normalizeCardText).filter((t) => t !== "");
		if (texts.length === 0) continue;

		if (block.role === "heading") {
			const level = block.level ?? 1;
			if (notesLevel !== null && level <= notesLevel) notesLevel = null;
			seenHeading = true;
			if (notesLevel === null && NOTES_HEADING.test(texts[0])) {
				notesLevel = level;
				continue;
			}
			if (notesLevel !== null) {
				content.notes.push(texts[0]);
				continue;
			}
			if (block.structural) continue;
			const target = block.column === "left" ? content.ingredients : content.steps;
			target.push({ kind: "heading", text: /[:.!?]$/.test(texts[0]) ? texts[0] : `${texts[0]}:` });
			continue;
		}

		if (notesLevel !== null) {
			content.notes.push(...texts);
			continue;
		}

		if (block.role === "ingredients") {
			content.ingredients.push(...texts.map((text) => ({ kind: "item" as const, marker: "\u2022", text })));
		} else if (block.role === "steps") {
			content.steps.push(...texts.map((text, i) => ({ kind: "item" as const, marker: `${i + 1}.`, text })));
		} else if (seenHeading) {
			// Paragraphs before the first heading are introductions, not card content.
			const target = block.column === "left" ? content.ingredients : content.steps;
			target.push(...texts.map((text) => ({ kind: "text" as const, text })));
		}
	}
	return content;
}

/**
 * Greedy word wrap. `widthFor(i)` is the room on line `i`; a word longer than
 * a whole line is broken between characters.
 */
export function wrapText(
	text: string,
	widthFor: (lineIndex: number) => number,
	measure: Measure,
	size: number,
): string[] {
	const lines: string[] = [];
	let current = "";
	const fits = (s: string) => measure(s, size) <= widthFor(lines.length);

	for (const word of text.split(" ").filter((w) => w !== "")) {
		const candidate = current ? `${current} ${word}` : word;
		if (fits(candidate)) {
			current = candidate;
			continue;
		}
		if (current) {
			lines.push(current);
			current = "";
		}
		let rest = word;
		// A single character always goes on a line, however narrow, so this ends.
		while (rest.length > 1 && !fits(rest)) {
			let cut = rest.length - 1;
			while (cut > 1 && !fits(rest.slice(0, cut))) cut--;
			lines.push(rest.slice(0, cut));
			rest = rest.slice(cut);
		}
		current = rest;
	}
	if (current || lines.length === 0) lines.push(current);
	return lines;
}

function blockLines(block: CardBlock, width: number, measure: Measure, m: BodyMetrics): CardLine[] {
	if (block.kind === "item") {
		const wrapped = wrapText(
			`${block.marker} ${block.text}`,
			(i) => (i === 0 ? width : width - BODY.tab),
			measure,
			m.size,
		);
		return wrapped.map((text, i) => ({ text, tabs: i === 0 ? 0 : 1 }));
	}
	return wrapText(block.text, () => width, measure, m.size).map((text) => ({ text, tabs: 0 }));
}

function noteLines(note: string, bulleted: boolean, width: number, measure: Measure, m: BodyMetrics): CardLine[] {
	if (!bulleted) {
		return wrapText(note, () => width - BODY.tab, measure, m.size).map((text) => ({ text, tabs: 1 }));
	}
	return wrapText(
		`\u2022 ${note}`,
		(i) => width - BODY.tab * (i === 0 ? 1 : 2),
		measure,
		m.size,
	).map((text, i) => ({ text, tabs: i === 0 ? 1 : 2 }));
}

/** A run of lines that stays together on a card where it can. */
interface Unit {
	/** Lines for a column of the given width; fixed once a unit is split. */
	layout: (width: number) => CardLine[];
	/** Leave a blank line before this unit unless it starts a column. */
	spaceBefore: boolean;
	/** Don't end a column with this unit (headings). */
	keepWithNext: boolean;
}

function blockUnits(blocks: CardBlock[], measure: Measure, spaced: boolean, m: BodyMetrics): Unit[] {
	return blocks.map((block, i) => ({
		layout: (width: number) => blockLines(block, width, measure, m),
		spaceBefore: spaced && block.kind === "heading" && i > 0,
		keepWithNext: block.kind === "heading",
	}));
}

function noteUnits(notes: string[], measure: Measure, m: BodyMetrics): Unit[] {
	if (notes.length === 0) return [];
	const bulleted = notes.length > 1;
	const header: Unit = {
		layout: () => [{ text: bulleted ? "Notes:" : "Note:", tabs: 0 }],
		spaceBefore: true,
		keepWithNext: true,
	};
	return [header, ...notes.map((note) => ({
		layout: (width: number) => noteLines(note, bulleted, width, measure, m),
		spaceBefore: false,
		keepWithNext: false,
	}))];
}

/**
 * Take as many whole units from the front of `queue` as fit in `capacity`
 * lines. A unit that can't fit even in an empty column is split, and the
 * rest of it stays at the front of the queue.
 */
function fillColumn(queue: Unit[], capacity: number, width: number): CardLine[] {
	const out: CardLine[] = [];
	while (queue.length > 0) {
		const unit = queue[0];
		const lines = unit.layout(width);
		const blank = out.length > 0 && unit.spaceBefore ? 1 : 0;
		const next = unit.keepWithNext && queue.length > 1 ? 1 : 0;
		if (out.length + blank + lines.length + next <= capacity) {
			if (blank) out.push({ text: "", tabs: 0 });
			out.push(...lines);
			queue.shift();
			continue;
		}
		if (out.length === 0 || lines.length > capacity) {
			const room = capacity - out.length - blank;
			if (room <= 0) break;
			if (blank) out.push({ text: "", tabs: 0 });
			out.push(...lines.slice(0, room));
			const rest = lines.slice(room);
			queue[0] = { layout: () => rest, spaceBefore: false, keepWithNext: unit.keepWithNext };
		}
		break;
	}
	return out;
}

/** A block whose last line sits on the last baseline of its column. */
function footBlock(
	x: number, firstBaseline: number, columnCapacity: number, lines: CardLine[], m: BodyMetrics,
): CardTextBlock {
	return { x, firstBaseline: firstBaseline + (columnCapacity - lines.length) * m.lineHeight, lines };
}

/** Whether `lines` fit below `used` lines of a column, after a blank line. */
function fitsUnder(used: number, columnCapacity: number, lines: CardLine[]): boolean {
	return used + 1 + lines.length <= columnCapacity;
}

function capacity(firstBaseline: number, m: BodyMetrics, lastBaseline = BODY.lastBaseline): number {
	return Math.max(0, Math.floor((lastBaseline - firstBaseline) / m.lineHeight) + 1);
}

function lineWidth(line: CardLine, measure: Measure, m: BodyMetrics): number {
	return line.tabs * BODY.tab + measure(line.text, m.size);
}

/**
 * Lay the recipe out on as many cards as it needs. Blank lines before
 * subheadings are dropped when that saves a second card.
 */
export function layoutCards(content: CardContent, measure: Measure, options: CardLayoutOptions = {}): CardLayout[] {
	const spaced = layoutWithSpacing(content, measure, true, options);
	if (spaced.length === 1) return spaced;
	const compact = layoutWithSpacing(content, measure, false, options);
	return compact.length < spaced.length ? compact : spaced;
}

/** Size and line spacing of the body text. */
export interface BodyMetrics {
	size: number;
	lineHeight: number;
}

/** The template's body text: 35.8 pt with 200% leading. */
export const TEMPLATE_BODY: BodyMetrics = { size: BODY.size, lineHeight: BODY.lineHeight };

export interface CardLayoutOptions {
	/** Body text size and spacing; the template's by default. */
	body?: BodyMetrics;
	/** Largest title size; the template's by default. */
	titleSize?: number;
	/**
	 * Start both columns on this baseline, so their lines share one ruling,
	 * instead of the template's two.
	 */
	firstBaseline?: number;
	/** Room taken on the first card, by a corner accent. */
	firstCard?: {
		/** Lowest baseline in the ingredients column. */
		leftLastBaseline?: number;
		/** Lowest baseline in the directions column. */
		rightLastBaseline?: number;
		/** Widest the title may be. */
		titleMaxWidth?: number;
	};
}

function layoutWithSpacing(
	content: CardContent, measure: Measure, spaced: boolean, options: CardLayoutOptions,
): CardLayout[] {
	const m = options.body ?? TEMPLATE_BODY;
	const leftQueue = blockUnits(content.ingredients, measure, spaced, m);
	const stepsQueue = blockUnits(content.steps, measure, spaced, m);
	const notesQueue = noteUnits(content.notes, measure, m);
	const leftWidth = DIVIDER.maxX - DIVIDER.gap - LEFT_COLUMN.x;
	const leftFirst = options.firstBaseline ?? LEFT_COLUMN.firstBaseline;
	const rightFirst = options.firstBaseline ?? RIGHT_COLUMN.firstBaseline;
	const cards: CardLayout[] = [];
	do {
		const first = cards.length === 0 ? options.firstCard : undefined;
		const leftCapacity = capacity(leftFirst, m, first?.leftLastBaseline);
		const rightCapacity = capacity(rightFirst, m, first?.rightLastBaseline);
		const leftLines = fillColumn(leftQueue, leftCapacity, leftWidth);
		let dividerX: number | null = null;
		let rightX = LEFT_COLUMN.x;
		if (leftLines.length > 0) {
			const widest = Math.max(...leftLines.map((l) => lineWidth(l, measure, m)));
			dividerX = Math.round(Math.min(DIVIDER.maxX, Math.max(DIVIDER.minX, LEFT_COLUMN.x + widest + DIVIDER.gap)));
			rightX = dividerX + RIGHT_COLUMN.offsetFromDivider;
		}
		const rightWidth = RIGHT_COLUMN.rightEdge - rightX;
		const stepLines = fillColumn(stepsQueue, rightCapacity, rightWidth);

		let notes: CardTextBlock | null = null;
		if (stepsQueue.length === 0 && notesQueue.length > 0) {
			const beside = notesQueue.flatMap((u) => u.layout(rightWidth));
			const underWidth = dividerX === null ? null : dividerX - DIVIDER.gap - LEFT_COLUMN.x;
			const under = underWidth === null ? null : notesQueue.flatMap((u) => u.layout(underWidth));
			if (stepLines.length > 0 && fitsUnder(stepLines.length, rightCapacity, beside)) {
				// Notes sit at the foot of the directions, as in the template.
				notes = footBlock(rightX, rightFirst, rightCapacity, beside, m);
				notesQueue.length = 0;
			} else if (under && fitsUnder(leftLines.length, leftCapacity, under)) {
				// No room beside the directions: use the foot of the ingredients.
				notes = footBlock(LEFT_COLUMN.x, leftFirst, leftCapacity, under, m);
				notesQueue.length = 0;
			} else if (stepLines.length === 0) {
				const lines = fillColumn(notesQueue, rightCapacity, rightWidth);
				notes = { x: rightX, firstBaseline: rightFirst, lines };
			}
		}

		cards.push({
			title: cards.length === 0 ? content.title : `${content.title} (cont.)`,
			titleSize: 0,
			dividerX,
			ingredients: leftLines.length > 0
				? { x: LEFT_COLUMN.x, firstBaseline: leftFirst, lines: leftLines }
				: null,
			directions: stepLines.length > 0
				? { x: rightX, firstBaseline: rightFirst, lines: stepLines }
				: null,
			notes,
		});
	} while (leftQueue.length > 0 || stepsQueue.length > 0 || notesQueue.length > 0);

	cards.forEach((card, i) => {
		const maxWidth = Math.min(TITLE.maxWidth, (i === 0 ? options.firstCard?.titleMaxWidth : undefined) ?? Infinity);
		const size = options.titleSize ?? TITLE.size;
		const width = measure(card.title, size);
		card.titleSize = width > maxWidth ? size * maxWidth / width : size;
	});
	return cards;
}

/** The text of a block as written into a PSD text layer, tabs included. */
export function psdText(block: CardTextBlock): string {
	return block.lines.map((l) => "\t".repeat(l.tabs) + l.text).join("\n");
}
