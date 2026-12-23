/**
 * The index card layout: one column of writing on a ruled 6 × 4 card, after
 * Mom's own recipe cards. Headings are written in capitals and underlined,
 * ingredients are indented below them, and steps are written out as
 * sentences. The ingredients go on the front and the directions on the back,
 * unless the whole recipe fits on the front, and short ingredients are
 * paired up side by side when that keeps them on the front.
 *
 * Only placement is decided here; the look (font, colours, lines, accent)
 * comes from the card design, in `card-compose.ts`. No DOM or Obsidian
 * imports, so it runs in tests.
 */
import { CardBlock, CardContent, CardLine, CardTextBlock, Measure, wrapText } from "./card-layout";
import { PSD_TEXT_SCALE } from "./card-template";

/**
 * Measured from 1200 PPI scans of Mom's blank cards, except the back, which
 * is ruled nearly to the top rather than leaving the printed card's blank
 * band there.
 */
export const INDEX = {
	/** Printed card rules on the front, a quarter inch apart. */
	rules: { left: 316, right: 6719, spacing: 300 },
	/** The back's rules sit further right: the binder edge is on the other side. */
	backRules: { left: 444, right: 6856 },
	/** The rule the title is written on. */
	titleRuleY: 882,
	title: { size: 380, indent: 130 },
	/** First rule on the front when no accent sits above it. */
	frontFirstRule: 1304,
	/** First rule on the back, and on any later card: one rule down from the top of the grid. */
	backFirstRule: 704,
	lastRule: 4304,
	/** Writing sits just above the rule. */
	baselineAboveRule: 30,
	/** Left edge of the writing on the front; tab stops are counted from here. */
	x: 356,
	/** 36 pt tab stops at the PSD text scale, so PSD tabs line up. */
	text: { size: 320, tab: 36 * PSD_TEXT_SCALE },
	/** Ink underline under headings, below the rule. */
	underline: { below: 55, overhangLeft: 60, overhangRight: 20 },
};

/** Room the corner accent leaves for the title and the front card's rules. */
export interface IndexLayoutOptions {
	/** Where the title rule starts and ends. */
	titleRegion: { left: number; right: number };
	/** The front card's first and last rules. */
	frontRules: { first: number; last: number };
	/** Text size, and the rule spacing that goes with it. */
	text?: { size: number; spacing: number };
	/** Largest title size. */
	titleSize?: number;
}

export const DEFAULT_INDEX_OPTIONS: IndexLayoutOptions = {
	titleRegion: { left: INDEX.rules.left, right: INDEX.rules.right },
	frontRules: { first: INDEX.frontFirstRule, last: INDEX.lastRule },
};

/** Leading tab stops for each kind of line. */
const TABS = {
	heading: 0,
	/** Ingredients under a heading are indented well in, as on the card. */
	ingredient: 4,
	/** Ingredients with no heading above them. */
	ingredientUnheaded: 1,
	/** Wrapped ingredient lines hang under the ingredient's text. */
	ingredientWrap: 2,
	/** A step starts slightly in, and runs on from the margin. */
	stepFirst: 1,
	stepWrap: 0,
};

export interface IndexLine extends CardLine {
	/** Headings are underlined in ink. */
	underline?: boolean;
}

export interface IndexTextBlock extends CardTextBlock {
	lines: IndexLine[];
}

export interface IndexCardLayout {
	/** Only the front card has the title and the corner accent. */
	front: boolean;
	title: string;
	titleSize: number;
	/** Where the rules are drawn. */
	rules: number[];
	/** How far across they run. */
	ruleSpan: { left: number; right: number };
	body: IndexTextBlock | null;
	/** The blank line between the ingredients and the directions, if they share the card. */
	dividerLine: number | null;
}

function rulesBetween(first: number, last: number, spacing: number): number[] {
	const rules: number[] = [];
	for (let y = first; y <= last; y += spacing) rules.push(y);
	return rules;
}

/**
 * The rules on card `index`. Odd cards are backs; a later even card is the
 * front of another card, written on from the top as backs are.
 */
export function indexRuleSpan(index: number): { left: number; right: number } {
	return index % 2 === 1 ? INDEX.backRules : { left: INDEX.rules.left, right: INDEX.rules.right };
}

/** Left edge of the writing on card `index`. */
function writingX(index: number): number {
	return INDEX.x + indexRuleSpan(index).left - INDEX.rules.left;
}

