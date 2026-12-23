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
 * Which card goes in each slot of each page: an index into the recipe's
 * cards, or null for an empty slot.
 *
 * One-sided, the cards simply run two to a page. Double-sided, card 1 is the
 * front of the first printed card and card 2 its back, card 3 the front of
 * the next, and so on: pages alternate fronts and backs, each back page in
 * the same slots as its front page, for printers that flip on the long edge.
 * The cards sit centred across the page, so a back lands exactly behind its
 * front.
 */
export function printPlan(cardCount: number, doubleSided: boolean): (number | null)[][] {
	const pages: (number | null)[][] = [];
	const at = (i: number) => (i < cardCount ? i : null);
	if (!doubleSided) {
		for (let i = 0; i < cardCount; i += 2) pages.push([at(i), at(i + 1)]);
		return pages;
	}
	// Four cards to a sheet: two fronts, then their two backs.
	for (let i = 0; i < cardCount; i += 4) {
		pages.push([at(i), at(i + 2)]);
		pages.push([at(i + 1), at(i + 3)]);
	}
	// A last sheet with nothing on its back needs no back page.
	const last = pages[pages.length - 1];
	if (pages.length > 0 && last.every((c) => c === null)) pages.pop();
	return pages;
}

const num = (n: number) => String(Math.round(n * 100) / 100);

/** Crop marks just outside the corners of a card at (x, y). */
function cropMarks(x: number, y: number): string[] {
	const { width: w, height: h } = PRINT_CARD;
	const out: string[] = [];
	for (const cx of [x, x + w]) {
		for (const cy of [y, y + h]) {
			const dx = cx === x ? -1 : 1;
			const dy = cy === y ? -1 : 1;
			// One mark along each edge's line, pointing away from the card.
			out.push(`${num(cx + dx * MARK_OFFSET)} ${num(cy)} m ${num(cx + dx * (MARK_OFFSET + MARK_LENGTH))} ${num(cy)} l`);
			out.push(`${num(cx)} ${num(cy + dy * MARK_OFFSET)} m ${num(cx)} ${num(cy + dy * (MARK_OFFSET + MARK_LENGTH))} l`);
		}
	}
	return out;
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
