import { App, Notice, TFile, normalizePath, requestUrl } from "obsidian";
import fontData from "../assets/fonts/Adamina-Regular.ttf";
import handwritingData from "../assets/fonts/SwankyandMooMoo-Regular.ttf";
import momBerriesData from "../assets/images/mom-berries.png";
import { CornerArt } from "./card-accent";
import { SWANKY_FAMILY, composeCards, resolveFont } from "./card-compose";
import { CardDesign } from "./card-design";
import { CardContent, ExportBlockInfo, Measure, SourceBlock, buildCardContent } from "./card-layout";
import { CardLayer, cardFont, drawLayers } from "./card-render";
import { CanvasEnv, buildCardPsd } from "./card-psd";
import { CARD_DPI, CARD_HEIGHT, CARD_WIDTH, FONT_FAMILY } from "./card-template";
import { setPngDpi } from "./png-dpi";
import { PAGE, PAGE_POINTS, PageProperty, buildPageContent, cssColorToHex, layoutPages } from "./page-layout";
import { pagePdf, pdfPageMeasure } from "./page-pdf";
import { PdfImage, buildPdf } from "./pdf";
import { printPlan, printSheetPages } from "./print-sheet";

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

function newCanvas(width: number, height: number): HTMLCanvasElement {
	const canvas = document.createElement("canvas");
	canvas.width = Math.max(1, Math.ceil(width));
	canvas.height = Math.max(1, Math.ceil(height));
	return canvas;
}

function context(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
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

export interface PageExportRequest {
	/** The element the recipe card is mounted in. */
	root: HTMLElement;
	title: string;
	blocks: ExportBlockInfo[];
	folder: string;
	/** File name without extension. */
	baseName: string;
}

/** The colour the view shows property names in: the theme's accent. */
function readAccent(root: HTMLElement): string {
	const key = root.querySelector<HTMLElement>(".title-block .key");
	const css = key ? getComputedStyle(key).color : "";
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

/** Export the recipe as a Letter-size PDF styled like the view. Returns the path written. */
export async function exportRecipePage(app: App, request: PageExportRequest): Promise<string> {
	const photo = await loadPhoto(request.root);
	const content = buildPageContent(request.title, readProperties(request.root), photo !== null,
		readSourceBlocks(request.root, request.blocks), readAccent(request.root));
	const pages = layoutPages(content, pdfPageMeasure).map((page) => pagePdf(page, photo));
	const pdf = buildPdf(pages, { pageWidth: PAGE_POINTS.width, pageHeight: PAGE_POINTS.height, title: content.title });

	const folder = exportFolderPath(request.folder);
	await ensureFolder(app, folder);
	const path = normalizePath(folder ? `${folder}/${request.baseName}.pdf` : `${request.baseName}.pdf`);
	await writeBinary(app, path, pdf.slice().buffer);
	return path;
}

export interface CardExportRequest {
	/** The element the recipe card is mounted in. */
	root: HTMLElement;
	title: string;
	blocks: ExportBlockInfo[];
	/** Vault folder to write to; blank for the vault root. */
	folder: string;
	/** File name without extension; later cards get " 2", " 3"… */
	baseName: string;
	format: "png" | "psd";
	design: CardDesign;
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

/** The recipe as an open recipe view shows it, ready to lay out on cards. */
export function readCardContent(root: HTMLElement, title: string, blocks: ExportBlockInfo[]): CardContent {
	return buildCardContent(title, readSourceBlocks(root, blocks));
}

/**
 * Small pictures of the cards a design makes of `content`, for the settings
 * preview: `width` px wide each.
 */
export async function renderCardPreviews(
	app: App, design: CardDesign, content: CardContent, width: number,
): Promise<HTMLCanvasElement[]> {
	const kit = await prepareDesign(app, design, true);
	try {
		const scale = width / CARD_WIDTH;
		return composeCards(content, { design, measure: kit.measure, art: kit.art }).map((layers) => {
			const canvas = newCanvas(width, CARD_HEIGHT * scale);
			const ctx = context(canvas);
			ctx.scale(scale, scale);
			drawLayers(ctx, layers);
			return canvas;
		});
	} finally {
		kit.dispose();
	}
}

/** Export the recipe as one or more 6 × 4 cards. Returns the paths written. */
export async function exportRecipeCards(app: App, request: CardExportRequest): Promise<string[]> {
	const { design } = request;
	const content = buildCardContent(request.title, readSourceBlocks(request.root, request.blocks));
	const kit = await prepareDesign(app, design);
	try {
		const cards = composeCards(content, { design, measure: kit.measure, art: kit.art });

		const folder = exportFolderPath(request.folder);
		await ensureFolder(app, folder);

		const paths: string[] = [];
		for (const [i, layers] of cards.entries()) {
			const name = `${request.baseName}${i > 0 ? ` ${i + 1}` : ""}.${request.format}`;
			const path = normalizePath(folder ? `${folder}/${name}` : name);
			const data = request.format === "png" ? await renderPng(layers) : buildCardPsd(layers, DOM_CANVAS);
			await writeBinary(app, path, data);
			paths.push(path);
		}
		return paths;
	} finally {
		kit.dispose();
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

export interface PrintExportRequest extends Omit<CardExportRequest, "format"> {
	/** Put every second card on the back of the one before it. */
	doubleSided: boolean;
}

/**
 * Export the recipe's cards as a Letter PDF to print, two to a page with crop
 * marks. Returns the path written.
 */
export async function exportRecipePrintSheet(app: App, request: PrintExportRequest): Promise<string> {
	const { design } = request;
	const content = buildCardContent(request.title, readSourceBlocks(request.root, request.blocks));
	const kit = await prepareDesign(app, design);
	try {
		const cards = composeCards(content, { design, measure: kit.measure, art: kit.art });
		const images: PdfImage[] = [];
		for (const layers of cards) images.push(await renderCardJpeg(layers));
		const pages = printSheetPages(printPlan(cards.length, request.doubleSided), images);
		const pdf = buildPdf(pages, { pageWidth: PAGE_POINTS.width, pageHeight: PAGE_POINTS.height, title: content.title });

		const folder = exportFolderPath(request.folder);
		await ensureFolder(app, folder);
		const name = `${request.baseName} (print${request.doubleSided ? ", double-sided" : ""}).pdf`;
		const path = normalizePath(folder ? `${folder}/${name}` : name);
		await writeBinary(app, path, pdf.slice().buffer);
		return path;
	} finally {
		kit.dispose();
	}
}
