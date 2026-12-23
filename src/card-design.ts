/**
 * The customisable look of exported cards: layout, font, dividers, text lines
 * and corner accent, each with its own colour and style, and the presets that
 * reproduce the card styles the plugin started with. Pure data and checks, so
 * settings migration is testable.
 */

/** "columns": ingredients left, directions right. "index": one column, as on Mom's index cards. */
export type CardLayoutKind = "columns" | "index";
export type LineStyle = "solid" | "dashed" | "dotted" | "double";
/** A divider is the template's ornament, a line, or nothing. */
export type DividerStyle = "none" | "ornament" | LineStyle;
export type TextLineStyle = "none" | LineStyle;
/** "berries" is the traced vector sprig; "scan" is the scan of Mom's card itself, bundled with the plugin. */
export type AccentStyle = "none" | "berries" | "scan" | "flourish" | "image";
export type AccentLocation = "top-left" | "top-right" | "bottom-left" | "bottom-right";
export type CardFontType = "adamina" | "swanky" | "custom";

export interface CardDesign {
	layout: CardLayoutKind;
	font: {
		type: CardFontType;
		/** For "custom": the name of a font installed on this computer. */
		custom: string;
		color: string;
		/** Body text size, as a percentage of the layout's own. */
		size: number;
		/** Title size, as a percentage of the layout's own. */
		titleSize: number;
		/**
		 * Whether the line spacing follows the text size. When it doesn't,
		 * `lines` sets how many lines a full card has.
		 */
		linesLinked: boolean;
		/** Lines on a full card (the back of an index card), when not linked to the text size. */
		lines: number;
	};
	titleDivider: { style: DividerStyle; color: string };
	ingredientsDivider: { style: DividerStyle; color: string };
	textLines: { style: TextLineStyle; color: string };
	accent: {
		style: AccentStyle;
		color: string;
		location: AccentLocation;
		/** For "image": the vault path of the picture. */
		image: string;
	};
}

export const LAYOUT_NAMES: Record<CardLayoutKind, string> = {
	columns: "Two columns",
	index: "Index card (one column)",
};

const LINE_STYLE_NAMES: Record<LineStyle, string> = {
	solid: "Solid line",
	dashed: "Dashed line",
	dotted: "Dotted line",
	double: "Double line",
};

export const DIVIDER_STYLE_NAMES: Record<DividerStyle, string> = {
	none: "None",
	ornament: "Ornament",
	...LINE_STYLE_NAMES,
};

export const TEXT_LINE_STYLE_NAMES: Record<TextLineStyle, string> = {
	none: "None",
	...LINE_STYLE_NAMES,
};

export const ACCENT_STYLE_NAMES: Record<AccentStyle, string> = {
	none: "None",
	berries: "Blueberries (drawn)",
	scan: "Blueberries (scan of Mom's card)",
	flourish: "Flourish",
	image: "Image from the vault",
};

export const ACCENT_LOCATION_NAMES: Record<AccentLocation, string> = {
	"top-left": "Top left",
	"top-right": "Top right",
	"bottom-left": "Bottom left",
	"bottom-right": "Bottom right",
};

export const FONT_TYPE_NAMES: Record<CardFontType, string> = {
	adamina: "Adamina (serif)",
	swanky: "Swanky and Moo Moo (handwriting)",
	custom: "Installed font…",
};

/** The range text sizes may be set in, as percentages; the slider moves in steps, typed sizes in whole percents. */
export const TEXT_SIZE_RANGE = { min: 50, max: 200, step: 5 };
/** How many lines a full card may have. */
export const LINES_RANGE = { min: 4, max: 40 };
/** Lines on a full card at the layouts' own spacing. */
export const DEFAULT_LINES = 13;

export type CardPresetId = "classic" | "plain" | "lined" | "mom";

const BLACK = "#000000";
const MOM_INK = "#3a3494";
/** Colours of Mom's printed card, from the scans. */
const MOM_TITLE_GREEN = "#678578";
const MOM_GREEN = "#799387";
const MOM_BERRY = "#79709d";

const PLAIN_BASE: CardDesign = {
	layout: "columns",
	font: { type: "adamina", custom: "", color: BLACK, size: 100, titleSize: 100, linesLinked: true, lines: DEFAULT_LINES },
	titleDivider: { style: "none", color: BLACK },
	ingredientsDivider: { style: "none", color: BLACK },
	textLines: { style: "none", color: "#b4b4b4" },
	accent: { style: "none", color: MOM_BERRY, location: "top-left", image: "" },
};

