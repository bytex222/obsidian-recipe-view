import { App, Notice, TFile, normalizePath, requestUrl } from "obsidian";
import fontData from "../assets/fonts/Adamina-Regular.ttf";
import handwritingData from "../assets/fonts/SwankyandMooMoo-Regular.ttf";
import momBerriesData from "../assets/images/mom-berries.png";
import { CornerArt } from "./card-accent";
import { SWANKY_FAMILY, composeCards, resolveFont } from "./card-compose";
import { CardDesign } from "./card-design";
import { ExportBlockInfo, Measure, SourceBlock, buildCardContent } from "./card-layout";
import { CardLayer, cardFont, drawLayers } from "./card-render";
import { CanvasEnv, buildCardPsd } from "./card-psd";
import { CARD_DPI, CARD_HEIGHT, CARD_WIDTH, FONT_FAMILY } from "./card-template";
import { setPngDpi } from "./png-dpi";
import { PAGE, PAGE_POINTS, PageLayout, PageProperty, buildPageContent, cssColorToHex, layoutPages } from "./page-layout";
import { pagePdf, pdfPageMeasure } from "./page-pdf";
import { PdfImage, buildPdf } from "./pdf";
import { printPlan, printSequence, printSheetPages } from "./print-sheet";

export type CardExportFormat = "png" | "psd" | "pdf" | "print" | "print-duplex";

const fontsLoaded = new Map<string, Promise<void>>();

/** Register a bundled card font, once, so canvas text uses it. */
function loadCardFont(family: string, data: Uint8Array): Promise<void> {
	let loaded = fontsLoaded.get(family);
	if (!loaded) {
		loaded = (async () => {
			const face = new FontFace(family, data);
			await face.load();
			// FontFaceSet.add is missing from this TypeScript version's DOM types.
			(document.fonts as unknown as { add(face: FontFace): void }).add(face);
		})();
		fontsLoaded.set(family, loaded);
		// Let a failed load be retried on the next export.
		loaded.catch(() => fontsLoaded.delete(family));
	}
	return loaded;
}

export function newCanvas(width: number, height: number): HTMLCanvasElement {
	const canvas = document.createElement("canvas");
	canvas.width = Math.max(1, Math.ceil(width));
	canvas.height = Math.max(1, Math.ceil(height));
	return canvas;
}

export function context(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
	const ctx = canvas.getContext("2d");
	if (!ctx) throw new Error("Canvas drawing isn't available");
	return ctx;
}

const DOM_CANVAS: CanvasEnv = { create: newCanvas, context };

function createMeasure(family: string): Measure {
	const ctx = context(newCanvas(1, 1));
	return (text, size) => {
		ctx.font = cardFont(size, family);
		return ctx.measureText(text).width;
	};
}

/** The text a block shows, without checkboxes, images or other controls. */
function shownText(el: Element): string {
	const clone = el.cloneNode(true) as HTMLElement;
	clone.querySelectorAll("input, img, svg, button.copy-code-button, .callout-icon, .callout-fold")
		.forEach((n) => n.remove());
	return clone.textContent ?? "";
}

function blockTexts(el: Element, info: ExportBlockInfo): string[] {
	if (info.role === "ingredients" || info.role === "steps") {
		return Array.from(el.querySelectorAll(":scope > ul > li, :scope > ol > li")).map(shownText);
	}
	if (el.tagName === "UL" || el.tagName === "OL") {
		return Array.from(el.children).filter((c) => c.tagName === "LI").map(shownText);
	}
	return [shownText(el)];
}

/** Read the recipe as the card currently shows it: scaled, converted and all. */
function readSourceBlocks(root: HTMLElement, blocks: ExportBlockInfo[]): SourceBlock[] {
	const sources: SourceBlock[] = [];
	for (const info of blocks) {
		const el = root.querySelector(`[data-export-index="${info.index}"]`);
		if (!el) continue;
		// eslint-disable-next-line @typescript-eslint/no-unused-vars
		const { index: _, ...routing } = info;
		const list = info.role !== "text" ? undefined
			: el.tagName === "UL" ? "bullet" as const
			: el.tagName === "OL" ? "number" as const
			: undefined;
		sources.push({ ...routing, texts: blockTexts(el, info), ...(list ? { list } : {}) });
	}
	return sources;
}

async function renderPng(layers: CardLayer[]): Promise<ArrayBuffer> {
	const canvas = newCanvas(CARD_WIDTH, CARD_HEIGHT);
	drawLayers(context(canvas), layers);
	const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
	if (!blob) throw new Error("The card image couldn't be encoded");
	const png = setPngDpi(new Uint8Array(await blob.arrayBuffer()), CARD_DPI);
	return png.slice().buffer;
}

