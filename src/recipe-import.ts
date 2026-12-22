/**
 * Import a recipe from a web page: read the schema.org Recipe data most recipe
 * sites publish as JSON-LD, and write it as a recipe note.
 */

export interface StepSection {
	/** Heading of a group of steps (HowToSection), if any. */
	name?: string;
	steps: string[];
}

export interface ImportedRecipe {
	title: string;
	description: string;
	/** Base servings, when the yield starts with a number. */
	servings: number | null;
	/** What the yield counts, when it isn't plain servings ("cookies"). */
	servingType: string | null;
	ingredients: string[];
	instructions: StepSection[];
	prepTime: string | null;
	cookTime: string | null;
	totalTime: string | null;
	author: string | null;
	image: string | null;
	category: string | null;
	cuisine: string | null;
	url: string;
}

type Json = unknown;
type JsonObject = Record<string, Json>;

const isObject = (v: Json): v is JsonObject => typeof v === "object" && v !== null && !Array.isArray(v);
const asArray = (v: Json): Json[] => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);

const NAMED_ENTITIES: Record<string, string> = {
	amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " ", ndash: "\u2013", mdash: "\u2014",
	hellip: "\u2026", lsquo: "\u2018", rsquo: "\u2019", ldquo: "\u201C", rdquo: "\u201D", deg: "\u00B0",
	frac12: "\u00BD", frac14: "\u00BC", frac34: "\u00BE", frac13: "\u2153", frac23: "\u2154",
	frac18: "\u215B", times: "\u00D7", eacute: "\u00E9", egrave: "\u00E8", ntilde: "\u00F1",
	uuml: "\u00FC", ouml: "\u00F6", auml: "\u00E4", reg: "\u00AE", trade: "\u2122", copy: "\u00A9",
};

function decodeEntities(text: string): string {
	return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (whole, name: string) => {
		if (name[0] === "#") {
			const code = name[1] === "x" || name[1] === "X" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
			return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
		}
		return NAMED_ENTITIES[name.toLowerCase()] ?? whole;
	});
}

/** Plain text from a JSON-LD string: entities decoded, tags dropped, whitespace collapsed. */
export function cleanText(value: Json): string {
	if (typeof value === "number") return String(value);
	if (typeof value !== "string") return "";
	// Decode twice: some sites encode their entities again ("&amp;#39;").
	let text = decodeEntities(decodeEntities(value));
	text = text.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, "");
	return decodeEntities(text).replace(/\s+/g, " ").trim();
}

/**
 * Tidy an ingredient line. Some recipe plugins wrap notes in extra brackets
 * and leave the comma that joined them: "1 onion (, sliced ((Note 1)))".
 */
export function cleanIngredient(value: Json): string {
	let text = cleanText(value);
	for (let i = 0; i < 3 && /\(\(([^()]*)\)\)/.test(text); i++) text = text.replace(/\(\(([^()]*)\)\)/g, "($1)");
	return text
		.replace(/\(\s*[,;]\s*/g, "(")
		.replace(/\s+([,;)])/g, "$1")
		.replace(/\(\s*\)/g, "")
		.replace(/\s+/g, " ")
		.trim();
}

/** The JSON-LD blocks of a page, skipping any that don't parse. */
export function extractJsonLd(html: string): Json[] {
	const blocks: Json[] = [];
	const pattern = /<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi;
	for (const match of html.matchAll(pattern)) {
		const raw = match[1].trim().replace(/^<!--|-->$/g, "").trim();
		try {
			blocks.push(JSON.parse(raw));
		} catch {
			try {
				// Raw control characters inside strings are a common fault.
				// eslint-disable-next-line no-control-regex
				blocks.push(JSON.parse(raw.replace(/[\u0000-\u001f]+/g, " ")));
			} catch {
				/* not usable */
			}
		}
	}
	return blocks;
}

function hasType(node: JsonObject, type: string): boolean {
	return asArray(node["@type"]).some((t) => typeof t === "string" && t.replace(/^.*[/:]/, "") === type);
}

/** Find the first schema.org Recipe in JSON-LD data, wherever it is nested. */
export function findRecipeNode(data: Json[]): JsonObject | null {
	const seen = new Set<Json>();
	const queue: Json[] = [...data];
	while (queue.length > 0) {
		const node = queue.shift();
		if (seen.has(node)) continue;
		seen.add(node);
		if (Array.isArray(node)) {
			queue.push(...node);
		} else if (isObject(node)) {
			if (hasType(node, "Recipe")) return node;
			queue.push(...Object.values(node).filter((v) => typeof v === "object" && v !== null));
		}
	}
	return null;
}