/** The four original card styles. Presets leave the accent's image path alone. */
export const CARD_PRESETS: Record<CardPresetId, { name: string; design: CardDesign }> = {
	classic: {
		name: "Classic",
		design: {
			...PLAIN_BASE,
			titleDivider: { style: "ornament", color: BLACK },
			ingredientsDivider: { style: "ornament", color: BLACK },
		},
	},
	plain: { name: "Plain (no lines)", design: PLAIN_BASE },
	lined: {
		name: "Plain (with lines)",
		design: {
			...PLAIN_BASE,
			titleDivider: { style: "solid", color: BLACK },
			ingredientsDivider: { style: "solid", color: BLACK },
		},
	},
	mom: {
		name: "Mom's style",
		design: {
			layout: "index",
			font: { type: "swanky", custom: "", color: MOM_INK, size: 100, titleSize: 100, linesLinked: true, lines: DEFAULT_LINES },
			titleDivider: { style: "solid", color: MOM_TITLE_GREEN },
			ingredientsDivider: { style: "none", color: MOM_GREEN },
			textLines: { style: "solid", color: MOM_GREEN },
			accent: { style: "scan", color: MOM_BERRY, location: "top-left", image: "" },
		},
	},
};

export function cloneDesign(design: CardDesign): CardDesign {
	return {
		layout: design.layout,
		font: { ...design.font },
		titleDivider: { ...design.titleDivider },
		ingredientsDivider: { ...design.ingredientsDivider },
		textLines: { ...design.textLines },
		accent: { ...design.accent },
	};
}

/** A preset's design, keeping the image path (and custom font name) already chosen. */
export function applyPreset(id: CardPresetId, current: CardDesign): CardDesign {
	const design = cloneDesign(CARD_PRESETS[id].design);
	design.accent.image = current.accent.image;
	design.font.custom = current.font.custom;
	return design;
}

function sameDesign(a: CardDesign, b: CardDesign): boolean {
	return a.layout === b.layout
		&& a.font.type === b.font.type && a.font.color === b.font.color
		&& a.font.size === b.font.size && a.font.titleSize === b.font.titleSize
		&& a.font.linesLinked === b.font.linesLinked && (a.font.linesLinked || a.font.lines === b.font.lines)
		&& (a.font.type !== "custom" || a.font.custom === b.font.custom)
		&& a.titleDivider.style === b.titleDivider.style && a.titleDivider.color === b.titleDivider.color
		&& a.ingredientsDivider.style === b.ingredientsDivider.style
		&& a.ingredientsDivider.color === b.ingredientsDivider.color
		&& a.textLines.style === b.textLines.style && a.textLines.color === b.textLines.color
		&& a.accent.style === b.accent.style && a.accent.location === b.accent.location
		&& a.accent.color === b.accent.color;
}

/**
 * Which preset a design is, or null for a custom one. Colours of parts that
 * aren't shown (a divider set to none) still count, so a preset stays
 * recognisable only while it's untouched.
 */
export function matchPreset(design: CardDesign): CardPresetId | null {
	for (const id of Object.keys(CARD_PRESETS) as CardPresetId[]) {
		if (sameDesign(design, CARD_PRESETS[id].design)) return id;
	}
	return null;
}

function oneOf<T extends string>(value: unknown, names: Record<T, string>, fallback: T): T {
	return typeof value === "string" && value in names ? value as T : fallback;
}

/** A text size percentage within range, rounded to a whole percent; otherwise the fallback. */
export function normalizeSize(value: unknown, fallback: number): number {
	const n = typeof value === "number" ? value : typeof value === "string" ? parseFloat(value) : NaN;
	if (!Number.isFinite(n)) return fallback;
	const { min, max } = TEXT_SIZE_RANGE;
	return Math.min(max, Math.max(min, Math.round(n)));
}

/** A line count within range, rounded to a whole line; otherwise the fallback. */
export function normalizeLines(value: unknown, fallback: number): number {
	const n = typeof value === "number" ? value : typeof value === "string" ? parseFloat(value) : NaN;
	if (!Number.isFinite(n)) return fallback;
	return Math.min(LINES_RANGE.max, Math.max(LINES_RANGE.min, Math.round(n)));
}

