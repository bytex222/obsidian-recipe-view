import { describe, expect, test } from "@jest/globals";
import { CardBlock, CardContent, layoutCards, psdText } from "./card-layout";
import { DEFAULT_INDEX_OPTIONS, INDEX, layoutIndexCards, tabbedSegments } from "./card-index";
import { BODY, PLAIN } from "./card-template";

/** Every character is half the font size wide. */
const measure = (text: string, size: number) => text.length * size * 0.5;

function content(overrides: Partial<CardContent> = {}): CardContent {
	return { title: "Rum Cake", ingredients: [], steps: [], notes: [], ...overrides };
}

const item = (text: string): CardBlock => ({ kind: "item", marker: "\u2022", text });
const heading = (text: string): CardBlock => ({ kind: "heading", text: `${text}:` });
const items = (n: number, prefix = "item") => Array.from({ length: n }, (_, i) => item(`${prefix} ${i + 1}`));
const steps = (n: number) => Array.from({ length: n }, (_, i) => ({ kind: "item" as const, marker: `${i + 1}.`, text: `Step ${i + 1}.` }));

/** Rules on the front card and on later cards. */
const FRONT_LINES = Math.floor((INDEX.lastRule - INDEX.frontFirstRule) / INDEX.rules.spacing) + 1;
const BACK_LINES = Math.floor((INDEX.lastRule - INDEX.backFirstRule) / INDEX.rules.spacing) + 1;

describe("layoutIndexCards", () => {
	/** Mom's card: rules start under the corner art. */
	const MOM_OPTIONS = { titleRegion: { left: 2094, right: INDEX.rules.right }, frontRules: { first: 1604, last: INDEX.lastRule } };

	test("a short recipe fits on the front, the title in capitals, steps unnumbered", () => {
		const cards = layoutIndexCards(content({ ingredients: items(3), steps: steps(2) }), measure);
		expect(cards).toHaveLength(1);
		const [card] = cards;
		expect(card.front).toBe(true);
		expect(card.title).toBe("RUM CAKE");
		expect(card.rules).toHaveLength(FRONT_LINES);
		expect(card.body?.firstBaseline).toBe(INDEX.frontFirstRule - INDEX.baselineAboveRule);
		expect(card.body?.lines.map((l) => l.text)).toEqual(["item 1", "item 2", "item 3", "", "Step 1.", "Step 2."]);
	});

	test("headings are capitalised and underlined, and their items indented", () => {
		const [card] = layoutIndexCards(content({ ingredients: [heading("Cake"), ...items(2)] }), measure);
		const [h, first] = card.body?.lines ?? [];
		expect(h).toEqual({ text: "CAKE:", tabs: 0, underline: true });
		expect(first.tabs).toBeGreaterThan(h.tabs);
		expect(first.underline).toBeUndefined();
	});

	test("directions that don't fit beside the ingredients go on the back", () => {
		const cards = layoutIndexCards(content({ ingredients: items(FRONT_LINES - 2), steps: steps(3) }), measure);
		expect(cards).toHaveLength(2);
		expect(cards[0].body?.lines).toHaveLength(FRONT_LINES - 2);
		expect(cards[1].front).toBe(false);
		expect(cards[1].title).toBe("");
		expect(cards[1].rules).toHaveLength(BACK_LINES);
		expect(cards[1].body?.lines.map((l) => l.text)).toEqual(["Step 1.", "Step 2.", "Step 3."]);
	});

	test("short ingredients pair up, last group first, to keep them on the front", () => {
		const ingredients = [heading("Cake"), ...items(FRONT_LINES - 4, "cake"), heading("Glaze"), ...items(4, "glaze")];
		const cards = layoutIndexCards(content({ ingredients }), measure);
		expect(cards).toHaveLength(1);
		const lines = cards[0].body?.lines ?? [];
		expect(lines).toHaveLength(FRONT_LINES);
		// The cake items are still one to a line; the glaze shares two lines.
		expect(lines.filter((l) => l.text.includes("\t")).map((l) => l.text.replace(/\t+/, " | "))).toEqual([
			"glaze 1 | glaze 2",
			"glaze 3 | glaze 4",
		]);
	});

	test("paired ingredients line up in the second column", () => {
		const ingredients = [heading("A"), ...items(FRONT_LINES - 3, "a"), heading("B"), item("1 cup sugar"), item("1/2 cup rum")];
		const [card] = layoutIndexCards(content({ ingredients }), measure);
		const pair = card.body?.lines.find((l) => l.text.includes("\t"));
		expect(pair).toBeDefined();
		if (!pair) return;
		const segments = tabbedSegments(pair, INDEX.x, measure);
		expect(segments.map((s) => s.text)).toEqual(["1 cup sugar", "1/2 cup rum"]);
		expect(segments[1].x).toBeCloseTo(INDEX.x + 26 * INDEX.text.tab);
	});

	test("ingredients are left one to a line when pairing can't save the card", () => {
		const long = Array.from({ length: FRONT_LINES + 3 }, (_, i) => item(`${"long ingredient ".repeat(6)}${i}`));
		const cards = layoutIndexCards(content({ ingredients: long }), measure);
		expect(cards.length).toBeGreaterThan(1);
		expect(cards.flatMap((c) => c.body?.lines ?? []).some((l) => l.text.includes("\t"))).toBe(false);
	});

	test("notes follow the directions under a heading", () => {
		const [card] = layoutIndexCards(content({ steps: steps(1), notes: ["Freezes well."] }), measure);
		expect(card.body?.lines.map((l) => l.text)).toEqual(["Step 1.", "NOTE:", "Freezes well."]);
	});

	test("a very long title is scaled down to fit", () => {
		const [card] = layoutIndexCards(content({ title: "x".repeat(80), steps: steps(1) }), measure);
		expect(card.titleSize).toBeLessThan(INDEX.title.size);
		const { left, right } = DEFAULT_INDEX_OPTIONS.titleRegion;
		expect(measure(card.title, card.titleSize)).toBeCloseTo(right - left - 2 * INDEX.title.indent);
	});

	test("an accent above the writing moves the front card's rules down, as on Mom's card", () => {
		const [card] = layoutIndexCards(content({ ingredients: items(2) }), measure, MOM_OPTIONS);
		expect(card.rules[0]).toBe(1604);
		expect(card.rules).toHaveLength(10);
		expect(card.body?.firstBaseline).toBe(1604 - INDEX.baselineAboveRule);
	});

	test("the back is ruled from top to bottom, and sits towards its binder edge", () => {
		const [front, back] = layoutIndexCards(content({ ingredients: items(3), steps: steps(20) }), measure, MOM_OPTIONS);
		expect(front.ruleSpan).toEqual({ left: INDEX.rules.left, right: INDEX.rules.right });
		expect(front.body?.x).toBe(INDEX.x);
		expect(back.rules[0]).toBe(INDEX.backFirstRule);
		expect(back.rules[back.rules.length - 1]).toBe(INDEX.lastRule);
		expect(back.ruleSpan).toEqual(INDEX.backRules);
		expect(back.body?.x).toBe(INDEX.x + INDEX.backRules.left - INDEX.rules.left);
	});

	test("the title is fitted to the room beside the accent", () => {
		const [card] = layoutIndexCards(content({ title: "x".repeat(60), steps: steps(1) }), measure, MOM_OPTIONS);
		expect(measure(card.title, card.titleSize)).toBeCloseTo(INDEX.rules.right - 2094 - 2 * INDEX.title.indent);
	});

	test("records the blank line between ingredients and directions that share a card", () => {
		const [card] = layoutIndexCards(content({ ingredients: items(2), steps: steps(1) }), measure);
		expect(card.dividerLine).toBe(2);
		expect(card.body?.lines[2].text).toBe("");
		const [alone] = layoutIndexCards(content({ steps: steps(2) }), measure);
		expect(alone.dividerLine).toBeNull();
	});

	test("PSD text carries the tabs between paired ingredients", () => {
		const block = { x: INDEX.x, firstBaseline: 0, lines: [{ text: "a\t\tb", tabs: 4 }] };
		expect(psdText(block)).toBe("\t\t\t\ta\t\tb");
	});
});

