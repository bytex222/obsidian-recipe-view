// Text search over the rendered recipe card, used by the find bar and to
// reveal global search results. Matching works on the concatenated text of
// the card's text nodes, so a match can span elements (e.g. "200 g" where the
// quantity and unit are separate spans). Highlighting uses the CSS Custom
// Highlight API, which never modifies the DOM, so the parse-order mapping used
// by "Set as default" is unaffected.

/** A piece of the concatenated text: `length` characters starting at `start`. */
export interface TextSegment<T = unknown> {
	start: number;
	length: number;
	node: T;
}

/** Escape a string for literal use in a regular expression. */
export function escapeRegExp(s: string): string {
	return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Non-overlapping, case-insensitive occurrences of `needle` in `haystack`,
 * as [start, end) offsets. Runs of whitespace in the needle match any run of
 * whitespace (including non-breaking spaces) in the haystack.
 */
export function findOffsets(haystack: string, needle: string): Array<[number, number]> {
	const trimmed = needle.trim();
	if (!trimmed) return [];
	const pattern = trimmed.split(/\s+/).map(escapeRegExp).join("\\s+");
	const re = new RegExp(pattern, "giu");
	const result: Array<[number, number]> = [];
	for (const m of haystack.matchAll(re)) {
		if (m[0].length === 0) continue;
		result.push([m.index!, m.index! + m[0].length]);
	}
	return result;
}

/**
 * Map an offset in the concatenated text to a segment and an offset inside
 * it. `end` selects the segment an exclusive end offset belongs to (so an
 * offset on a boundary resolves to the end of the earlier segment). Returns
 * null for offsets that fall outside every segment (e.g. in a separator).
 */
export function locateOffset<T>(
	segments: Array<TextSegment<T>>,
	offset: number,
	end = false,
): { segment: TextSegment<T>; offset: number } | null {
	let lo = 0;
	let hi = segments.length - 1;
	while (lo <= hi) {
		const mid = (lo + hi) >> 1;
		const s = segments[mid];
		const inside = end
			? offset > s.start && offset <= s.start + s.length
			: offset >= s.start && offset < s.start + s.length;
		if (inside) return { segment: s, offset: offset - s.start };
		if (offset < s.start || (end && offset === s.start)) hi = mid - 1;
		else lo = mid + 1;
	}
	return null;
}

const BLOCK_TAGS = new Set([
	"P", "LI", "UL", "OL", "DIV", "H1", "H2", "H3", "H4", "H5", "H6",
	"BLOCKQUOTE", "PRE", "TABLE", "TR", "TD", "TH", "SECTION", "DETAILS", "SUMMARY", "BR",
]);

/**
 * Concatenate the visible text under `root`. Block elements are separated by
 * a newline that belongs to no segment, so matches don't run across list
 * items. Non-breaking spaces are read as plain spaces.
 */
export function collectText(root: Node): { text: string; segments: Array<TextSegment<Text>> } {
	let text = "";
	const segments: Array<TextSegment<Text>> = [];
	const walk = (n: Node) => {
		if (n.nodeType === Node.TEXT_NODE) {
			const value = (n.textContent ?? "").replace(/\u00a0/g, " ");
			if (value.length > 0) {
				segments.push({ start: text.length, length: value.length, node: n as Text });
				text += value;
			}
			return;
		}
		if (n.nodeType !== Node.ELEMENT_NODE) return;
		const el = n as Element;
		if (["SCRIPT", "STYLE", "INPUT", "TEXTAREA", "SVG"].includes(el.nodeName.toUpperCase())) return;
		if (el.matches("pre.frontmatter, .frontmatter-container, .frontmatter-section")) return;
		const block = BLOCK_TAGS.has(el.nodeName);
		if (block && !text.endsWith("\n")) text += "\n";
		el.childNodes.forEach(walk);
		if (block && !text.endsWith("\n")) text += "\n";
	};
	walk(root);
	return { text, segments };
}

/** All case-insensitive matches of `query` under `root`, as DOM ranges. */
export function findRanges(root: Node, query: string): Range[] {
	const { text, segments } = collectText(root);
	const ranges: Range[] = [];
	for (const [start, end] of findOffsets(text, query)) {
		const a = locateOffset(segments, start);
		const b = locateOffset(segments, end, true);
		if (!a || !b) continue;
		const range = document.createRange();
		range.setStart(a.segment.node, a.offset);
		range.setEnd(b.segment.node, b.offset);
		ranges.push(range);
	}
	return ranges;
}

export const HIGHLIGHT_ALL = "recipe-find";
export const HIGHLIGHT_CURRENT = "recipe-find-current";

// The CSS Custom Highlight API isn't in this TypeScript version's DOM lib.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type HighlightRegistry = Map<string, any>;

function highlightRegistry(): HighlightRegistry | null {
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	const css = (globalThis as any).CSS;
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	return css?.highlights && typeof (globalThis as any).Highlight === "function" ? css.highlights : null;
}

/** Highlight `ranges`, replacing anything previously set under `name`. */
export function setHighlight(name: string, ranges: Range[]): void {
	const registry = highlightRegistry();
	if (!registry) return;
	if (ranges.length === 0) {
		registry.delete(name);
		return;
	}
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	registry.set(name, new (globalThis as any).Highlight(...ranges));
}

export function clearHighlights(): void {
	setHighlight(HIGHLIGHT_ALL, []);
	setHighlight(HIGHLIGHT_CURRENT, []);
}

/** Scroll the start of `range` to the middle of its scroll container. */
export function scrollToRange(range: Range): void {
	const node = range.startContainer;
	const el = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;
	el?.scrollIntoView({ block: "center", behavior: "auto" });
}
