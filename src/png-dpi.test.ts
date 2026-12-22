import { describe, expect, test } from "@jest/globals";
import { crc32, setPngDpi } from "./png-dpi";

function chunk(type: string, data: number[]): number[] {
	const typeBytes = Array.from(type, (c) => c.charCodeAt(0));
	const len = data.length;
	const crc = crc32(new Uint8Array([...typeBytes, ...data]));
	return [len >>> 24, (len >>> 16) & 255, (len >>> 8) & 255, len & 255, ...typeBytes, ...data,
		crc >>> 24, (crc >>> 16) & 255, (crc >>> 8) & 255, crc & 255];
}

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const IHDR = chunk("IHDR", [0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0]);
const IDAT = chunk("IDAT", [1, 2, 3]);
const IEND = chunk("IEND", []);

function chunkTypes(png: Uint8Array): string[] {
	const types: string[] = [];
	const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
	for (let at = 8; at < png.length; at += 12 + view.getUint32(at)) {
		types.push(String.fromCharCode(...png.subarray(at + 4, at + 8)));
	}
	return types;
}

describe("crc32", () => {
	test("matches the standard check value", () => {
		expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
	});
});

describe("setPngDpi", () => {
	test("inserts a pHYs chunk after IHDR", () => {
		const png = setPngDpi(new Uint8Array([...SIGNATURE, ...IHDR, ...IDAT, ...IEND]), 1200);
		expect(chunkTypes(png)).toEqual(["IHDR", "pHYs", "IDAT", "IEND"]);
		const view = new DataView(png.buffer);
		const phys = 8 + IHDR.length;
		expect(view.getUint32(phys + 8)).toBe(47244); // 1200 DPI in pixels per metre
		expect(view.getUint32(phys + 12)).toBe(47244);
		expect(png[phys + 16]).toBe(1);
		expect(view.getUint32(phys + 17)).toBe(crc32(png.subarray(phys + 4, phys + 17)));
	});

	test("replaces an existing pHYs chunk", () => {
		const old = chunk("pHYs", [0, 0, 11, 19, 0, 0, 11, 19, 1]);
		const png = setPngDpi(new Uint8Array([...SIGNATURE, ...IHDR, ...old, ...IDAT, ...IEND]), 300);
		expect(chunkTypes(png)).toEqual(["IHDR", "pHYs", "IDAT", "IEND"]);
	});

	test("rejects data that isn't a PNG", () => {
		expect(() => setPngDpi(new Uint8Array(16), 300)).toThrow("Not a PNG");
	});
});
