/**
 * Print sheets: exported 6 × 4 cards placed two to a Letter page, with crop
 * marks, ready to print and cut. Kept free of DOM and Obsidian imports so it
 * is testable; the cards arrive already encoded as JPEGs.
 */

import { PAGE_POINTS } from "./page-layout";
import { PdfImage, PdfPage } from "./pdf";

/** Card size in points (6 × 4 inch). */
export const PRINT_CARD = { width: 6 * 72, height: 4 * 72 };
/** Space between the two cards on a sheet, so each can be cut on its own. */
export const PRINT_GAP = 36;
/** Crop marks: how far from the card they start, and how long they are. */
const MARK_OFFSET = 9;
const MARK_LENGTH = 18;

/** Lower-left corner of each card slot, top slot first, in PDF points (y up). */
export function slotOrigins(): { x: number; y: number }[] {
	const x = (PAGE_POINTS.width - PRINT_CARD.width) / 2;
	const top = (PAGE_POINTS.height + PRINT_GAP) / 2;
	return [
		{ x, y: top },
		{ x, y: top - PRINT_GAP - PRINT_CARD.height },
	];
}

/**
 * The order cards are printed in when several recipes share a print sheet:
 * an index into all the recipes' cards, run together, or null for a blank.
 * `cardCounts[r]` is how many cards recipe r has.
 *
 * Double-sided, each recipe is padded to an even number of cards, so the
 * next one starts on the front of a fresh card instead of the back of the
 * last one.
 */
export function printSequence(cardCounts: number[], doubleSided: boolean): (number | null)[] {
	const out: (number | null)[] = [];
	let next = 0;
	for (const count of cardCounts) {
		for (let i = 0; i < count; i++) out.push(next++);
		if (doubleSided && count % 2 === 1) out.push(null);
	}
	// A blank back at the very end needn't be printed.
	while (out.length > 0 && out[out.length - 1] === null) out.pop();
	return out;
}

/**
 * Which card goes in each slot of each page: an index into the cards, or
 * null for an empty slot. `cards` is a card count (cards 0 to n - 1 in
 * order) or a sequence from `printSequence`.
 *
 * One-sided, the cards simply run two to a page. Double-sided, card 1 is the
 * front of the first printed card and card 2 its back, card 3 the front of
 * the next, and so on: pages alternate fronts and backs, each back page in
 * the same slots as its front page, for printers that flip on the long edge.
 * The cards sit centred across the page, so a back lands exactly behind its
 * front.
 */
export function printPlan(cards: number | (number | null)[], doubleSided: boolean): (number | null)[][] {
	const sequence = typeof cards === "number" ? Array.from({ length: cards }, (_, i) => i) : cards;
	const pages: (number | null)[][] = [];
	const at = (i: number) => (i < sequence.length ? sequence[i] : null);
	if (!doubleSided) {
		for (let i = 0; i < sequence.length; i += 2) pages.push([at(i), at(i + 1)]);
		return pages;
	}
	// Four cards to a sheet: two fronts, then their two backs.
	for (let i = 0; i < sequence.length; i += 4) {
		pages.push([at(i), at(i + 2)]);
		pages.push([at(i + 1), at(i + 3)]);
	}
	// A last sheet with nothing on its back needs no back page. Blank backs
	// earlier on stay, so later fronts and backs still pair up.
	const last = pages[pages.length - 1];
	if (pages.length > 0 && last.every((c) => c === null)) pages.pop();
	return pages;
}

/** Whether page `index` of a print sheet is printed on the back of a sheet. */
export function isBackPage(index: number, doubleSided: boolean): boolean {
	return doubleSided && index % 2 === 1;
}

const num = (n: number) => String(Math.round(n * 100) / 100);

/**
 * Crop marks just outside the corners of a card whose lower-left corner is
 * at (x, y), in points with y up: [x1, y1, x2, y2] for each mark.
 */
export function cropMarkSegments(x: number, y: number): [number, number, number, number][] {
	const { width: w, height: h } = PRINT_CARD;
	const out: [number, number, number, number][] = [];
	for (const cx of [x, x + w]) {
		for (const cy of [y, y + h]) {
			const dx = cx === x ? -1 : 1;
			const dy = cy === y ? -1 : 1;
			// One mark along each edge's line, pointing away from the card.
			out.push([cx + dx * MARK_OFFSET, cy, cx + dx * (MARK_OFFSET + MARK_LENGTH), cy]);
			out.push([cx, cy + dy * MARK_OFFSET, cx, cy + dy * (MARK_OFFSET + MARK_LENGTH)]);
		}
	}
	return out;
}

function cropMarks(x: number, y: number): string[] {
	return cropMarkSegments(x, y).map(([x1, y1, x2, y2]) => `${num(x1)} ${num(y1)} m ${num(x2)} ${num(y2)} l`);
}

/** The PDF pages of a plan, with `cards[i]` the image of card i. */
export function printSheetPages(plan: (number | null)[][], cards: PdfImage[]): PdfPage[] {
	const slots = slotOrigins();
	return plan.map((page) => {
		const out: string[] = [];
		const images: PdfImage[] = [];
		page.forEach((card, slot) => {
			if (card === null) return;
			const { x, y } = slots[slot];
			out.push("q", `${num(PRINT_CARD.width)} 0 0 ${num(PRINT_CARD.height)} ${num(x)} ${num(y)} cm`,
				`/Im${images.length} Do`, "Q");
			images.push(cards[card]);
			out.push("q", "0.5 G", "0.5 w", ...cropMarks(x, y), "S", "Q");
		});
		return { content: out.join("\n"), images };
	});
}
