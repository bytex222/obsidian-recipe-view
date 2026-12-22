import { describe, expect, test } from "@jest/globals";
import {
	cleanIngredient, cleanText, escapeMarkdown, imageExtension, extractJsonLd, findRecipeNode, formatDuration, guessUnits, parseInstructions,
	parseRecipePage, parseYield, recipeFileName, recipeMarkdown,
} from "./recipe-import";

const page = (...blocks: string[]) =>
	`<html><head>${blocks.map((b) => `<script type="application/ld+json">${b}</script>`).join("")}</head><body></body></html>`;

const recipe = {
	"@context": "https://schema.org",
	"@type": "Recipe",
	name: "Best Banana Bread &amp; More",
	description: "<p>Moist and <b>easy</b>.</p>",
	recipeYield: ["1", "1 loaf"],
	prepTime: "PT15M",
	cookTime: "PT1H5M",
	totalTime: "PT1H20M",
	author: [{ "@type": "Person", name: "Jane Baker" }],
	image: [{ "@type": "ImageObject", url: "https://example.com/bread.jpg" }],
	recipeCategory: ["Bread"],
	recipeCuisine: "American",
	recipeIngredient: ["2 cups all-purpose flour", "1 tsp baking soda", "3 ripe bananas, mashed", "1/2 cup butter"],
	recipeInstructions: [
		{ "@type": "HowToStep", text: "Preheat the oven to 350&#176;F." },
		{ "@type": "HowToStep", text: "Mix &amp; bake." },
	],
};

describe("finding the recipe", () => {
	test("reads JSON-LD blocks, skipping broken ones", () => {
		expect(extractJsonLd(page("{\"a\":1}", "{broken", "[1,2]"))).toEqual([{ a: 1 }, [1, 2]]);
	});

	test("tolerates raw newlines inside strings", () => {
		expect(extractJsonLd(page("{\"a\":\"one\ntwo\"}"))).toEqual([{ a: "one two" }]);
	});

	test("finds a recipe in a @graph, by any spelling of its type", () => {
		const data = [{ "@graph": [{ "@type": "WebPage" }, { "@type": ["Recipe", "NewsArticle"], name: "Pie" }] }];
		expect(findRecipeNode(data)).toMatchObject({ name: "Pie" });
		expect(findRecipeNode([{ "@type": "http://schema.org/Recipe", name: "Tart" }])).toMatchObject({ name: "Tart" });
		expect(findRecipeNode([{ "@type": "WebPage" }])).toBeNull();
	});

	test("a page without recipe data gives null", () => {
		expect(parseRecipePage("<html><body>No recipe</body></html>", "https://x.com")).toBeNull();
		expect(parseRecipePage(page(JSON.stringify({ "@type": "Recipe", name: "Empty" })), "https://x.com")).toBeNull();
	});
});

describe("reading fields", () => {
	test("cleans text", () => {
		expect(cleanText("<p>Tom&amp;#39;s  <i>pie</i>&nbsp;&frac12;</p>")).toBe("Tom's pie \u00BD");
		expect(cleanText(4)).toBe("4");
		expect(cleanText(null)).toBe("");
	});

	test("tidies ingredient notes left by recipe plugins", () => {
		expect(cleanIngredient("125 g rice sticks ((Note 1))")).toBe("125 g rice sticks (Note 1)");
		expect(cleanIngredient("1/2 onion (, sliced (brown, yellow))")).toBe("1/2 onion (sliced (brown, yellow))");
		expect(cleanIngredient("1/4 cup garlic chives , cut")).toBe("1/4 cup garlic chives, cut");
		expect(cleanIngredient("salt ( )")).toBe("salt");
	});

	test("formats durations", () => {
		expect(formatDuration("PT1H20M")).toBe("1 hr 20 min");
		expect(formatDuration("PT90M")).toBe("1 hr 30 min");
		expect(formatDuration("P0DT0H35M")).toBe("35 min");
		expect(formatDuration("P1DT2H")).toBe("1 day 2 hr");
		expect(formatDuration("PT0S")).toBeNull();
		expect(formatDuration("20 minutes")).toBeNull();
	});

	test("reads the yield", () => {
		expect(parseYield(4)).toEqual({ servings: 4, servingType: null });
		expect(parseYield("24 cookies")).toEqual({ servings: 24, servingType: "Cookies" });
		expect(parseYield(["6", "6 servings"])).toEqual({ servings: 6, servingType: null });
		expect(parseYield("Serves 4-6")).toEqual({ servings: 4, servingType: null });
		expect(parseYield("one loaf")).toEqual({ servings: null, servingType: null });
	});

	test("reads steps from sections, lists and plain text", () => {
		expect(parseInstructions([
			{ "@type": "HowToSection", name: "Dough", itemListElement: [{ "@type": "HowToStep", text: "Mix." }, { "@type": "HowToStep", text: "Knead." }] },
			{ "@type": "HowToSection", name: "Filling", itemListElement: [{ "@type": "HowToStep", text: "Stir." }] },
		])).toEqual([{ name: "Dough", steps: ["Mix.", "Knead."] }, { name: "Filling", steps: ["Stir."] }]);
		expect(parseInstructions("1. Mix the flour. 2. Bake it.")).toEqual([{ steps: ["Mix the flour.", "Bake it."] }]);
		expect(parseInstructions("<p>Mix.</p><p>Bake.</p>")).toEqual([{ steps: ["Mix.", "Bake."] }]);
		expect(parseInstructions(["Mix.", "Bake."])).toEqual([{ steps: ["Mix.", "Bake."] }]);
		expect(parseInstructions({ "@type": "ItemList", itemListElement: [{ name: "Mix." }] })).toEqual([{ steps: ["Mix."] }]);
	});

	test("reads a whole recipe", () => {
		const r = parseRecipePage(page(JSON.stringify({ "@graph": [recipe] })), "https://example.com/bread")!;
		expect(r).toMatchObject({
			title: "Best Banana Bread & More",
			description: "Moist and easy.",
			servings: 1,
			servingType: "Loaf",
			prepTime: "15 min",
			cookTime: "1 hr 5 min",
			totalTime: "1 hr 20 min",
			author: "Jane Baker",
			image: "https://example.com/bread.jpg",
			category: "Bread",
			cuisine: "American",
			url: "https://example.com/bread",
		});
		expect(r.instructions).toEqual([{ steps: ["Preheat the oven to 350\u00B0F.", "Mix & bake."] }]);
	});
});

