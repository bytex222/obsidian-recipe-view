<script lang="ts">
	import { Component, MarkdownRenderer, TFile } from "obsidian";
	import RecipeViewPlugin from "./main";
	import { formatPropertyLabel, formatUnitsValue, normalizeKey } from "./properties";

	export let thumbnailPath: string | undefined;
	export let title: string;
	export let frontmatter: object;
	export let singleColumn: boolean;
	export let app: RecipeViewPlugin;
	export let file: TFile;
	export let renderComponent: Component;

	function isHidden(name: string): boolean {
		return app.settings.hiddenTags
			.filter((hidden) => hidden.trim() !== "")
			.some((hidden) => normalizeKey(hidden) === normalizeKey(name));
	}

	/** Build the displayed value of a property, or null to hide it. */
	function renderValue(key: string, value: unknown): HTMLElement | null {
		// A hidden property key hides the whole entry.
		if (isHidden(key) || value === null || value === undefined) {
			return null;
		}
		const out = createSpan();

		// See if it's a URL
		if (typeof value === "string") {
			try {
				const url = new URL(value);
				if (url.protocol === "http:" || url.protocol === "https:") {
					out.createEl("a", {
						cls: "external-link",
						href: url.toString(),
						text: url.host,
						attr: { target: "_blank", rel: "noopener" },
					});
					return out;
				}
			} catch (e) {
				/* not a URL */
			}
		}

		// See if it's tags
		if (normalizeKey(key) === "tags") {
			const list = Array.isArray(value) ? value : [value];
			const shown = list
				.filter((tag) => tag !== null && tag !== undefined && String(tag).trim() !== "")
				.filter((tag) => !isHidden(String(tag)));
			if (shown.length === 0) {
				return null;
			}
			shown.forEach((tag, i) => {
				if (i > 0) out.appendText(" ");
				out.createEl("a", {
					cls: "tag",
					href: "#" + String(tag).replace(/^#/, ""),
					text: formatPropertyLabel(String(tag)),
				});
			});
			return out;
		}

		if (normalizeKey(key) === "units" && typeof value === "string") {
			out.setText(formatUnitsValue(value));
			return out;
		}

		// Render the value as markdown, keeping only what's in the first
		// block, so only really works with a single line – but that's fine.
		const rendered = createDiv();
		MarkdownRenderer.render(app.app, String(value), rendered, file.path, renderComponent);
		const first = rendered.firstElementChild;
		if (first && first.childNodes.length > 0) {
			out.append(...Array.from(first.childNodes));
		} else {
			out.setText("-");
		}
		return out;
	}

	/** Svelte action: show a prebuilt DOM node inside the element. */
	function mount(node: HTMLElement, child: HTMLElement) {
		node.replaceChildren(child);
		return {
			update(next: HTMLElement) {
				node.replaceChildren(next);
			},
		};
	}

	$: properties = Object.entries(frontmatter ?? {})
		.map(([key, value]) => ({ key, value, node: renderValue(key, value) }))
		.filter((p): p is { key: string; value: unknown; node: HTMLElement } => p.node !== null);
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
			{#each properties as property (property.key)}
				<span class="title-block-property">
					<span class="key" data-property-key={property.key}
						>{formatPropertyLabel(property.key)}</span
					>
					<span
						class="value"
						data-property-value={String(property.value)}
						use:mount={property.node}
					></span>
				</span>
			{/each}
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