/** "#rgb" or "#rrggbb", lower-cased to "#rrggbb"; otherwise the fallback. */
export function normalizeColor(value: unknown, fallback: string): string {
	if (typeof value !== "string") return fallback;
	const v = value.trim().toLowerCase();
	if (/^#[0-9a-f]{6}$/.test(v)) return v;
	if (/^#[0-9a-f]{3}$/.test(v)) return `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}`;
	return fallback;
}

type Loose = Record<string, unknown> | undefined;

function part(value: unknown): Loose {
	return value && typeof value === "object" ? value as Record<string, unknown> : undefined;
}

/** A complete, valid design from saved settings, filling gaps from `fallback`. */
export function normalizeDesign(value: unknown, fallback: CardDesign = CARD_PRESETS.classic.design): CardDesign {
	const raw = part(value);
	const font = part(raw?.font), title = part(raw?.titleDivider), ingredients = part(raw?.ingredientsDivider);
	const lines = part(raw?.textLines), accent = part(raw?.accent);
	return {
		layout: oneOf(raw?.layout, LAYOUT_NAMES, fallback.layout),
		font: {
			type: oneOf(font?.type, FONT_TYPE_NAMES, fallback.font.type),
			custom: typeof font?.custom === "string" ? font.custom.trim() : fallback.font.custom,
			color: normalizeColor(font?.color, fallback.font.color),
			size: normalizeSize(font?.size, fallback.font.size),
			titleSize: normalizeSize(font?.titleSize, fallback.font.titleSize),
			linesLinked: typeof font?.linesLinked === "boolean" ? font.linesLinked : fallback.font.linesLinked,
			lines: normalizeLines(font?.lines, fallback.font.lines),
		},
		titleDivider: {
			style: oneOf(title?.style, DIVIDER_STYLE_NAMES, fallback.titleDivider.style),
			color: normalizeColor(title?.color, fallback.titleDivider.color),
		},
		ingredientsDivider: {
			style: oneOf(ingredients?.style, DIVIDER_STYLE_NAMES, fallback.ingredientsDivider.style),
			color: normalizeColor(ingredients?.color, fallback.ingredientsDivider.color),
		},
		textLines: {
			style: oneOf(lines?.style, TEXT_LINE_STYLE_NAMES, fallback.textLines.style),
			color: normalizeColor(lines?.color, fallback.textLines.color),
		},
		accent: {
			style: oneOf(accent?.style, ACCENT_STYLE_NAMES, fallback.accent.style),
			color: normalizeColor(accent?.color, fallback.accent.color),
			location: oneOf(accent?.location, ACCENT_LOCATION_NAMES, fallback.accent.location),
			image: typeof accent?.image === "string" ? accent.image.trim() : fallback.accent.image,
		},
	};
}

/**
 * The design to use from saved settings: `cardDesign` if there is one, else
 * the preset named by the old `cardStyle` setting, with the old Mom's style
 * `momCornerArt` image.
 */
export function loadDesign(saved: { cardDesign?: unknown; cardStyle?: unknown; momCornerArt?: unknown }): CardDesign {
	if (saved.cardDesign) return normalizeDesign(saved.cardDesign);
	const id = oneOf<CardPresetId>(saved.cardStyle, { classic: "", plain: "", lined: "", mom: "" }, "classic");
	const design = cloneDesign(CARD_PRESETS[id].design);
	if (typeof saved.momCornerArt === "string") design.accent.image = saved.momCornerArt.trim();
	return design;
}

/** A design the user saved under a name, offered beside the presets. */
export interface SavedCardDesign {
	name: string;
	design: CardDesign;
}

/** Names match regardless of case and surrounding spaces. */
function sameName(a: string, b: string): boolean {
	return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/** Valid saved designs from settings: named, complete, and one per name (the first kept). */
export function normalizeSavedDesigns(value: unknown): SavedCardDesign[] {
	if (!Array.isArray(value)) return [];
	const out: SavedCardDesign[] = [];
	for (const item of value) {
		const raw = part(item);
		const name = typeof raw?.name === "string" ? raw.name.trim() : "";
		if (!name || !part(raw?.design) || out.some((d) => sameName(d.name, name))) continue;
		out.push({ name, design: normalizeDesign(raw?.design) });
	}
	return out;
}

/**
 * Which saved design a design is, as an index, or -1. Unlike presets, a saved
 * design's image path counts when it uses an image accent.
 */
export function matchSaved(design: CardDesign, saved: SavedCardDesign[]): number {
	return saved.findIndex(({ design: d }) => sameDesign(design, d)
		&& (design.accent.style !== "image" || design.accent.image === d.accent.image));
}

/** Save a copy of `design` as `name`, replacing a saved design of the same name. */
export function saveDesignAs(saved: SavedCardDesign[], name: string, design: CardDesign): SavedCardDesign[] {
	const entry = { name: name.trim(), design: cloneDesign(design) };
	const at = saved.findIndex((d) => sameName(d.name, name));
	if (at < 0) return [...saved, entry];
	return saved.map((d, i) => (i === at ? entry : d));
}

/** The saved design named `name`, if there is one. */
export function findSaved(saved: SavedCardDesign[], name: string): SavedCardDesign | undefined {
	return saved.find((d) => sameName(d.name, name));
}
