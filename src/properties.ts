/**
 * Normalise a property key or tag for comparison.
 *
 * Leading `#` characters and any spaces, dashes or underscores are removed and
 * the result is lowercased, so `Serving Type`, `serving-type`, `serving_type`
 * and `#ServingType` all compare equal.
 */
export function normalizeKey(value: unknown): string {
	return String(value ?? "")
		.trim()
		.replace(/^#+/, "")
		.replace(/[\s\-_]+/g, "")
		.toLowerCase();
}

/**
 * Look up a frontmatter entry by its normalised key, so recognized properties
 * work regardless of separator style or capitalisation.
 */
export function getProperty(frontmatter: unknown, name: string): unknown {
	if (!frontmatter || typeof frontmatter !== "object") return undefined;
	const target = normalizeKey(name);
	for (const key of Object.keys(frontmatter as Record<string, unknown>)) {
		if (normalizeKey(key) === target) {
			return (frontmatter as Record<string, unknown>)[key];
		}
	}
	return undefined;
}

/**
 * Turn a tag into its display label: title-cased words separated by spaces with
 * no leading `#`. Separators (space, dash, underscore) always split words, and
 * lower/digit-to-uppercase boundaries split camelCase, so both
 * `word1-word2-word3` and `Word1Word2Word3` render as `Word1 Word2 Word3`.
 */
export function formatPropertyLabel(value: unknown): string {
	const raw = String(value ?? "")
		.trim()
		.replace(/^#+/, "");
	if (!raw) return "";
	return raw
		.replace(/([a-z0-9])([A-Z])/g, "$1 $2")
		.split(/[\s_-]+/)
		.filter(Boolean)
		.map((word) => word.charAt(0).toUpperCase() + word.slice(1))
		.join(" ");
}

const UNITS_LABELS: Record<string, string> = {
	metric: "Metric",
	imperial: "Imperial",
	imperialus: "US",
	usimperial: "US",
	us: "US",
	mixed: "As written",
};

/**
 * Display label for a `units:` property value, matching the names the unit
 * picker uses (`imperial_us` reads as `US`). Unknown values get the generic
 * property formatting.
 */
export function formatUnitsValue(value: unknown): string {
	return UNITS_LABELS[normalizeKey(value)] ?? formatPropertyLabel(value);
}
