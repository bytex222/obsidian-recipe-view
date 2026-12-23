import { SourceBlock, wrapText } from "./card-layout";

/**
 * Full-page export: lays a recipe out on Letter pages in the style of the
 * recipe view (title block with photo and properties, then the side and main
 * columns). Produces drawing operations in page pixels, so it runs without
 * Obsidian or a canvas.
 */

export const PAGE_DPI = 300;
export const PAGE_WIDTH = 2550; // 8.5 in
export const PAGE_HEIGHT = 3300; // 11 in
/** Page size in PDF points. */
export const PAGE_POINTS = { width: 612, height: 792 };

const pt = (points: number) => (points * PAGE_DPI) / 72;

export const PAGE = {
	margin: pt(46),
	bottomMargin: pt(54),
	columnGap: pt(26),
	/** Share of the content width taken by the side (ingredients) column. */
	sideShare: 0.36,
	photo: pt(110),
	photoGap: pt(16),
	titleSize: pt(24),
	titleLineHeight: 1.2,
	propertySize: pt(9.5),
	propertyLineHeight: 1.5,
	propertyGap: pt(14),
	headerGap: pt(22),
	bodySize: pt(11),
	lineHeight: 1.45,
	paragraphGap: pt(6),
	itemGap: pt(2),
	stepGap: pt(6),
	headingGapBefore: pt(12),
	headingGapAfter: pt(4),
	bulletIndent: pt(16),
	numberIndent: pt(20),
	contSize: pt(13),
	footerSize: pt(8.5),
	colors: {
		text: "#222222",
		heading: "#111111",
		muted: "#6b6b6b",
		/** Obsidian's default accent, for property names when the view's isn't known. */
		accent: "#7852ee",
	},
};

const HEADING_SIZES = [pt(20), pt(16), pt(13.5), pt(12)];

export interface PageProperty {
	key: string;
	value: string;
}

export type PageBlock =
	| { kind: "heading"; level: number; text: string }
	| { kind: "item"; list: "bullet" | "number"; marker: string; text: string }
	| { kind: "text"; text: string };

export interface PageContent {
	title: string;
	properties: PageProperty[];
	hasPhoto: boolean;
	/** Colour of the property names, as the view's accent. */
	accent: string;
	side: PageBlock[];
	main: PageBlock[];
}

/** Width of `text` in px at `size` px, bold or regular. */
export type PageMeasure = (text: string, size: number, bold: boolean) => number;

export interface TextOp {
	kind: "text";
	text: string;
	x: number;
	/** Alphabetic baseline. */
	y: number;
	size: number;
	bold: boolean;
	color: string;
	align?: "left" | "center";
}

export interface PhotoOp {
	kind: "photo";
	x: number;
	y: number;
	size: number;
}

export type PageOp = TextOp | PhotoOp;

export interface PageLayout {
	ops: PageOp[];
}

/**
 * A computed CSS colour (`rgb(…)`, `rgba(…)` or `#rrggbb`) as `#rrggbb`, or
 * null if it can't be read or is fully transparent.
 */
export function cssColorToHex(css: string | null | undefined): string | null {
	const value = (css ?? "").trim();
	if (/^#[0-9a-f]{6}$/i.test(value)) return value.toLowerCase();
	const m = value.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i);
	if (!m) return null;
	if (m[4] !== undefined && parseFloat(m[4]) === 0) return null;
	return "#" + [m[1], m[2], m[3]]
		.map((c) => Math.max(0, Math.min(255, Math.round(parseFloat(c)))).toString(16).padStart(2, "0"))
		.join("");
}

/** Collapse whitespace the way the rendered view does. */
export function normalizePageText(text: string): string {
	return text.replace(/\s+/g, " ").trim();
}

/** Turn the routed blocks into the two columns of the page, as the view shows them. */
export function buildPageContent(
	title: string,
	properties: PageProperty[],
	hasPhoto: boolean,
	blocks: SourceBlock[],
	accent: string = PAGE.colors.accent,
): PageContent {
	const content: PageContent = {
		title: normalizePageText(title),
		properties: properties
			.map((p) => ({ key: normalizePageText(p.key), value: normalizePageText(p.value) }))
			.filter((p) => p.key !== "" && p.value !== ""),
		hasPhoto,
		accent,
		side: [],
		main: [],
	};
	for (const block of blocks) {
		const texts = block.texts.map(normalizePageText).filter((t) => t !== "");
		if (texts.length === 0) continue;
		const target = block.column === "left" ? content.side : content.main;
		if (block.role === "heading") {
			target.push({ kind: "heading", level: block.level ?? 2, text: texts[0] });
		} else if (block.role === "ingredients" || block.list === "bullet") {
			target.push(...texts.map((text) => ({ kind: "item" as const, list: "bullet" as const, marker: "\u2022", text })));
		} else if (block.role === "steps" || block.list === "number") {
			target.push(...texts.map((text, i) => ({ kind: "item" as const, list: "number" as const, marker: `${i + 1}.`, text })));
		} else {
			target.push(...texts.map((text) => ({ kind: "text" as const, text })));
		}
	}
	return content;
}

