import { describe, expect, test } from "@jest/globals";
import {
	DEFAULT_HEADING_ROUTING,
	HeadingRouter,
	HeadingRoutingSettings,
	isValidHeadingRegex,
	migrateHeadingSettings,
} from "./headings";

function router(overrides: Partial<HeadingRoutingSettings> = {}) {
	return new HeadingRouter({ ...DEFAULT_HEADING_ROUTING, ...overrides });
}

describe("HeadingRouter with default settings", () => {
	test("numbered list under Notes is plain content, not steps", () => {
		const r = router();
		r.enterHeading(2, "Notes");
		expect(r.route("OL")).toEqual({ display: "text", column: "right" });
	});

	test("Ingredients go left as ingredients", () => {
		const r = router();
		r.enterHeading(2, "Ingredients");
		expect(r.route("UL")).toEqual({ display: "ingredients", column: "left" });
	});

	test("Directions go right as steps", () => {
		const r = router();
		r.enterHeading(2, "Directions");
		expect(r.route("OL")).toEqual({ display: "steps", column: "right" });
	});

	test("before any heading, bullets are ingredients and numbers are steps", () => {
		const r = router();
		expect(r.route("UL")).toEqual({ display: "ingredients", column: "left" });
		expect(r.route("OL")).toEqual({ display: "steps", column: "right" });
		expect(r.route("P")).toEqual({ display: "text", column: "right" });
	});

	test("matching ignores case", () => {
		const r = router();
		r.enterHeading(2, "INGREDIENTS");
		expect(r.route("UL").display).toBe("ingredients");
	});
});

describe("HeadingRouter heading scope", () => {
	test("subheadings inherit from their parent", () => {
		const r = router();
		r.enterHeading(2, "Ingredients");
		r.enterHeading(3, "For the sauce");
		expect(r.route("UL")).toEqual({ display: "ingredients", column: "left" });
	});

	test("a same-level heading ends the previous heading's rules", () => {
		const r = router();
		r.enterHeading(2, "Ingredients");
		r.enterHeading(2, "Serving ideas");
		expect(r.route("UL")).toEqual({ display: "text", column: "right" });
	});

	test("a subheading's own match wins, then its parent resumes", () => {
		const r = router();
		r.enterHeading(2, "Directions");
		r.enterHeading(3, "Nutrition");
		expect(r.route("UL")).toEqual({ display: "ingredients", column: "left" });
		r.enterHeading(3, "Baking");
		expect(r.route("OL")).toEqual({ display: "steps", column: "right" });
	});

	test("display and column are matched independently", () => {
		const r = router({ leftColumnHeadingRegex: "Notes" });
		r.enterHeading(2, "Notes");
		expect(r.route("OL")).toEqual({ display: "text", column: "left" });
	});

	test("startSection forgets open headings", () => {
		const r = router();
		r.enterHeading(2, "Notes");
		r.startSection();
		expect(r.route("OL")).toEqual({ display: "steps", column: "right" });
	});

	test("ingredients beats steps and left beats right when both match", () => {
		const r = router({
			ingredientHeadingRegex: "Mix",
			stepHeadingRegex: "Mix",
			leftColumnHeadingRegex: "Mix",
			rightColumnHeadingRegex: "Mix",
		});
		r.enterHeading(2, "Mix");
		expect(r.route("OL")).toEqual({ display: "ingredients", column: "left" });
	});
});

describe("HeadingRouter uncategorized settings", () => {
	test("unmatched headings can use a fixed display and column", () => {
		const r = router({ unmatchedHeadingDisplay: "steps", unmatchedHeadingColumn: "left" });
		r.enterHeading(2, "Serving ideas");
		expect(r.route("UL")).toEqual({ display: "steps", column: "left" });
	});

	test("unmatched headings can detect from list type", () => {
		const r = router({ unmatchedHeadingDisplay: "auto" });
		r.enterHeading(2, "Notes");
		expect(r.route("OL").display).toBe("steps");
		expect(r.route("UL").display).toBe("ingredients");
	});

	test("content before any heading has its own settings", () => {
		const r = router({ beforeHeadingDisplay: "text", beforeHeadingColumn: "left" });
		expect(r.route("UL")).toEqual({ display: "text", column: "left" });
		r.enterHeading(2, "Notes");
		expect(r.route("UL")).toEqual({ display: "text", column: "right" });
	});

	test("a heading that only matches a display rule falls back for its column", () => {
		const r = router({ leftColumnHeadingRegex: "" });
		r.enterHeading(2, "Ingredients");
		expect(r.route("UL")).toEqual({ display: "ingredients", column: "left" });
		const fixed = router({ leftColumnHeadingRegex: "", unmatchedHeadingColumn: "right" });
		fixed.enterHeading(2, "Ingredients");
		expect(fixed.route("UL")).toEqual({ display: "ingredients", column: "right" });
	});
});

describe("heading regex handling", () => {
	test("a blank regex matches no headings", () => {
		const r = router({ stepHeadingRegex: "   " });
		r.enterHeading(2, "Directions");
		expect(r.route("OL").display).toBe("text");
	});

	test("an invalid regex matches no headings instead of throwing", () => {
		const r = router({ stepHeadingRegex: "(Directions" });
		r.enterHeading(2, "Directions");
		expect(r.route("OL").display).toBe("text");
	});

	test("isValidHeadingRegex accepts blanks and rejects bad patterns", () => {
		expect(isValidHeadingRegex("")).toBe(true);
		expect(isValidHeadingRegex("Notes|Tips")).toBe(true);
		expect(isValidHeadingRegex("(Notes")).toBe(false);
	});
});

describe("migrateHeadingSettings", () => {
	test("moves the old side column regex to ingredients and left", () => {
		expect(migrateHeadingSettings({ sideColumnRegex: "Foo", tag: "recipe" })).toEqual({
			ingredientHeadingRegex: "Foo",
			leftColumnHeadingRegex: "Foo",
			tag: "recipe",
		});
	});

	test("does not overwrite settings that are already migrated", () => {
		expect(
			migrateHeadingSettings({ sideColumnRegex: "Foo", leftColumnHeadingRegex: "Bar" }),
		).toEqual({ ingredientHeadingRegex: "Foo", leftColumnHeadingRegex: "Bar" });
	});

	test("leaves new or empty data alone", () => {
		expect(migrateHeadingSettings(null)).toBeNull();
		expect(migrateHeadingSettings({ tag: "recipe" })).toEqual({ tag: "recipe" });
	});
});
