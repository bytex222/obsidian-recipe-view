import { Layer, Psd, writePsd } from "ag-psd";
import { CardLayout, CardTextBlock, Measure, psdText } from "./card-layout";
import { Bounds, Ctx, drawCard, drawShape, drawTextBlock, drawTitle, shapeBounds, textBounds, titleBounds } from "./card-render";
import { BODY, CARD_DPI, CARD_HEIGHT, CARD_WIDTH, FONT_PS_NAME, ORNAMENTS, OrnamentShape, PSD_TEXT_SCALE, TITLE } from "./card-template";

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
	const canvas = env.create(bounds.right - bounds.left, bounds.bottom - bounds.top);
	const ctx = env.context(canvas);
	ctx.translate(-bounds.left, -bounds.top);
	draw(ctx);
	return canvas;
}

const BLACK = { r: 0, g: 0, b: 0 };

function shapeLayer(env: CanvasEnv, shape: OrnamentShape, dx: number): Layer {
	const bounds = shapeBounds(shape, dx);
	return {
		name: shape.name,
		left: bounds.left,
		top: bounds.top,
		canvas: layerCanvas(env, bounds, (ctx) => drawShape(ctx, shape, dx)),
		vectorMask: {
			paths: [{
				open: !shape.closed,
				operation: "combine",
				fillRule: "non-zero",
				knots: shape.knots.map((k) => ({
					linked: true,
					points: k.map((v, i) => (i % 2 === 0 ? v + dx : v)),
				})),
			}],
		},
		vectorFill: { type: "color", color: BLACK },
		vectorStroke: shape.stroke > 0
			? {
				strokeEnabled: true,
				fillEnabled: false,
				lineWidth: { units: "Pixels", value: shape.stroke },
				lineCapType: "round",
				lineJoinType: "round",
				lineAlignment: "center",
				content: { type: "color", color: BLACK },
			}
			: { strokeEnabled: false, fillEnabled: true },
	};
}

function textLayer(
	env: CanvasEnv, name: string, text: string, x: number, baseline: number, sizePx: number,
	justification: "left" | "center", bounds: Bounds, draw: (ctx: Ctx) => void,
): Layer {
	const scale = PSD_TEXT_SCALE;
	return {
		name,
		left: bounds.left,
		top: bounds.top,
		canvas: layerCanvas(env, bounds, draw),
		text: {
			text,
			// Point text: the origin is the first line's baseline.
			transform: [scale, 0, 0, scale, x, baseline],
			antiAlias: "sharp",
			style: {
				font: { name: FONT_PS_NAME },
				fontSize: sizePx / scale,
				fillColor: BLACK,
				autoLeading: false,
				leading: BODY.lineHeight / scale,
			},
			paragraphStyle: { justification },
		},
	};
}

function bodyLayer(env: CanvasEnv, name: string, block: CardTextBlock, measure: Measure): Layer {
	return textLayer(
		env, name, psdText(block), block.x, block.firstBaseline, BODY.size, "left",
		textBounds(block, (t) => measure(t, BODY.size)),
		(ctx) => drawTextBlock(ctx, block),
	);
}

/** A layered PSD laid out like the template: shapes and live text. */
export function buildCardPsd(card: CardLayout, measure: Measure, env: CanvasEnv): ArrayBuffer {
	const background = env.create(CARD_WIDTH, CARD_HEIGHT);
	const bg = env.context(background);
	bg.fillStyle = "#fff";
	bg.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

	// Layers are listed bottom to top.
	const children: Layer[] = [{ name: "Background", left: 0, top: 0, canvas: background }];
	children.push({
		name: "Title Line",
		opened: false,
		children: ORNAMENTS["Title Line"].map((s) => shapeLayer(env, s, 0)),
	});
	if (card.dividerX !== null) {
		const dx = card.dividerX;
		children.push({
			name: "Ingredients Divider",
			opened: false,
			children: ORNAMENTS["Ingredients Divider"].map((s) => shapeLayer(env, s, dx)),
		});
	}
	const titleWidth = measure(card.title, card.titleSize);
	children.push(textLayer(
		env, card.title, card.title, TITLE.x, TITLE.baseline, card.titleSize, "center",
		titleBounds(card, titleWidth), (ctx) => drawTitle(ctx, card),
	));
	if (card.ingredients) children.push(bodyLayer(env, "Ingredients", card.ingredients, measure));
	if (card.directions) children.push(bodyLayer(env, "Directions", card.directions, measure));
	if (card.notes) children.push(bodyLayer(env, "Notes", card.notes, measure));

	const composite = env.create(CARD_WIDTH, CARD_HEIGHT);
	drawCard(env.context(composite), card);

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
		children,
	};
	return writePsd(psd, { invalidateTextLayers: true, generateThumbnail: true });
}
