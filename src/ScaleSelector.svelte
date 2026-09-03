<script lang="ts">
	import Fraction from "fraction.js";
	import { UnitSystem } from "./quantities";
	import store from "./store";
	export let servingsNum = 1;
	export let baseServings = 1;
	export let servingType = "Servings";
	export let scale;
	export let unitSystem: UnitSystem = UnitSystem.METRIC;
	export let enabledSystems: UnitSystem[] = [UnitSystem.METRIC, UnitSystem.IMPERIAL, UnitSystem.IMPERIAL_US];
	export let onReset: () => void = () => {};
	export let onResetUnits: () => void = () => {};

	function systemLabel(system: UnitSystem): string {
		if (system === UnitSystem.METRIC) return 'Metric';
		if (system === UnitSystem.IMPERIAL) return 'Imperial';
		return 'US';
	}

	$: scaleNum = servingsNum / baseServings;
	$: scale = new Fraction(scaleNum || 1);

	function incrementServings() {
		servingsNum = Math.round((servingsNum + 1) * 100) / 100;
	}

	function decrementServings() {
		servingsNum = Math.max(1, Math.round((servingsNum - 1) * 100) / 100);
	}

	function incrementScale() {
		servingsNum = Math.round((servingsNum + baseServings * 0.25) * 100) / 100;
	}

	function decrementScale() {
		servingsNum = Math.max(1, Math.round((servingsNum - baseServings * 0.25) * 100) / 100);
	}

	function onServingsInput(e: Event) {
		const val = parseFloat((e.target as HTMLInputElement).value);
		servingsNum = val > 0 ? val : baseServings;
	}

	function onScaleInput(e: Event) {
		const val = parseFloat((e.target as HTMLInputElement).value);
		if (val > 0) {
			servingsNum = Math.round(val * baseServings * 100) / 100;
		} else {
			servingsNum = baseServings;
		}
	}

	function focusSelect(e: FocusEvent) {
		(e.target as HTMLInputElement).select();
	}

	function setUnitSystem(system: UnitSystem) {
		unitSystem = system;
		store.unitSystem.set(system);
	}
</script>
<div class="scale-block">
	<div class="scale-rows">
		{#if baseServings > 0}
			<div class="scale-row">
				<span class="row-label">{servingType}</span>
				<div class="row-controls">
					<button class="step-btn" on:click={decrementServings}>-</button>
					<input
						type="number"
						inputmode="decimal"
						min="1"
						step="1"
						on:blur={() => { if (!servingsNum) servingsNum = baseServings; }}
						on:focus={focusSelect}
						value={servingsNum}
						on:input={onServingsInput}
					/>
					<button class="step-btn" on:click={incrementServings}>+</button>
				</div>
			</div>
		{/if}
		<div class="scale-row">
			<span class="row-label">Scale</span>
			<div class="row-controls">
				<button class="step-btn" on:click={decrementScale}>-</button>
				<input
					type="number"
					inputmode="decimal"
					min="0.25"
					step="0.25"
					on:blur={() => { if (!scaleNum || scaleNum < 0.25) { servingsNum = baseServings; } }}
					on:focus={focusSelect}
					value={scaleNum}
					on:input={onScaleInput}
				/>
				<button class="step-btn" on:click={incrementScale}>+</button>
			</div>
		</div>
	</div>
	<button class="reset-default" on:click={onReset}>Default</button>
</div>
<div class="unit-system-bar">
	{#each enabledSystems as system}
		<button
			class:active={unitSystem === system}
			on:click={() => setUnitSystem(system)}
		>{systemLabel(system)}</button>
	{/each}
	<button class="unit-default" on:click={onResetUnits}>Default</button>
</div>
<style>
	.scale-block {
		width: 100%;
		font-size: var(--font-smaller);
		background-color: var(--background-secondary);
		padding: var(--size-4-2);
		margin-block-end: var(--size-4-4);
		border-radius: var(--radius-s);
		color: var(--text-muted);
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--size-4-1);
	}
	.scale-rows {
		display: flex;
		flex-direction: column;
		gap: var(--size-4-1);
		width: 100%;
	}
	.scale-row {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: var(--size-4-2);
	}
	.row-label {
		min-width: var(--size-4-16);
		text-align: right;
		color: var(--text-muted);
	}
	.row-controls {
		display: flex;
		align-items: center;
		gap: 0;
	}
	.step-btn {
		background: var(--background-modifier-hover);
		border: none;
		cursor: pointer;
		font-size: var(--font-smaller);
		width: var(--size-4-8);
		height: var(--size-4-8);
		display: flex;
		align-items: center;
		justify-content: center;
		border-radius: var(--radius-s);
		color: var(--text-normal);
		padding: 0;
	}
	.step-btn:hover {
		background: var(--background-modifier-border);
	}
	input {
		width: var(--size-4-16);
		border: none;
		background-color: hsla(
			var(--accent-h),
			var(--accent-s),
			var(--accent-l),
			var(--selected-step-alpha)
		);
		text-align: center;
		font-size: var(--font-smaller);
		height: var(--size-4-8);
		border-radius: 0;
	}
	.reset-default {
		background: none;
		border: none;
		color: var(--text-muted);
		font-size: var(--font-smallest);
		cursor: pointer;
		padding: 0 var(--size-4-2);
	}
	.reset-default:hover {
		color: var(--text-normal);
	}
	.unit-system-bar {
		display: flex;
		justify-content: center;
		gap: var(--size-4-1);
		padding: var(--size-4-1) var(--size-4-2);
		margin-block-end: var(--size-4-4);
		font-size: var(--font-smaller);
		background-color: var(--background-secondary);
		border-radius: var(--radius-s);
	}
	.unit-system-bar button {
		background: none;
		border: none;
		cursor: pointer;
		font-size: var(--font-smaller);
		padding: 0 var(--size-4-2);
		border-radius: var(--radius-s);
		color: var(--text-muted);
	}
	.unit-system-bar button.active {
		background-color: hsla(
			var(--accent-h),
			var(--accent-s),
			var(--accent-l),
			var(--selected-step-alpha)
		);
		color: var(--text-normal);
	}
	.unit-default {
		font-size: var(--font-smallest) !important;
		margin-inline-start: var(--size-4-1);
	}
	.unit-default:hover {
		color: var(--text-normal);
	}
</style>
