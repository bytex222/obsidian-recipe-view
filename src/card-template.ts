/**
 * Geometry of the exported recipe card, taken from the reference PSD
 * (`Apple Crisp II.psd`): a 6 × 4 inch card at 1200 PPI. All values are in
 * card pixels. Kept free of DOM and Obsidian imports so layout is testable.
 */

export const CARD_WIDTH = 7200;
export const CARD_HEIGHT = 4800;
export const CARD_DPI = 1200;

/** Geometry for designs without the template's ornaments. */
export const PLAIN = {
	/** Both columns start on this baseline, with no ornaments to line up with. */
	firstBaseline: 1019,
	/** A line under the title, in place of the ornament. */
	titleRule: { y: 600 },
	/** A vertical line between the ingredients and the directions, in place of the ornament. */
	separator: { top: 880, bottom: 4440 },
};

/** The template's text layers are point text scaled by this transform. */
export const PSD_TEXT_SCALE = 3.631578947368421;

/** PostScript name used for the PSD text layers. */
export const FONT_PS_NAME = "Adamina-Regular";
/** Family name the bundled font is registered under for canvas drawing. */
export const FONT_FAMILY = "RecipeCardAdamina";

export const TITLE = {
	/** Centre of the title text. */
	x: 3600,
	baseline: 403,
	/** 67 pt in the template. */
	size: 67 * PSD_TEXT_SCALE,
	/** Widest the title may be before its size is reduced. */
	maxWidth: 6800,
};

export const BODY = {
	/** 35.8 pt in the template, i.e. 130 px. */
	size: 35.79710144927535 * PSD_TEXT_SCALE,
	/** Auto leading of 200%. */
	lineHeight: 2 * 35.79710144927535 * PSD_TEXT_SCALE,
	/** Photoshop's default tab stops are every 36 pt (half an inch of type). */
	tab: 36 * PSD_TEXT_SCALE,
	/** Lowest baseline that still clears the divider's bottom ornament. */
	lastBaseline: 4400,
};

export const LEFT_COLUMN = {
	x: 217,
	firstBaseline: 1066,
};

export const RIGHT_COLUMN = {
	/** Distance from the divider to the start of the directions text. */
	offsetFromDivider: 222,
	firstBaseline: 1019,
	rightEdge: 7100,
};

export const DIVIDER = {
	/** Where the divider sits in the template; its shapes below are relative to it. */
	templateX: 2761,
	/** Space between the longest ingredient line and the divider. */
	gap: 70,
	minX: 1800,
	maxX: 3300,
};

/**
 * A Photoshop path. Each knot is `[inX, inY, x, y, outX, outY]`: the incoming
 * control point, the anchor, then the outgoing control point.
 */
export interface OrnamentShape {
	name: string;
	closed: boolean;
	/** Stroke width in px, or 0 for a filled shape. */
	stroke: number;
	knots: number[][];
}

/**
 * The ornament layers, grouped as in the template. "Ingredients Divider" x
 * values are relative to the divider's position.
 */