/** "PT1H30M" → "1 hr 30 min". Returns null for anything else. */
export function formatDuration(value: Json): string | null {
	if (typeof value !== "string") return null;
	const m = value.trim().match(/^P(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i);
	if (!m) return null;
	let minutes = Math.round((Number(m[1] ?? 0) * 24 + Number(m[2] ?? 0)) * 60 + Number(m[3] ?? 0) + Number(m[4] ?? 0) / 60);
	if (minutes <= 0) return null;
	const days = Math.floor(minutes / 1440);
	minutes -= days * 1440;
	const hours = Math.floor(minutes / 60);
	minutes -= hours * 60;
	return [days ? `${days} day${days > 1 ? "s" : ""}` : "", hours ? `${hours} hr` : "", minutes ? `${minutes} min` : ""]
		.filter(Boolean).join(" ");
}

/** Servings and what they count, from a recipeYield ("24 cookies", 4, ["4", "4 servings"]). */
export function parseYield(value: Json): { servings: number | null; servingType: string | null } {
	const texts = asArray(value).map(cleanText).filter(Boolean);
	let servings: number | null = null;
	let servingType: string | null = null;
	for (const text of texts) {
		const m = text.match(/^(?:makes|serves|yields?)?:?\s*(\d+)(?:\s*(?:-|to|\u2013)\s*\d+)?\s*(.*)$/i);
		if (!m) continue;
		servings ??= Number(m[1]) || null;
		const label = m[2].replace(/[().]/g, "").trim();
		if (!servingType && label && !/^(servings?|serves|people|persons?|portions?)$/i.test(label)) {
			servingType = label.charAt(0).toUpperCase() + label.slice(1);
		}
	}
	return { servings, servingType };
}

function nameOf(value: Json): string | null {
	const names = asArray(value)
		.map((v) => (isObject(v) ? cleanText(v.name) : cleanText(v)))
		.filter(Boolean);
	return names.length > 0 ? names.join(", ") : null;
}

function imageOf(value: Json): string | null {
	for (const item of asArray(value)) {
		const url = isObject(item) ? (item.url ?? item.contentUrl) : item;
		if (typeof url === "string" && /^https?:\/\//i.test(url.trim())) return url.trim();
	}
	return null;
}

/** Turn recipeInstructions (text, HowToStep, HowToSection, ItemList…) into sections of steps. */
export function parseInstructions(value: Json): StepSection[] {
	const sections: StepSection[] = [];
	const loose: StepSection = { steps: [] };
	sections.push(loose);

	const stepTexts = (node: Json): string[] => {
		if (typeof node === "string") {
			// A single block of text: split into its lines or numbered steps.
			const text = decodeEntities(node).replace(/<\/(p|li|div)>|<br\s*\/?>/gi, "\n");
			return text.split(/\n+|\s(?=\d+[.)]\s)/)
				.map((line) => cleanText(line).replace(/^\d+[.)]\s*/, ""))
				.filter(Boolean);
		}
		if (Array.isArray(node)) return node.flatMap(stepTexts);
		if (!isObject(node)) return [];
		if (node.itemListElement !== undefined) return stepTexts(node.itemListElement);
		const text = cleanText(node.text ?? node.name ?? node.description);
		return text ? [text] : [];
	};

	for (const node of asArray(value).flatMap((v) => (typeof v === "string" ? [v] : asArray(v)))) {
		if (isObject(node) && hasType(node, "HowToSection")) {
			const steps = stepTexts(node.itemListElement);
			if (steps.length > 0) sections.push({ name: cleanText(node.name) || undefined, steps });
		} else {
			loose.steps.push(...stepTexts(node));
		}
	}
	return sections.filter((s) => s.steps.length > 0);
}

/** Read a schema.org Recipe node. */
export function readRecipe(node: JsonObject, url: string): ImportedRecipe {
	const { servings, servingType } = parseYield(node.recipeYield ?? node.yield);
	return {
		title: cleanText(node.name) || "Imported recipe",
		description: cleanText(node.description),
		servings,
		servingType,
		ingredients: asArray(node.recipeIngredient ?? node.ingredients).map(cleanIngredient).filter(Boolean),
		instructions: parseInstructions(node.recipeInstructions),
		prepTime: formatDuration(node.prepTime),
		cookTime: formatDuration(node.cookTime),
		totalTime: formatDuration(node.totalTime),
		author: nameOf(node.author),
		image: imageOf(node.image) ?? imageOf(node.thumbnailUrl),
		category: nameOf(node.recipeCategory),
		cuisine: nameOf(node.recipeCuisine),
		url,
	};
}

/** Find and read the recipe on a web page, or null if it has none. */
export function parseRecipePage(html: string, url: string): ImportedRecipe | null {
	const node = findRecipeNode(extractJsonLd(html));
	if (!node) return null;
	const recipe = readRecipe(node, url);
	return recipe.ingredients.length > 0 || recipe.instructions.length > 0 ? recipe : null;
}

