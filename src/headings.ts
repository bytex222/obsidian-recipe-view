/** How a block of recipe content is presented. */
export type ContentDisplay = "ingredients" | "steps" | "text";
export type ColumnSide = "left" | "right";

/** `auto` picks by list type: bullets are ingredients, numbers are steps. */
export type UncategorizedDisplay = ContentDisplay | "auto";
/** `auto` sends ingredients to the left and everything else to the right. */
export type UncategorizedColumn = ColumnSide | "auto";

export interface HeadingRoutingSettings {
	ingredientHeadingRegex: string;
	stepHeadingRegex: string;
	leftColumnHeadingRegex: string;
	rightColumnHeadingRegex: string;
	beforeHeadingDisplay: UncategorizedDisplay;
	beforeHeadingColumn: UncategorizedColumn;
	unmatchedHeadingDisplay: UncategorizedDisplay;
	unmatchedHeadingColumn: UncategorizedColumn;
}

export const DEFAULT_HEADING_ROUTING: HeadingRoutingSettings = {
	ingredientHeadingRegex: "Ingredients|Nutrition",
	stepHeadingRegex: "Directions|Instructions|Method|Steps|Preparation",
	leftColumnHeadingRegex: "Ingredients|Nutrition",
	rightColumnHeadingRegex: "Directions|Instructions|Method|Steps|Preparation|Notes",
	beforeHeadingDisplay: "auto",
	beforeHeadingColumn: "auto",
	unmatchedHeadingDisplay: "text",
	unmatchedHeadingColumn: "auto",
};

export interface ContentRoute {
	display: ContentDisplay;
	column: ColumnSide;
}

interface OpenHeading {
	level: number;
	display: ContentDisplay | null;
	column: ColumnSide | null;
}

/** A blank pattern matches nothing, rather than every heading as `RegExp("")` would. */
function compileHeadingRegex(source: string): RegExp | null {
	if (!source.trim()) return null;
	try {
		return new RegExp(source, "i");
	} catch {
		return null;
	}
}

export function isValidHeadingRegex(source: string): boolean {
	return !source.trim() || compileHeadingRegex(source) !== null;
}

/**
 * Tracks which headings are open while walking a recipe's blocks in order, and
 * decides how and where each block is shown. A heading's rules apply until the
 * next heading of the same or a higher level, and a subheading inherits
 * whatever it doesn't match itself.
 */
export class HeadingRouter {
	private readonly ingredients: RegExp | null;
	private readonly steps: RegExp | null;
	private readonly left: RegExp | null;
	private readonly right: RegExp | null;
	private openHeadings: Array<OpenHeading> = [];

	constructor(private readonly settings: HeadingRoutingSettings) {
		this.ingredients = compileHeadingRegex(settings.ingredientHeadingRegex);
		this.steps = compileHeadingRegex(settings.stepHeadingRegex);
		this.left = compileHeadingRegex(settings.leftColumnHeadingRegex);
		this.right = compileHeadingRegex(settings.rightColumnHeadingRegex);
	}

	/** Each recipe section (split by a horizontal rule) starts with no open headings. */
	startSection() {
		this.openHeadings = [];
	}

	enterHeading(level: number, text: string) {
		this.openHeadings = this.openHeadings.filter((h) => h.level < level);
		let display: ContentDisplay | null = null;
		if (this.ingredients?.test(text)) display = "ingredients";
		else if (this.steps?.test(text)) display = "steps";
		let column: ColumnSide | null = null;
		if (this.left?.test(text)) column = "left";
		else if (this.right?.test(text)) column = "right";
		this.openHeadings.push({ level, display, column });
	}

	/** Whether a heading's text matches any of the routing patterns. */
	matchesRouting(text: string): boolean {
		return [this.ingredients, this.steps, this.left, this.right].some((re) => re?.test(text) ?? false);
	}

	/** Route a block, identified by its uppercase DOM node name (e.g. `UL`). */
	route(nodeName: string): ContentRoute {
		const beforeAnyHeading = this.openHeadings.length === 0;
		const display = this.innermost("display") ?? this.fallbackDisplay(nodeName, beforeAnyHeading);
		const column = this.innermost("column") ?? this.fallbackColumn(display, beforeAnyHeading);
		return { display, column };
	}

	private innermost<K extends "display" | "column">(key: K): OpenHeading[K] {
		for (let i = this.openHeadings.length - 1; i >= 0; i--) {
			const value = this.openHeadings[i][key];
			if (value !== null) return value;
		}
		return null as OpenHeading[K];
	}

	private fallbackDisplay(nodeName: string, beforeAnyHeading: boolean): ContentDisplay {
		const setting = beforeAnyHeading
			? this.settings.beforeHeadingDisplay
			: this.settings.unmatchedHeadingDisplay;
		if (setting !== "auto") return setting;
		if (nodeName === "UL") return "ingredients";
		if (nodeName === "OL") return "steps";
		return "text";
	}

	private fallbackColumn(display: ContentDisplay, beforeAnyHeading: boolean): ColumnSide {
		const setting = beforeAnyHeading
			? this.settings.beforeHeadingColumn
			: this.settings.unmatchedHeadingColumn;
		if (setting !== "auto") return setting;
		return display === "ingredients" ? "left" : "right";
	}
}

/**
 * Carry the old single `sideColumnRegex` setting over: headings it matched were
 * sent to the left column and their bulleted lists became ingredients.
 */
export function migrateHeadingSettings(
	data: Record<string, unknown> | null,
): Record<string, unknown> | null {
	if (!data || typeof data.sideColumnRegex !== "string") return data;
	const { sideColumnRegex, ...rest } = data;
	return {
		ingredientHeadingRegex: sideColumnRegex,
		leftColumnHeadingRegex: sideColumnRegex,
		...rest,
	};
}