describe("writing the note", () => {
	test("guesses the unit system", () => {
		expect(guessUnits(["2 cups flour", "1 tsp salt", "3 eggs"])).toBe("imperial_us");
		expect(guessUnits(["200 g flour", "250 ml milk", "1 tsp salt"])).toBe("metric");
		expect(guessUnits(["200 g flour", "1 cup milk"])).toBe("mixed");
		expect(guessUnits(["3 eggs"])).toBeNull();
	});

	test("escapes markdown", () => {
		expect(escapeMarkdown("*hot* [sauce] #1 <tip>")).toBe("\\*hot\\* \\[sauce\\] \\#1 \\<tip>");
		expect(escapeMarkdown("1. cup")).toBe("1\\. cup");
		expect(escapeMarkdown("- dash")).toBe("\\- dash");
		expect(escapeMarkdown("1.5 cups")).toBe("1.5 cups");
	});

	test("makes a safe file name", () => {
		expect(recipeFileName("Mom's \"Best\" Pie: A/B #1?")).toBe("Mom's Best Pie A B 1");
		expect(recipeFileName("  ")).toBe("Imported recipe");
	});

	test("writes the recipe in the plugin's format", () => {
		const r = parseRecipePage(page(JSON.stringify(recipe)), "https://example.com/bread")!;
		const md = recipeMarkdown(r, { tag: "#recipe" });
		expect(md).toBe([
			"---",
			"servings: 1",
			"serving-type: Loaf",
			"units: imperial_us",
			"source: \"https://example.com/bread\"",
			"author: Jane Baker",
			"prep-time: 15 min",
			"cook-time: 1 hr 5 min",
			"total-time: 1 hr 20 min",
			"category: Bread",
			"cuisine: American",
			"image: \"https://example.com/bread.jpg\"",
			"tags:",
			"  - recipe",
			"---",
			"",
			"Moist and easy.",
			"",
			"## Ingredients",
			"- 2 cups all-purpose flour",
			"- 1 tsp baking soda",
			"- 3 ripe bananas, mashed",
			"- 1/2 cup butter",
			"",
			"## Directions",
			"1. Preheat the oven to 350\u00B0F.",
			"2. Mix & bake.",
			"",
		].join("\n"));
	});

	test("numbers each step section from 1 under its own heading", () => {
		const md = recipeMarkdown({
			...parseRecipePage(page(JSON.stringify(recipe)), "https://x.com")!,
			instructions: [{ name: "Dough", steps: ["Mix."] }, { name: "Filling", steps: ["Stir.", "Fill."] }],
		});
		expect(md).toContain("## Directions\n### Dough\n1. Mix.\n\n### Filling\n1. Stir.\n2. Fill.\n");
		expect(md).not.toContain("tags:");
	});

	test("embeds a downloaded photo at the top instead of linking the site's", () => {
		const r = parseRecipePage(page(JSON.stringify(recipe)), "https://x.com")!;
		const md = recipeMarkdown(r, { imagePath: "Imported recipes/Images/Banana Bread.jpg" });
		expect(md).not.toContain("image:");
		expect(md).toContain("---\n\n![[Imported recipes/Images/Banana Bread.jpg]]\n\nMoist and easy.\n");
	});

	test("recognises downloaded image types", () => {
		const bytes = (...parts: (string | number[])[]) => new Uint8Array(parts.flatMap((p) =>
			typeof p === "string" ? Array.from(p, (c) => c.charCodeAt(0)) : p));
		expect(imageExtension(bytes([0xff, 0xd8, 0xff, 0xe0]))).toBe("jpg");
		expect(imageExtension(bytes([0x89], "PNG\r\n\x1a\n"))).toBe("png");
		expect(imageExtension(bytes("GIF89a"))).toBe("gif");
		expect(imageExtension(bytes("RIFF", [0, 0, 0, 0], "WEBPVP8 "))).toBe("webp");
		expect(imageExtension(bytes([0, 0, 0, 0x1c], "ftypavif"))).toBe("avif");
		expect(imageExtension(bytes("<!DOCTYPE html>"))).toBeNull();
		expect(imageExtension(new Uint8Array())).toBeNull();
	});

	test("quotes YAML values that need it", () => {
		const md = recipeMarkdown({
			...parseRecipePage(page(JSON.stringify(recipe)), "https://x.com")!,
			author: "Chef: Bob", category: "yes",
		});
		expect(md).toContain("author: \"Chef: Bob\"");
		expect(md).toContain("category: \"yes\"");
	});
});
