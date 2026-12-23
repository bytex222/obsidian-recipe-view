import { Writable, writable } from "svelte/store";
import RecipeViewPlugin from "./main";
import { UnitSystem } from "./quantities";
import type { DisplayMode } from "./quantities";

export type { DisplayMode };

export const plugin = writable<RecipeViewPlugin>();
export const counter = writable(0);
export const unitSystem = writable<UnitSystem>(UnitSystem.METRIC);
export const displayMode = writable<DisplayMode>(UnitSystem.METRIC);
export const ingredientOverrides = writable<Record<string, string>>({});
export const temperatureOverrides = writable<Record<string, string>>({});

/**
 * The state that decides how a card's quantities and temperatures are shown.
 * Open recipe views share `globalDisplay`; off-screen renders (for export)
 * get their own, so they don't disturb what's on screen.
 */
export interface DisplayStores {
	unitSystem: Writable<UnitSystem>;
	displayMode: Writable<DisplayMode>;
	ingredientOverrides: Writable<Record<string, string>>;
	temperatureOverrides: Writable<Record<string, string>>;
}

export const globalDisplay: DisplayStores = { unitSystem, displayMode, ingredientOverrides, temperatureOverrides };

/** Display state of its own, for a card rendered off-screen. */
export function createDisplayStores(system: UnitSystem, mode: DisplayMode): DisplayStores {
	return {
		unitSystem: writable(system),
		displayMode: writable(mode),
		ingredientOverrides: writable({}),
		temperatureOverrides: writable({}),
	};
}

export default { plugin, counter, unitSystem, displayMode, ingredientOverrides, temperatureOverrides };
