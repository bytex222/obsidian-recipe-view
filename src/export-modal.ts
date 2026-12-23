import { Modal, Notice, TFile } from "obsidian";
import type RecipeViewPlugin from "./main";
import ExportMenu from "./ExportMenu.svelte";
import { CardExportFormat, RecipeSource, exportRecipes, isCombinedFormat, openWithDefaultApp, prepareCards, preparePages } from "./card-export";
import { drawCardPreview, drawPagePreview, drawPrintSheetPreview } from "./export-preview";
import type { PdfImage } from "./pdf";
import { isBackPage, printPlan, printSequence } from "./print-sheet";
import type { DisplayMode } from "./quantities";
import { recipeDefaults } from "./recipe-meta";
import { RecipeDisplay, RenderedRecipe, renderRecipeOffscreen } from "./recipe-render";
import { RecipeView, VIEW_TYPE_RECIPE } from "./recipe-view";

export const EXPORT_FORMATS: Record<CardExportFormat, string> = {
	print: "Print sheets, 2 cards per page (PDF)",
	"print-duplex": "Print sheets, double-sided (PDF)",
	pdf: "Full page (PDF)",
	png: "Cards (PNG)",
	psd: "Cards as Photoshop files (PSD)",
};

export function isExportFormat(value: unknown): value is CardExportFormat {
	return typeof value === "string" && value in EXPORT_FORMATS;
}

/** A recipe chosen in the export menu, with the servings and units to export it with. */
export interface ExportEntry {
	file: TFile;
	servings: number;
	mode: DisplayMode;
	/** The servings the note is written for. */
	baseServings: number;
	servingType: string;
}

/** One page or card of the preview. */
export interface PreviewItem {
	label: string;
	draw(width: number): HTMLCanvasElement;
}

