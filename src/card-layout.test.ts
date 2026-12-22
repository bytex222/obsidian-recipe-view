import { describe, expect, test } from "@jest/globals";
import { BODY, DIVIDER, LEFT_COLUMN, RIGHT_COLUMN, TITLE } from "./card-template";
import { CardContent, SourceBlock, buildCardContent, layoutCards, normalizeCardText, psdText, wrapText } from "./card-layout";

/** Every character is half the font size wide. */
const measure = (text: string, size: number) => text.length * size * 0.5;
const charsPerLine = (width: number) => Math.floor(width / (BODY.size * 0.5));

function content(overrides: Partial<CardContent> = {}): CardContent {
	return { title: "Test", ingredients: [], steps: [], notes: [], ...overrides };
}

const items = (n: number, marker = "\u2022") =>
	Array.from({ length: n }, (_, i) => ({ kind: "item" as const, marker, text: `item ${i + 1}` }));

describe("normalizeCardText", () => {
	test("turns unicode fractions into ASCII", () => {
		expect(normalizeCardText("1\u00BD cups")).toBe("1 1/2 cups");
		expect(normalizeCardText("\u00BE tsp")).toBe("3/4 tsp");
		expect(normalizeCardText("1 \u00B9\u2044\u2083 cups")).toBe("1 1/3 cups");
	});

	test("collapses whitespace, including non-breaking spaces", () => {
		expect(normalizeCardText("  2\u00A0cups \n flour ")).toBe("2 cups flour");
	});
});

describe("buildCardContent", () => {
	const block = (b: Partial<SourceBlock> & Pick<SourceBlock, "role" | "texts">): SourceBlock =>
		({ column: "right", ...b });

	test("routes ingredients, numbered steps and notes", () => {
		const result = buildCardContent("Cake", [
			block({ role: "heading", column: "left", level: 2, structural: true, texts: ["Ingredients"] }),
			block({ role: "ingredients", column: "left", texts: ["1 cup flour", "2 eggs"] }),
			block({ role: "heading", level: 2, structural: true, texts: ["Directions"] }),
			block({ role: "steps", texts: ["Mix.", "Bake."] }),
			block({ role: "heading", level: 2, structural: true, texts: ["Notes"] }),
			block({ role: "text", texts: ["Freezes well.", "Makes 12."] }),
		]);
		expect(result.ingredients).toEqual([
			{ kind: "item", marker: "\u2022", text: "1 cup flour" },
			{ kind: "item", marker: "\u2022", text: "2 eggs" },
		]);
		expect(result.steps).toEqual([
			{ kind: "item", marker: "1.", text: "Mix." },
			{ kind: "item", marker: "2.", text: "Bake." },
		]);
		expect(result.notes).toEqual(["Freezes well.", "Makes 12."]);
	});

	test("keeps subheadings, with a colon, and skips the intro before any heading", () => {
		const result = buildCardContent("Pie", [
			block({ role: "text", texts: ["A family favourite."] }),
			block({ role: "heading", column: "left", level: 2, structural: true, texts: ["Ingredients"] }),
			block({ role: "heading", column: "left", level: 3, texts: ["Filling"] }),
			block({ role: "ingredients", column: "left", texts: ["6 apples"] }),
			block({ role: "heading", column: "left", level: 3, texts: ["Topping:"] }),
		]);
		expect(result.steps).toEqual([]);
		expect(result.ingredients).toEqual([
			{ kind: "heading", text: "Filling:" },
			{ kind: "item", marker: "\u2022", text: "6 apples" },
			{ kind: "heading", text: "Topping:" },
		]);
	});

	test("a heading at the notes level or above ends the notes", () => {
		const result = buildCardContent("X", [
			block({ role: "heading", level: 2, structural: true, texts: ["Notes"] }),
			block({ role: "text", texts: ["Note one."] }),
			block({ role: "heading", level: 2, structural: true, texts: ["Directions"] }),
			block({ role: "steps", texts: ["Do it."] }),
		]);
		expect(result.notes).toEqual(["Note one."]);
		expect(result.steps).toHaveLength(1);
	});
});

describe("wrapText", () => {
	test("wraps at word boundaries, with a narrower width after the first line", () => {
		const widths = [measure("aaa bbb", 10), measure("ccc", 10)];
		expect(wrapText("aaa bbb ccc ddd", (i) => widths[Math.min(i, 1)], measure, 10))
			.toEqual(["aaa bbb", "ccc", "ddd"]);
	});

	test("breaks a word longer than the line", () => {
		expect(wrapText("abcdefgh", () => measure("abc", 10), measure, 10)).toEqual(["abc", "def", "gh"]);
	});

	test("ends even when no character fits", () => {
		expect(wrapText("abc", () => 0, measure, 10)).toEqual(["a", "b", "c"]);
	});
});