export const ORNAMENTS: Record<"Title Line" | "Ingredients Divider", OrnamentShape[]> = {
	"Title Line": [
		{ name: "<Path>", closed: true, stroke: 0, knots: [[5646.8,640.9,5646.8,640.9,5646.8,640.9],[5851.4,564,5851.4,564,5851.4,564],[5646.9,486.8,5646.9,486.8,5646.9,486.8],[5536.5,563.7,5536.5,563.7,5536.5,563.7]] },
		{ name: "<Path>", closed: true, stroke: 0, knots: [[1551.5,638.1,1551.5,638.1,1551.5,638.1],[1347,560.9,1347,560.9,1347,560.9],[1551.6,484,1551.6,484,1551.6,484],[1661.8,561.1,1661.8,561.1,1661.8,561.1]] },
		{ name: "<Path>", closed: false, stroke: 18, knots: [[3566.4,846.7,3566.4,846.7,3619.2,815.9],[3638.2,757.8,3636.3,697.7,3634.5,637.7],[3590.4,579.6,3530.6,565.8,3470.7,552.1],[3401.6,589.1,3386.6,647.3,3379.3,675.9],[3388.2,711.9,3416.1,723,3448,735.6],[3485.2,704.7,3486,671.1,3486.8,637.6],[3460.3,608,3429.1,594,3397.8,579.9],[3378.1,562.8,3319.1,562.8,3319.1,562.8],[2472,562,2472,562,2472,562]] },
		{ name: "<Path>", closed: false, stroke: 18, knots: [[4728.9,564.1,4728.9,564.1,4728.9,564.1],[3881.8,563.3,3881.8,563.3,3822.8,563.3],[3803,580.3,3771.8,594.3,3740.5,608.3],[3714,637.8,3714.7,671.4,3715.4,704.9],[3752.6,735.9,3784.5,723.3,3812.4,712.3],[3821.4,676.3,3814.1,647.7,3799.2,589.5],[3730.2,552.3,3670.3,566,3610.4,579.6],[3566.3,637.7,3564.3,697.7,3562.3,757.7],[3581.2,815.9,3634,846.7,3634,846.7]] },
		{ name: "Shape 1", closed: true, stroke: 0, knots: [[5649,555,5649,555,5649,555],[5649,572,5649,572,5649,572],[3946,572,3946,572,3946,572],[3946,555,3946,555,3946,555]] },
		{ name: "Shape 1 copy", closed: true, stroke: 0, knots: [[2792,553,2792,553,2792,553],[2792,571,2792,571,2792,571],[1587,571,1587,571,1587,571],[1587,553,1587,553,1587,553]] },
	],
	"Ingredients Divider": [
		{ name: "<Path>", closed: false, stroke: 18, knots: [[47,2507.4,47,2507.4,30.9,2532.5],[-17.3,2526.9,-25.5,2498.2,-33.1,2471.4],[-23.5,2447.5,5.5,2426.4,29.6,2408.8],[70.9,2417.9,87.3,2442.8,159.8,2552.8],[-15.8,2650,-78.7,2536,-104,2490.3],[-83.3,2431.5,-51.2,2390.3,-19.1,2349],[24.4,2317.9,57.6,2277.5,90.7,2237.1],[113,2180.7,92.6,2132.6,79.2,2101],[47.5,2078,13.3,2075,-20.9,2071.9],[-56.2,2089.1,-74.9,2117.8,-93.1,2145.7],[-94.4,2185.5,-73,2211,-51.6,2236.5],[-6.9,2240.3,14.8,2215.1,36.5,2189.8],[20.6,2141.7,-12.5,2138.7,-12.5,2138.7]] },
		{ name: "<Path>", closed: false, stroke: 18, knots: [[0,940.4,0,940.4,0,940.4],[0,2068.7,0,2068.7,0,2068.7]] },
		{ name: "<Path>", closed: true, stroke: 0, knots: [[42.8,936.5,42.8,898.3,42.8,863.5],[17.6,843.9,1.3,784,-15,843.9],[-40.2,863.5,-40.2,898.3,-40.2,936.5],[1.3,943.1,1.3,943.1,1.3,943.1]] },
		{ name: "<Path> copy", closed: false, stroke: 18, knots: [[0.4,4377.4,0.4,4377.4,0.4,4377.4],[0.4,2592.5,0.4,2592.5,0.4,2592.5]] },
		{ name: "<Path> copy 2", closed: true, stroke: 0, knots: [[-41.4,4380.8,-41.4,4419,-41.4,4453.7],[-16.2,4473.3,0.1,4533.3,16.4,4473.3],[41.6,4453.7,41.6,4419,41.6,4380.8],[0.1,4374.2,0.1,4374.2,0.1,4374.2]] },
	],
};