/** Room for writing that starts `tabs` stops in, on the front or back alike. */
function widthAt(tabs: number): number {
	const room = Math.min(INDEX.rules.right - INDEX.x, INDEX.backRules.right - writingX(1));
	return room - 60 - tabs * INDEX.text.tab;
}

function wrapLines(text: string, firstTabs: number, restTabs: number, measure: Measure, size: number): IndexLine[] {
	return wrapText(text, (i) => widthAt(i === 0 ? firstTabs : restTabs), measure, size)
		.map((t, i) => ({ text: t, tabs: i === 0 ? firstTabs : restTabs }));
}

/** "Cake:" becomes "CAKE:", as Mom writes headings. */
function headingText(text: string): string {
	const upper = text.toUpperCase();
	return /[:.!?]$/.test(upper) ? upper : `${upper}:`;
}

/** A run of lines kept on one card where it can be. */
interface Unit {
	lines: IndexLine[];
	/** Don't end a card with this unit (headings). */
	keepWithNext: boolean;
}

function headingUnit(text: string): Unit {
	return { lines: [{ text: headingText(text), tabs: TABS.heading, underline: true }], keepWithNext: true };
}

/** Tab stop of the second column when short ingredients are written side by side. */
const SECOND_COLUMN_TABS = 26;
/** Least space left before the second column. */
const COLUMN_GAP = 150;

/** Where a tab after text ending at `pos` (from the margin) lands: the next stop, as in Photoshop. */
function nextTabStop(pos: number): number {
	return (Math.floor(pos / INDEX.text.tab) + 1) * INDEX.text.tab;
}

/**
 * Two short ingredients on one line, the second in the right-hand column,
 * or null if either is too long. The tabs between them reach that column.
 */
function pairLine(a: string, b: string, tabs: number, measure: Measure, size: number): IndexLine | null {
	const column = SECOND_COLUMN_TABS * INDEX.text.tab;
	const end = tabs * INDEX.text.tab + measure(a, size);
	if (end + COLUMN_GAP > column || measure(b, size) > widthAt(SECOND_COLUMN_TABS)) return null;
	let pos = end;
	let gap = "";
	while (pos < column - 1) {
		pos = nextTabStop(pos);
		gap += "\t";
	}
	return { text: `${a}${gap}${b}`, tabs };
}

/**
 * The ingredients, split into groups at each heading. Items in the groups
 * named in `paired` are written two to a line where they're short enough,
 * as Mom did to keep a recipe on the front of the card.
 */
function ingredientUnits(
	blocks: CardBlock[], measure: Measure, size: number, paired: ReadonlySet<number> = new Set(),
): Unit[] {
	const headed = blocks.some((b) => b.kind === "heading");
	const itemTabs = headed ? TABS.ingredient : TABS.ingredientUnheaded;
	const units: Unit[] = [];
	let group = 0;
	for (let i = 0; i < blocks.length; i++) {
		const block = blocks[i];
		if (block.kind === "heading") {
			if (i > 0) group++;
			units.push(headingUnit(block.text));
			continue;
		}
		const tabs = block.kind === "item" ? itemTabs : TABS.heading;
		const next = blocks[i + 1];
		if (paired.has(group) && block.kind === "item" && next?.kind === "item") {
			const line = pairLine(block.text, next.text, tabs, measure, size);
			if (line) {
				units.push({ lines: [line], keepWithNext: false });
				i++;
				continue;
			}
		}
		units.push({ lines: wrapLines(block.text, tabs, tabs + TABS.ingredientWrap, measure, size), keepWithNext: false });
	}
	return units;
}

/** How many ingredient groups there are, counting a heading as starting one. */
function groupCount(blocks: CardBlock[]): number {
	return blocks.reduce((n, b, i) => n + (b.kind === "heading" && i > 0 ? 1 : 0), 1);
}

/**
 * The ingredients as they go on the cards: one to a line, unless pairing
 * them up, from the last group back, lets them all fit on the front.
 */
function fittedIngredientUnits(blocks: CardBlock[], measure: Measure, size: number, frontLines: number): Unit[] {
	const plain = ingredientUnits(blocks, measure, size);
	if (lineCount(plain) <= frontLines) return plain;
	const paired = new Set<number>();
	for (let g = groupCount(blocks) - 1; g >= 0; g--) {
		paired.add(g);
		const units = ingredientUnits(blocks, measure, size, paired);
		if (lineCount(units) <= frontLines) return units;
	}
	return plain;
}

