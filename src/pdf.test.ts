import { describe, expect, test } from "@jest/globals";
import { buildPdf, pdfString } from "./pdf";
import { encodedWidth, textWidth, toWinAnsi } from "./pdf-fonts";
import { pagePdf } from "./page-pdf";
import { PAGE_POINTS } from "./page-layout";

const decode = (bytes: Uint8Array) => Array.from(bytes, (b) => String.fromCharCode(b)).join("");
const jpeg = (marker: number) => ({ jpeg: new Uint8Array([0xff, 0xd8, marker, 0xff, 0xd9]), width: 10, height: 20 });
const textPage = (content: string) => ({ content, images: [] });

describe("buildPdf", () => {
	test("writes each page with its content and the standard fonts", () => {
		const pdf = decode(buildPdf([textPage("BT /F1 12 Tf (one) Tj ET"), textPage("BT /F2 12 Tf (two) Tj ET")],
			{ pageWidth: 612, pageHeight: 792, title: "Pie" }));
		expect(pdf.startsWith("%PDF-1.4\n")).toBe(true);
		expect(pdf.trimEnd().endsWith("%%EOF")).toBe(true);
		expect(pdf).toContain("/Count 2");
		expect(pdf.match(/\/Type \/Page /g)).toHaveLength(2);
		expect(pdf).toContain("/MediaBox [0 0 612 792]");
		expect(pdf).toContain("/BaseFont /Helvetica /Encoding /WinAnsiEncoding");
		expect(pdf).toContain("/BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding");
		expect(pdf).toContain("(one) Tj");
		expect(pdf).toContain("(two) Tj");
		expect(pdf).toContain("/Title (Pie)");
		expect(pdf).not.toContain("/XObject");
	});

	test("the cross-reference table points at each object", () => {
		const pdf = decode(buildPdf([{ content: "", images: [jpeg(1)] }, textPage("")], { pageWidth: 612, pageHeight: 792 }));
		const xrefAt = Number(pdf.match(/startxref\n(\d+)/)![1]);
		expect(pdf.slice(xrefAt, xrefAt + 4)).toBe("xref");
		const [, first, count] = pdf.slice(xrefAt).match(/xref\n(\d+) (\d+)\n/)!.map(Number);
		expect(first).toBe(0);
		expect(pdf).toContain(`/Size ${count}`);
		const rows = pdf.slice(xrefAt).split("\n").slice(2, 2 + count);
		rows.slice(1).forEach((row, i) => {
			const offset = Number(row.slice(0, 10));
			expect(pdf.slice(offset).startsWith(`${i + 1} 0 obj`)).toBe(true);
		});
	});

	test("stream lengths match the data, and image bytes are kept as-is", () => {
		const data = new Uint8Array([0xff, 0xd8, 0x00, 0x80, 0xfe, 0xff, 0xd9]);
		const bytes = buildPdf([{ content: "/Im0 Do", images: [{ jpeg: data, width: 1, height: 1 }] }], { pageWidth: 100, pageHeight: 100 });
		const pdf = decode(bytes);
		expect(pdf).toMatch(/\/XObject << \/Im0 \d+ 0 R >>/);
		const image = pdf.indexOf("/Filter /DCTDecode");
		const length = Number(pdf.slice(image).match(/\/Length (\d+)/)![1]);
		expect(length).toBe(data.length);
		const start = pdf.indexOf("stream\n", image) + "stream\n".length;
		expect(Array.from(bytes.slice(start, start + length))).toEqual(Array.from(data));
	});

	test("escapes strings", () => {
		const pdf = decode(buildPdf([textPage("")], { pageWidth: 1, pageHeight: 1, title: "Mom's (best) \\ pie" }));
		expect(pdf).toContain("/Title (Mom's \\(best\\) \\\\ pie)");
		expect(pdfString("a(b)\\")).toBe("(a\\(b\\)\\\\)");
	});

	test("refuses an empty document", () => {
		expect(() => buildPdf([], { pageWidth: 1, pageHeight: 1 })).toThrow();
	});
});

describe("standard font text", () => {
	test("encodes recipe characters in WinAnsi", () => {
		expect(toWinAnsi("1\u00BD cups at 350\u00B0F")).toBe("1\xBD cups at 350\xB0F");
		expect(toWinAnsi("\u2022 \u201Cquoted\u201D \u2013 caf\u00E9")).toBe("\x95 \x93quoted\x94 \x96 caf\xE9");
	});

	test("spells out characters the encoding lacks", () => {
		expect(toWinAnsi("\u2153 cup")).toBe("1/3 cup");
		expect(toWinAnsi("1\u20442")).toBe("1/2");
		expect(toWinAnsi("\u{1F600}")).toBe("?");
	});

	test("measures with Helvetica's widths", () => {
		// Helvetica: "a" 556, "i" 222, space 278; bold "a" 556, "i" 278.
		expect(encodedWidth("ai", "Helvetica")).toBeCloseTo(0.778);
		expect(textWidth("a i", 10, "Helvetica")).toBeCloseTo(10.56);
		expect(textWidth("i", 10, "Helvetica-Bold")).toBeCloseTo(2.78);
	});
});

describe("pagePdf", () => {
	test("writes text ops as real text in points, measured from the top", () => {
		const page = pagePdf({ ops: [
			{ kind: "text", text: "Pie (best)", x: 300, y: 600, size: 50, bold: true, color: "#ff0000" },
		] }, null);
		expect(page.images).toHaveLength(0);
		expect(page.content).toContain("/F2 12 Tf");
		expect(page.content).toContain("1 0 0 rg");
		expect(page.content).toContain(`72 ${PAGE_POINTS.height - 144} Td`);
		expect(page.content).toContain("(Pie \\(best\\)) Tj");
	});

	test("centres text on its x", () => {
		const page = pagePdf({ ops: [{ kind: "text", text: "ii", x: 300, y: 0, size: 300, bold: false, color: "#000000", align: "center" }] }, null);
		// "ii" at 72 pt is 2 × 0.222 × 72 = 31.97 pt wide.
		expect(page.content).toContain("56.02 792 Td");
	});

	test("draws the photo clipped, and skips it when there is none", () => {
		const op = { kind: "photo" as const, x: 300, y: 300, size: 300 };
		const page = pagePdf({ ops: [op] }, jpeg(1));
		expect(page.images).toHaveLength(1);
		expect(page.content).toContain("W n");
		expect(page.content).toContain(`72 0 0 72 72 ${PAGE_POINTS.height - 144} cm`);
		expect(page.content).toContain("/Im0 Do");
		expect(pagePdf({ ops: [op] }, null).content).toBe("");
	});
});
