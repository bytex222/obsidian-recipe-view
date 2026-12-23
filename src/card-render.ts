import type { LineStyle } from "./card-design";
import { CARD_HEIGHT, CARD_WIDTH, OrnamentShape } from "./card-template";

/** The drawing calls used here, so any 2D canvas context can be passed in. */
export type Ctx = Pick<CanvasRenderingContext2D,
	"beginPath" | "moveTo" | "lineTo" | "bezierCurveTo" | "quadraticCurveTo" | "arc" | "ellipse" | "closePath" |
	"fill" | "stroke" | "fillRect" | "fillText" | "strokeText" | "drawImage" | "save" | "restore" | "translate" |
	"rotate" | "scale" | "setLineDash"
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

export function cardFont(size: number, family: string): string {
	return `${size}px "${family}"`;
}

/** The typeface and ink of a card's text. */
export interface FontInfo {
	/** Name the font is drawn with on a canvas. */
	family: string;
	/** PostScript name, for PSD text layers. */
	psName: string;
	color: string;
	/** An outline drawn over the glyphs to thicken them, as a pen would, as a fraction of the size; 0 for none. */
	weight: number;
}

/** Draw one line of text, thickened by the font's weight. The context's font must already be set. */
export function drawText(ctx: Ctx, text: string, x: number, y: number, font: FontInfo, size: number) {
	ctx.fillStyle = font.color;
	ctx.fillText(text, x, y);
	if (font.weight > 0) {
		ctx.strokeStyle = font.color;
		ctx.lineWidth = font.weight * size;
		ctx.lineJoin = "round";
		ctx.strokeText(text, x, y);
	}
}

function stroke(ctx: Ctx, x1: number, y1: number, x2: number, y2: number, width: number) {
	ctx.beginPath();
	ctx.moveTo(x1, y1);
	ctx.lineTo(x2, y2);
	ctx.lineWidth = width;
	ctx.stroke();
}

/**
 * A straight line from (x1, y1) to (x2, y2) in a line style. A double line
 * is two thinner strokes either side of the path, about as wide in all.
 */
export function drawStyledLine(
	ctx: Ctx, x1: number, y1: number, x2: number, y2: number, width: number, color: string, style: LineStyle,
) {
	ctx.save();
	ctx.strokeStyle = color;
	ctx.lineCap = style === "dotted" ? "round" : "butt";
	if (style === "dashed") ctx.setLineDash([width * 6, width * 4]);
	else if (style === "dotted") ctx.setLineDash([0, width * 3]);
	else ctx.setLineDash([]);
	if (style === "double") {
		const len = Math.hypot(x2 - x1, y2 - y1) || 1;
		// Offset perpendicular to the line.
		const ox = -(y2 - y1) / len * width, oy = (x2 - x1) / len * width;
		stroke(ctx, x1 + ox, y1 + oy, x2 + ox, y2 + oy, width * 0.6);
		stroke(ctx, x1 - ox, y1 - oy, x2 - ox, y2 - oy, width * 0.6);
	} else {
		stroke(ctx, x1, y1, x2, y2, style === "dotted" ? width * 1.6 : width);
	}
	ctx.restore();
}

/** Trace and paint one ornament path, shifted by (`dx`, `dy`). */
export function drawShape(ctx: Ctx, shape: OrnamentShape, dx: number, dy: number, color: string) {
	const k = shape.knots;
	ctx.beginPath();
	ctx.moveTo(k[0][2] + dx, k[0][3] + dy);
	const segments = shape.closed ? k.length : k.length - 1;
	for (let i = 0; i < segments; i++) {
		const a = k[i];
		const b = k[(i + 1) % k.length];
		ctx.bezierCurveTo(a[4] + dx, a[5] + dy, b[0] + dx, b[1] + dy, b[2] + dx, b[3] + dy);
	}
	if (shape.closed) ctx.closePath();
	ctx.fillStyle = color;
	ctx.strokeStyle = color;
	if (shape.stroke > 0) {
		ctx.setLineDash([]);
		ctx.lineWidth = shape.stroke;
		ctx.lineCap = "round";
		ctx.lineJoin = "round";
		ctx.stroke();
	} else {
		ctx.fill();
	}
}

/** Box around a shape's anchors and control points, with room for its stroke. */
export function shapeBounds(shape: OrnamentShape, dx = 0, dy = 0): Bounds {
	const xs = shape.knots.flatMap((k) => [k[0], k[2], k[4]]).map((x) => x + dx);
	const ys = shape.knots.flatMap((k) => [k[1], k[3], k[5]]).map((y) => y + dy);
	const pad = shape.stroke / 2 + 4;
	return {
		left: Math.floor(Math.min(...xs) - pad),
		top: Math.floor(Math.min(...ys) - pad),
		right: Math.ceil(Math.max(...xs) + pad),
		bottom: Math.ceil(Math.max(...ys) + pad),
	};
}

/** Clamp a box to the card. */
export function onCard(b: Bounds): Bounds {
	return {
		left: Math.max(0, Math.floor(b.left)),
		top: Math.max(0, Math.floor(b.top)),
		right: Math.min(CARD_WIDTH, Math.ceil(b.right)),
		bottom: Math.min(CARD_HEIGHT, Math.ceil(b.bottom)),
	};
}

// --- Layers: what a card is made of, for both the PNG and the PSD. ---

export interface PlacedShape {
	shape: OrnamentShape;
	dx: number;
	dy: number;
	color: string;
}

export type CardLayer =
	/** Vector shapes, kept editable in the PSD. */
	| { kind: "shapes"; name: string; shapes: PlacedShape[] }
	/** Anything else drawn, as pixels within `bounds`. */
	| { kind: "pixels"; name: string; bounds: Bounds; draw: (ctx: Ctx) => void }
	/** Live text. `draw` paints it exactly as the PSD text should look. */
	| {
		kind: "text";
		name: string;
		/** Lines separated by "\n", with leading tabs. */
		text: string;
		/** Origin: the first line's baseline, at the left edge or the centre. */
		x: number;
		baseline: number;
		align: "left" | "center";
		size: number;
		/** Line spacing in card px. */
		leading: number;
		font: FontInfo;
		/** Runs of the text to underline (headings). */
		underlined: { start: number; length: number }[];
		bounds: Bounds;
		draw: (ctx: Ctx) => void;
	};

/** Paint a whole card: white stock, then its layers from the bottom up. */
export function drawLayers(ctx: Ctx, layers: CardLayer[]) {
	ctx.fillStyle = "#fff";
	ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
	for (const layer of layers) {
		if (layer.kind === "shapes") {
			for (const s of layer.shapes) drawShape(ctx, s.shape, s.dx, s.dy, s.color);
		} else {
			ctx.save();
			layer.draw(ctx);
			ctx.restore();
		}
	}
}
