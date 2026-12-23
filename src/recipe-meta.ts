import { UnitSystem } from "./quantities";
import type { DisplayMode } from "./quantities";
import { getProperty, normalizeKey } from "./properties";

/** The settings a recipe's defaults depend on. */
export interface RecipeDefaultsSettings {
	unitSystem: UnitSystem;
	enabledSystems: UnitSystem[];
	preserveOriginalUnits: boolean;
}

/** How a recipe opens: what its frontmatter and the settings say. */
export interface RecipeDefaults {
	/** Servings the note is written for. */
	baseServings: number;
	servingType: string;
	/** The unit standard the note is written in, constrained to the enabled systems. */
	recipeStandard: UnitSystem;
	/** How units are shown when the recipe opens. */
	defaultMode: DisplayMode;
}

/** The unit standard named by a `units:` value, or null for none or an unknown one. */
export function parseUnitsProperty(value: unknown): UnitSystem | null {
	if (typeof value !== "string") return null;
	const key = normalizeKey(value);
	if (key === "imperial") return UnitSystem.IMPERIAL;
	if (key === "metric") return UnitSystem.METRIC;
	if (["imperialus", "usimperial", "us"].includes(key)) return UnitSystem.IMPERIAL_US;
	return null;
}

/**
 * Read a recipe's defaults from its frontmatter. Property keys match ignoring
 * separators and case (`serving-type`, `serving_type`, `Serving Type`).
 */
export function recipeDefaults(
	frontmatter: unknown,
	settings: RecipeDefaultsSettings,
): RecipeDefaults {
	const servingsValue = getProperty(frontmatter, "servings");
	const baseServings = typeof servingsValue === "number" && servingsValue > 0 ? servingsValue : 1;
	const servingTypeValue = getProperty(frontmatter, "serving-type");
	const servingType = typeof servingTypeValue === "string" ? servingTypeValue : "Servings";

	// Frontmatter `units:` is authoritative, falling back to the global
	// setting; then the standard must be one of the enabled systems.
	let recipeStandard = parseUnitsProperty(getProperty(frontmatter, "units")) ?? settings.unitSystem;
	if (!settings.enabledSystems.includes(recipeStandard)) {
		recipeStandard = settings.enabledSystems[0] ?? UnitSystem.METRIC;
	}
	const defaultMode: DisplayMode = settings.preserveOriginalUnits ? "mixed" : recipeStandard;
	return { baseServings, servingType, recipeStandard, defaultMode };
}