/** One line (or heading line) of a column, positioned relative to its own top. */
interface Unit {
	ops: TextOp[];
	height: number;
	spaceBefore: number;
	keepWithNext: boolean;
}

function headingSize(level: number): number {
	return HEADING_SIZES[Math.min(Math.max(level, 1), HEADING_SIZES.length) - 1];
}

/** Break a column's blocks into line units of the given width. */
function columnUnits(blocks: PageBlock[], width: number, measure: PageMeasure): Unit[] {
	const units: Unit[] = [];
	const body = PAGE.bodySize;
	const bodyLine = body * PAGE.lineHeight;
	const textLine = (text: string, x: number, size: number, bold: boolean, color: string): TextOp => ({
		kind: "text", text, x, y: size * 0.78 + (size * PAGE.lineHeight - size) / 2, size, bold, color,
	});
	let previous: PageBlock | null = null;

	for (const block of blocks) {
		if (block.kind === "heading") {
			const size = headingSize(block.level);
			const lines = wrapText(block.text, () => width, (t, s) => measure(t, s, true), size);
			lines.forEach((line, i) => units.push({
				ops: [textLine(line, 0, size, true, PAGE.colors.heading)],
				height: size * PAGE.lineHeight + (i === lines.length - 1 ? PAGE.headingGapAfter : 0),
				spaceBefore: i === 0 && previous ? PAGE.headingGapBefore : 0,
				keepWithNext: true,
			}));
		} else {
			let indent = 0;
			let gap = PAGE.paragraphGap;
			if (block.kind === "item") {
				indent = block.list === "number"
					? Math.max(PAGE.numberIndent, measure(block.marker, body, false) + pt(6))
					: PAGE.bulletIndent;
				gap = block.list === "number" ? PAGE.stepGap : PAGE.itemGap;
			}
			const lines = wrapText(block.text, () => width - indent, (t, s) => measure(t, s, false), body);
			lines.forEach((line, i) => {
				const ops = [textLine(line, indent, body, false, PAGE.colors.text)];
				if (i === 0 && block.kind === "item") {
					ops.unshift(textLine(block.marker, block.list === "number" ? 0 : pt(4), body, false, PAGE.colors.text));
				}
				units.push({
					ops,
					height: bodyLine,
					spaceBefore: i === 0 && previous && previous.kind !== "heading" ? gap : 0,
					// Don't leave a single line of a paragraph or step behind.
					keepWithNext: i === 0 && lines.length === 2,
				});
			});
		}
		previous = block;
	}
	return units;
}

interface Placement {
	page: number;
	y: number;
	unit: Unit;
}

/** Flow units down pages; `room(page)` is the column height available on a page. */
function paginate(units: Unit[], room: (page: number) => number): Placement[] {
	const placed: Placement[] = [];
	let page = 0;
	let y = 0;
	units.forEach((unit, i) => {
		let before = y === 0 ? 0 : unit.spaceBefore;
		let need = before + unit.height;
		const next = units[i + 1];
		if (unit.keepWithNext && next) need += next.spaceBefore + next.height;
		if (y > 0 && y + need > room(page)) {
			page++;
			y = 0;
			before = 0;
		}
		placed.push({ page, y: y + before, unit });
		y += before + unit.height;
	});
	return placed;
}

interface Run {
	text: string;
	bold: boolean;
	color: string;
}

/** Flow property runs (name, then value words) into lines, keeping a property together when it fits. */
function propertyLines(properties: PageProperty[], accent: string, width: number, measure: PageMeasure): Run[][][] {
	const size = PAGE.propertySize;
	const space = measure(" ", size, false);
	const lines: Run[][][] = [];
	let line: Run[][] = [];
	let used = 0;
	const runsWidth = (runs: Run[]) =>
		runs.reduce((sum, r, i) => sum + measure(r.text, size, r.bold) + (i > 0 ? space : 0), 0);

	for (const property of properties) {
		const words: Run[] = [
			{ text: property.key, bold: true, color: accent },
			...property.value.split(" ").map((text) => ({ text, bold: false, color: PAGE.colors.text })),
		];
		const gap = line.length > 0 ? PAGE.propertyGap : 0;
		if (line.length > 0 && used + gap + runsWidth(words) > width) {
			lines.push(line);
			line = [];
			used = 0;
		}
		// Too long for any line: break between words.
		let current: Run[] = [];
		for (const word of words) {
			const lead = line.length > 0 && current.length === 0 ? PAGE.propertyGap : 0;
			if (current.length > 0 && used + lead + runsWidth([...current, word]) > width) {
				line.push(current);
				lines.push(line);
				line = [];
				used = 0;
				current = [];
			}
			current.push(word);
		}
		used += (line.length > 0 ? PAGE.propertyGap : 0) + runsWidth(current);
		line.push(current);
	}
	if (line.length > 0) lines.push(line);
	return lines;
}

