import { describe, expect, test } from "@jest/globals";
import { accentBounds, accentBox, berryOutlines, berryToneColor, drawAccent, fitInCorner, mix } from "./card-accent";
import { BERRY_ART } from "./card-berries";
import { SAMPLE_RECIPE, composeCards, indexOptions, lineSpacing, linesPerCard, resolveFont, textSizeForLines } from "./card-compose";
import { CARD_PRESETS, CardDesign, CardPresetId, cloneDesign } from "./card-design";
import { INDEX } from "./card-index";
import { CardContent } from "./card-layout";
import { CardLayer, Ctx, drawLayers } from "./card-render";
import { CARD_HEIGHT, CARD_WIDTH, FONT_FAMILY, TITLE } from "./card-template";

/** Every character is half the font size wide. */
const measure = (text: string, size: number) => text.length * size * 0.5;

const content: CardContent = {
	title: "Rum Cake",
	ingredients: [
		{ kind: "heading", text: "Cake:" },
		{ kind: "item", marker: "\u2022", text: "1 cup pecans" },
		{ kind: "item", marker: "\u2022", text: "4 eggs" },
	],
	steps: [{ kind: "item", marker: "1.", text: "Bake." }],
	notes: [],
};

function design(id: CardPresetId, change: (d: CardDesign) => void = () => undefined): CardDesign {
	const d = cloneDesign(CARD_PRESETS[id].design);
	change(d);
	return d;
}

const compose = (d: CardDesign, c: CardContent = content) => composeCards(c, { design: d, measure, art: null });
const names = (layers: CardLayer[]) => layers.map((l) => `${l.kind}:${l.name}`);

/** A context that accepts every drawing call, for checking that painting doesn't throw. */
function recordingCtx(calls: string[]): Ctx {
	return new Proxy({}, {
		get: (target: Record<string, unknown>, prop: string) =>
			prop in target ? target[prop] : (...args: unknown[]) => { calls.push(`${prop}(${args.length})`); },
		set: (target: Record<string, unknown>, prop: string, value: unknown) => { target[prop] = value; return true; },
	}) as unknown as Ctx;
}

describe("composeCards with the presets", () => {
	test("classic: the template's ornaments, in the template's places", () => {
		const [card] = compose(design("classic"));
		expect(names(card)).toEqual([
			"shapes:Title Line", "shapes:Ingredients Divider", "text:Rum Cake", "text:Ingredients", "text:Directions",
		]);
		const title = card.find((l) => l.kind === "text" && l.name === "Rum Cake");
		expect(title).toMatchObject({ x: TITLE.x, align: "center", font: { family: FONT_FAMILY } });
		const shapes = card[0];
		expect(shapes.kind === "shapes" && shapes.shapes.every((s) => s.dx === 0 && s.color === "#000000")).toBe(true);
	});

	test("plain: no lines or ornaments at all", () => {
		const [card] = compose(design("plain"));
		expect(names(card)).toEqual(["text:Rum Cake", "text:Ingredients", "text:Directions"]);
	});

	test("plain with lines: only the title line and the ingredients divider", () => {
		const [card] = compose(design("lined"));
		expect(names(card)).toEqual([
			"pixels:Title Line", "pixels:Ingredients Divider", "text:Rum Cake", "text:Ingredients", "text:Directions",
		]);
	});

	test("Mom's style: ruled index card with the accent, title beside it and underlined headings", () => {
		const [card] = compose(design("mom"));
		expect(names(card)).toEqual([
			"pixels:Text Lines", "pixels:Title Line", "pixels:Corner Accent",
			"text:RUM CAKE", "text:Recipe",
		]);
		const title = card.find((l) => l.name === "RUM CAKE");
		expect(title).toMatchObject({ x: 2094 + INDEX.title.indent, align: "left", font: { psName: "SwankyandMooMoo", color: "#3a3494" } });
		const body = card.find((l) => l.name === "Recipe");
		expect(body?.kind === "text" && body.underlined).toEqual([{ start: 0, length: "CAKE:".length }]);
	});

	test("every preset paints without error, on every card", () => {
		for (const id of Object.keys(CARD_PRESETS) as CardPresetId[]) {
			for (const layers of compose(design(id))) {
				const calls: string[] = [];
				drawLayers(recordingCtx(calls), layers);
				expect(calls.length).toBeGreaterThan(0);
			}
		}
	});
});

