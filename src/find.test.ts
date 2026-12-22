import { describe, expect, test } from "@jest/globals";
import { escapeRegExp, findOffsets, locateOffset, TextSegment } from "./find";

describe("findOffsets", () => {
	test("finds case-insensitive, non-overlapping matches", () => {
		expect(findOffsets("Flour, flour, FLOUR", "flour")).toEqual([[0, 5], [7, 12], [14, 19]]);
		expect(findOffsets("aaaa", "aa")).toEqual([[0, 2], [2, 4]]);
	});

	test("returns nothing for an empty or blank query", () => {
		expect(findOffsets("anything", "")).toEqual([]);
		expect(findOffsets("anything", "   ")).toEqual([]);
	});

	test("treats regex characters literally", () => {
		expect(findOffsets("1/2 cup (sifted) a.b", "(sifted)")).toEqual([[8, 16]]);
		expect(findOffsets("a.b axb", "a.b")).toEqual([[0, 3]]);
		expect(escapeRegExp("a+b*")).toBe("a\\+b\\*");
	});

	test("whitespace in the query matches any whitespace run", () => {
		expect(findOffsets("200  g\tsugar", "200 g sugar")).toEqual([[0, 12]]);
		expect(findOffsets("200\u00a0g", "200 g")).toEqual([[0, 5]]);
	});
});

describe("locateOffset", () => {
	// "ab" + "cde" + separator + "fg"
	const segments: Array<TextSegment<string>> = [
		{ start: 0, length: 2, node: "ab" },
		{ start: 2, length: 3, node: "cde" },
		{ start: 6, length: 2, node: "fg" },
	];

	test("maps start offsets to the segment containing them", () => {
		expect(locateOffset(segments, 0)).toEqual({ segment: segments[0], offset: 0 });
		expect(locateOffset(segments, 2)).toEqual({ segment: segments[1], offset: 0 });
		expect(locateOffset(segments, 7)).toEqual({ segment: segments[2], offset: 1 });
	});

	test("maps end offsets on a boundary to the earlier segment", () => {
		expect(locateOffset(segments, 2, true)).toEqual({ segment: segments[0], offset: 2 });
		expect(locateOffset(segments, 5, true)).toEqual({ segment: segments[1], offset: 3 });
		expect(locateOffset(segments, 8, true)).toEqual({ segment: segments[2], offset: 2 });
	});

	test("returns null outside every segment", () => {
		expect(locateOffset(segments, 5)).toBeNull();
		expect(locateOffset(segments, 0, true)).toBeNull();
		expect(locateOffset(segments, 9)).toBeNull();
		expect(locateOffset([], 0)).toBeNull();
	});
});
