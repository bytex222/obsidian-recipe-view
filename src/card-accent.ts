/**
 * Corner accents: the blueberry sprig from Mom's cards, a flourish from the template's
 * ornament, or a picture from the vault, fitted into a corner of the card.
 * No DOM or Obsidian imports, so the geometry runs in tests.
 */
import { BERRY_ART, BERRY_LAYERS, BerryTone } from "./card-berries";
import type { AccentLocation, AccentStyle, CardLayoutKind } from "./card-design";
import type { Bounds, Ctx } from "./card-render";
import { CARD_HEIGHT, CARD_WIDTH, ORNAMENTS } from "./card-template";

/** A picture for the card's corner: the scan of Mom's berries, or an image from the vault. */
export interface CornerArt {
	image: CanvasImageSource;
	width: number;
	height: number;
}

/**
 * The box an accent may fill. In the index layout it's where the berries sit
 * on Mom's card (measured from the scans), mirrored to the other corners. In
 * the two-column layout it's smaller: beside the title at the top, or at the
 * foot of a column at the bottom.
 */
export function accentBox(layout: CardLayoutKind, location: AccentLocation): Bounds {
	const size = layout === "index"
		? { margin: BERRY_ART.left, top: BERRY_ART.top, width: BERRY_ART.width, height: BERRY_ART.height }
		: { margin: 217, top: 60, width: 1100, height: location.startsWith("top") ? 800 : 1000 };
	const left = location.endsWith("left") ? size.margin : CARD_WIDTH - size.margin - size.width;
	const top = location.startsWith("top") ? size.top : CARD_HEIGHT - size.top - size.height;
	return { left, top, right: left + size.width, bottom: top + size.height };
}

/**
 * A `width` × `height` picture scaled to fit `box`, keeping its shape, and
 * pushed into the box's outer corner.
 */
export function fitInCorner(box: Bounds, width: number, height: number, location: AccentLocation): Bounds {
	const scale = Math.min((box.right - box.left) / width, (box.bottom - box.top) / height);
	const w = Math.round(width * scale), h = Math.round(height * scale);
	const left = location.endsWith("left") ? box.left : box.right - w;
	const top = location.startsWith("top") ? box.top : box.bottom - h;
	return { left, top, right: left + w, bottom: top + h };
}

/** Where an accent is actually painted, within its box. */
export function accentBounds(
	style: AccentStyle, box: Bounds, location: AccentLocation, art: CornerArt | null,
): Bounds {
	if (style === "image" && art) return fitInCorner(box, art.width, art.height, location);
	// The scan was cut to the same box as the traced berries, so both land in the same place.
	if (style === "scan") return fitInCorner(box, BERRY_ART.width, BERRY_ART.height, location);
	if (style === "flourish") return fitInCorner(box, FLOURISH.width, FLOURISH.height, location);
	return fitInCorner(box, BERRY_ART.width, BERRY_ART.height, location);
}

/**
 * Paint an accent. An image or scan that couldn't be loaded falls back to the
 * drawn berries, so the corner isn't left empty.
 */
export function drawAccent(
	ctx: Ctx, style: AccentStyle, color: string, box: Bounds, location: AccentLocation, art: CornerArt | null,
) {
	if (style === "none") return;
	const b = accentBounds(style, box, location, art);
	if ((style === "image" || style === "scan") && art) {
		ctx.drawImage(art.image, b.left, b.top, b.right - b.left, b.bottom - b.top);
	} else if (style === "flourish") {
		drawFlourish(ctx, b, color, location);
	} else {
		drawBerries(ctx, b, color);
	}
}

// --- Colour helpers ---