async function ensureFolder(app: App, folder: string) {
	if (!folder || app.vault.getAbstractFileByPath(folder)) return;
	const parts = folder.split("/");
	for (let i = 1; i <= parts.length; i++) {
		const path = parts.slice(0, i).join("/");
		if (!app.vault.getAbstractFileByPath(path)) await app.vault.createFolder(path);
	}
}

async function writeBinary(app: App, path: string, data: ArrayBuffer) {
	const existing = app.vault.getAbstractFileByPath(path);
	if (existing instanceof TFile) await app.vault.modifyBinary(existing, data);
	else await app.vault.createBinary(path, data);
}

function exportFolderPath(folder: string): string {
	return normalizePath(folder.trim() || "/").replace(/^\/$/, "");
}

/** The properties line as the view shows it. */
function readProperties(root: HTMLElement): PageProperty[] {
	return Array.from(root.querySelectorAll(".title-block .title-block-property")).map((el) => ({
		key: el.querySelector(".key")?.textContent ?? "",
		value: el.querySelector(".value")?.textContent ?? "",
	}));
}

/**
 * Load the view's thumbnail, cropped square as the view shows it, as a JPEG
 * for the PDF; null if it can't be read.
 */
async function loadPhoto(root: HTMLElement): Promise<PdfImage | null> {
	const src = root.querySelector<HTMLImageElement>(".title-block img.thumbnail")?.getAttribute("src");
	if (!src) return null;
	try {
		// Fetched rather than taken from the <img>, so the canvas isn't tainted.
		const data = /^https?:/i.test(src)
			? (await requestUrl({ url: src })).arrayBuffer
			: await (await fetch(src)).arrayBuffer();
		const bitmap = await createImageBitmap(new Blob([data]));
		const side = Math.min(bitmap.width, bitmap.height);
		// Twice the printed size at 300 DPI is plenty, and keeps the PDF small.
		const size = Math.min(side, Math.round(PAGE.photo * 2));
		const canvas = newCanvas(size, size);
		const ctx = context(canvas);
		ctx.fillStyle = "#ffffff";
		ctx.fillRect(0, 0, size, size);
		ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
		bitmap.close();
		const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
		if (!blob) return null;
		return { jpeg: new Uint8Array(await blob.arrayBuffer()), width: size, height: size };
	} catch (e) {
		console.warn("Recipe cards: couldn't load the recipe photo for export", e);
		return null;
	}
}

/** A recipe to export: the element its card is mounted in, and how its blocks were routed. */
export interface RecipeSource {
	root: HTMLElement;
	title: string;
	blocks: ExportBlockInfo[];
	/** The note's name, which exported files are named after. */
	baseName: string;
}

/** The colour the view shows property names in: the theme's accent. */
function readAccent(root: HTMLElement): string {
	const key = root.querySelector<HTMLElement>(".title-block .key");
	return key ? resolveColor(getComputedStyle(key).color) : themeAccent();
}

/** The theme's accent colour, as `#rrggbb`. */
export function themeAccent(): string {
	const probe = document.body.createSpan({ attr: { style: "color: var(--text-accent); display: none" } });
	try {
		return resolveColor(getComputedStyle(probe).color);
	} finally {
		probe.remove();
	}
}

/** A CSS colour as `#rrggbb`, or the default accent if it can't be read. */
function resolveColor(css: string): string {
	if (!css) return PAGE.colors.accent;
	// Let the canvas resolve the colour, whatever syntax the browser serialises it in.
	try {
		const ctx = context(newCanvas(1, 1));
		ctx.fillStyle = css;
		ctx.fillRect(0, 0, 1, 1);
		const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
		if (a > 0) return cssColorToHex(`rgb(${r}, ${g}, ${b})`) ?? PAGE.colors.accent;
	} catch (e) {
		console.warn("Recipe cards: couldn't read the accent colour", e);
	}
	return cssColorToHex(css) ?? PAGE.colors.accent;
}

/** Laid-out full pages, ready for the PDF or the preview. */
export interface PreparedPages {
	pages: PageLayout[];
	/** The photo drawn on each page, if any. */
	photos: (PdfImage | null)[];
	/** The title of each page's recipe. */
	titles: string[];
}

/** Lay out each recipe on Letter pages, each recipe starting a new page. */
export async function preparePages(sources: RecipeSource[], accent = ""): Promise<PreparedPages> {
	const out: PreparedPages = { pages: [], photos: [], titles: [] };
	for (const source of sources) {
		const photo = await loadPhoto(source.root);
		const content = buildPageContent(source.title, readProperties(source.root), photo !== null,
			readSourceBlocks(source.root, source.blocks), accent || readAccent(source.root));
		for (const page of layoutPages(content, pdfPageMeasure)) {
			out.pages.push(page);
			out.photos.push(photo);
			out.titles.push(content.title);
		}
	}
	return out;
}

