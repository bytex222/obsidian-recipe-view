<script lang="ts">
	import { onDestroy } from "svelte";
	import { QtyFormatType, formatQuantity, convertUnitTo, getAlternates, getDefaultDisplay, canonicalUnit, unitDimension, displayKey, parseUnitKey, displayLabel, UnitSystem } from "./quantities";
	import Fraction from "fraction.js";
	import store from "./store";
	import RecipeViewPlugin from "./main";

	export let value: Fraction;
	export let format: QtyFormatType;
	export let unit: string | null;
	export let qtyScaleStore;
	export let qtyKey: string;
	export let onOverrideChange: (key: string, unit: string | null) => void;
	export let recipeStandard: UnitSystem = UnitSystem.METRIC;

	export let scale: Fraction = new Fraction(1);
	qtyScaleStore.subscribe((s: Fraction) => (scale = s));

	let plugin: RecipeViewPlugin;
	const unsubPlugin = store.plugin.subscribe((p) => (plugin = p));

	let displayStandard: UnitSystem;
	const unsubSystem = store.unitSystem.subscribe((s) => (displayStandard = s));

	let localOverride: string | null = null;
	const unsubOverrides = store.ingredientOverrides.subscribe((o) => (localOverride = o[qtyKey] ?? null));

	onDestroy(() => {
		unsubPlugin();
		unsubSystem();
		unsubOverrides();
	});

	$: dim = unit ? unitDimension(canonicalUnit(unit)) : null;
	$: cycle = dim ? getAlternates(dim, displayStandard) : [];
	$: defaultDisplay = unit ? getDefaultDisplay(unit, displayStandard) : null;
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
		<button
			class="scale-unit"
			class:clickable={canToggle}
			class:overridden={localOverride !== null}
			on:click={toggleUnit}
			disabled={!canToggle}
		>&nbsp;{displayLabel(display)}</button>{/if}</span
>

<style>
	.scaled {
		text-decoration-line: underline;
		text-decoration-thickness: 1px;
		text-decoration-color: var(--text-accent);
		text-underline-offset: 4px;
	}
	.clickable {
		cursor: pointer;
		border-radius: var(--radius-s);
		transition: background-color 0.1s;
		background: none;
		border: none;
		padding: 0;
		font: inherit;
		color: inherit;
	}
	.clickable:hover {
		background-color: var(--background-modifier-hover);
	}
	.clickable:disabled {
		cursor: default;
	}
	.clickable:disabled:hover {
		background: none;
	}
	.overridden {
		color: var(--text-accent);
	}
</style>