export interface Preview {
	items: PreviewItem[];
	/** A line about the whole export, such as how many sheets it prints on. */
	summary: string;
	dispose(): void;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Characters that can't be in a file name on some system. */
export function cleanFileName(name: string): string {
	return name.replace(/[\\/:*?"<>|#^[\]]/g, "").trim();
}

/**
 * The export menu's work, apart from its controls: finding the recipes,
 * rendering them (reusing an open view's card where it shows what's asked),
 * previewing and exporting.
 */
export class ExportSession {
	/** Off-screen renders, by file, mtime, servings and units. */
	private renders = new Map<string, Promise<RenderedRecipe>>();

	constructor(readonly plugin: RecipeViewPlugin) {}

	get app() {
		return this.plugin.app;
	}

	/** Every note with the recipe tag, plus `extra`, sorted by name. */
	recipeFiles(extra: TFile[]): TFile[] {
		const files = new Set(this.app.vault.getMarkdownFiles().filter((f) => this.plugin.isRecipeFile(f)));
		for (const file of extra) files.add(file);
		return [...files].sort((a, b) => a.basename.localeCompare(b.basename) || a.path.localeCompare(b.path));
	}

	/** An open recipe view showing `file`, if there is one that has rendered. */
	openView(file: TFile): RecipeView | null {
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_RECIPE)) {
			const view = leaf.view;
			if (view instanceof RecipeView && view.file === file && view.exportState()) return view;
		}
		return null;
	}

	/** A new entry for `file`: as its open view shows it, or as the note opens. */
	newEntry(file: TFile): ExportEntry {
		const defaults = recipeDefaults(this.app.metadataCache.getFileCache(file)?.frontmatter, this.plugin.settings);
		const shown = this.openView(file)?.exportState();
		return {
			file,
			servings: shown?.servings ?? defaults.baseServings,
			mode: shown?.mode ?? defaults.defaultMode,
			baseServings: defaults.baseServings,
			servingType: defaults.servingType,
		};
	}

	/** The open view to export `entry` from, if one shows exactly what it asks for. */
	matchingView(entry: ExportEntry): RecipeView | null {
		const view = this.openView(entry.file);
		const shown = view?.exportState();
		return view && shown && shown.servings === entry.servings && shown.mode === entry.mode ? view : null;
	}

	private renderKey(entry: ExportEntry): string {
		return `${entry.file.path}|${entry.file.stat.mtime}|${entry.servings}|${entry.mode}`;
	}

	/**
	 * The recipes, ready to read: from open views where they show what's
	 * asked (keeping any units changed by hand), otherwise rendered off-screen.
	 * Renders no longer needed are let go.
	 */
	async sources(entries: ExportEntry[]): Promise<RecipeSource[]> {
		const wanted = new Set<string>();
		const pending: Promise<RecipeSource>[] = [];
		for (const entry of entries) {
			const view = this.matchingView(entry);
			const source = view?.exportSource();
			if (source) {
				pending.push(Promise.resolve(source));
				continue;
			}
			const key = this.renderKey(entry);
			wanted.add(key);
			let render = this.renders.get(key);
			if (!render) {
				const display: RecipeDisplay = { servings: entry.servings, mode: entry.mode };
				render = renderRecipeOffscreen(this.plugin, entry.file, display);
				// A failed render is tried again next time.
				render.catch(() => this.renders.delete(key));
				this.renders.set(key, render);
			}
			pending.push(render);
		}
		for (const [key, render] of this.renders) {
			if (wanted.has(key)) continue;
			this.renders.delete(key);
			render.then((r) => r.dispose(), () => {});
		}
		return Promise.all(pending);
	}

	/** Lay out what the export will produce, to draw a page at a time. */
	async preview(entries: ExportEntry[], format: CardExportFormat): Promise<Preview> {
		const sources = await this.sources(entries);
		if (sources.length === 0) return { items: [], summary: "", dispose: () => {} };

		if (format === "pdf") {
			const prepared = await preparePages(sources, this.plugin.settings.pageAccent);
			const bitmaps = new Map<PdfImage, ImageBitmap | null>();
			for (const photo of prepared.photos) {
				if (!photo || bitmaps.has(photo)) continue;
				try {
					bitmaps.set(photo, await createImageBitmap(new Blob([photo.jpeg], { type: "image/jpeg" })));
				} catch {
					bitmaps.set(photo, null);
				}
			}
			const count = prepared.pages.length;
			return {
				items: prepared.pages.map((page, i) => {
					const photo = prepared.photos[i];
					return {
						label: `Page ${i + 1} of ${count} · ${prepared.titles[i]}`,
						draw: (width) => drawPagePreview(page, photo ? bitmaps.get(photo) ?? null : null, width),
					};
				}),
				summary: `${plural(count, "page")} in one PDF`,
				dispose: () => bitmaps.forEach((b) => b?.close()),
			};
		}

		const prepared = await prepareCards(this.app, sources, this.plugin.settings.cardDesign, true);
		/** The title of each card's recipe, and which of its cards it is. */
		const owners: { title: string; n: number; of: number }[] = [];
		sources.forEach((source, r) => {
			const of = prepared.perRecipe[r];
			for (let n = 1; n <= of; n++) owners.push({ title: source.title, n, of });
		});
		const cardLabel = (i: number) => {
			const { title, n, of } = owners[i];
			return of > 1 ? `${title} (${n} of ${of})` : title;
		};

		if (format === "png" || format === "psd") {
			const count = prepared.cards.length;
			return {
				items: prepared.cards.map((layers, i) => ({
					label: `Card ${i + 1} of ${count} · ${cardLabel(i)}`,
					draw: (width) => drawCardPreview(layers, width),
				})),
				summary: `${plural(count, "card")}, ${plural(count, "file")} (${format.toUpperCase()})`,
				dispose: prepared.dispose,
			};
		}

		const doubleSided = format === "print-duplex";
		const plan = printPlan(printSequence(prepared.perRecipe, doubleSided), doubleSided);
		const sheets = doubleSided ? Math.ceil(plan.length / 2) : plan.length;
		return {
			items: plan.map((page, i) => {
				const side = doubleSided ? (isBackPage(i, true) ? " · back" : " · front") : "";
				const names = [...new Set(page.filter((c): c is number => c !== null).map((c) => owners[c].title))];
				return {
					label: `Page ${i + 1} of ${plan.length}${side}${names.length ? ` · ${names.join(", ")}` : ""}`,
					draw: (width) => drawPrintSheetPreview(page, prepared.cards, width),
				};
			}),
			summary: `${plural(prepared.cards.length, "card")} on ${plural(plan.length, "page")}`
				+ (doubleSided ? ` (${plural(sheets, "sheet")}, printed both sides)` : ""),
			dispose: prepared.dispose,
		};
	}

	/** Export the recipes, then open a print sheet to print. Returns the paths written. */
	async export(
		entries: ExportEntry[], format: CardExportFormat, folder: string, fileName: string,
	): Promise<string[]> {
		const sources = await this.sources(entries);
		const baseName = sources.length === 1 ? sources[0].baseName : cleanFileName(fileName) || "Recipes";
		const paths = await exportRecipes(this.app, sources, {
			format,
			design: this.plugin.settings.cardDesign,
			folder,
			baseName,
			pageAccent: this.plugin.settings.pageAccent,
		});
		if ((format === "print" || format === "print-duplex") && paths[0]) openWithDefaultApp(this.app, paths[0]);
		return paths;
	}

	/** Let go of every off-screen render. */
	dispose() {
		for (const render of this.renders.values()) render.then((r) => r.dispose(), () => {});
		this.renders.clear();
	}
}

/**
 * The export menu: choose recipes and how to export them, see the result,
 * and export them all at once.
 */
export class ExportModal extends Modal {
	private menu: ExportMenu | null = null;
	private session: ExportSession;

	constructor(private plugin: RecipeViewPlugin, private initial: TFile[]) {
		super(plugin.app);
		this.session = new ExportSession(plugin);
	}

	onOpen() {
		this.titleEl.setText("Export recipes");
		this.modalEl.addClass("recipe-export-modal");
		this.menu = new ExportMenu({
			target: this.contentEl,
			props: {
				session: this.session,
				initial: this.initial,
				onDone: (paths: string[], format: CardExportFormat) => {
					this.close();
					new Notice(paths.length === 1
						? `Exported ${paths[0]}`
						: `Exported ${plural(paths.length, isCombinedFormat(format) ? "file" : "card")}:\n${paths.join("\n")}`);
				},
			},
		});
	}

	onClose() {
		this.menu?.$destroy();
		this.menu = null;
		this.session.dispose();
		this.contentEl.empty();
	}
}