function hex(color: string): [number, number, number] {
	const n = parseInt(color.replace("#", ""), 16);
	return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** `color` moved `amount` of the way towards `to`. */
export function mix(color: string, to: string, amount: number): string {
	const a = hex(color), b = hex(to);
	const c = a.map((v, i) => Math.round(v + (b[i] - v) * amount));
	return `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

// --- The flourish: the swirl at the top of the template's ingredients divider. ---

const SWIRL = ORNAMENTS["Ingredients Divider"][0];
const SWIRL_BOX = (() => {
	const xs = SWIRL.knots.flatMap((k) => [k[0], k[2], k[4]]);
	const ys = SWIRL.knots.flatMap((k) => [k[1], k[3], k[5]]);
	return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
})();
const FLOURISH = {
	width: SWIRL_BOX.right - SWIRL_BOX.left,
	height: SWIRL_BOX.bottom - SWIRL_BOX.top,
};

/** The swirl, scaled into `b`, curling towards the middle of the card. */
function drawFlourish(ctx: Ctx, b: Bounds, color: string, location: AccentLocation) {
	const scale = (b.right - b.left) / FLOURISH.width;
	const flipX = location.endsWith("right") ? -1 : 1;
	const flipY = location.startsWith("bottom") ? -1 : 1;
	ctx.save();
	ctx.translate((b.left + b.right) / 2, (b.top + b.bottom) / 2);
	ctx.scale(scale * flipX, scale * flipY);
	ctx.translate(-(SWIRL_BOX.left + SWIRL_BOX.right) / 2, -(SWIRL_BOX.top + SWIRL_BOX.bottom) / 2);
	const k = SWIRL.knots;
	ctx.beginPath();
	ctx.moveTo(k[0][2], k[0][3]);
	for (let i = 0; i < k.length - 1; i++) {
		const p = k[i], q = k[i + 1];
		ctx.bezierCurveTo(p[4], p[5], q[0], q[1], q[2], q[3]);
	}
	ctx.strokeStyle = color;
	// About as heavy as the template's own strokes, whatever the size.
	ctx.lineWidth = Math.max(SWIRL.stroke, 18 * Math.sqrt(scale)) / scale;
	ctx.lineCap = "round";
	ctx.lineJoin = "round";
	ctx.stroke();
	ctx.restore();
}

// --- The blueberry sprig, traced from Mom's card. ---

/** The traced tones' fixed greens, as printed. */
const GREENS: Record<"leaf" | "leafLight" | "calyx", string> = {
	leaf: "#758e83",
	leafLight: "#899f96",
	calyx: "#9daeaa",
};

/** How far each berry tone is from the berry colour towards white, as printed. */
const BERRY_LIGHTNESS: Record<"berry" | "berryMid" | "berryLight" | "berryLightest", number> = {
	berry: 0,
	berryMid: 0.28,
	berryLight: 0.55,
	berryLightest: 0.73,
};

/** The colour of one tone, with berries in `color`. */
export function berryToneColor(tone: BerryTone, color: string): string {
	if (tone in GREENS) return GREENS[tone as keyof typeof GREENS];
	return mix(color, "#ffffff", BERRY_LIGHTNESS[tone as keyof typeof BERRY_LIGHTNESS]);
}

/** Each outline as absolute points, x then y. */
function decodePath(path: string): number[] {
	const n = path.split(" ").map(Number);
	for (let i = 2; i < n.length; i++) n[i] += n[i - 2];
	return n;
}

let decoded: { tone: BerryTone; outlines: number[][] }[] | null = null;

/** The traced art's tones, bottom to top, each as outlines of absolute points. */
export function berryOutlines(): { tone: BerryTone; outlines: number[][] }[] {
	decoded ??= BERRY_LAYERS.map((layer) => ({ tone: layer.tone, outlines: layer.paths.map(decodePath) }));
	return decoded;
}

/** The blueberry sprig, scaled into `b`, with berries in `color`. */
function drawBerries(ctx: Ctx, b: Bounds, color: string) {
	const scale = (b.right - b.left) / BERRY_ART.width;
	ctx.save();
	ctx.translate(b.left, b.top);
	ctx.scale(scale, scale);
	for (const layer of berryOutlines()) {
		ctx.beginPath();
		for (const pts of layer.outlines) {
			ctx.moveTo(pts[0], pts[1]);
			for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
			ctx.closePath();
		}
		ctx.fillStyle = berryToneColor(layer.tone, color);
		ctx.fill("evenodd");
	}
	ctx.restore();
}
