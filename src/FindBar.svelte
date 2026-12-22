<script lang="ts">
	import { onDestroy, tick } from "svelte";
	import { setIcon } from "obsidian";
	import {
		HIGHLIGHT_ALL,
		HIGHLIGHT_CURRENT,
		clearHighlights,
		findRanges,
		scrollToRange,
		setHighlight,
	} from "./find";

	/** The element whose text is searched (the recipe card). */
	export let getRoot: () => HTMLElement | null;
	export let onClose: () => void = () => {};

	let input: HTMLInputElement;
	let query = "";
	let ranges: Range[] = [];
	let current = -1;

	export async function focus() {
		await tick();
		input?.focus();
		input?.select();
	}

	/** Re-run the search, e.g. after the card has been re-rendered. */
	export function refresh(keepPosition = true) {
		const root = getRoot();
		const previous = current;
		ranges = root && query.trim() ? findRanges(root, query) : [];
		current = ranges.length === 0 ? -1 : keepPosition ? Math.min(Math.max(previous, 0), ranges.length - 1) : 0;
		paint(!keepPosition);
	}

	function paint(scroll: boolean) {
		setHighlight(HIGHLIGHT_ALL, ranges);
		setHighlight(HIGHLIGHT_CURRENT, current >= 0 ? [ranges[current]] : []);
		if (scroll && current >= 0) scrollToRange(ranges[current]);
	}

	function step(delta: number) {
		if (ranges.length === 0) return;
		current = (current + delta + ranges.length) % ranges.length;
		paint(true);
	}

	function close() {
		clearHighlights();
		onClose();
	}

	function onKeydown(e: KeyboardEvent) {
		// Keep the card's single-key shortcuts from firing while typing.
		e.stopPropagation();
		if (e.key === "Enter") {
			e.preventDefault();
			step(e.shiftKey ? -1 : 1);
		} else if (e.key === "Escape") {
			e.preventDefault();
			close();
		}
	}

	onDestroy(() => clearHighlights());

	function icon(node: HTMLElement, name: string) {
		setIcon(node, name);
	}

	$: count = ranges.length === 0 ? (query.trim() ? "No results" : "") : `${current + 1} / ${ranges.length}`;
</script>

<div class="recipe-find-bar document-search-container">
	<div class="document-search">
		<input
			bind:this={input}
			bind:value={query}
			on:input={() => refresh(false)}
			on:keydown={onKeydown}
			class="document-search-input"
			type="search"
			placeholder="Find in recipe..."
			aria-label="Find in recipe"
		/>
		<span class="recipe-find-count" aria-live="polite">{count}</span>
		<div class="document-search-buttons">
			<button class="document-search-button" aria-label="Previous match" use:icon={"arrow-up"} on:click={() => step(-1)} disabled={ranges.length === 0}></button>
			<button class="document-search-button" aria-label="Next match" use:icon={"arrow-down"} on:click={() => step(1)} disabled={ranges.length === 0}></button>
			<button class="document-search-button" aria-label="Close" use:icon={"x"} on:click={close}></button>
		</div>
	</div>
</div>