/** Where a file named `name` goes in the export folder, creating the folder. */
async function outputPath(app: App, folder: string, name: string): Promise<string> {
	const dir = exportFolderPath(folder);
	await ensureFolder(app, dir);
	return normalizePath(dir ? `${dir}/${name}` : name);
}

/**
 * Export the recipes as one Letter-size PDF styled like the view, each
 * recipe starting a new page. Returns the path written.
 */
export async function exportRecipePages(
	app: App, sources: RecipeSource[], folder: string, baseName: string, accent = "",
): Promise<string> {
	const prepared = await preparePages(sources, accent);
	const pages = prepared.pages.map((page, i) => pagePdf(page, prepared.photos[i]));
	const title = sources.length === 1 ? prepared.titles[0] ?? baseName : baseName;
	const pdf = buildPdf(pages, { pageWidth: PAGE_POINTS.width, pageHeight: PAGE_POINTS.height, title });
	const path = await outputPath(app, folder, `${baseName}.pdf`);
	await writeBinary(app, path, pdf.slice().buffer);
	return path;
}

/** Load the accent image, or null (with a notice, unless quiet) if it can't be read. */
async function loadCornerArt(app: App, path: string, quiet: boolean): Promise<CornerArt | null> {
	if (!path.trim()) {
		if (!quiet) new Notice("No image is set for the corner accent, so the card has drawn berries instead.");
		return null;
	}
	const file = app.vault.getAbstractFileByPath(normalizePath(path.trim()));
	try {
		if (!(file instanceof TFile)) throw new Error("no such file");
		const bitmap = await createImageBitmap(new Blob([await app.vault.readBinary(file)]));
		return { image: bitmap, width: bitmap.width, height: bitmap.height };
	} catch (e) {
		if (quiet) return null;
		console.warn("Recipe cards: couldn't load the corner accent image", e);
		new Notice(`Couldn't load the corner accent image "${path}", so the card has drawn berries instead.`);
		return null;
	}
}

/** Decode the bundled scan of Mom's berries, or null (with a notice, unless quiet) if it can't be. */
async function loadScanArt(quiet: boolean): Promise<CornerArt | null> {
	try {
		const bitmap = await createImageBitmap(new Blob([momBerriesData], { type: "image/png" }));
		return { image: bitmap, width: bitmap.width, height: bitmap.height };
	} catch (e) {
		console.warn("Recipe cards: couldn't decode the scanned berries", e);
		if (!quiet) new Notice("Couldn't load the scanned berries, so the card has drawn berries instead.");
		return null;
	}
}

/** Load the design's font, if it's one of the bundled ones. */
async function loadDesignFont(design: CardDesign, quiet: boolean) {
	if (design.font.type === "swanky") await loadCardFont(SWANKY_FAMILY, handwritingData);
	else if (design.font.type === "adamina" || !design.font.custom) await loadCardFont(FONT_FAMILY, fontData);
	else if (!quiet && !document.fonts.check(cardFont(12, design.font.custom))) {
		new Notice(`The font "${design.font.custom}" may not be installed; the card could use a fallback font.`);
	}
}

/** What drawing a design's cards needs: its font loaded and measured, and its accent image. */
interface CardKit {
	measure: Measure;
	art: CornerArt | null;
	dispose(): void;
}

/** Get a design ready to draw. `quiet` skips the notices, for the settings preview. */
async function prepareDesign(app: App, design: CardDesign, quiet = false): Promise<CardKit> {
	const style = design.accent.style;
	const art = style === "image" ? await loadCornerArt(app, design.accent.image, quiet)
		: style === "scan" ? await loadScanArt(quiet)
		: null;
	const dispose = () => {
		if (art?.image instanceof ImageBitmap) art.image.close();
	};
	try {
		await loadDesignFont(design, quiet);
		return { measure: createMeasure(resolveFont(design.font).family), art, dispose };
	} catch (e) {
		dispose();
		throw e;
	}
}

/** Every recipe's cards, composed with one design. */
export interface PreparedCards {
	cards: CardLayer[][];
	/** How many of the cards each recipe has, in order. */
	perRecipe: number[];
	dispose(): void;
}

/**
 * Compose the recipes' cards. `quiet` skips notices about missing fonts and
 * images, for previews. Call `dispose` when done drawing.
 */
export async function prepareCards(
	app: App, sources: RecipeSource[], design: CardDesign, quiet = false,
): Promise<PreparedCards> {
	const kit = await prepareDesign(app, design, quiet);
	try {
		const cards: CardLayer[][] = [];
		const perRecipe: number[] = [];
		for (const source of sources) {
			const content = buildCardContent(source.title, readSourceBlocks(source.root, source.blocks));
			const composed = composeCards(content, { design, measure: kit.measure, art: kit.art });
			cards.push(...composed);
			perRecipe.push(composed.length);
		}
		return { cards, perRecipe, dispose: kit.dispose };
	} catch (e) {
		kit.dispose();
		throw e;
	}
}

