import { describe, expect, test } from "@jest/globals";
import { SourceBlock } from "./card-layout";
import { PAGE, PAGE_HEIGHT, PAGE_WIDTH, PageMeasure, PageOp, TextOp, buildPageContent, cssColorToHex, layoutPages } from "./page-layout";

/** Every character is half the font size wide; bold a little wider. */
const measure: PageMeasure = (text, size, bold) => text.length * size * (bold ? 0.55 : 0.5);

const texts = (ops: PageOp[]) => ops.filter((o): o is TextOp => o.kind === "text").map((o) => o.text);
const find = (ops: PageOp[], text: string) => ops.find((o): o is TextOp => o.kind === "text" && o.text === text);

const recipe: SourceBlock[] = [
	{ role: "text", column: "right", texts: ["A family favourite."] },
	{ role: "heading", column: "left", level: 2, structural: true, texts: ["Ingredients"] },
	{ role: "ingredients", column: "left", texts: ["1 cup flour", "2 eggs"] },
	{ role: "heading", column: "right", level: 2, structural: true, texts: ["Directions"] },
	{ role: "steps", column: "right", texts: ["Mix.", "Bake."] },
	{ role: "heading", column: "right", level: 2, texts: ["Notes"] },
	{ role: "text", column: "right", list: "bullet", texts: ["Freezes well."] },
];

describe("buildPageContent", () => {
	test("keeps the view's columns, headings and introduction", () => {
		const content = buildPageContent(" Pie ", [], false, recipe);
		expect(content.title).toBe("Pie");
		expect(content.side).toEqual([
			{ kind: "heading", level: 2, text: "Ingredients" },
			{ kind: "item", list: "bullet", marker: "\u2022", text: "1 cup flour" },
			{ kind: "item", list: "bullet", marker: "\u2022", text: "2 eggs" },
		]);
		expect(content.main.map((b) => b.kind)).toEqual(["text", "heading", "item", "item", "heading", "item"]);
		expect(content.main[3]).toMatchObject({ marker: "2.", text: "Bake." });
		expect(content.main[5]).toMatchObject({ list: "bullet", text: "Freezes well." });
	});

	test("keeps unicode fractions but collapses whitespace", () => {
		const content = buildPageContent("Pie", [], false, [
			{ role: "ingredients", column: "left", texts: ["1\u00BD  cups\n sugar", "  "] },
		]);
		expect(content.side).toEqual([{ kind: "item", list: "bullet", marker: "\u2022", text: "1\u00BD cups sugar" }]);
	});

	test("drops empty properties", () => {
		const content = buildPageContent("Pie", [{ key: "servings", value: "8" }, { key: "source", value: " " }], false, []);
		expect(content.properties).toEqual([{ key: "servings", value: "8" }]);
	});
});

