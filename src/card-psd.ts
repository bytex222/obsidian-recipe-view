import { Layer, Psd, writePsd } from "ag-psd";
import { Bounds, CardLayer, Ctx, PlacedShape, drawLayers, drawShape, shapeBounds } from "./card-render";
import { CARD_DPI, CARD_HEIGHT, CARD_WIDTH, PSD_TEXT_SCALE } from "./card-template";

/**
 * Where canvases come from: the DOM in Obsidian, or a canvas library when
 * checking the output outside it.
 */
export interface CanvasEnv {
	create(width: number, height: number): HTMLCanvasElement;
	context(canvas: HTMLCanvasElement): CanvasRenderingContext2D;
}

/** A canvas covering `bounds`, drawn in card coordinates. */
function layerCanvas(env: CanvasEnv, bounds: Bounds, draw: (ctx: Ctx) => void): HTMLCanvasElement {
	const canvas = env.create(Math.max(1, bounds.right - bounds.left), Math.max(1, bounds.bottom - bounds.top));
	const ctx = env.context(canvas);
	ctx.translate(-bounds.left, -bounds.top);
	draw(ctx);
	return canvas;
}

type Rgb = { r: number; g: number; b: number };

export function hexToRgb(hex: string): Rgb {
	const n = parseInt(hex.replace("#", ""), 16);
	return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

/** One vector shape, editable in Photoshop. */
function shapeLayer(env: CanvasEnv, { shape, dx, dy, color }: PlacedShape): Layer {
	const bounds = shapeBounds(shape, dx, dy);
	const rgb = hexToRgb(color);
	return {
		name: shape.name,
		left: bounds.left,
		top: bounds.top,
		canvas: layerCanvas(env, bounds, (ctx) => drawShape(ctx, shape, dx, dy, color)),
		vectorMask: {
			paths: [{
				open: !shape.closed,
				operation: "combine",
				fillRule: "non-zero",
				knots: shape.knots.map((k) => ({
					linked: true,
					points: k.map((v, i) => (i % 2 === 0 ? v + dx : v + dy)),
				})),
			}],
		},
		vectorFill: { type: "color", color: rgb },
		vectorStroke: shape.stroke > 0
			? {
				strokeEnabled: true,
				fillEnabled: false,
				lineWidth: { units: "Pixels", value: shape.stroke },
				lineCapType: "round",
				lineJoinType: "round",
				lineAlignment: "center",
				content: { type: "color", color: rgb },
			}
			: { strokeEnabled: false, fillEnabled: true },
	};
}

function textLayer(env: CanvasEnv, layer: Extract<CardLayer, { kind: "text" }>): Layer {
	const scale = PSD_TEXT_SCALE;
	const { text, underlined } = layer;
	// Style runs cover the whole text; underlined ones mark headings.
	const styleRuns: { length: number; style: { underline: boolean } }[] = [];
	let at = 0;
	for (const u of underlined) {
		if (u.start > at) styleRuns.push({ length: u.start - at, style: { underline: false } });
		styleRuns.push({ length: u.length, style: { underline: true } });
		at = u.start + u.length;
	}
	if (styleRuns.length > 0 && at < text.length) styleRuns.push({ length: text.length - at, style: { underline: false } });
	return {
		name: layer.name,
		left: layer.bounds.left,
		top: layer.bounds.top,
		canvas: layerCanvas(env, layer.bounds, layer.draw),
		text: {
			text,
			// Point text: the origin is the first line's baseline.
			transform: [scale, 0, 0, scale, layer.x, layer.baseline],
			antiAlias: "sharp",
			style: {
				font: { name: layer.font.psName },
				fontSize: layer.size / scale,
				fillColor: hexToRgb(layer.font.color),
				autoLeading: false,
				leading: layer.leading / scale,
			},
			...(styleRuns.length > 0 ? { styleRuns } : {}),
			paragraphStyle: { justification: layer.align },
		},
	};
}

function psdLayer(env: CanvasEnv, layer: CardLayer): Layer {
	if (layer.kind === "shapes") {
		return { name: layer.name, opened: false, children: layer.shapes.map((s) => shapeLayer(env, s)) };
	}
	if (layer.kind === "text") return textLayer(env, layer);
	return { name: layer.name, left: layer.bounds.left, top: layer.bounds.top, canvas: layerCanvas(env, layer.bounds, layer.draw) };
}

/**
 * A layered PSD of one card: a white background, then each layer: vector
 * shapes for ornaments, live text, and pixels for everything else.
 */
export function buildCardPsd(layers: CardLayer[], env: CanvasEnv): ArrayBuffer {
	const background = env.create(CARD_WIDTH, CARD_HEIGHT);
	const bg = env.context(background);
	bg.fillStyle = "#fff";
	bg.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

	const composite = env.create(CARD_WIDTH, CARD_HEIGHT);
	drawLayers(env.context(composite), layers);

	const psd: Psd = {
		width: CARD_WIDTH,
		height: CARD_HEIGHT,
		canvas: composite,
		imageResources: {
			resolutionInfo: {
				horizontalResolution: CARD_DPI,
				horizontalResolutionUnit: "PPI",
				widthUnit: "Inches",
				verticalResolution: CARD_DPI,
				verticalResolutionUnit: "PPI",
				heightUnit: "Inches",
			},
		},
		// Layers are listed bottom to top.
		children: [{ name: "Background", left: 0, top: 0, canvas: background }, ...layers.map((l) => psdLayer(env, l))],
	};
	return writePsd(psd, { invalidateTextLayers: true, generateThumbnail: true });
}
