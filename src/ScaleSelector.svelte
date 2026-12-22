<script lang="ts">
	import Fraction from "fraction.js";
	export let servingsNum = 1;
	export let baseServings = 1;
	export let servingType = "Servings";
	export let scale;
	export let onReset: () => void = () => {};

	$: scaleNum = servingsNum / baseServings;
	$: scale = new Fraction(scaleNum || 1);

	function incrementServings() {
		servingsNum = Math.round((servingsNum + 1) * 100) / 100;
	}

	function decrementServings() {
		servingsNum = Math.max(1, Math.round((servingsNum - 1) * 100) / 100);
	}

	function incrementScale() {
		servingsNum = Math.round((servingsNum + baseServings) * 100) / 100;
	}

	function decrementScale() {
		servingsNum = Math.max(baseServings, Math.round((servingsNum - baseServings) * 100) / 100);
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
					step="1"
					on:blur={() => { if (!scaleNum || scaleNum < 0.25) { servingsNum = baseServings; } }}
					on:focus={focusSelect}
					value={scaleNum}
					on:input={onScaleInput}
				/>
				<button class="step-btn" on:click={incrementScale}>+</button>
			</div>
		</div>
		<div class="scale-row">
			<span class="row-label"></span>
			<button class="reset-default" on:click={onReset}>Default</button>
		</div>
	</div>
</div>
<style>
	.scale-block {
		box-sizing: border-box;
		width: 100%;
		max-width: 100%;
		font-size: var(--font-smaller);
		background-color: var(--background-secondary);
		padding: var(--size-4-2);
		margin-block-end: var(--size-4-4);
		border-radius: var(--radius-s);
		color: var(--text-muted);
	}
	.scale-rows {
		/* Label column shrinks first; the controls column is fixed-shape so */
		/* every row's buttons and boxes line up. */
		display: grid;
		grid-template-columns: minmax(0, max-content) minmax(0, max-content);
		justify-content: center;
		align-items: center;
		column-gap: var(--size-4-2);
		row-gap: var(--size-4-1);
	}
	.scale-row {
		display: contents;
	}
	.row-label {
		min-width: 0;
		text-align: right;
		color: var(--text-muted);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.row-controls {
		display: grid;
		grid-template-columns: var(--size-4-8) minmax(2.5em, var(--size-4-16)) var(--size-4-8);
		align-items: stretch;
		height: var(--size-4-8);
		min-width: 0;
	}
	/* Reset theme button/input chrome so all three parts share one box model. */
	.step-btn,
	.row-controls input {
		box-sizing: border-box;
		height: 100%;
		margin: 0;
		box-shadow: none;
		font-size: var(--font-smaller);
	}
	.step-btn {
		background: var(--background-modifier-hover);
		border: none;
		cursor: pointer;
		width: 100%;
		display: flex;
		align-items: center;
		justify-content: center;
		color: var(--text-normal);
		padding: 0;
	}
	.step-btn:first-child {
		border-radius: var(--radius-s) 0 0 var(--radius-s);
	}
	.step-btn:last-child {
		border-radius: 0 var(--radius-s) var(--radius-s) 0;
	}
	.step-btn:hover {
		background: var(--background-modifier-border);
	}
	.row-controls input {
		width: 100%;
		min-width: 0;
		padding: 0 var(--size-2-1);
		border: none;
		border-radius: 0;
		background-color: hsla(
			var(--accent-h),
			var(--accent-s),
			var(--accent-l),
			var(--selected-step-alpha)
		);
		text-align: center;
		-moz-appearance: textfield;
		appearance: textfield;
	}
	/* Spinner arrows eat the box's width on desktop; the -/+ buttons do the job. */
	.row-controls input::-webkit-outer-spin-button,
	.row-controls input::-webkit-inner-spin-button {
		-webkit-appearance: none;
		margin: 0;
	}
	.reset-default {
		box-sizing: border-box;
		width: 100%;
		height: auto;
		margin: 0;
		box-shadow: none;
		text-align: center;
		background: none;
		border: none;
		color: var(--text-muted);
		font-size: var(--font-smallest);
		cursor: pointer;
		padding: var(--size-2-1) var(--size-4-2);
	}
	.reset-default:hover {
		color: var(--text-normal);
	}
</style>