describe("composeCards with custom designs", () => {
	test("colours reach the ornaments and the text", () => {
		const [card] = compose(design("classic", (d) => {
			d.titleDivider.color = "#aa0000";
			d.font.color = "#00aa00";
		}));
		const title = card[0];
		expect(title.kind === "shapes" && title.shapes.every((s) => s.color === "#aa0000")).toBe(true);
		expect(card.filter((l) => l.kind === "text").every((l) => l.kind === "text" && l.font.color === "#00aa00")).toBe(true);
	});

	test("text lines on a two-column card are added under everything else", () => {
		const [card] = compose(design("plain", (d) => (d.textLines.style = "dashed")));
		expect(names(card)[0]).toBe("pixels:Text Lines");
	});

	test("a top accent on a two-column card moves the title clear of it", () => {
		const [card] = compose(design("classic", (d) => {
			d.accent.style = "berries";
			d.accent.location = "top-left";
		}));
		expect(names(card)).toContain("pixels:Corner Accent");
		const box = accentBox("columns", "top-left");
		const title = card.find((l) => l.name === "Rum Cake");
		expect(title?.kind === "text" && title.x).toBeCloseTo((box.right + 60 + CARD_WIDTH) / 2);
		// The ornament follows the title.
		const ornament = card[0];
		expect(ornament.kind === "shapes" && ornament.shapes[0].dx).toBeCloseTo((box.right + 60 + CARD_WIDTH) / 2 - 3600);
	});

	test("a bottom accent ends the column above it", () => {
		const many: CardContent = {
			...content,
			ingredients: Array.from({ length: 14 }, (_, i) => ({ kind: "item" as const, marker: "\u2022", text: `item ${i}` })),
		};
		const plain = compose(design("plain"), many);
		const accented = compose(design("plain", (d) => {
			d.accent.style = "flourish";
			d.accent.location = "bottom-left";
		}), many);
		const box = accentBox("columns", "bottom-left");
		const ingredients = accented[0].find((l) => l.name === "Ingredients");
		expect(ingredients?.kind).toBe("text");
		if (ingredients?.kind !== "text") return;
		const lastBaseline = ingredients.baseline + (ingredients.text.split("\n").length - 1) * ingredients.leading;
		expect(lastBaseline).toBeLessThan(box.top);
		expect(accented.length).toBeGreaterThanOrEqual(plain.length);
	});

	test("the accent only goes on the first card", () => {
		const long: CardContent = {
			...content,
			steps: Array.from({ length: 30 }, (_, i) => ({ kind: "item" as const, marker: `${i + 1}.`, text: `Step ${i}.` })),
		};
		const cards = compose(design("mom"), long);
		expect(cards.length).toBeGreaterThan(1);
		expect(names(cards[0])).toContain("pixels:Corner Accent");
		for (const card of cards.slice(1)) expect(names(card)).not.toContain("pixels:Corner Accent");
	});

	test("an index card divider is drawn across the blank row between ingredients and directions", () => {
		const [card] = compose(design("mom", (d) => (d.ingredientsDivider.style = "dashed")));
		expect(names(card)).toContain("pixels:Ingredients Divider");
	});

	test("an installed font is used by name, and a blank one falls back to Adamina", () => {
		expect(resolveFont({ type: "custom", custom: "Times New Roman", color: "#000000", size: 100, titleSize: 100, linesLinked: true, lines: 13 }))
			.toMatchObject({ family: "Times New Roman", psName: "TimesNewRoman" });
		expect(resolveFont({ type: "custom", custom: "", color: "#000000", size: 100, titleSize: 100, linesLinked: true, lines: 13 }).family).toBe(FONT_FAMILY);
	});
});

describe("text size", () => {
	const scaled = (id: CardPresetId, size: number, titleSize = 100) =>
		design(id, (d) => Object.assign(d.font, { size, titleSize }));
	const textLayers = (layers: CardLayer[]) => layers.filter((l): l is Extract<CardLayer, { kind: "text" }> => l.kind === "text");

	test("scales the two-column body text and its line spacing", () => {
		const [normal] = compose(design("plain"));
		const [big] = compose(scaled("plain", 150));
		const body = (layers: CardLayer[]) => textLayers(layers).find((l) => l.name === "Ingredients");
		expect(body(big)?.size).toBeCloseTo((body(normal)?.size ?? 0) * 1.5);
		expect(body(big)?.leading).toBeCloseTo((body(normal)?.leading ?? 0) * 1.5);
		// The title is unchanged.
		expect(textLayers(big)[0].size).toBeCloseTo(textLayers(normal)[0].size);
	});

	test("scales the title on its own", () => {
		const [small] = compose(scaled("classic", 100, 80));
		expect(textLayers(small)[0].size).toBeCloseTo(TITLE.size * 0.8);
	});

	test("larger text needs more cards", () => {
		const long: CardContent = {
			...SAMPLE_RECIPE,
			steps: Array.from({ length: 12 }, (_, i) => ({ kind: "item" as const, marker: `${i + 1}.`, text: `Step ${i} of the recipe.` })),
		};
		for (const id of ["classic", "mom"] as const) {
			expect(compose(scaled(id, 200), long).length).toBeGreaterThan(compose(design(id), long).length);
		}
	});

	test("index card rules move apart with the text", () => {
		const options = indexOptions(scaled("mom", 120));
		expect(options.text).toEqual({ size: INDEX.text.size * 1.2, spacing: INDEX.rules.spacing * 1.2 });
		const [card] = compose(scaled("mom", 120));
		const body = textLayers(card).find((l) => l.name === "Recipe");
		expect(body?.leading).toBeCloseTo(INDEX.rules.spacing * 1.2);
		// The front's rules still start under the accent.
		expect(options.frontRules.first).toBeGreaterThan(accentBox("index", "top-left").bottom);
	});

	test("the sample recipe composes in every preset", () => {
		for (const id of Object.keys(CARD_PRESETS) as CardPresetId[]) {
			expect(compose(design(id), SAMPLE_RECIPE).length).toBeGreaterThan(0);
		}
	});
});

