<script lang="ts">
	import RecipeLeaf from "./RecipeLeaf.svelte";

	export let list: HTMLOListElement;
	export let radioName: string;
	/** Lets card export find this list. */
	export let exportIndex: number | undefined = undefined;

	function olChildren() {
		return list.children;
	}

	function olChild(index: number) {
		return olChildren().item(index)! as HTMLElement;
	}

	function selectStep(e: MouseEvent) {
		if (e.target instanceof HTMLElement && e.target.closest("a, button, input")) {
			return;
		}
		const radio = (e.currentTarget as HTMLElement)?.querySelector("input[type=radio]") as HTMLInputElement | null;
		if (radio && !radio.checked) {
			radio.checked = true;
			radio.dispatchEvent(new Event("change", { bubbles: true }));
		}
	}
</script>

<div data-export-index={exportIndex}>
	<ol class="recipe-mutex-select">
		{#each olChildren() as _, i}
			<li>
				<!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
				<div class="leaf" on:click={selectStep}>
					<label>
						<input type="radio" name={radioName} />
						<RecipeLeaf childNodesOf={olChild(i)} asTag="span" />
					</label>
				</div>
			</li>
		{/each}
	</ol>
</div>

<style>
	li {
		margin-block: var(--p-spacing);
	}

	input[type="radio"] {
		opacity: 0;
		position: absolute;
		height: 100%;
		width: 100%;
		margin: 0;
		padding: 0;
		z-index: -1;
		display: none; /* otherwise the p branch above looks broken is Safari */
	}

	label {
		position: relative;
	}

	.leaf {
		border-radius: var(--radius-m);
		padding: var(--size-4-2);
		margin: calc(-1 * var(--size-4-2));
	}

	:global(body:not(.is-mobile)) li .leaf {
		/* on desktop, include number in selected step
           -> operates weirdly on mobile, so there just leave default spacing 
		*/
		padding-inline-start: var(--list-indent);
		margin-inline-start: calc(-1 * var(--list-indent));
	}

	.leaf:has(input[type="radio"]:checked) {
		background-color: hsla(
			var(--accent-h),
			var(--accent-s),
			var(--accent-l),
			var(--selected-step-alpha)
		);
	}

	.leaf:not(:has(input[type="radio"]:checked)):hover {
		background-color: var(--background-modifier-hover);
	}

	.leaf:has(input[type="radio"]:focus) {
		box-shadow: inset 0px 0px 0px var(--border-width)
			var(--interactive-accent);
	}

	:global(.recipe-card .done) {
		opacity: 0.4;
		color: var(--text-faint);
	}
</style>