describe("layoutPages", () => {
	test("a short recipe fits on one page with title, properties and photo", () => {
		const content = buildPageContent("Pie", [{ key: "servings", value: "8" }, { key: "source", value: "Mom" }], true, recipe);
		const pages = layoutPages(content, measure);
		expect(pages).toHaveLength(1);
		const ops = pages[0].ops;
		expect(ops.filter((o) => o.kind === "photo")).toHaveLength(1);
		expect(texts(ops)).toEqual(expect.arrayContaining(["Pie", "servings", "8", "source", "Mom", "Ingredients", "1 cup flour", "Directions", "1.", "Mix."]));
		// No page number on a single page.
		expect(texts(ops)).not.toContain("1 / 1");
		// The title sits beside the photo.
		expect(find(ops, "Pie")!.x).toBeGreaterThan(PAGE.margin + PAGE.photo);
	});

	test("ingredients sit in a narrower side column left of the directions", () => {
		const ops = layoutPages(buildPageContent("Pie", [], false, recipe), measure)[0].ops;
		const flour = find(ops, "1 cup flour")!;
		const mix = find(ops, "Mix.")!;
		expect(flour.x).toBeLessThan(mix.x);
		expect(mix.x).toBeGreaterThan(PAGE_WIDTH * 0.3);
		// Both columns start under the header at the same height.
		expect(find(ops, "Ingredients")!.y).toBeCloseTo(find(ops, "A family favourite.")!.y, -2);
	});

	test("a recipe with only steps uses the full width", () => {
		const ops = layoutPages(buildPageContent("Pie", [], false, [{ role: "steps", column: "right", texts: ["Mix."] }]), measure)[0].ops;
		expect(find(ops, "1.")!.x).toBe(PAGE.margin);
	});

	test("a long recipe continues on more pages, with numbers and a (cont.) title", () => {
		const steps = Array.from({ length: 80 }, (_, i) => `Step number ${i + 1} of the long recipe.`);
		const pages = layoutPages(buildPageContent("Pie", [], false, [
			{ role: "ingredients", column: "left", texts: ["flour"] },
			{ role: "steps", column: "right", texts: steps },
		]), measure);
		expect(pages.length).toBeGreaterThan(1);
		expect(texts(pages[1].ops)).toContain("Pie (cont.)");
		expect(texts(pages[0].ops)).toContain(`1 / ${pages.length}`);
		const all = pages.flatMap((p) => texts(p.ops));
		steps.forEach((s) => expect(all).toContain(s));
		for (const page of pages) {
			for (const op of page.ops) {
				if (op.kind === "text" && op.align !== "center") expect(op.y).toBeLessThanOrEqual(PAGE_HEIGHT - PAGE.bottomMargin);
			}
		}
	});

	test("a heading is never left alone at the foot of a page", () => {
		const blocks: SourceBlock[] = [];
		for (let i = 0; i < 30; i++) {
			blocks.push({ role: "heading", column: "right", level: 3, texts: [`Part ${i}`] });
			blocks.push({ role: "text", column: "right", texts: ["Some words here."] });
		}
		const pages = layoutPages(buildPageContent("Pie", [], false, blocks), measure);
		expect(pages.length).toBeGreaterThan(1);
		for (const page of pages) {
			const body = page.ops.filter((o): o is TextOp => o.kind === "text" && o.align !== "center");
			const last = body.reduce((a, b) => (b.y > a.y ? b : a));
			expect(last.text).not.toMatch(/^Part/);
		}
	});

	test("long text wraps within its column", () => {
		const long = Array.from({ length: 60 }, () => "word").join(" ");
		const pages = layoutPages(buildPageContent("Pie", [], false, [
			{ role: "ingredients", column: "left", texts: [long] },
			{ role: "steps", column: "right", texts: ["Mix."] },
		]), measure);
		const sideRight = PAGE.margin + (PAGE_WIDTH - 2 * PAGE.margin - PAGE.columnGap) * PAGE.sideShare;
		const lines = pages[0].ops.filter((o): o is TextOp => o.kind === "text" && o.text.startsWith("word"));
		expect(lines.length).toBeGreaterThan(1);
		lines.forEach((l) => expect(l.x + measure(l.text, l.size, false)).toBeLessThanOrEqual(sideRight + 1));
	});

	test("many properties wrap onto more lines, under the title", () => {
		const properties = Array.from({ length: 30 }, (_, i) => ({ key: `key${i}`, value: `value ${i}` }));
		const ops = layoutPages(buildPageContent("Pie", properties, false, recipe), measure)[0].ops;
		const ys = new Set(ops.filter((o): o is TextOp => o.kind === "text" && o.text.startsWith("key")).map((o) => o.y));
		expect(ys.size).toBeGreaterThan(1);
		const keys = ops.filter((o): o is TextOp => o.kind === "text" && o.text.startsWith("key"));
		keys.forEach((k) => expect(k.y).toBeGreaterThan(find(ops, "Pie")!.y));
		keys.forEach((k) => expect(k.x).toBeLessThan(PAGE_WIDTH - PAGE.margin));
	});
});

describe("property colour", () => {
	const properties = [{ key: "Servings", value: "8" }];
	const keyColor = (content: ReturnType<typeof buildPageContent>) =>
		layoutPages(content, measure)[0].ops.find((o): o is TextOp => o.kind === "text" && o.text === "Servings")!.color;

	test("property names use the given accent", () => {
		expect(keyColor(buildPageContent("Pie", properties, false, [], "#e93147"))).toBe("#e93147");
	});

	test("defaults to Obsidian's accent", () => {
		expect(keyColor(buildPageContent("Pie", properties, false, []))).toBe(PAGE.colors.accent);
	});
});

describe("cssColorToHex", () => {
	test("reads computed colours", () => {
		expect(cssColorToHex("rgb(233, 49, 71)")).toBe("#e93147");
		expect(cssColorToHex("rgba(0, 128, 255, 0.5)")).toBe("#0080ff");
		expect(cssColorToHex("rgb(10 20 30 / 1)")).toBe("#0a141e");
		expect(cssColorToHex("#ABCDEF")).toBe("#abcdef");
	});

	test("rejects unreadable or transparent colours", () => {
		expect(cssColorToHex("rgba(0, 0, 0, 0)")).toBeNull();
		expect(cssColorToHex("hsl(10, 50%, 50%)")).toBeNull();
		expect(cssColorToHex("")).toBeNull();
		expect(cssColorToHex(null)).toBeNull();
	});
});