/** The title block of the first page; returns its height. */
function headerOps(content: PageContent, width: number, measure: PageMeasure, ops: PageOp[]): number {
	const top = PAGE.margin;
	let x = PAGE.margin;
	let textWidth = width;
	if (content.hasPhoto) {
		ops.push({ kind: "photo", x, y: top, size: PAGE.photo });
		x += PAGE.photo + PAGE.photoGap;
		textWidth -= PAGE.photo + PAGE.photoGap;
	}

	let y = top;
	const size = PAGE.titleSize;
	for (const line of wrapText(content.title, () => textWidth, (t, s) => measure(t, s, true), size)) {
		y += size * PAGE.titleLineHeight;
		ops.push({ kind: "text", text: line, x, y: y - size * 0.25, size, bold: true, color: PAGE.colors.heading });
	}

	const propSize = PAGE.propertySize;
	const space = measure(" ", propSize, false);
	if (content.properties.length > 0) y += pt(6);
	for (const line of propertyLines(content.properties, content.accent, textWidth, measure)) {
		y += propSize * PAGE.propertyLineHeight;
		let at = x;
		line.forEach((property, p) => {
			if (p > 0) at += PAGE.propertyGap;
			property.forEach((run, r) => {
				if (r > 0) at += space;
				ops.push({ kind: "text", text: run.text, x: at, y: y - propSize * 0.35, size: propSize, bold: run.bold, color: run.color });
				at += measure(run.text, propSize, run.bold);
			});
		});
	}
	const height = Math.max(y - top, content.hasPhoto ? PAGE.photo : 0);
	return height + PAGE.headerGap;
}

/** Lay the recipe out on as many Letter pages as it needs. */
export function layoutPages(content: PageContent, measure: PageMeasure): PageLayout[] {
	const width = PAGE_WIDTH - 2 * PAGE.margin;
	const firstOps: PageOp[] = [];
	const headerHeight = headerOps(content, width, measure, firstOps);
	const contHeight = PAGE.contSize * 1.3 + PAGE.headerGap;
	const bottom = PAGE_HEIGHT - PAGE.bottomMargin;
	const columnTop = (page: number) => PAGE.margin + (page === 0 ? headerHeight : contHeight);
	const room = (page: number) => bottom - columnTop(page);

	// One column when either side is empty, as in the view.
	const twoColumns = content.side.length > 0 && content.main.length > 0;
	const sideWidth = twoColumns ? Math.round((width - PAGE.columnGap) * PAGE.sideShare) : width;
	const columns = twoColumns
		? [
			{ x: PAGE.margin, units: columnUnits(content.side, sideWidth, measure) },
			{ x: PAGE.margin + sideWidth + PAGE.columnGap, units: columnUnits(content.main, width - sideWidth - PAGE.columnGap, measure) },
		]
		: [{ x: PAGE.margin, units: columnUnits(content.side.length > 0 ? content.side : content.main, width, measure) }];

	const placements = columns.map((c) => ({ x: c.x, placed: paginate(c.units, room) }));
	const pageCount = Math.max(1, ...placements.flatMap((c) => c.placed.map((p) => p.page + 1)));
	const pages: PageLayout[] = Array.from({ length: pageCount }, (_, i) => ({ ops: i === 0 ? firstOps : [] }));

	for (const { x, placed } of placements) {
		for (const { page, y, unit } of placed) {
			const top = columnTop(page) + y;
			for (const op of unit.ops) pages[page].ops.push({ ...op, x: x + op.x, y: top + op.y });
		}
	}

	if (pageCount > 1) {
		pages.forEach((page, i) => {
			if (i > 0) {
				const title = `${content.title} (cont.)`;
				const [line] = wrapText(title, () => width, (t, s) => measure(t, s, true), PAGE.contSize);
				page.ops.unshift({
					kind: "text", text: line, x: PAGE.margin, y: PAGE.margin + PAGE.contSize,
					size: PAGE.contSize, bold: true, color: PAGE.colors.muted,
				});
			}
			page.ops.push({
				kind: "text", text: `${i + 1} / ${pageCount}`, x: PAGE_WIDTH / 2, y: PAGE_HEIGHT - PAGE.bottomMargin / 2,
				size: PAGE.footerSize, bold: false, color: PAGE.colors.muted, align: "center",
			});
		});
	}
	return pages;
}
