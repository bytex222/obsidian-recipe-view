import { App, TFile, normalizePath, requestUrl } from "obsidian";
import fontData from "../assets/fonts/Adamina-Regular.ttf";
import { CardLayout, ExportBlockInfo, Measure, SourceBlock, buildCardContent, layoutCards } from "./card-layout";
import { cardFont, drawCard } from "./card-render";
import { CanvasEnv, buildCardPsd } from "./card-psd";
import { CARD_DPI, CARD_HEIGHT, CARD_WIDTH, FONT_FAMILY } from "./card-template";
import { setPngDpi } from "./png-dpi";
import { PAGE, PAGE_POINTS, PageProperty, buildPageContent, layoutPages } from "./page-layout";
import { pagePdf, pdfPageMeasure } from "./page-pdf";
import { PdfImage, buildPdf } from "./pdf";

export type CardExportFormat = "png" | "psd" | "pdf";

let fontLoaded: Promise<void> | null = null;

/** Register the bundled card font, once, so canvas text uses it. */
function loadCardFont(): Promise<void> {
	if (!fontLoaded) {
		fontLoaded = (async () => {
			const face = new FontFace(FONT_FAMILY, fontData);
			await face.load();
			// FontFaceSet.add is missing from this TypeScript version's DOM types.
			(document.fonts as unknown as { add(face: FontFace): void }).add(face);
		})();
		// Let a failed load be retried on the next export.
		fontLoaded.catch(() => (fontLoaded = null));
	}
	return fontLoaded;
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

function createMeasure(): Measure {
	const ctx = context(newCanvas(1, 1));
	return (text, size) => {
		ctx.font = cardFont(size);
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

async function renderPng(card: CardLayout): Promise<ArrayBuffer> {
	const canvas = newCanvas(CARD_WIDTH, CARD_HEIGHT);
	drawCard(context(canvas), card);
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

/** Export the recipe as a Letter-size PDF styled like the view. Returns the path written. */
export async function exportRecipePage(app: App, request: PageExportRequest): Promise<string> {
	const photo = await loadPhoto(request.root);
	const content = buildPageContent(request.title, readProperties(request.root), photo !== null,
		readSourceBlocks(request.root, request.blocks));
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
	format: Exclude<CardExportFormat, "pdf">;
}

/** Export the recipe as one or more 6 × 4 cards. Returns the paths written. */
export async function exportRecipeCards(app: App, request: CardExportRequest): Promise<string[]> {
	await loadCardFont();
	const measure = createMeasure();
	const content = buildCardContent(request.title, readSourceBlocks(request.root, request.blocks));
	const cards = layoutCards(content, measure);

	const folder = exportFolderPath(request.folder);
	await ensureFolder(app, folder);

	const paths: string[] = [];
	for (const [i, card] of cards.entries()) {
		const name = `${request.baseName}${i > 0 ? ` ${i + 1}` : ""}.${request.format}`;
		const path = normalizePath(folder ? `${folder}/${name}` : name);
		const data = request.format === "png" ? await renderPng(card) : buildCardPsd(card, measure, DOM_CANVAS);
		await writeBinary(app, path, data);
		paths.push(path);
	}
	return paths;
}
