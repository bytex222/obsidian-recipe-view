<script lang="ts">
	import { MarkdownRenderer, TFile } from "obsidian";
	import { RecipeView } from "./recipe-view";
	import RecipeViewPlugin from "./main";
	import { formatPropertyLabel, normalizeKey } from "./properties";

	export let thumbnailPath: string | undefined;
	export let title: string;
	export let frontmatter: object;
	export let singleColumn: boolean;
	export let app: RecipeViewPlugin;
	export let file: TFile;
	export let view: RecipeView;

	function isHidden(name: string): boolean {
		return app.settings.hiddenTags
			.filter((hidden) => hidden.trim() !== "")
			.some((hidden) => normalizeKey(hidden) === normalizeKey(name));
	}

	function formatFrontmatterValue(key: string, value: any) {
		// A hidden property key hides the whole entry.
		if (isHidden(key)) {
			return undefined;
		}

		// See if it's a URL
		try {
			let url = new URL(value);
			return createEl("a", {
				href: url.toString(),
				text: url.host,
			}).outerHTML;
		} catch (e) {
			/* empty */
		}

		// See if it's tags
		if (normalizeKey(key) === "tags") {
			const list = Array.isArray(value) ? value : [value];
			const shown = list
				.filter((tag) => tag !== null && tag !== undefined && String(tag).trim() !== "")
				.filter((tag) => !isHidden(String(tag)));
			if (shown.length === 0) {
				return undefined;
			}
			return shown
				.map((tag) => {
					let a = createEl("a", {
						cls: "tag",
						href: "#" + tag,
						text: formatPropertyLabel(tag),
					});
					a.setAttribute("target", "_blank");
					a.setAttribute("rel", "noopener");
					return a.outerHTML;
				})
				.join(" ");
		}

		if (value !== null) {
			const markdownContainer = createSpan();
			MarkdownRenderer.render(
				app.app,
				value.toString(),
				markdownContainer,
				file.path,
				view,
			);
			// Will just return what's in the first paragraph, so only really works with
			// a single line – but imo that's fine
			return markdownContainer.children.item(0)?.innerHTML || "-";
		}

		return undefined;
	}
</script>

<div class="title-block" class:single-column={singleColumn}>
	{#if thumbnailPath}
		<img
			class="thumbnail"
			src={thumbnailPath}
			alt="Thumbnail for {title} recipe"
		/>
	{/if}
	<div class="metadata">
		<h1 class="h1">{title}</h1>
		<div class="frontmatter">
			{#if frontmatter}
				{#each Object.entries(frontmatter) as [key, value]}
					{#if formatFrontmatterValue(key, value)}
						<span class="title-block-property">
							<span class="key" data-property-key={key}
								>{key}</span
							>
							<span class="value" data-property-value={value}>
								<!-- eslint-disable -->
								{@html formatFrontmatterValue(key, value)}
							</span>
						</span>
					{/if}
				{/each}
			{/if}
		</div>
	</div>
</div>

<style>
	.title-block {
		display: flex;
		flex-direction: row;
		margin-block-end: var(--size-4-8);
	}
	img.thumbnail {
		height: var(--thumbnail-size);
		width: var(--thumbnail-size);
		object-fit: cover;
		flex: 0 0 var(--thumbnail-size);
		margin-inline-end: var(--size-4-4);
		border-radius: var(--radius-s);
	}
	.frontmatter {
		display: flex;
		flex-direction: flex-row;
		flex-wrap: wrap;
		justify-content: start;
		gap: var(--size-2-1) var(--size-4-4);
	}
	.title-block-property {
		display: inline-block;
		font-size: var(--font-small);
	}
	.key {
		color: var(--text-accent);
		padding-right: var(--size-4-1);
		font-weight: 500;
	}

	/* Single-column layout */
	.single-column.title-block {
		flex-direction: column;
		justify-content: start;
		align-items: start;
	}
	.single-column img.thumbnail {
		margin-bottom: var(--size-4-4);
	}
</style>