describe("lines per card", () => {
	const textLayers = (layers: CardLayer[]) => layers.filter((l): l is Extract<CardLayer, { kind: "text" }> => l.kind === "text");
	const unlinked = (id: CardPresetId, lines: number, size = 100) =>
		design(id, (d) => Object.assign(d.font, { linesLinked: false, lines, size }));

	test("linked, the spacing follows the text size", () => {
		const normal = linesPerCard(design("mom"));
		expect(normal).toBe(13);
		expect(linesPerCard(design("mom", (d) => (d.font.size = 150)))).toBeLessThan(normal);
	});

	test("unlinked, a full card has exactly the lines asked for, whatever the text size", () => {
		for (const id of ["classic", "plain", "mom"] as const) {
			for (const lines of [6, 13, 20, 31]) {
				expect(linesPerCard(unlinked(id, lines))).toBe(lines);
				expect(linesPerCard(unlinked(id, lines, 60))).toBe(lines);
			}
		}
	});

	test("unlinked, the text size doesn't move the lines", () => {
		const a = compose(unlinked("plain", 18, 80))[0];
		const b = compose(unlinked("plain", 18, 120))[0];
		const body = (layers: CardLayer[]) => textLayers(layers).find((l) => l.name === "Ingredients");
		expect(body(a)?.leading).toBeCloseTo(body(b)?.leading ?? 0);
		expect(body(b)?.size).toBeCloseTo((body(a)?.size ?? 0) * 1.5);
		expect(indexOptions(unlinked("mom", 18, 80)).text?.spacing)
			.toBeCloseTo(indexOptions(unlinked("mom", 18, 120)).text?.spacing ?? 0);
	});

	test("more lines fit more on a card", () => {
		const long: CardContent = {
			...SAMPLE_RECIPE,
			steps: Array.from({ length: 12 }, (_, i) => ({ kind: "item" as const, marker: `${i + 1}.`, text: `Step ${i} of the recipe.` })),
		};
		expect(compose(unlinked("mom", 30, 60), long).length).toBeLessThan(compose(unlinked("mom", 8, 60), long).length);
	});

	test("finds the text size for a number of linked lines", () => {
		for (const id of ["classic", "mom"] as const) {
			for (const lines of [8, 13, 16, 20]) {
				const size = textSizeForLines(design(id), lines);
				expect(linesPerCard(design(id, (d) => (d.font.size = size)))).toBe(lines);
			}
		}
		// At 100%, an index card has 13 rules and a two-column card 14 lines.
		expect(textSizeForLines(design("mom"), 13)).toBe(100);
		expect(textSizeForLines(design("classic"), 14)).toBe(100);
		expect(lineSpacing(design("mom"))).toBeCloseTo(INDEX.rules.spacing);
	});
});

describe("index card room for the accent", () => {
	test("Mom's top-left accent: title beside it, rules from 1604, as on her card", () => {
		const options = indexOptions(design("mom"));
		expect(options.titleRegion).toEqual({ left: 2094, right: INDEX.rules.right });
		expect(options.frontRules).toEqual({ first: 1604, last: INDEX.lastRule });
		expect(options.text).toEqual({ size: INDEX.text.size, spacing: INDEX.rules.spacing });
	});

	test("a top-right accent mirrors the title room", () => {
		const options = indexOptions(design("mom", (d) => (d.accent.location = "top-right")));
		expect(options.titleRegion).toEqual({ left: INDEX.rules.left, right: CARD_WIDTH - 2094 });
	});

	test("a bottom accent ends the front card's rules above it, on the grid", () => {
		const options = indexOptions(design("mom", (d) => (d.accent.location = "bottom-left")));
		const box = accentBox("index", "bottom-left");
		expect(options.frontRules.first).toBe(INDEX.frontFirstRule);
		expect(options.frontRules.last).toBeLessThan(box.top);
		expect((options.frontRules.last - INDEX.frontFirstRule) % INDEX.rules.spacing).toBe(0);
	});

	test("no accent: the full width and every rule", () => {
		const options = indexOptions(design("mom", (d) => (d.accent.style = "none")));
		expect(options.titleRegion).toEqual({ left: INDEX.rules.left, right: INDEX.rules.right });
		expect(options.frontRules).toEqual({ first: INDEX.frontFirstRule, last: INDEX.lastRule });
		expect(options.titleSize).toBe(INDEX.title.size);
	});
});