const METRIC_UNIT = /^\s*[\d\s./\u00BC-\u00BE\u2150-\u215E-]+\s*(g|grams?|kg|kilograms?|ml|millilit(?:er|re)s?|l|lit(?:er|re)s?|cl|dl)\b/i;
const US_UNIT = /^\s*[\d\s./\u00BC-\u00BE\u2150-\u215E-]+\s*(cups?|c\.|oz|ounces?|lbs?|pounds?|sticks?|fl\.? oz|pints?|quarts?)\b/i;

/**
 * Guess the note's `units:` from its ingredient lines (spoons are used in
 * every system, so they don't count); null when there's nothing to go on. */
export function guessUnits(ingredients: string[]): "metric" | "imperial_us" | "mixed" | null {
	const metric = ingredients.filter((i) => METRIC_UNIT.test(i)).length;
	const us = ingredients.filter((i) => US_UNIT.test(i)).length;
	if (metric === 0 && us === 0) return null;
	if (metric > 0 && us > 0) {
		// A few stray units in an otherwise consistent recipe still count as that system.
		if (metric >= us * 3) return "metric";
		if (us >= metric * 3) return "imperial_us";
		return "mixed";
	}
	return metric > 0 ? "metric" : "imperial_us";
}

/** Escape text so it shows literally in a markdown line. */
export function escapeMarkdown(text: string): string {
	return text
		.replace(/([\\`*_[\]<#|~=^$])/g, "\\$1")
		.replace(/^>/, "\\>")
		// Text that starts like a list marker would nest a list.
		.replace(/^(\d+)([.)])(?=\s|$)/, "$1\\$2")
		.replace(/^([-+])(?=\s|$)/, "\\$1");
}

/** A YAML scalar, quoted when needed. */
function yamlValue(value: string | number): string {
	if (typeof value === "number") return String(value);
	return /^[\w][\w .,'()/-]*$/.test(value) && !/^(true|false|null|yes|no|~)$/i.test(value) && !/:\s|\s#/.test(value)
		? value
		: JSON.stringify(value);
}

/** Note name for a recipe: the title without characters file names can't hold. */
export function recipeFileName(title: string): string {
	const name = title.replace(/[\\/:*?"<>|#^[\]]/g, " ").replace(/\s+/g, " ").trim().replace(/^\.+/, "");
	return (name || "Imported recipe").slice(0, 120).trim();
}

/**
 * The file extension for downloaded image data, from its first bytes; null
 * when it isn't an image Obsidian shows (an error page, say).
 */
export function imageExtension(data: Uint8Array): string | null {
	const ascii = (from: number, to: number) => String.fromCharCode(...data.slice(from, to));
	if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return "jpg";
	if (ascii(0, 8) === "\x89PNG\r\n\x1a\n") return "png";
	if (ascii(0, 4) === "GIF8") return "gif";
	if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "webp";
	if (ascii(4, 8) === "ftyp" && /^avi[fs]$/.test(ascii(8, 12))) return "avif";
	return null;
}

export interface MarkdownOptions {
	/** The plugin's recipe tag, added so the note opens as a recipe. */
	tag?: string;
	/**
	 * Vault path of the downloaded photo. It is embedded at the top of the
	 * note, where the card takes it as the thumbnail, in place of the
	 * `image:` link to the site.
	 */
	imagePath?: string;
}

/** Write the recipe as a note in the plugin's recipe format. */
export function recipeMarkdown(recipe: ImportedRecipe, options: MarkdownOptions = {}): string {
	const front: string[] = [];
	const add = (key: string, value: string | number | null) => {
		if (value !== null && value !== "") front.push(`${key}: ${yamlValue(value)}`);
	};
	add("servings", recipe.servings);
	add("serving-type", recipe.servingType);
	add("units", guessUnits(recipe.ingredients));
	add("source", recipe.url);
	add("author", recipe.author);
	add("prep-time", recipe.prepTime);
	add("cook-time", recipe.cookTime);
	add("total-time", recipe.totalTime);
	add("category", recipe.category);
	add("cuisine", recipe.cuisine);
	if (!options.imagePath) add("image", recipe.image);
	const tag = options.tag?.trim().replace(/^#/, "");
	if (tag) front.push("tags:", `  - ${yamlValue(tag)}`);

	const body: string[] = [];
	if (options.imagePath) body.push(`![[${options.imagePath}]]`, "");
	if (recipe.description) body.push(escapeMarkdown(recipe.description), "");
	if (recipe.ingredients.length > 0) {
		body.push("## Ingredients", ...recipe.ingredients.map((i) => `- ${escapeMarkdown(i)}`), "");
	}
	if (recipe.instructions.length > 0) {
		body.push("## Directions");
		recipe.instructions.forEach((section, i) => {
			if (section.name) body.push(...(i > 0 ? [""] : []), `### ${escapeMarkdown(section.name)}`);
			else if (i > 0) body.push("");
			body.push(...section.steps.map((step, n) => `${n + 1}. ${escapeMarkdown(step)}`));
		});
		body.push("");
	}

	return `---\n${front.join("\n")}${front.length ? "\n" : ""}---\n\n${body.join("\n")}`;
}
