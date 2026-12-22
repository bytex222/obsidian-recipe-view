import { BODY, CARD_HEIGHT, CARD_WIDTH, FONT_FAMILY, ORNAMENTS, OrnamentShape, TITLE } from "./card-template";
import { CardLayout, CardTextBlock } from "./card-layout";

/** The drawing calls used here, so any 2D canvas context can be passed in. */
export type Ctx = Pick<CanvasRenderingContext2D,
	"beginPath" | "moveTo" | "bezierCurveTo" | "closePath" | "fill" | "stroke" | "fillRect" | "fillText" |
	"save" | "restore" | "translate"
> & {
	fillStyle: CanvasRenderingContext2D["fillStyle"];
	strokeStyle: CanvasRenderingContext2D["strokeStyle"];
	lineWidth: number;
	lineCap: CanvasLineCap;
	lineJoin: CanvasLineJoin;
	font: string;
	textAlign: CanvasTextAlign;
	textBaseline: CanvasTextBaseline;
};

export interface Bounds { left: number; top: number; right: number; bottom: number }

export function cardFont(size: number): string {
	return `${size}px "${FONT_FAMILY}"`;
}

/** Trace and paint one ornament path, shifted right by `dx`. */
export function drawShape(ctx: Ctx, shape: OrnamentShape, dx = 0) {
	const k = shape.knots;
	ctx.beginPath();
	ctx.moveTo(k[0][2] + dx, k[0][3]);
	const segments = shape.closed ? k.length : k.length - 1;
	for (let i = 0; i < segments; i++) {
		const a = k[i];
		const b = k[(i + 1) % k.length];
		ctx.bezierCurveTo(a[4] + dx, a[5], b[0] + dx, b[1], b[2] + dx, b[3]);
	}
	if (shape.closed) ctx.closePath();
	ctx.fillStyle = "#000";
	ctx.strokeStyle = "#000";
	if (shape.stroke > 0) {
		ctx.lineWidth = shape.stroke;
		ctx.lineCap = "round";
		ctx.lineJoin = "round";
		ctx.stroke();
	} else {
		ctx.fill();
	}
}

/** Box around a shape's anchors and control points, with room for its stroke. */
export function shapeBounds(shape: OrnamentShape, dx = 0): Bounds {
	const xs = shape.knots.flatMap((k) => [k[0], k[2], k[4]]).map((x) => x + dx);
	const ys = shape.knots.flatMap((k) => [k[1], k[3], k[5]]);
	const pad = shape.stroke / 2 + 4;
	return {
		left: Math.floor(Math.min(...xs) - pad),
		top: Math.floor(Math.min(...ys) - pad),
		right: Math.ceil(Math.max(...xs) + pad),
		bottom: Math.ceil(Math.max(...ys) + pad),
	};
}

export function drawTitle(ctx: Ctx, card: CardLayout) {
	ctx.fillStyle = "#000";
	ctx.font = cardFont(card.titleSize);
	ctx.textAlign = "center";
	ctx.textBaseline = "alphabetic";
	ctx.fillText(card.title, TITLE.x, TITLE.baseline);
}

export function drawTextBlock(ctx: Ctx, block: CardTextBlock) {
	ctx.fillStyle = "#000";
	ctx.font = cardFont(BODY.size);
	ctx.textAlign = "left";
	ctx.textBaseline = "alphabetic";
	block.lines.forEach((line, i) => {
		if (!line.text) return;
		ctx.fillText(line.text, block.x + line.tabs * BODY.tab, block.firstBaseline + i * BODY.lineHeight);
	});
}

/** A generous box around a text block, for sizing its PSD layer. */
export function textBounds(block: CardTextBlock, widthOf: (text: string) => number): Bounds {
	const widest = Math.max(0, ...block.lines.map((l) => l.tabs * BODY.tab + widthOf(l.text)));
	const lastBaseline = block.firstBaseline + (block.lines.length - 1) * BODY.lineHeight;
	return {
		left: Math.floor(block.x - BODY.size * 0.2),
		top: Math.floor(block.firstBaseline - BODY.size * 1.1),
		right: Math.min(CARD_WIDTH, Math.ceil(block.x + widest + BODY.size * 0.2)),
		bottom: Math.min(CARD_HEIGHT, Math.ceil(lastBaseline + BODY.size * 0.5)),
	};
}

export function titleBounds(card: CardLayout, width: number): Bounds {
	return {
		left: Math.max(0, Math.floor(TITLE.x - width / 2 - card.titleSize * 0.2)),
		top: Math.floor(TITLE.baseline - card.titleSize * 1.1),
		right: Math.min(CARD_WIDTH, Math.ceil(TITLE.x + width / 2 + card.titleSize * 0.2)),
		bottom: Math.ceil(TITLE.baseline + card.titleSize * 0.5),
	};
}

/**
 * Paint the whole card: white background, ornaments and text. The divider
 * shapes are stored relative to the divider, so they shift by its x.
 */
export function drawCard(ctx: Ctx, card: CardLayout) {
	ctx.fillStyle = "#fff";
	ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
	for (const shape of ORNAMENTS["Title Line"]) drawShape(ctx, shape);
	if (card.dividerX !== null) {
		for (const shape of ORNAMENTS["Ingredients Divider"]) drawShape(ctx, shape, card.dividerX);
	}
	drawTitle(ctx, card);
	for (const block of [card.ingredients, card.directions, card.notes]) {
		if (block) drawTextBlock(ctx, block);
	}
}