/** Text segments of a line and where each starts, following its tabs. */
export function tabbedSegments(
	line: IndexLine, x: number, measure: Measure, size: number = INDEX.text.size,
): { text: string; x: number }[] {
	const parts = line.text.split("\t");
	const segments: { text: string; x: number }[] = [];
	let pos = line.tabs * INDEX.text.tab;
	parts.forEach((text, i) => {
		if (i > 0) pos = nextTabStop(pos);
		if (text) segments.push({ text, x: x + pos });
		pos += measure(text, size);
	});
	return segments;
}

function stepUnits(blocks: CardBlock[], notes: string[], measure: Measure, size: number): Unit[] {
	const units = blocks.map((block): Unit => {
		if (block.kind === "heading") return headingUnit(block.text);
		// Steps are written out as sentences, without their numbers.
		return { lines: wrapLines(block.text, TABS.stepFirst, TABS.stepWrap, measure, size), keepWithNext: false };
	});
	if (notes.length > 0) {
		units.push(headingUnit(notes.length > 1 ? "Notes" : "Note"));
		for (const note of notes) {
			units.push({ lines: wrapLines(note, TABS.stepFirst, TABS.stepWrap, measure, size), keepWithNext: false });
		}
	}
	return units;
}

function lineCount(units: Unit[]): number {
	return units.reduce((n, u) => n + u.lines.length, 0);
}

/**
 * Move as many whole units from the front of `queue` into `out` as fit in
 * `capacity` lines. A unit too long for an empty card is split.
 */
function fill(queue: Unit[], out: IndexLine[], capacity: number) {
	while (queue.length > 0) {
		const unit = queue[0];
		const next = unit.keepWithNext && queue.length > 1 ? 1 : 0;
		if (out.length + unit.lines.length + next <= capacity) {
			out.push(...unit.lines);
			queue.shift();
			continue;
		}
		if (out.length === 0 || unit.lines.length > capacity) {
			const room = capacity - out.length;
			if (room <= 0) break;
			out.push(...unit.lines.slice(0, room));
			queue[0] = { lines: unit.lines.slice(room), keepWithNext: unit.keepWithNext };
		}
		break;
	}
}

/** Lay the recipe out on as many index cards as it needs. */
export function layoutIndexCards(
	content: CardContent, measure: Measure, options: IndexLayoutOptions = DEFAULT_INDEX_OPTIONS,
): IndexCardLayout[] {
	const { size, spacing } = options.text ?? { size: INDEX.text.size, spacing: INDEX.rules.spacing };
	const titleSize = options.titleSize ?? INDEX.title.size;
	const frontRules = rulesBetween(options.frontRules.first, options.frontRules.last, spacing);
	const ingredients = fittedIngredientUnits(content.ingredients, measure, size, frontRules.length);
	const steps = stepUnits(content.steps, content.notes, measure, size);
	const cards: IndexCardLayout[] = [];

	do {
		const front = cards.length === 0;
		const rules = front ? frontRules : rulesBetween(INDEX.backFirstRule, INDEX.lastRule, spacing);
		const lines: IndexLine[] = [];
		let dividerLine: number | null = null;
		fill(ingredients, lines, rules.length);
		if (ingredients.length === 0 && steps.length > 0) {
			// A blank line between the ingredients and the directions, room allowing.
			const gap = lines.length > 0 && lines.length + 1 < rules.length;
			// The directions go on the back, unless they all fit on the front too.
			const fitsHere = lines.length + (gap ? 1 : 0) + lineCount(steps) <= rules.length;
			if (!front || fitsHere || lines.length === 0) {
				const before = lines.length;
				if (gap) lines.push({ text: "", tabs: 0 });
				fill(steps, lines, rules.length);
				// Don't leave a blank line that nothing followed.
				if (gap && lines.length === before + 1) lines.pop();
				else if (gap) dividerLine = before;
			}
		}
		cards.push({
			front,
			title: front ? content.title.toUpperCase() : "",
			titleSize,
			rules,
			ruleSpan: indexRuleSpan(cards.length),
			body: lines.length > 0
				? { x: writingX(cards.length), firstBaseline: rules[0] - INDEX.baselineAboveRule, lines }
				: null,
			dividerLine,
		});
	} while (ingredients.length > 0 || steps.length > 0);

	const front = cards[0];
	const maxWidth = options.titleRegion.right - options.titleRegion.left - INDEX.title.indent * 2;
	const width = measure(front.title, titleSize);
	if (width > maxWidth) front.titleSize = titleSize * maxWidth / width;
	return cards;
}

/** Baseline of the title, written on the title rule. */
export function indexTitleBaseline(): number {
	return INDEX.titleRuleY - INDEX.baselineAboveRule;
}
