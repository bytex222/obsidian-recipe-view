import { describe, expect, test } from "@jest/globals";
import { PAGE_POINTS } from "./page-layout";
import { PRINT_CARD, printPlan, printSheetPages, slotOrigins } from "./print-sheet";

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
