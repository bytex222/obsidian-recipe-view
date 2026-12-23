<script lang="ts">
	import { onDestroy } from "svelte";
	import { QtyFormatType, formatQuantity, displayedValue, convertUnitTo, getAlternates, resolveDisplayTarget, canonicalUnit, unitDimension, displayKey, parseUnitKey, displayLabel, UnitSystem } from "./quantities";
	import type { DisplayMode } from "./quantities";
	import Fraction from "fraction.js";
	import store, { globalDisplay } from "./store";
	import type { DisplayStores } from "./store";
	import RecipeViewPlugin from "./main";

	export let value: Fraction;
	export let format: QtyFormatType;
	export let unit: string | null;
	export let qtyScaleStore;
	export let qtyKey: string;
	export let onOverrideChange: (key: string, unit: string | null) => void;
	export let recipeStandard: UnitSystem = UnitSystem.METRIC;
	export let displayStores: DisplayStores = globalDisplay;

	export let scale: Fraction = new Fraction(1);
	qtyScaleStore.subscribe((s: Fraction) => (scale = s));

	let plugin: RecipeViewPlugin;
	const unsubPlugin = store.plugin.subscribe((p) => (plugin = p));

	let displayMode: DisplayMode;
	const unsubMode = displayStores.displayMode.subscribe((m) => (displayMode = m));

	let localOverride: string | null = null;
	const unsubOverrides = displayStores.ingredientOverrides.subscribe((o) => (localOverride = o[qtyKey] ?? null));

	onDestroy(() => {
		unsubPlugin();
		unsubMode();
		unsubOverrides();
	});

	$: effectiveStandard = displayMode === "mixed" ? recipeStandard : displayMode;
	$: dim = unit ? unitDimension(canonicalUnit(unit)) : null;
	$: cycle = dim ? getAlternates(dim, effectiveStandard) : [];
	$: defaultDisplay = unit ? resolveDisplayTarget(unit, null, displayMode, recipeStandard) : null;
	$: defaultKey = defaultDisplay ? displayKey(defaultDisplay) : null;
	$: displayKey_ =
		localOverride && cycle.some((d) => displayKey(d) === localOverride)
			? localOverride
			: defaultKey;
	$: display = displayKey_ ? parseUnitKey(displayKey_) : null;
	$: converted = display && unit ? convertUnitTo(value, unit, recipeStandard, display.unit, display.standard) : null;
	$: displayValue = converted ? converted.value : value;
	$: displayFormat = converted ? converted.format : format;
	$: canToggle = cycle.length > 0;

	function toggleUnit(event: MouseEvent) {
		event.stopPropagation();
		if (!canToggle || !display || !defaultKey) return;
		const idx = cycle.findIndex((d) => displayKey(d) === displayKey_);
		const next = cycle[(idx + 1) % cycle.length];
		const nextKey = displayKey(next);
		localOverride = nextKey === defaultKey ? null : nextKey;
		onOverrideChange(qtyKey, localOverride);
	}
</script>

<span class:scaled={!scale?.equals(1) || false}
	><span class="scale-number"
		>{formatQuantity(
			displayValue,
			displayFormat,
			scale,
			plugin.settings.renderUnicodeFractions,
		)}</span
	>{#if display}
		&nbsp;<button
			class="scale-unit"
			class:clickable={canToggle}
			class:overridden={localOverride !== null}
			on:click={toggleUnit}
			disabled={!canToggle}
		>{displayLabel(display, displayedValue(displayValue, scale))}</button>{/if}</span
>

<style>
	.clickable {
		cursor: pointer;
		background: none;
		border: none;
		padding: 0;
		font: inherit;
		color: inherit;
		text-decoration: underline;
		text-decoration-thickness: 1px;
		text-decoration-color: var(--text-accent);
		text-underline-offset: 3px;
	}
	.overridden {
		font-weight: bold;
	}
</style>
