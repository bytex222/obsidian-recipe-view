/**
 * Pictures of what an export will produce, for the export menu: print sheets,
 * full pages and single cards, drawn from the same layouts the export writes.
 */

import { CardLayer, drawLayers } from "./card-render";
import { CARD_HEIGHT, CARD_WIDTH } from "./card-template";
import { PAGE_HEIGHT, PAGE_POINTS, PAGE_WIDTH, PageLayout } from "./page-layout";
import { PRINT_CARD, cropMarkSegments, slotOrigins } from "./print-sheet";

function newCanvas(width: number, height: number): HTMLCanvasElement {
	const canvas = document.createElement("canvas");
	canvas.width = Math.max(1, Math.round(width));
	canvas.height = Math.max(1, Math.round(height));
	return canvas;
}

function context(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
	const ctx = canvas.getContext("2d");
	if (!ctx) throw new Error("Canvas drawing isn't available");
	return ctx;
}

/** A single 6 × 4 card, `width` px wide. */
export function drawCardPreview(layers: CardLayer[], width: number): HTMLCanvasElement {
	const scale = width / CARD_WIDTH;
	const canvas = newCanvas(width, CARD_HEIGHT * scale);
	const ctx = context(canvas);
	ctx.scale(scale, scale);
	drawLayers(ctx, layers);
	return canvas;
}

/**
 * A Letter print sheet, `width` px wide: the cards in their slots, as
 * `printSheetPages` places them, with crop marks.
 */
export function drawPrintSheetPreview(
	page: (number | null)[], cards: CardLayer[][], width: number,
): HTMLCanvasElement {
	const scale = width / PAGE_POINTS.width;
	const canvas = newCanvas(width, PAGE_POINTS.height * scale);
	const ctx = context(canvas);
	ctx.fillStyle = "#ffffff";
	ctx.fillRect(0, 0, canvas.width, canvas.height);
	// PDF points have y up; the canvas has y down.
	const flipY = (y: number) => (PAGE_POINTS.height - y) * scale;
	const slots = slotOrigins();
	page.forEach((card, slot) => {
		if (card === null) return;
		const { x, y } = slots[slot];
		const left = x * scale;
		const top = flipY(y + PRINT_CARD.height);
		const cardScale = (PRINT_CARD.width * scale) / CARD_WIDTH;
		ctx.save();
		ctx.translate(left, top);
		ctx.beginPath();
		ctx.rect(0, 0, PRINT_CARD.width * scale, PRINT_CARD.height * scale);
		ctx.clip();
		ctx.scale(cardScale, cardScale);
		drawLayers(ctx, cards[card]);
		ctx.restore();
		// A hairline round the card, as the cut edge, so blank cards show.
		ctx.save();
		ctx.strokeStyle = "rgba(0, 0, 0, 0.12)";
		ctx.lineWidth = 1;
		ctx.strokeRect(left, top, PRINT_CARD.width * scale, PRINT_CARD.height * scale);
		ctx.strokeStyle = "#808080";
		ctx.lineWidth = Math.max(0.5, 0.5 * scale);
		ctx.beginPath();
		for (const [x1, y1, x2, y2] of cropMarkSegments(x, y)) {
			ctx.moveTo(x1 * scale, flipY(y1));
			ctx.lineTo(x2 * scale, flipY(y2));
		}
		ctx.stroke();
		ctx.restore();
	});
	return canvas;
}

/** The PDF's standard Helvetica, or the closest the system has. */
function pageFont(size: number, bold: boolean): string {
	return `${bold ? "bold " : ""}${size}px Helvetica, Arial, sans-serif`;
}

/** A full Letter page, `width` px wide, drawn from the same layout as the PDF. */
export function drawPagePreview(
	page: PageLayout, photo: ImageBitmap | null, width: number,
): HTMLCanvasElement {
	const scale = width / PAGE_WIDTH;
	const canvas = newCanvas(width, PAGE_HEIGHT * scale);
	const ctx = context(canvas);
	ctx.fillStyle = "#ffffff";
	ctx.fillRect(0, 0, canvas.width, canvas.height);
	ctx.scale(scale, scale);
	ctx.textBaseline = "alphabetic";
	for (const op of page.ops) {
		if (op.kind === "photo") {
			if (!photo) continue;
			ctx.save();
			ctx.beginPath();
			const r = op.size * 0.04;
			// roundRect is missing from this TypeScript version's DOM types.
			(ctx as unknown as { roundRect(x: number, y: number, w: number, h: number, r: number): void })
				.roundRect(op.x, op.y, op.size, op.size, r);
			ctx.clip();
			ctx.drawImage(photo, op.x, op.y, op.size, op.size);
			ctx.restore();
			continue;
		}
		ctx.font = pageFont(op.size, op.bold);
		ctx.fillStyle = op.color;
		ctx.textAlign = op.align === "center" ? "center" : "left";
		ctx.fillText(op.text, op.x, op.y);
	}
	return canvas;
}
