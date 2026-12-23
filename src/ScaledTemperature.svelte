<script lang="ts">
	import { onDestroy } from "svelte";
	import Fraction from "fraction.js";
	import { convertTempValue, formatTempValue, tempUnitForSystem, TempUnit, UnitSystem } from "./quantities";
	import { globalDisplay } from "./store";
	import type { DisplayStores } from "./store";

	export let values: Fraction[];
	export let unit: TempUnit;
	export let tempKey: string;
	export let onOverrideChange: (key: string, unit: string | null) => void;
	export let displayStores: DisplayStores = globalDisplay;

	let displayStandard: UnitSystem;
	const unsubSystem = displayStores.unitSystem.subscribe((s) => (displayStandard = s));

	let localOverride: string | null = null;
	const unsubOverrides = displayStores.temperatureOverrides.subscribe((o) => (localOverride = o[tempKey] ?? null));

	onDestroy(() => {
		unsubSystem();
		unsubOverrides();
	});

	$: defaultUnit = tempUnitForSystem(displayStandard);
	$: displayUnit = (localOverride === "F" || localOverride === "C" ? localOverride : defaultUnit) as TempUnit;
	$: displayNumbers = values
		.map((v) => formatTempValue(convertTempValue(v, unit, displayUnit)))
		.join("\u2013");

	function toggleUnit(event: MouseEvent) {
		event.stopPropagation();
		const next: TempUnit = displayUnit === "C" ? "F" : "C";
		localOverride = next === defaultUnit ? null : next;
		onOverrideChange(tempKey, localOverride);
	}
</script>

<span class="temp-number">{displayNumbers}</span>&nbsp;<button
	class="scale-unit clickable"
	on:click={toggleUnit}
	title="Switch between Celsius and Fahrenheit"
>{displayUnit === "C" ? "\u00B0C" : "\u00B0F"}</button>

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
</style>