/**
 * Export each recipe as one or more 6 × 4 cards, named after its note (later
 * cards get " 2", " 3"…). Returns the paths written.
 */
export async function exportRecipeCards(
	app: App, sources: RecipeSource[], format: "png" | "psd", design: CardDesign, folder: string,
): Promise<string[]> {
	const prepared = await prepareCards(app, sources, design);
	try {
		const paths: string[] = [];
		let at = 0;
		for (const [r, source] of sources.entries()) {
			const count = prepared.perRecipe[r];
			for (let i = 0; i < count; i++) {
				const layers = prepared.cards[at++];
				const path = await outputPath(app, folder, `${source.baseName}${i > 0 ? ` ${i + 1}` : ""}.${format}`);
				const data = format === "png" ? await renderPng(layers) : buildCardPsd(layers, DOM_CANVAS);
				await writeBinary(app, path, data);
				paths.push(path);
			}
		}
		return paths;
	} finally {
		prepared.dispose();
	}
}

/** Cards in a print sheet are drawn at this resolution: plenty for print, and keeps the PDF small. */
const PRINT_DPI = 600;

/** A card drawn as a JPEG for a print sheet. */
async function renderCardJpeg(layers: CardLayer[]): Promise<PdfImage> {
	const scale = PRINT_DPI / CARD_DPI;
	const canvas = newCanvas(CARD_WIDTH * scale, CARD_HEIGHT * scale);
	const ctx = context(canvas);
	ctx.scale(scale, scale);
	drawLayers(ctx, layers);
	const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
	if (!blob) throw new Error("The card image couldn't be encoded");
	return { jpeg: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height };
}

/** The file name, without folder, of a print sheet. */
export function printSheetName(baseName: string, doubleSided: boolean): string {
	return `${baseName} (print${doubleSided ? ", double-sided" : ""}).pdf`;
}

/**
 * Export the recipes' cards as one Letter PDF to print, two to a page with
 * crop marks. Double-sided, each recipe starts on a fresh card. Returns the
 * path written.
 */
export async function exportPrintSheet(
	app: App, sources: RecipeSource[], design: CardDesign, doubleSided: boolean, folder: string, baseName: string,
): Promise<string> {
	const prepared = await prepareCards(app, sources, design);
	try {
		const images: PdfImage[] = [];
		for (const layers of prepared.cards) images.push(await renderCardJpeg(layers));
		const plan = printPlan(printSequence(prepared.perRecipe, doubleSided), doubleSided);
		const pages = printSheetPages(plan, images);
		const title = sources.length === 1 ? sources[0].title : baseName;
		const pdf = buildPdf(pages, { pageWidth: PAGE_POINTS.width, pageHeight: PAGE_POINTS.height, title });
		const path = await outputPath(app, folder, printSheetName(baseName, doubleSided));
		await writeBinary(app, path, pdf.slice().buffer);
		return path;
	} finally {
		prepared.dispose();
	}
}

/** Whether a format writes one combined file for all the recipes. */
export function isCombinedFormat(format: CardExportFormat): boolean {
	return format === "pdf" || format === "print" || format === "print-duplex";
}

export interface ExportOptions {
	format: CardExportFormat;
	/** The card design, for every format but the full page. */
	design: CardDesign;
	/** Vault folder to write to; blank for the vault root. */
	folder: string;
	/** Name of a combined file, without extension. PNG and PSD files are named after each note. */
	baseName: string;
	/** Colour of the full page's property names, `#rrggbb`; blank for the theme's accent. */
	pageAccent?: string;
}

/** Export the recipes in any format. Returns the paths written. */
export async function exportRecipes(app: App, sources: RecipeSource[], options: ExportOptions): Promise<string[]> {
	const { format, design, folder, baseName, pageAccent } = options;
	if (sources.length === 0) return [];
	if (format === "pdf") return [await exportRecipePages(app, sources, folder, baseName, pageAccent)];
	if (format === "print" || format === "print-duplex") {
		return [await exportPrintSheet(app, sources, design, format === "print-duplex", folder, baseName)];
	}
	return exportRecipeCards(app, sources, format, design, folder);
}

/** Open an exported file in the system's default app, such as a print sheet to print. */
export function openWithDefaultApp(app: App, path: string) {
	// Desktop only, and not in the public API.
	// @ts-ignore
	const open = app.openWithDefaultApp as ((path: string) => unknown) | undefined;
	if (typeof open !== "function") return;
	try {
		open.call(app, path);
	} catch (e) {
		console.warn("Recipe cards: couldn't open the exported file", e);
	}
}
