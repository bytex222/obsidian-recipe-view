/**
 * Canvas PNGs carry no resolution, so they open at 72 or 96 DPI. Writing a
 * pHYs chunk makes a 7200 × 4800 card print at 6 × 4 inches.
 */

const CRC_TABLE = (() => {
	const table = new Uint32Array(256);
	for (let n = 0; n < 256; n++) {
		let c = n;
		for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
		table[n] = c >>> 0;
	}
	return table;
})();

export function crc32(bytes: Uint8Array): number {
	let c = 0xffffffff;
	for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
	return (c ^ 0xffffffff) >>> 0;
}

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/** Signature (8) + IHDR length, type, 13 data bytes and CRC. */
const AFTER_IHDR = 8 + 4 + 4 + 13 + 4;

/** Return a copy of `png` with a pHYs chunk declaring `dpi`, replacing any existing one. */
export function setPngDpi(png: Uint8Array, dpi: number): Uint8Array {
	if (!SIGNATURE.every((b, i) => png[i] === b)) throw new Error("Not a PNG file");

	// Drop an existing pHYs chunk; it must come before the image data anyway.
	const chunks: Uint8Array[] = [png.subarray(0, AFTER_IHDR)];
	let offset = AFTER_IHDR;
	const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
	while (offset < png.length) {
		const length = view.getUint32(offset);
		const type = String.fromCharCode(...png.subarray(offset + 4, offset + 8));
		const end = offset + 12 + length;
		if (type !== "pHYs") chunks.push(png.subarray(offset, end));
		offset = end;
	}

	const perMetre = Math.round(dpi / 0.0254);
	const phys = new Uint8Array(21);
	const pv = new DataView(phys.buffer);
	pv.setUint32(0, 9);
	phys.set([0x70, 0x48, 0x59, 0x73], 4); // "pHYs"
	pv.setUint32(8, perMetre);
	pv.setUint32(12, perMetre);
	phys[16] = 1; // unit: metre
	pv.setUint32(17, crc32(phys.subarray(4, 17)));
	chunks.splice(1, 0, phys);

	const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
	let at = 0;
	for (const c of chunks) {
		out.set(c, at);
		at += c.length;
	}
	return out;
}
