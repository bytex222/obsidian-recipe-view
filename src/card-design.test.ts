import { describe, expect, test } from "@jest/globals";
import {
	CARD_PRESETS, CardPresetId, applyPreset, cloneDesign, loadDesign, matchPreset, normalizeColor, normalizeDesign,
	findSaved, matchSaved, normalizeLines, normalizeSavedDesigns, normalizeSize, saveDesignAs,
} from "./card-design";

describe("presets", () => {
	test("each preset is recognised as itself", () => {
		for (const id of Object.keys(CARD_PRESETS) as CardPresetId[]) {
			expect(matchPreset(cloneDesign(CARD_PRESETS[id].design))).toBe(id);
		}
	});

	test("changing any part makes the design custom", () => {
		const design = cloneDesign(CARD_PRESETS.classic.design);
		design.titleDivider.color = "#ff0000";
		expect(matchPreset(design)).toBeNull();
		const lined = cloneDesign(CARD_PRESETS.lined.design);
		lined.accent.location = "bottom-right";
		expect(matchPreset(lined)).toBeNull();
	});

	test("a different text size makes the design custom", () => {
		const design = cloneDesign(CARD_PRESETS.mom.design);
		design.font.titleSize = 90;
		expect(matchPreset(design)).toBeNull();
	});

	test("the accent image path doesn't affect which preset a design is", () => {
		const design = cloneDesign(CARD_PRESETS.mom.design);
		design.accent.image = "Images/Art.png";
		expect(matchPreset(design)).toBe("mom");
	});

	test("applying a preset keeps the image path and installed font name", () => {
		const current = cloneDesign(CARD_PRESETS.classic.design);
		current.accent.image = "Images/Art.png";
		current.font.custom = "Georgia";
		const mom = applyPreset("mom", current);
		expect(mom.layout).toBe("index");
		expect(mom.accent.style).toBe("scan");
		expect(mom.accent.image).toBe("Images/Art.png");
		expect(mom.font.custom).toBe("Georgia");
		// The preset itself is untouched.
		expect(CARD_PRESETS.mom.design.accent.image).toBe("");
	});

	test("presets reproduce the original styles", () => {
		const { classic, plain, lined, mom } = CARD_PRESETS;
		expect(classic.design.titleDivider.style).toBe("ornament");
		expect(classic.design.ingredientsDivider.style).toBe("ornament");
		expect(plain.design.titleDivider.style).toBe("none");
		expect(plain.design.textLines.style).toBe("none");
		expect(lined.design.titleDivider.style).toBe("solid");
		expect(lined.design.ingredientsDivider.style).toBe("solid");
		expect(lined.design.textLines.style).toBe("none");
		expect(mom.design.font.type).toBe("swanky");
		expect(mom.design.textLines.style).toBe("solid");
		expect(mom.design.accent.location).toBe("top-left");
	});
});

describe("normalizeSize", () => {
	test("keeps sizes in range, in whole percents", () => {
		expect(normalizeSize(120, 100)).toBe(120);
		expect(normalizeSize(122, 100)).toBe(122);
		expect(normalizeSize(122.4, 100)).toBe(122);
		expect(normalizeSize(10, 100)).toBe(50);
		expect(normalizeSize(900, 100)).toBe(200);
		expect(normalizeSize("85", 100)).toBe(85);
	});

	test("falls back on anything that isn't a number", () => {
		expect(normalizeSize(undefined, 100)).toBe(100);
		expect(normalizeSize("big", 90)).toBe(90);
	});

	test("designs saved before sizes existed get 100%", () => {
		const design = normalizeDesign({ font: { type: "swanky", color: "#123456" } });
		expect(design.font.size).toBe(100);
		expect(design.font.titleSize).toBe(100);
	});
});

describe("normalizeLines", () => {
	test("rounds and clamps", () => {
		expect(normalizeLines(12.6, 13)).toBe(13);
		expect(normalizeLines("2", 13)).toBe(4);
		expect(normalizeLines("lots", 13)).toBe(13);
	});
});

describe("normalizeColor", () => {
	test("accepts and expands hex colours", () => {
		expect(normalizeColor("#ABCDEF", "#000000")).toBe("#abcdef");
		expect(normalizeColor("#abc", "#000000")).toBe("#aabbcc");
	});

	test("falls back on anything else", () => {
		expect(normalizeColor("red", "#123456")).toBe("#123456");
		expect(normalizeColor(undefined, "#123456")).toBe("#123456");
	});
});