describe("layoutCards options", () => {
	test("a first-card limit shortens that column on the first card only", () => {
		const full = layoutCards(content({ ingredients: items(30) }), measure);
		const limited = layoutCards(content({ ingredients: items(30) }), measure, { firstCard: { leftLastBaseline: 3000 } });
		expect(limited[0].ingredients?.lines.length).toBeLessThan(full[0].ingredients?.lines.length ?? 0);
		expect(limited[1].ingredients?.lines.length).toBe(full[0].ingredients?.lines.length);
	});

	test("a first-card title width scales the first title only", () => {
		const cards = layoutCards(content({ title: "x".repeat(40), ingredients: items(30) }), measure, {
			firstCard: { titleMaxWidth: 3000 },
		});
		expect(measure(cards[0].title, cards[0].titleSize)).toBeCloseTo(3000);
		expect(cards[1].titleSize).toBeGreaterThan(cards[0].titleSize);
	});

	test("both columns start on the same baseline", () => {
		const [card] = layoutCards(content({ ingredients: items(2), steps: steps(2) }), measure, {
			firstBaseline: PLAIN.firstBaseline,
		});
		expect(card.ingredients?.firstBaseline).toBe(PLAIN.firstBaseline);
		expect(card.directions?.firstBaseline).toBe(PLAIN.firstBaseline);
	});

	test("notes at the foot of a column stay in line with the other column", () => {
		const [card] = layoutCards(content({ ingredients: items(2), steps: steps(2), notes: ["Keeps."] }), measure, {
			firstBaseline: PLAIN.firstBaseline,
		});
		const offset = ((card.notes?.firstBaseline ?? NaN) - PLAIN.firstBaseline) / BODY.lineHeight;
		expect(offset).toBeGreaterThan(0);
		expect(offset).toBeCloseTo(Math.round(offset));
	});
});
