import { describe, expect, test } from "@jest/globals";
import { PAGE_POINTS } from "./page-layout";
import { PRINT_CARD, cropMarkSegments, isBackPage, printPlan, printSequence, printSheetPages, slotOrigins } from "./print-sheet";

describe("printPlan", () => {
	test("one-sided runs the cards two to a page", () => {
		expect(printPlan(1, false)).toEqual([[0, null]]);
		expect(printPlan(2, false)).toEqual([[0, 1]]);
		expect(printPlan(3, false)).toEqual([[0, 1], [2, null]]);
	});

	test("double-sided puts each even card behind the one before it", () => {
		expect(printPlan(2, true)).toEqual([[0, null], [1, null]]);
		expect(printPlan(4, true)).toEqual([[0, 2], [1, 3]]);
		expect(printPlan(3, true)).toEqual([[0, 2], [1, null]]);
		expect(printPlan(6, true)).toEqual([[0, 2], [1, 3], [4, null], [5, null]]);
	});

	test("double-sided leaves out a back page with nothing on it", () => {
		expect(printPlan(1, true)).toEqual([[0, null]]);
		expect(printPlan(5, true)).toEqual([[0, 2], [1, 3], [4, null]]);
	});

	test("no cards, no pages", () => {
		expect(printPlan(0, false)).toEqual([]);
		expect(printPlan(0, true)).toEqual([]);
	});
});

describe("printSequence", () => {
	test("one-sided runs every recipe's cards together", () => {
		expect(printSequence([3, 1, 2], false)).toEqual([0, 1, 2, 3, 4, 5]);
	});

	test("double-sided starts each recipe on the front of a fresh card", () => {
		expect(printSequence([3, 2], true)).toEqual([0, 1, 2, null, 3, 4]);
		expect(printSequence([1, 1, 1], true)).toEqual([0, null, 1, null, 2]);
	});

	test("drops a blank back at the end", () => {
		expect(printSequence([2, 1], true)).toEqual([0, 1, 2]);
		expect(printSequence([], true)).toEqual([]);
		expect(printSequence([0, 0], false)).toEqual([]);
	});
});

describe("printPlan with a sequence", () => {
	test("matches the count form for a plain run of cards", () => {
		for (const n of [0, 1, 2, 3, 5, 6]) {
			for (const doubleSided of [false, true]) {
				expect(printPlan(printSequence([n], doubleSided), doubleSided)).toEqual(printPlan(n, doubleSided));
			}
		}
	});

	test("keeps padded backs blank so later cards still pair up", () => {
		// Recipe A: cards 0-2, recipe B: cards 3-4.
		const plan = printPlan(printSequence([3, 2], true), true);
		expect(plan).toEqual([[0, 2], [1, null], [3, null], [4, null]]);
		// Every back sits behind the front of the same recipe.
		expect(isBackPage(1, true)).toBe(true);
		expect(isBackPage(2, true)).toBe(false);
		expect(isBackPage(1, false)).toBe(false);
	});
});

describe("cropMarkSegments", () => {
	test("puts two marks at each corner, outside the card", () => {
		const marks = cropMarkSegments(100, 100);
		expect(marks).toHaveLength(8);
		for (const [x1, y1, x2, y2] of marks) {
			const outsideX = (x: number) => x < 100 || x > 100 + PRINT_CARD.width;
			const outsideY = (y: number) => y < 100 || y > 100 + PRINT_CARD.height;
			expect(outsideX(x1) || outsideY(y1)).toBe(true);
			expect(outsideX(x2) || outsideY(y2)).toBe(true);
		}
	});
});

describe("slotOrigins", () => {
	test("cards are centred across the page, so backs line up after a long-edge flip", () => {
		for (const { x } of slotOrigins()) {
			expect(x + PRINT_CARD.width / 2).toBeCloseTo(PAGE_POINTS.width / 2);
		}
	});

	test("both cards fit on the page without overlapping", () => {
		const [top, bottom] = slotOrigins();
		expect(top.y + PRINT_CARD.height).toBeLessThanOrEqual(PAGE_POINTS.height);
		expect(bottom.y).toBeGreaterThanOrEqual(0);
		expect(bottom.y + PRINT_CARD.height).toBeLessThan(top.y);
	});
});

describe("printSheetPages", () => {
	const image = (n: number) => ({ jpeg: new Uint8Array([n]), width: 10, height: 10 });

	test("places each card's image in its slot, skipping empty slots", () => {
		const cards = [image(0), image(1), image(2)];
		const pages = printSheetPages([[0, 2], [1, null]], cards);
		expect(pages[0].images).toEqual([cards[0], cards[2]]);
		expect(pages[1].images).toEqual([cards[1]]);
		expect(pages[1].content.match(/Do/g)).toHaveLength(1);
		expect(pages[0].content).toContain("/Im1 Do");
	});
});
