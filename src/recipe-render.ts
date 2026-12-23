import { App, Component, TFile } from "obsidian";
import { tick } from "svelte";
import RecipeCard from "./RecipeCard.svelte";
import type RecipeViewPlugin from "./main";
import type { RecipeSource } from "./card-export";
import { parseImageProperty } from "./images";
import { parseRecipeMarkdown } from "./parsing";
import { getProperty } from "./properties";
import type { DisplayMode } from "./quantities";
import { recipeDefaults } from "./recipe-meta";
import { createDisplayStores } from "./store";

/** How an exported recipe is shown: its servings and units. */
export interface RecipeDisplay {
	servings: number;
	mode: DisplayMode;
}

/** A recipe card mounted for export. Call `dispose` when done with it. */
export interface RenderedRecipe extends RecipeSource {
	file: TFile;
	dispose(): void;
}

/**
 * Resolve a vault link or path to a browser-usable resource URL, so local
 * images (not just web URLs) can be shown as the recipe thumbnail. Returns
 * null when the target cannot be found in the vault.
 */
export function resolveVaultImage(app: App, target: string, sourcePath: string): string | null {
	const linkpath = target.replace(/^\/+/, "").trim();
	if (!linkpath) return null;
	const linked = app.metadataCache.getFirstLinkpathDest(linkpath, sourcePath);
	if (linked) return app.vault.getResourcePath(linked);
	const direct = app.vault.getAbstractFileByPath(linkpath);
	if (direct instanceof TFile) return app.vault.getResourcePath(direct);
	return null;
}

/** The thumbnail named by the `image:` property, as a URL the card can show. */
export function thumbnailFromProperty(app: App, frontmatter: unknown, sourcePath: string): string | null {
	const parsed = parseImageProperty(getProperty(frontmatter, "image"));
	if (!parsed) return null;
	return parsed.kind === "url" ? parsed.value : (resolveVaultImage(app, parsed.value, sourcePath) ?? parsed.value);
}

/**
 * Render a recipe off-screen, as its card would show it with `display`, so
 * it can be exported without being open. The card has display state of its
 * own, so open recipe views are left alone.
 */
export async function renderRecipeOffscreen(
	plugin: RecipeViewPlugin, file: TFile, display: RecipeDisplay,
): Promise<RenderedRecipe> {
	const { app } = plugin;
	const text = await app.vault.cachedRead(file);
	const metadata = app.metadataCache.getFileCache(file);
	const frontmatter = metadata?.frontmatter;
	const defaults = recipeDefaults(frontmatter, plugin.settings);
	const stores = createDisplayStores(
		display.mode === "mixed" ? defaults.recipeStandard : display.mode, display.mode);
	const thumbnail = thumbnailFromProperty(app, frontmatter, file.path);

	const component = new Component();
	component.load();
	// Attached to the document, though hidden, so styles (the accent colour
	// the full page reads) apply.
	const container = document.body.createDiv({ cls: "recipe-export-offscreen" });
	let card: RecipeCard | null = null;
	const dispose = () => {
		card?.$destroy();
		card = null;
		component.unload();
		container.remove();
	};
	try {
		const parsed = parseRecipeMarkdown(
			plugin, text, file.path, component, () => {}, defaults.recipeStandard, () => {},
			thumbnail !== null, stores,
		);
		if (thumbnail !== null) parsed.thumbnailPath = thumbnail;
		card = new RecipeCard({
			target: container,
			props: {
				parsedRecipe: parsed,
				file,
				metadata: metadata ?? undefined,
				view: null,
				renderComponent: component,
				baseServings: defaults.baseServings,
				servingType: defaults.servingType,
				recipeStandard: defaults.recipeStandard,
				rawText: text,
				initialServings: display.servings,
			},
		});
		// Let the scale reach every quantity before anything reads the card.
		await tick();
		return {
			root: container,
			title: parsed.title || file.basename,
			blocks: parsed.exportBlocks,
			baseName: file.basename,
			file,
			dispose,
		};
	} catch (e) {
		dispose();
		throw e;
	}
}