describe("normalizeDesign", () => {
	test("fills missing and invalid parts from the fallback", () => {
		const design = normalizeDesign({
			layout: "sideways",
			font: { color: "#ff0000" },
			textLines: { style: "dotted" },
			accent: { location: "middle", image: " a.png " },
		});
		const classic = CARD_PRESETS.classic.design;
		expect(design.layout).toBe(classic.layout);
		expect(design.font).toEqual({ ...classic.font, color: "#ff0000" });
		expect(design.textLines).toEqual({ style: "dotted", color: classic.textLines.color });
		expect(design.accent.location).toBe(classic.accent.location);
		expect(design.accent.image).toBe("a.png");
		expect(design.titleDivider).toEqual(classic.titleDivider);
	});

	test("reads the line count and link, keeping them in range", () => {
		const design = normalizeDesign({ font: { linesLinked: false, lines: 99 } });
		expect(design.font.linesLinked).toBe(false);
		expect(design.font.lines).toBe(40);
		expect(normalizeDesign({ font: { linesLinked: "no" } }).font.linesLinked).toBe(true);
	});

	test("survives settings that aren't an object", () => {
		expect(normalizeDesign(null)).toEqual(CARD_PRESETS.classic.design);
		expect(normalizeDesign("classic")).toEqual(CARD_PRESETS.classic.design);
	});
});

describe("loadDesign", () => {
	test("uses the saved design when there is one", () => {
		const saved = cloneDesign(CARD_PRESETS.lined.design);
		expect(loadDesign({ cardDesign: saved, cardStyle: "mom" })).toEqual(saved);
	});

	test("turns the old card style setting into its preset", () => {
		expect(matchPreset(loadDesign({ cardStyle: "lined" }))).toBe("lined");
		expect(matchPreset(loadDesign({ cardStyle: "plain" }))).toBe("plain");
		expect(matchPreset(loadDesign({}))).toBe("classic");
	});

	test("keeps the old Mom's style corner art as the accent image", () => {
		const design = loadDesign({ cardStyle: "mom", momCornerArt: "Mom's/Images/Art.png" });
		expect(matchPreset(design)).toBe("mom");
		expect(design.accent.image).toBe("Mom's/Images/Art.png");
	});
});

describe("saved designs", () => {
	const classic = () => cloneDesign(CARD_PRESETS.classic.design);
	const big = () => {
		const d = classic();
		d.font.size = 130;
		return d;
	};

	test("saving adds a copy, and saving under the same name replaces it", () => {
		let saved = saveDesignAs([], "Big", big());
		expect(saved).toHaveLength(1);
		const bigger = big();
		bigger.font.size = 150;
		saved = saveDesignAs(saved, " big ", bigger);
		expect(saved).toHaveLength(1);
		expect(saved[0].name).toBe("big");
		expect(saved[0].design.font.size).toBe(150);
		bigger.font.size = 60;
		expect(saved[0].design.font.size).toBe(150);
		expect(findSaved(saved, "BIG")).toBe(saved[0]);
	});

	test("a design is matched to the saved design it equals", () => {
		const saved = saveDesignAs(saveDesignAs([], "Classic copy", classic()), "Big", big());
		expect(matchSaved(big(), saved)).toBe(1);
		const other = big();
		other.font.size = 140;
		expect(matchSaved(other, saved)).toBe(-1);
	});

	test("an image accent's path counts", () => {
		const withImage = classic();
		withImage.accent.style = "image";
		withImage.accent.image = "a.png";
		const saved = saveDesignAs([], "Image", withImage);
		const elsewhere = cloneDesign(withImage);
		elsewhere.accent.image = "b.png";
		expect(matchSaved(withImage, saved)).toBe(0);
		expect(matchSaved(elsewhere, saved)).toBe(-1);
	});

	test("loading keeps valid entries, one per name", () => {
		const saved = normalizeSavedDesigns([
			{ name: " Big ", design: { font: { size: 130 } } },
			{ name: "big", design: {} },
			{ name: "", design: {} },
			{ name: "No design" },
			"junk",
		]);
		expect(saved).toHaveLength(1);
		expect(saved[0].name).toBe("Big");
		expect(saved[0].design.font.size).toBe(130);
		expect(normalizeSavedDesigns(undefined)).toEqual([]);
	});
});
