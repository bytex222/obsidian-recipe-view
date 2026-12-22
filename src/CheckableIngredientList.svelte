<script lang="ts">
	import RecipeLeaf from "./RecipeLeaf.svelte";

	export let list: HTMLUListElement;
	export let bullets: boolean;
	/** Lets card export find this list. */
	export let exportIndex: number | undefined = undefined;

	function isChecked(index: number): boolean {
		return (
			list.children.item(index)?.getAttr("data-checked") == "true" ||
			false
		);
	}

	function changeChecked(index: number, e: Event) {
		const input = e.target as HTMLInputElement;
		list.children
			.item(index)
			?.setAttr(
				"data-checked",
				input.checked ? "true" : "false",
			);
		// Clear the purple highlight immediately when a pointer unchecks the item
		// (the change event fires after the toggle completes, so blurring here is
		// safe). Keyboard toggles keep focus for the tab-highlight workflow.
		if (!input.checked && pointerClick) {
			input.blur();
		}
		pointerClick = false;
	}

	function itemAt(index: number): HTMLElement {
		return (list.children.item(index) as HTMLLIElement)!;
	}

	let pointerClick = false;

	function handleIngredientClick(e: MouseEvent) {
		// Only pointer clicks count; keyboard clicks (detail 0) keep focus so the
		// Tab/Space highlight workflow still works.
		if (e.detail > 0) {
			pointerClick = true;
		}
	}
</script>

<div data-export-index={exportIndex}>
	<ul class:bullets>
		{#each list.children as _, i}
			<li>
				<div class="leaf">
					<!-- svelte-ignore a11y-no-noninteractive-element-interactions a11y-click-events-have-key-events -->
					<label on:click={handleIngredientClick}>
						<!-- Persist checkbox state on component re-construction by setting
					data-checked on the underlying LI element from the rendered markdown.
					-->
					<input
						type="checkbox"
						checked={isChecked(i)}
						on:change={(e) => changeChecked(i, e)}
					/>
						<RecipeLeaf childNodesOf={itemAt(i)} asTag="span" />
					</label>
				</div>
			</li>
		{/each}
	</ul>
</div>

<style>
	ul {
		padding-inline-start: 0;
	}

	input[type="checkbox"] {
		opacity: 0;
		position: absolute;
		margin: 0;
		padding: 0;
	}

	label {
		position: relative;
	}

	.leaf:has(input[type="checkbox"]:checked) {
		color: var(--text-muted);
		text-decoration: line-through;
	}

	.leaf:has(input[type="checkbox"]:focus) {
		color: var(--text-accent-hover);
	}

	ul > li {
		list-style-type: none;
		margin-block: var(--list-spacing);
	}

	ul.bullets > li {
		list-style-type: square;
		margin-inline-start: var(--list-indent);
	}

	:global(.column-side) ul.bullets > li {
		margin-inline-start: 0px;
	}
</style>
