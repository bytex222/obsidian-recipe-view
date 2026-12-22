import { PAGE_DPI, PAGE_POINTS, PageLayout, PageMeasure } from "./page-layout";
import { StandardFont, encodedWidth, textWidth, toWinAnsi } from "./pdf-fonts";
import { PDF_FONTS, PdfImage, PdfPage, pdfString } from "./pdf";

/** Fonts of the full-page export: the PDF standard Helvetica pair. */
export function pageFontFor(bold: boolean): StandardFont {
	return bold ? "Helvetica-Bold" : "Helvetica";
}

/** Measures text exactly as the PDF viewer will set it. */
export const pdfPageMeasure: PageMeasure = (text, size, bold) => textWidth(text, size, pageFontFor(bold));

const SCALE = 72 / PAGE_DPI;
const num = (n: number) => String(Math.round(n * 100) / 100);

function rgb(hex: string): string {
	const v = parseInt(hex.replace("#", ""), 16);
	return [(v >> 16) & 255, (v >> 8) & 255, v & 255].map((c) => num(c / 255)).join(" ");
}

/** A rounded-rectangle path in PDF points (y up). */
function roundedRect(x: number, y: number, w: number, h: number, r: number): string {
	const k = r * 0.5523;
	return [
		`${num(x + r)} ${num(y)} m`,
		`${num(x + w - r)} ${num(y)} l`,
		`${num(x + w - r + k)} ${num(y)} ${num(x + w)} ${num(y + r - k)} ${num(x + w)} ${num(y + r)} c`,
		`${num(x + w)} ${num(y + h - r)} l`,
		`${num(x + w)} ${num(y + h - r + k)} ${num(x + w - r + k)} ${num(y + h)} ${num(x + w - r)} ${num(y + h)} c`,
		`${num(x + r)} ${num(y + h)} l`,
		`${num(x + r - k)} ${num(y + h)} ${num(x)} ${num(y + h - r + k)} ${num(x)} ${num(y + h - r)} c`,
		`${num(x)} ${num(y + r)} l`,
		`${num(x)} ${num(y + r - k)} ${num(x + r - k)} ${num(y)} ${num(x + r)} ${num(y)} c`,
		"h",
	].join("\n");
}

/**
 * Turn a laid-out page into a PDF page: text as real text, and the photo
 * (already cropped square) clipped to a rounded square, as in the view.
 */
export function pagePdf(page: PageLayout, photo: PdfImage | null): PdfPage {
	const out: string[] = [];
	const images: PdfImage[] = [];
	const top = PAGE_POINTS.height;
	for (const op of page.ops) {
		if (op.kind === "photo") {
			if (!photo) continue;
			const size = op.size * SCALE;
			const x = op.x * SCALE;
			const y = top - op.y * SCALE - size;
			out.push("q", roundedRect(x, y, size, size, size * 0.04), "W n",
				`${num(size)} 0 0 ${num(size)} ${num(x)} ${num(y)} cm`, `/Im${images.length} Do`, "Q");
			images.push(photo);
			continue;
		}
		const font = pageFontFor(op.bold);
		const encoded = toWinAnsi(op.text);
		const size = op.size * SCALE;
		let x = op.x * SCALE;
		if (op.align === "center") x -= (encodedWidth(encoded, font) * size) / 2;
		out.push("BT", `${PDF_FONTS[font]} ${num(size)} Tf`, `${rgb(op.color)} rg`,
			`${num(x)} ${num(top - op.y * SCALE)} Td`, `${pdfString(encoded)} Tj`, "ET");
	}
	return { content: out.join("\n"), images };
}
