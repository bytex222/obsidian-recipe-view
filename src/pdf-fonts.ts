/**
 * The PDF standard fonts Helvetica and Helvetica-Bold: WinAnsi encoding and
 * glyph widths (from Adobe's font metrics), so text can be measured without
 * embedding a font and written as real, selectable PDF text.
 */

export type StandardFont = "Helvetica" | "Helvetica-Bold";

/** Widths in 1/1000 em of WinAnsi codes 32–255; 0 marks an unused code. */
const WIDTHS: Record<StandardFont, number[]> = {
	"Helvetica": [
	278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
	556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
	1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
	667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
	333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
	556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584, 761,
	556, 0, 222, 556, 333, 1000, 556, 556, 333, 1000, 667, 333, 1000, 0, 611, 0,
	0, 222, 222, 333, 333, 350, 556, 1000, 333, 1000, 500, 333, 944, 0, 500, 667,
	278, 333, 556, 556, 556, 556, 260, 556, 333, 737, 370, 556, 584, 333, 737, 333,
	400, 584, 333, 333, 333, 556, 537, 278, 333, 333, 365, 556, 834, 834, 834, 611,
	667, 667, 667, 667, 667, 667, 1000, 722, 667, 667, 667, 667, 278, 278, 278, 278,
	722, 722, 778, 778, 778, 778, 778, 584, 778, 722, 722, 722, 722, 667, 667, 611,
	556, 556, 556, 556, 556, 556, 889, 500, 556, 556, 556, 556, 278, 278, 278, 278,
	556, 556, 556, 556, 556, 556, 556, 584, 611, 556, 556, 556, 556, 500, 556, 500,
	],
	"Helvetica-Bold": [
	278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278,
	556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611,
	975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778,
	667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556,
	333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611,
	611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584, 761,
	556, 0, 278, 556, 500, 1000, 556, 556, 333, 1000, 667, 333, 1000, 0, 611, 0,
	0, 278, 278, 500, 500, 350, 556, 1000, 333, 1000, 556, 333, 944, 0, 500, 667,
	278, 333, 556, 556, 556, 556, 280, 556, 333, 737, 370, 556, 584, 333, 737, 333,
	400, 584, 333, 333, 333, 611, 556, 278, 333, 333, 365, 556, 834, 834, 834, 611,
	722, 722, 722, 722, 722, 722, 1000, 722, 667, 667, 667, 667, 278, 278, 278, 278,
	722, 722, 778, 778, 778, 778, 778, 584, 778, 722, 722, 722, 722, 667, 667, 611,
	556, 556, 556, 556, 556, 556, 889, 556, 556, 556, 556, 556, 278, 278, 278, 278,
	611, 611, 611, 611, 611, 611, 611, 584, 611, 611, 611, 611, 611, 556, 611, 556,
	],
};

/** Unicode characters at WinAnsi codes 0x80–0x9F (the rest of 0xA0–0xFF match Latin-1). */
const WIN_ANSI_EXTRA = new Map<number, number>([
	[0x20AC, 0x80],
	[0x201A, 0x82],
	[0x0192, 0x83],
	[0x201E, 0x84],
	[0x2026, 0x85],
	[0x2020, 0x86],
	[0x2021, 0x87],
	[0x02C6, 0x88],
	[0x2030, 0x89],
	[0x0160, 0x8A],
	[0x2039, 0x8B],
	[0x0152, 0x8C],
	[0x017D, 0x8E],
	[0x2018, 0x91],
	[0x2019, 0x92],
	[0x201C, 0x93],
	[0x201D, 0x94],
	[0x2022, 0x95],
	[0x2013, 0x96],
	[0x2014, 0x97],
	[0x02DC, 0x98],
	[0x2122, 0x99],
	[0x0161, 0x9A],
	[0x203A, 0x9B],
	[0x0153, 0x9C],
	[0x017E, 0x9E],
	[0x0178, 0x9F],
]);

/** Spellings for common characters the encoding lacks. */
const FALLBACKS: Record<string, string> = {
	"\u2009": " ", "\u202F": " ", "\u2002": " ", "\u2003": " ",
	"\u2010": "-", "\u2011": "-", "\u2012": "\u2013", "\u2212": "-",
	"\u2044": "/", "\u2032": "'", "\u2033": "\"",
};

function codeFor(char: string): number | null {
	const u = char.codePointAt(0) ?? 0;
	if (u >= 32 && u < 127) return u;
	if (u >= 0xA0 && u <= 0xFF) return u;
	return WIN_ANSI_EXTRA.get(u) ?? null;
}

/**
 * Encode text as WinAnsi codes, one character per code. Characters outside the
 * encoding are spelled out where possible ("⅓" becomes "1/3") or become "?".
 */
export function toWinAnsi(text: string): string {
	let out = "";
	for (const char of text) {
		const code = codeFor(char);
		if (code !== null) {
			out += String.fromCharCode(code);
			continue;
		}
		const spelled = FALLBACKS[char] ?? char.normalize("NFKC").replace(/\u2044/g, "/");
		if (spelled !== char && [...spelled].every((c) => codeFor(c) !== null)) {
			out += [...spelled].map((c) => String.fromCharCode(codeFor(c) as number)).join("");
		} else if (/\s/.test(char)) {
			out += " ";
		} else {
			out += "?";
		}
	}
	return out;
}

/** Width of already encoded WinAnsi text, in units of the font size. */
export function encodedWidth(encoded: string, font: StandardFont): number {
	const widths = WIDTHS[font];
	let total = 0;
	for (let i = 0; i < encoded.length; i++) {
		const code = encoded.charCodeAt(i);
		total += code >= 32 ? widths[code - 32] : 0;
	}
	return total / 1000;
}

/** Width of `text` at `size`, as a PDF viewer will draw it. */
export function textWidth(text: string, size: number, font: StandardFont): number {
	return encodedWidth(toWinAnsi(text), font) * size;
}
