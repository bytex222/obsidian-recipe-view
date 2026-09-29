import { writable } from "svelte/store";
import RecipeViewPlugin from "./main";
import { UnitSystem } from "./quantities";

export const plugin = writable<RecipeViewPlugin>();
export const counter = writable(0);
export const unitSystem = writable<UnitSystem>(UnitSystem.METRIC);
export const ingredientOverrides = writable<Record<string, string>>({});
export const temperatureOverrides = writable<Record<string, string>>({});

export default { plugin, counter, unitSystem, ingredientOverrides, temperatureOverrides };