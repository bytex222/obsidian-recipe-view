/**
 * A minimal PDF writer: pages are content streams that draw text in the
 * standard Helvetica fonts (so it stays selectable, with no font embedded)
 * and JPEG images.
 */

import { StandardFont } from "./pdf-fonts";

export interface PdfImage {
	/** Baseline JPEG data (DCT encoded, RGB). */
	jpeg: Uint8Array;
	/** Pixel size of the JPEG. */
	width: number;
	height: number;
}

export interface PdfPage {
	/**
	 * The page's content stream, one byte per character (0–255). Fonts are
	 * named by {@link PDF_FONTS}; images are /Im0, /Im1… in `images` order.
	 */
	content: string;
	images: PdfImage[];
}

export interface PdfOptions {
	/** Page size in points (1/72 inch). Letter is 612 × 792. */
	pageWidth: number;
	pageHeight: number;
	title?: string;
}

/** Resource names of the fonts every page can use. */
export const PDF_FONTS: Record<StandardFont, string> = {
	"Helvetica": "/F1",
	"Helvetica-Bold": "/F2",
};

/** A PDF literal string of text already encoded one byte per character. */
export function pdfString(encoded: string): string {
	return `(${encoded.replace(/[\\()]/g, (c) => `\\${c}`).replace(/\r/g, "\\r").replace(/\n/g, "\\n")})`;
}

/** Text for the document info, kept to Latin-1. */
function infoString(text: string): string {
	return pdfString(Array.from(text, (c) => (c.charCodeAt(0) < 256 ? c : "?")).join(""));
}

function latin1Bytes(text: string): Uint8Array {
	const out = new Uint8Array(text.length);
	for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i) & 0xff;
	return out;
}

export function buildPdf(pages: PdfPage[], options: PdfOptions): Uint8Array {
	if (pages.length === 0) throw new Error("A PDF needs at least one page");
	const { pageWidth: w, pageHeight: h } = options;

	// Number every object first, so references can point forwards.
	let next = 1;
	const catalog = next++;
	const tree = next++;
	const info = next++;
	const fonts = (Object.keys(PDF_FONTS) as StandardFont[]).map((name) => ({ name, obj: next++ }));
	const pageObjs = pages.map((page) => ({
		page: next++,
		content: next++,
		images: page.images.map(() => next++),
	}));

	const chunks: Uint8Array[] = [];
	const offsets: number[] = [];
	let length = 0;
	const push = (bytes: Uint8Array) => {
		chunks.push(bytes);
		length += bytes.length;
	};
	const text = (s: string) => push(latin1Bytes(s));
	const object = (n: number, body: string) => {
		offsets[n] = length;
		text(`${n} 0 obj\n${body}\nendobj\n`);
	};
	const stream = (n: number, dict: string, data: Uint8Array) => {
		offsets[n] = length;
		text(`${n} 0 obj\n<< ${dict}${dict ? " " : ""}/Length ${data.length} >>\nstream\n`);
		push(data);
		text("\nendstream\nendobj\n");
	};

	// Header, with a binary comment so tools treat the file as binary.
	text("%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n");
	object(catalog, `<< /Type /Catalog /Pages ${tree} 0 R >>`);
	object(tree, `<< /Type /Pages /Kids [${pageObjs.map((p) => `${p.page} 0 R`).join(" ")}] /Count ${pages.length} >>`);
	object(info, `<< /Producer (Recipe cards for Obsidian)${options.title ? ` /Title ${infoString(options.title)}` : ""} >>`);
	for (const font of fonts) {
		object(font.obj, `<< /Type /Font /Subtype /Type1 /BaseFont /${font.name} /Encoding /WinAnsiEncoding >>`);
	}
	const fontResources = fonts.map((f) => `${PDF_FONTS[f.name]} ${f.obj} 0 R`).join(" ");

	pages.forEach((page, i) => {
		const objs = pageObjs[i];
		const xobjects = objs.images.map((n, j) => `/Im${j} ${n} 0 R`).join(" ");
		object(objs.page, `<< /Type /Page /Parent ${tree} 0 R /MediaBox [0 0 ${w} ${h}] ` +
			`/Resources << /Font << ${fontResources} >>${xobjects ? ` /XObject << ${xobjects} >>` : ""} >> ` +
			`/Contents ${objs.content} 0 R >>`);
		stream(objs.content, "", latin1Bytes(page.content));
		page.images.forEach((image, j) => {
			stream(objs.images[j], `/Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} ` +
				"/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode", image.jpeg);
		});
	});

	const xref = length;
	const rows = ["0000000000 65535 f \n"];
	for (let n = 1; n < next; n++) rows.push(`${String(offsets[n]).padStart(10, "0")} 00000 n \n`);
	text(`xref\n0 ${next}\n${rows.join("")}`);
	text(`trailer\n<< /Size ${next} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

	const out = new Uint8Array(length);
	let at = 0;
	for (const c of chunks) {
		out.set(c, at);
		at += c.length;
	}
	return out;
}