describe("accent geometry", () => {
	test("boxes sit in their corners, inside the card", () => {
		for (const layout of ["columns", "index"] as const) {
			for (const location of ["top-left", "top-right", "bottom-left", "bottom-right"] as const) {
				const box = accentBox(layout, location);
				expect(box.left).toBeGreaterThanOrEqual(0);
				expect(box.right).toBeLessThanOrEqual(CARD_WIDTH);
				expect(box.top).toBeGreaterThanOrEqual(0);
				expect(box.bottom).toBeLessThanOrEqual(CARD_HEIGHT);
				expect(box.left < CARD_WIDTH / 2).toBe(location.endsWith("left"));
				expect(box.top < CARD_HEIGHT / 2).toBe(location.startsWith("top"));
			}
		}
	});

	test("Mom's art box is where the art sits on her card", () => {
		expect(accentBox("index", "top-left")).toEqual({ left: 451, top: 134, right: 1839, bottom: 1458 });
	});

	test("the traced berries stay inside their art box", () => {
		const layers = berryOutlines();
		expect(layers.map((l) => l.tone)).toEqual(["leaf", "leafLight", "berry", "berryMid", "berryLight", "berryLightest", "calyx"]);
		for (const { outlines } of layers) {
			for (const pts of outlines) {
				expect(pts.length % 2).toBe(0);
				expect(pts.length).toBeGreaterThanOrEqual(6);
				for (let i = 0; i < pts.length; i += 2) {
					expect(pts[i]).toBeGreaterThanOrEqual(0);
					expect(pts[i]).toBeLessThanOrEqual(BERRY_ART.width);
					expect(pts[i + 1]).toBeGreaterThanOrEqual(0);
					expect(pts[i + 1]).toBeLessThanOrEqual(BERRY_ART.height);
				}
			}
		}
	});

	test("berries take the accent colour, lightened for the bloom; leaves stay green", () => {
		expect(berryToneColor("berry", "#336699")).toBe("#336699");
		expect(berryToneColor("berryLightest", "#336699")).toBe(mix("#336699", "#ffffff", 0.73));
		expect(berryToneColor("leaf", "#336699")).toBe(berryToneColor("leaf", "#000000"));
	});

	test("the scan lands exactly where the traced berries do, on Mom's card", () => {
		const box = accentBox("index", "top-left");
		const art = { image: {} as CanvasImageSource, width: 1384, height: 1320 };
		expect(accentBounds("scan", box, "top-left", art)).toEqual(accentBounds("berries", box, "top-left", null));
		expect(accentBounds("scan", box, "top-left", art)).toEqual(box);
	});

	test("the scan is drawn as a picture, or as drawn berries if it didn't load", () => {
		const box = accentBox("index", "top-left");
		const art = { image: {} as CanvasImageSource, width: 1384, height: 1320 };
		const withArt: string[] = [];
		drawAccent(recordingCtx(withArt), "scan", "#79709d", box, "top-left", art);
		expect(withArt).toEqual(["drawImage(5)"]);
		const without: string[] = [];
		drawAccent(recordingCtx(without), "scan", "#79709d", box, "top-left", null);
		expect(without).toContain("fill(1)");
		expect(without).not.toContain("drawImage(5)");
	});

	test("a picture keeps its shape and is pushed into the corner", () => {
		const box = { left: 0, top: 0, right: 1000, bottom: 1000 };
		expect(fitInCorner(box, 200, 100, "top-left")).toEqual({ left: 0, top: 0, right: 1000, bottom: 500 });
		expect(fitInCorner(box, 200, 100, "bottom-right")).toEqual({ left: 0, top: 500, right: 1000, bottom: 1000 });
		expect(fitInCorner(box, 100, 200, "top-right")).toEqual({ left: 500, top: 0, right: 1000, bottom: 1000 });
	});

	test("mix blends colours", () => {
		expect(mix("#000000", "#ffffff", 0.5)).toBe("#808080");
		expect(mix("#4b3f8c", "#4b3f8c", 0.7)).toBe("#4b3f8c");
	});
});