describe("layoutCards", () => {
	test("a short recipe fits on one card laid out like the template", () => {
		const [card, ...rest] = layoutCards(content({ ingredients: items(3), steps: items(3, "1.") }), measure);
		expect(rest).toEqual([]);
		expect(card.titleSize).toBeCloseTo(TITLE.size);
		expect(card.ingredients).toMatchObject({ x: LEFT_COLUMN.x, firstBaseline: LEFT_COLUMN.firstBaseline });
		expect(card.dividerX).toBe(DIVIDER.minX);
		expect(card.directions?.x).toBe(DIVIDER.minX + RIGHT_COLUMN.offsetFromDivider);
		expect(card.directions?.firstBaseline).toBe(RIGHT_COLUMN.firstBaseline);
	});

	test("the divider follows the longest ingredient line", () => {
		const long = "x".repeat(40);
		const [card] = layoutCards(content({ ingredients: [{ kind: "item", marker: "\u2022", text: long }] }), measure);
		const expected = LEFT_COLUMN.x + measure(`\u2022 ${long}`, BODY.size) + DIVIDER.gap;
		expect(card.dividerX).toBe(Math.round(expected));
	});

	test("long steps wrap with a hanging indent", () => {
		const width = RIGHT_COLUMN.rightEdge - (DIVIDER.minX + RIGHT_COLUMN.offsetFromDivider);
		const words = Array.from({ length: charsPerLine(width) }, () => "word").join(" ");
		const [card] = layoutCards(content({ ingredients: items(1), steps: [{ kind: "item", marker: "1.", text: words }] }), measure);
		const lines = card.directions!.lines;
		expect(lines.length).toBeGreaterThan(1);
		expect(lines[0].tabs).toBe(0);
		expect(lines.slice(1).every((l) => l.tabs === 1)).toBe(true);
	});

	test("overflowing ingredients continue on a second card", () => {
		const cards = layoutCards(content({ ingredients: items(20), steps: items(2, "1.") }), measure);
		expect(cards).toHaveLength(2);
		expect(cards[1].title).toBe("Test (cont.)");
		const total = cards.reduce((n, c) => n + (c.ingredients?.lines.length ?? 0), 0);
		expect(total).toBe(20);
		expect(cards[0].ingredients!.lines.at(-1)!.text).toBe("\u2022 item 13");
	});

	test("a card without ingredients has no divider and full-width directions", () => {
		const cards = layoutCards(content({ ingredients: items(2), steps: items(30, "1.") }), measure);
		expect(cards.length).toBeGreaterThan(1);
		expect(cards[1].dividerX).toBeNull();
		expect(cards[1].directions?.x).toBe(LEFT_COLUMN.x);
	});

	test("drops the blank lines before subheadings when that saves a card", () => {
		const heading = (text: string) => ({ kind: "heading" as const, text });
		// 2 headings + 11 items = 13 lines: fits only without the blank line.
		const ingredients = [heading("A:"), ...items(5), heading("B:"), ...items(6)];
		const cards = layoutCards(content({ ingredients }), measure);
		expect(cards).toHaveLength(1);
		expect(cards[0].ingredients!.lines.some((l) => l.text === "")).toBe(false);
	});

	test("notes sit at the foot of the directions when they fit", () => {
		const [card] = layoutCards(content({ ingredients: items(2), steps: items(2, "1."), notes: ["Keeps a week."] }), measure);
		const notes = card.notes!;
		expect(notes.x).toBe(card.directions!.x);
		expect(notes.lines.map((l) => [l.text, l.tabs])).toEqual([["Note:", 0], ["Keeps a week.", 1]]);
		const lastBaseline = notes.firstBaseline + (notes.lines.length - 1) * BODY.lineHeight;
		expect(lastBaseline).toBeLessThanOrEqual(BODY.lastBaseline);
		expect(lastBaseline).toBeGreaterThan(BODY.lastBaseline - BODY.lineHeight);
	});

	test("notes go under the ingredients when the directions column is full", () => {
		const cards = layoutCards(content({ ingredients: items(2), steps: items(13, "1."), notes: ["Note."] }), measure);
		expect(cards).toHaveLength(1);
		expect(cards[0].notes!.x).toBe(LEFT_COLUMN.x);
	});

	test("several notes are bulleted", () => {
		const [card] = layoutCards(content({ steps: items(1, "1."), notes: ["One.", "Two."] }), measure);
		expect(card.notes!.lines.map((l) => l.text)).toEqual(["Notes:", "\u2022 One.", "\u2022 Two."]);
	});

	test("a very long title is scaled down to fit", () => {
		const [card] = layoutCards(content({ title: "T".repeat(100) }), measure);
		expect(measure(card.title, card.titleSize)).toBeCloseTo(TITLE.maxWidth);
	});
});

describe("psdText", () => {
	test("writes continuation lines with leading tabs", () => {
		expect(psdText({ x: 0, firstBaseline: 0, lines: [{ text: "1. Mix", tabs: 0 }, { text: "well.", tabs: 1 }] }))
			.toBe("1. Mix\n\twell.");
	});
});
