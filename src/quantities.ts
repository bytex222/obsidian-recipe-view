import Fraction from "fraction.js";

export const DEFAULT_UNIT = "tb?sp?s?\\.?|tablespoons?|teaspoons?|k?g|(kilo)?grams?|cups?|m?Ls?|millilit(re|er)s?|lit(re|er)s?|(fl.?|fluid)?\\s+(oz\\.?|ounces?)|pounds?|lbs?\\.?|sticks?";

export enum QtyFormatType {
    FRACTION,
    DECIMAL,
}

export enum UnitSystem {
    METRIC = "metric",
    IMPERIAL = "imperial",
    IMPERIAL_US = "imperial_us",
}

const VOLUME_UNITS = new Set(["mL", "L", "cups", "fl oz", "tbsp", "tsp", "stick"]);
const MASS_UNITS = new Set(["g", "kg", "oz", "lb"]);

export function unitDimension(canonical: string): "volume" | "mass" | null {
    if (VOLUME_UNITS.has(canonical)) return "volume";
    if (MASS_UNITS.has(canonical)) return "mass";
    return null;
}

/**
 * Normalise a unit string as matched by the unit regex into a canonical key.
 * Unknown units are returned (lowercased, de-dotted) unchanged so their
 * dimension resolves to null and they are treated as non-convertible.
 */
export function canonicalUnit(unit: string): string {
    const u = unit.trim().toLowerCase().replace(/\.$/, "").replace(/\s+/g, " ");
    if (/^(ml|mls|millilit(re|er)s?)$/.test(u)) return "mL";
    if (/^(l|ls|lit(re|er)s?)$/.test(u)) return "L";
    if (/^cups?$/.test(u)) return "cups";
    if (/^(fl\.?\s?oz\.?|fluid\s+ounces?)$/.test(u)) return "fl oz";
    if (/^(tbsps?|tablespoons?)$/.test(u)) return "tbsp";
    if (/^(tsps?|teaspoons?)$/.test(u)) return "tsp";
    if (/^sticks?$/.test(u)) return "stick";
    if (/^(g|gs?|grams?)$/.test(u)) return "g";
    if (/^(kgs?|kilograms?)$/.test(u)) return "kg";
    if (/^(oz|ounces?)$/.test(u)) return "oz";
    if (/^(lbs?|pounds?)$/.test(u)) return "lb";
    return u;
}

/**
 * Fixed per-system cup/tbsp/tsp sizes in mL. Used for display/conversion when
 * the single-cup set is disabled; the three preset buttons in settings also fill
 * the single-cup set's editable values.
 */
export interface CupSpoonSizes {
    cupMl: number;
    tbspMl: number;
    tspMl: number;
}

export const CUP_SPOON_PRESETS: Record<UnitSystem, CupSpoonSizes> = {
    [UnitSystem.METRIC]: { cupMl: 250, tbspMl: 15, tspMl: 5 },
    [UnitSystem.IMPERIAL]: { cupMl: 284.13, tbspMl: 17.76, tspMl: 5.92 },
    [UnitSystem.IMPERIAL_US]: { cupMl: 236.59, tbspMl: 14.79, tspMl: 4.93 },
};

export interface UnitConfig {
    cupMl: number;
    tbspMl: number;
    tspMl: number;
    useSingleCupSet: boolean;
    enabledSystems: Array<UnitSystem>;
}

const DEFAULT_CONFIG: UnitConfig = {
    cupMl: 250,
    tbspMl: 15,
    tspMl: 5,
    useSingleCupSet: true,
    enabledSystems: [UnitSystem.METRIC, UnitSystem.IMPERIAL, UnitSystem.IMPERIAL_US],
};

let unitConfig: UnitConfig = { ...DEFAULT_CONFIG };

/** Apply the plugin's unit settings to the conversion engine. */
export function setUnitConfig(config: UnitConfig): void {
    unitConfig = config;
}

export function getUnitConfig(): UnitConfig {
    return unitConfig;
}

/**
 * Factor of each unit expressed in the dimension's base measure (mL for
 * volume, g for mass). Cup/tbsp/tsp are intentionally absent: their factors are
 * resolved by {@link factorFor} from the configured single-cup set (or the
 * per-system presets) rather than being hardcoded per standard. Mass factors are
 * identical across standards (avoirdupois) but keyed per-standard for a uniform
 * code path.
 */
const STANDARD_FACTORS: Record<UnitSystem, Record<string, Fraction>> = {
    [UnitSystem.METRIC]: {
        "mL": new Fraction(1),
        "L": new Fraction(1000),
        "fl oz": new Fraction(29574, 1000),
        "stick": new Fraction(118291, 1000),
        "g": new Fraction(1),
        "kg": new Fraction(1000),
        "oz": new Fraction(283495, 10000),
        "lb": new Fraction(453592, 1000),
    },
    [UnitSystem.IMPERIAL]: {
        "mL": new Fraction(1),
        "L": new Fraction(1000),
        "fl oz": new Fraction(2841, 100),
        "stick": new Fraction(118291, 1000),
        "g": new Fraction(1),
        "kg": new Fraction(1000),
        "oz": new Fraction(283495, 10000),
        "lb": new Fraction(453592, 1000),
    },
    [UnitSystem.IMPERIAL_US]: {
        "mL": new Fraction(1),
        "L": new Fraction(1000),
        "fl oz": new Fraction(29574, 1000),
        "stick": new Fraction(118291, 1000),
        "g": new Fraction(1),
        "kg": new Fraction(1000),
        "oz": new Fraction(283495, 10000),
        "lb": new Fraction(453592, 1000),
    },
};

/**
 * The mL factor for a cup/tbsp/tsp in a standard: the single global set when
 * enabled, otherwise that standard's fixed preset.
 */
function cupSpoonFactor(standard: UnitSystem, canonical: string): Fraction | null {
    const sizes = unitConfig.useSingleCupSet
        ? { cupMl: unitConfig.cupMl, tbspMl: unitConfig.tbspMl, tspMl: unitConfig.tspMl }
        : CUP_SPOON_PRESETS[standard];
    if (canonical === "cups") return new Fraction(sizes.cupMl);
    if (canonical === "tbsp") return new Fraction(sizes.tbspMl);
    if (canonical === "tsp") return new Fraction(sizes.tspMl);
    return null;
}

function factorFor(standard: UnitSystem, canonical: string): Fraction | undefined {
    return cupSpoonFactor(standard, canonical) ?? STANDARD_FACTORS[standard][canonical];
}

function getUnitFormat(canonical: string): QtyFormatType {
    return /^(cups|tbsp|tsp|stick)$/.test(canonical) ? QtyFormatType.FRACTION : QtyFormatType.DECIMAL;
}

/** Units that can be displayed natively (without conversion) in a standard. */
function isNativeUnit(unit: string, system: UnitSystem): boolean {
    if (system === UnitSystem.METRIC) {
        return ["mL", "L", "g", "kg", "cups", "tbsp", "tsp"].includes(unit);
    }
    return ["cups", "fl oz", "tbsp", "tsp", "stick", "oz", "lb"].includes(unit);
}

/** A display unit, carrying the measurement standard that defines its factors. */
export interface DisplayUnit {
    unit: string;
    standard: UnitSystem;
    /** True when the unit is shown as the note wrote it (no system qualifier). */
    asWritten?: boolean;
}

/**
 * How quantities are displayed: a concrete unit system, or `"mixed"` meaning
 * each quantity is shown in the unit it was written with.
 */
export type DisplayMode = UnitSystem | "mixed";

/** Compact key for storing a DisplayUnit (e.g. `cups:imperial`, `mL:metric`). */
export function displayKey(d: DisplayUnit): string {
    return `${d.unit}:${d.standard}`;
}

/** Parse a stored display-unit key back into a DisplayUnit, or null if invalid. */
export function parseUnitKey(key: string): DisplayUnit | null {
    const idx = key.lastIndexOf(":");
    if (idx <= 0) return null;
    const unit = key.slice(0, idx);
    const standard = key.slice(idx + 1);
    if (standard !== UnitSystem.METRIC && standard !== UnitSystem.IMPERIAL && standard !== UnitSystem.IMPERIAL_US) return null;
    if (unitDimension(unit) === null) return null;
    return { unit, standard };
}

/**
 * The cycle of units that clicking an ingredient's unit button advances through.
 * cups/tbsp/tsp (the single, universal set) always lead the cycle; then each
 * enabled system contributes its own units — metric adds mL/L/g/kg, imperial
 * adds UK fl oz/oz/lb, and imperial US adds US fl oz/oz/lb. Units are tagged with
 * the standard that defines their factors.
 */
export function getAlternates(dimension: "volume" | "mass", displayStandard: UnitSystem = UnitSystem.METRIC): DisplayUnit[] {
    const systems = unitConfig.enabledSystems;
    if (dimension === "volume") {
        const alternates: DisplayUnit[] = [
            { unit: "cups", standard: displayStandard },
            { unit: "tbsp", standard: displayStandard },
            { unit: "tsp", standard: displayStandard },
        ];
        if (systems.includes(UnitSystem.METRIC)) {
            alternates.push({ unit: "mL", standard: UnitSystem.METRIC });
            alternates.push({ unit: "L", standard: UnitSystem.METRIC });
        }
        if (systems.includes(UnitSystem.IMPERIAL)) {
            alternates.push({ unit: "fl oz", standard: UnitSystem.IMPERIAL });
        }
        if (systems.includes(UnitSystem.IMPERIAL_US)) {
            alternates.push({ unit: "fl oz", standard: UnitSystem.IMPERIAL_US });
        }
        return alternates;
    }
    const alternates: DisplayUnit[] = [];
    if (systems.includes(UnitSystem.METRIC)) {
        alternates.push({ unit: "g", standard: UnitSystem.METRIC });
        alternates.push({ unit: "kg", standard: UnitSystem.METRIC });
    }
    if (systems.includes(UnitSystem.IMPERIAL)) {
        alternates.push({ unit: "oz", standard: UnitSystem.IMPERIAL });
        alternates.push({ unit: "lb", standard: UnitSystem.IMPERIAL });
    }
    if (systems.includes(UnitSystem.IMPERIAL_US)) {
        alternates.push({ unit: "oz", standard: UnitSystem.IMPERIAL_US });
        alternates.push({ unit: "lb", standard: UnitSystem.IMPERIAL_US });
    }
    return alternates;
}

/** The first standard that may be used for display, per the enabled systems. */
export function firstEnabledSystem(): UnitSystem {
    return unitConfig.enabledSystems[0] ?? UnitSystem.METRIC;
}

/**
 * The unit an ingredient should display as by default, given its original unit
 * and the measurement standard currently in use. The standard is resolved to an
 * enabled system first. The original unit is kept when it is a native unit of
 * that standard; otherwise a sensible default target is chosen (mL→cups, L→cups,
 * g→oz, kg→lb for imperial/US; fl oz/stick→mL, oz/lb→g for metric).
 */
export function getDefaultDisplay(unit: string, standard: UnitSystem): DisplayUnit {
    const canonical = canonicalUnit(unit);
    const dim = unitDimension(canonical);
    if (dim === null) return { unit: canonical, standard };
    const target = unitConfig.enabledSystems.includes(standard) ? standard : firstEnabledSystem();
    if (isNativeUnit(canonical, target)) return { unit: canonical, standard: target };
    if (dim === "volume") {
        return { unit: target === UnitSystem.METRIC ? "mL" : "cups", standard: target };
    }
    return { unit: target === UnitSystem.METRIC ? "g" : (canonical === "kg" ? "lb" : "oz"), standard: target };
}

/**
 * The display target for a quantity, given the current display mode. A stored
 * per-ingredient override always wins. In `"mixed"` (as-written) mode the
 * quantity keeps its original unit, interpreted in the recipe's standard;
 * otherwise it is normalised to the selected unit system.
 */
export function resolveDisplayTarget(
    unit: string | null,
    unitOverride: string | null,
    mode: DisplayMode,
    recipeStandard: UnitSystem,
): DisplayUnit {
    if (unitOverride) {
        const parsed = parseUnitKey(unitOverride);
        if (parsed) return parsed;
    }
    if (mode === "mixed") return { unit: canonicalUnit(unit ?? ""), standard: recipeStandard, asWritten: true };
    return getDefaultDisplay(unit ?? "", mode);
}

/**
 * Human-readable label for a display unit. cups/tbsp/tsp are the universal set
 * and need no qualifier; imperial-family units carry a "Imperial"/"US" suffix so
 * the UK and US entries in the rotation can be told apart.
 */
export function displayLabel(d: DisplayUnit, quantity?: Fraction): string {
    const unit = quantity ? pluralizeUnit(d.unit, quantity) : d.unit;
    if (["cups", "tbsp", "tsp"].includes(d.unit)) return unit;
    if (d.asWritten) return unit;
    if (d.standard === UnitSystem.IMPERIAL) return `${unit} (Imperial)`;
    if (d.standard === UnitSystem.IMPERIAL_US) return `${unit} (US)`;
    return unit;
}

export function getUnitSystem(unit: string): UnitSystem | null {
    const canonical = canonicalUnit(unit);
    const dim = unitDimension(canonical);
    if (dim === null) return null;
    if (canonical === "mL" || canonical === "L" || canonical === "g" || canonical === "kg") return UnitSystem.METRIC;
    if (canonical === "cups" || canonical === "tbsp" || canonical === "tsp" || canonical === "fl oz") return null;
    return UnitSystem.IMPERIAL;
}

/**
 * Convert `value` from `fromUnit` (interpreted in `fromStandard`) to `toUnit`
 * (in `toStandard`) within the same dimension. Returns null when the units are
 * the same standard+unit, of different dimensions, or not convertible.
 */
export function convertUnitTo(
    value: Fraction,
    fromUnit: string,
    fromStandard: UnitSystem,
    toUnit: string,
    toStandard: UnitSystem,
): { value: Fraction; format: QtyFormatType } | null {
    const from = canonicalUnit(fromUnit);
    const to = canonicalUnit(toUnit);
    if (from === to && fromStandard === toStandard) return null;
    const dim = unitDimension(from);
    if (dim === null || dim !== unitDimension(to)) return null;
    const fromFactor = factorFor(fromStandard, from);
    const toFactor = factorFor(toStandard, to);
    if (fromFactor === undefined || toFactor === undefined) return null;
    return { value: value.mul(fromFactor).div(toFactor), format: getUnitFormat(to) };
}

/**
 * Convert `value` to a target measurement standard. The output unit is
 * `preferredUnit` when given, otherwise the standard's default display unit.
 * Returns null when the unit is already a native unit of the target standard.
 */
export function convertUnit(
    value: Fraction,
    unit: string,
    targetSystem: UnitSystem,
    preferredUnit?: string,
): { value: Fraction; unit: string; format: QtyFormatType } | null {
    const canonical = canonicalUnit(unit);
    const dim = unitDimension(canonical);
    if (dim === null) return null;
    const target: DisplayUnit = preferredUnit
        ? { unit: canonicalUnit(preferredUnit), standard: targetSystem }
        : getDefaultDisplay(unit, targetSystem);
    if (target.unit === canonical) return null;
    const converted = convertUnitTo(value, unit, targetSystem, target.unit, target.standard);
    if (converted === null) return null;
    return { value: converted.value, unit: target.unit, format: converted.format };
}

/**
 * Replace text fractions in a normalised unicode string with unicode equivalents, built
 * from super- and sub-script characters + \u2044.
 * @param str NFKD-normalised unicode string
 * @returns The same string with text fractions replaced by unicode equivalents
 */
export function reUnicodeFractions(str: string) {
    return str.replace(/\b(?<n>\d+)\/(?<d>\d+)\b/ig, (m, $1, $2) => {
        return $1
            .replaceAll("0", "\u2070")
            .replaceAll("1", "\u00B9")
            .replaceAll("2", "\u00B2")
            .replaceAll("3", "\u00B3")
            .replaceAll("4", "\u2074")
            .replaceAll("5", "\u2075")
            .replaceAll("6", "\u2076")
            .replaceAll("7", "\u2077")
            .replaceAll("8", "\u2078")
            .replaceAll("9", "\u2079") + "\u2044" + $2
                .replaceAll("0", "\u2080")
                .replaceAll("1", "\u2081")
                .replaceAll("2", "\u2082")
                .replaceAll("3", "\u2083")
                .replaceAll("4", "\u2084")
                .replaceAll("5", "\u2085")
                .replaceAll("6", "\u2086")
                .replaceAll("7", "\u2087")
                .replaceAll("8", "\u2088")
                .replaceAll("9", "\u2089")
    });
}

/**
 * Take a string of one of the forms matched by the NUMBER regex and an optional unit,
 * and return an object with the Fraction value of the number and whether, when scaled,
 * it should be represented as a fraction or decimal.
 * 
 * The preferred format will match the input. If the input is an integer, then
 * tablespoons/teaspoons/cups/sticks will be fractions, and all other units (or no unit
 * specified) will be decimals.
 */
function quantityStringsToValue(str: string, unit?: string) {
    return {
        value: new Fraction(str.replace(/[-\s]+/g, " ")),
        format: (str.includes("/") ||
            unit?.match(/tablespoons?|teaspoons?|tb?sp?s?\.?|cups?|sticks?/i) ||
            (!unit && !str.includes(".")))
            ? QtyFormatType.FRACTION : QtyFormatType.DECIMAL,
    }
}

/**
 * Whether `source` can be used as the units regex. It is combined with other
 * patterns under the `u` flag, so it must compile there, and it must not match
 * the empty string (that would turn every number into a quantity with a unit).
 */
export function isValidUnitRegex(source: string): boolean {
	if (!source.trim()) return false;
	try {
		if (new RegExp("^(?:" + source + ")$", "iu").test("")) return false;
		matchQuantities("1 x", source);
		return true;
	} catch (e) {
		return false;
	}
}

/**
 * Match all of the quantities present in a string, and return an array of objects
 * describing them.
 * 
 * Requires unicode fractions to have already been normalised to ASCII, which involves
 * NFKD normalisation + replacing \u2044 with a slash.
 */
export function matchQuantities(str: string, unitRegex: string) {
	const NUMBER = new RegExp(/\d+(([\s-]+\d+)?\/\d+|\.\d+)?/)
    const UNIT = new RegExp(unitRegex, "i");
    const NUMBER_WITH_UNIT = new RegExp("(?<number>" + NUMBER.source + ")\\s*(?<unit>" + UNIT.source + ")(?!\\p{L})", "igu");
	const START_NUMBER_ALONE = new RegExp("(?<startnumber>^" + NUMBER.source + ")\\b", "ig");
    const RANGE_END_NUMBER = new RegExp("(?<=" + NUMBER.source + "\\s*-\\s*)(?<endnumber>" + NUMBER.source + ")\\b", "igu");
    const QUANTITY = new RegExp(NUMBER_WITH_UNIT.source + "|" + START_NUMBER_ALONE.source + "|" + RANGE_END_NUMBER.source, "igu");

    return Array.from(str.matchAll(QUANTITY)).map((match) => {
        return {
            index: match.index ?? 0,
            length: match[0].length,
            value: quantityStringsToValue(match.groups!.number || match.groups!.startnumber || match.groups!.endnumber, match.groups!.unit),
            unit: match.groups!.unit || null,
        }
    });
}

const NICE_FRACTION_STEPS: Fraction[] = [
    new Fraction(1, 8),
    new Fraction(1, 4),
    new Fraction(1, 3),
    new Fraction(1, 2),
    new Fraction(2, 3),
    new Fraction(3, 4),
    new Fraction(7, 8),
];
const SNAP_TOLERANCE = new Fraction(1, 32);

/**
 * Snap a value to the nearest "nice" fraction (eighths, quarters, thirds,
 * halves) when within tolerance, preserving the integer part. Returns the
 * snapped Fraction, or null when the value is not close to a nice fraction.
 */
export function snapToNiceFraction(value: Fraction): Fraction | null {
    if (value.s === 0) return new Fraction(0);
    const negative = value.s < 0;
    const abs = value.abs();
    const whole = Math.floor(abs.valueOf());
    const frac = abs.sub(whole).valueOf();

    let best = new Fraction(0);
    let bestDiff = frac;
    const toOne = 1 - frac;
    if (toOne < bestDiff) {
        bestDiff = toOne;
        best = new Fraction(1);
    }
    for (const step of NICE_FRACTION_STEPS) {
        const diff = Math.abs(frac - step.valueOf());
        if (diff < bestDiff) {
            bestDiff = diff;
            best = step;
        }
    }
    if (bestDiff > SNAP_TOLERANCE.valueOf()) return null;

    const result = new Fraction(whole).add(best);
    return negative ? result.mul(-1) : result;
}

function formatDecimal(value: Fraction): string {
    const rounded = Math.round(value.valueOf() * 1000) / 1000;
    return String(rounded);
}

/**
 * Format a quantity for display. The base value is snapped to a nice fraction
 * when it's close (or rounded to 3 decimal places), then scaled, so rounding is
 * applied to the original value once rather than compounding through scaling.
 */
export function formatQuantity(value: Fraction, format: QtyFormatType, scale: Fraction, unicodeFractions: boolean) {
    const { display, scaled } = scaleForDisplay(value, scale);
    if (display !== null) {
        return unicodeFractions ? reUnicodeFractions(display.toFraction(true)) : display.toFraction(true);
    }
    return formatDecimal(scaled);
}

function scaleForDisplay(value: Fraction, scale: Fraction): { display: Fraction | null; scaled: Fraction } {
    const snapped = snapToNiceFraction(value);
    const base = snapped ?? new Fraction(Math.round(value.valueOf() * 1000), 1000);
    const scaled = base.mul(scale);
    return { display: snapToNiceFraction(scaled), scaled };
}

/**
 * The value {@link formatQuantity} displays, as a Fraction: snapped to a nice
 * fraction when close, otherwise rounded to 3 decimal places. Use it to decide
 * the grammatical number of the unit shown next to the quantity.
 */
export function displayedValue(value: Fraction, scale: Fraction): Fraction {
    const { display, scaled } = scaleForDisplay(value, scale);
    return display ?? new Fraction(Math.round(scaled.valueOf() * 1000), 1000);
}

/** Unit words that take a plural "s". Abbreviations (tbsp, g, oz, mL…) never do. */
const COUNTABLE_UNIT = /^(.*(?:cup|stick|tablespoon|teaspoon|gram|ounce|pound|lit(?:re|er)))s?$/i;

/**
 * Give a unit the grammatical number that matches `quantity`: singular for
 * amounts greater than 0 and at most 1 ("1 cup", "1/2 cup"), plural otherwise
 * ("2 cups", "1 1/2 sticks"). Works on both canonical units and units as
 * written in the note; abbreviations and unknown units are returned unchanged.
 */
export function pluralizeUnit(unit: string, quantity: Fraction): string {
    const m = unit.match(COUNTABLE_UNIT);
    if (!m) return unit;
    const stem = m[1];
    const abs = quantity.abs();
    const singular = !abs.equals(0) && abs.compare(1) <= 0;
    if (singular) return stem;
    return stem + (/[A-Z]$/.test(stem) ? "S" : "s");
}

export interface BakeableQuantity {
    value: Fraction;
    format: QtyFormatType;
    unit: string | null;
    unitOverride: string | null;
    matchText: string;
}

export interface BakeFailure {
    matchText: string;
    reason: string;
}

export interface BakeResult {
    text: string | null;
    failures: Array<BakeFailure>;
}

/**
 * Map normalized text offsets back to raw text offsets.
 * `normalizedText` is derived from `rawText` by NFKD normalisation and replacing
 * `\u2044` with `/`; unicode fractions expand to more characters, so the two
 * strings can have different lengths. This walks both strings and, for every
 * character in `normalizedText`, returns the index in `rawText` it came from.
 */
export function normToRawMap(rawText: string, normalizedText: string): number[] {
    const rawPos: number[] = [];
    let i = 0;
    let j = 0;
    while (j < rawText.length) {
        const expansion = rawText[j].normalize("NFKD").replaceAll("\u2044", "/");
        for (let k = 0; k < expansion.length; k++) {
            rawPos[i++] = j;
        }
        j++;
    }
    rawPos[i] = rawText.length;
    return rawPos;
}

/**
 * Bake the current displayed (scaled and unit-converted) quantities into the raw
 * markdown text.
 * 
 * Each parsed quantity is associated, in document order, with the first raw
 * match whose text equals its `matchText`. Raw matches that were never parsed
 * (frontmatter, headings, `data-qty-no-parse` spans, code blocks, tables, etc.)
 * are skipped rather than aborting the rewrite. Quantities that can't be
 * associated with a raw match (e.g. bare numbers the DOM parse matched at the
 * start of a text node that are mid-line in the raw markdown, like `3` in
 * `- 3 cloves garlic`) are located directly as standalone tokens. Returns the
 * modified text, or a list of failures when one or more parsed quantities
 * cannot be located in the raw text (in which case it is not safe to rewrite
 * the file).
 */
export function bakeScaledQuantities(
    rawText: string,
    unitRegex: string,
    scale: Fraction,
    unicodeFractions: boolean,
    displayMode: DisplayMode,
    quantities: Array<BakeableQuantity>,
    recipeStandard?: UnitSystem,
): BakeResult {
    const recipeStd = recipeStandard ?? (displayMode === "mixed" ? UnitSystem.METRIC : displayMode);
    const normalizedText = rawText.normalize("NFKD").replaceAll("\u2044", "/");
    const rawMatches = matchQuantities(normalizedText, unitRegex);
    const rawPos = normToRawMap(rawText, normalizedText);

    const failures: Array<BakeFailure> = [];
    const replacements: Array<{ startRaw: number; endRaw: number; newText: string }> = [];
    let rawIdx = 0;
    let cursor = 0;

    for (const qty of quantities) {
        // Compute the baked replacement text for this quantity once. The target
        // display unit comes from the per-ingredient override, the as-written
        // mode, or the display standard's default; the original unit is
        // interpreted in the recipe's standard.
        const target: DisplayUnit = resolveDisplayTarget(qty.unit, qty.unitOverride, displayMode, recipeStd);
        const converted = qty.unit
            ? convertUnitTo(qty.value, qty.unit, recipeStd, target.unit, target.standard)
            : null;
        const displayValue = converted ? converted.value : qty.value;
        const displayFormat = converted ? converted.format : qty.format;
        const displayUnitOut = converted ? target.unit : qty.unit;
        const scaledText = formatQuantity(displayValue, displayFormat, scale, unicodeFractions);
        const newText = displayUnitOut
            ? `${scaledText} ${pluralizeUnit(displayUnitOut, displayedValue(displayValue, scale))}`
            : scaledText;

        // Try to associate with a raw match first (exact matchQuantities tokenisation).
        let match: { index: number; length: number } | null = null;
        for (let i = rawIdx; i < rawMatches.length; i++) {
            const candidate = rawMatches[i];
            if (normalizedText.slice(candidate.index!, candidate.index! + candidate.length) === qty.matchText) {
                rawIdx = i + 1;
                match = { index: candidate.index!, length: candidate.length };
                break;
            }
        }

        if (match === null) {
            // Fallback: locate the matchText as a standalone token in the raw
            // text, skipping positions that overlap a raw match.
            const fallbackIndex = findMatchText(normalizedText, rawMatches, qty.matchText, cursor);
            if (fallbackIndex === -1) {
                failures.push({
                    matchText: qty.matchText,
                    reason: "couldn't be found in the raw note text",
                });
                continue;
            }
            match = { index: fallbackIndex, length: qty.matchText.length };
        }

        cursor = match.index! + match.length;
        const startRaw = rawPos[match.index!];
        const endRaw = rawPos[match.index! + match.length];

        replacements.push({ startRaw, endRaw, newText });
    }

    if (failures.length > 0) {
        return { text: null, failures };
    }

    let result = rawText;
    for (let i = replacements.length - 1; i >= 0; i--) {
        const { startRaw, endRaw, newText } = replacements[i];
        result = result.slice(0, startRaw) + newText + result.slice(endRaw);
    }
    return { text: result, failures: [] };
}

export type TempUnit = "C" | "F";

/** The temperature unit displayed for a measurement standard. */
export function tempUnitForSystem(system: UnitSystem): TempUnit {
	return system === UnitSystem.METRIC ? "C" : "F";
}

/**
 * Convert a temperature `value` between Celsius and Fahrenheit. Temperatures
 * use an additive conversion rather than the multiplicative factors of
 * {@link convertUnitTo}, so they are handled separately from quantities.
 */
export function convertTempValue(value: Fraction, from: TempUnit, to: TempUnit): Fraction {
	if (from === to) return value;
	if (from === "C") return value.mul(9).div(5).add(32);
	return value.sub(32).mul(5).div(9);
}

/**
 * Round a temperature value to the nearest 5 degrees for display, matching
 * common oven conversion tables (e.g. 350°F → 175°C).
 */
export function formatTempValue(value: Fraction): string {
	const rounded = Math.round(value.valueOf() / 5) * 5;
	return String(rounded);
}

/**
 * Render converted temperature value(s) (already in `unit`) as display text.
 * Range values are joined with an en dash: "175–200°C".
 */
export function formatTemp(values: Fraction[], unit: TempUnit): string {
	const nums = values.map((v) => formatTempValue(v)).join("\u2013");
	return `${nums}\u00B0${unit}`;
}

export interface TempMatch {
	index: number;
	length: number;
	values: Fraction[];
	unit: TempUnit;
}

const TEMP_NUMBER = String.raw`-?\d+(?:\.\d+)?`;
const TEMP_UNIT = String.raw`(?:°\s*(?:Fahrenheit|Celsius|[FC])|degrees?\s+(?:Fahrenheit|Celsius|[FC]))\b`;

function parseTempUnit(u: string): TempUnit {
	return /C/i.test(u) ? "C" : "F";
}

/**
 * Match temperature tokens in a string. Supports the degree-symbol form
 * ("350°F", "180 °C", "350° Fahrenheit"), the word form ("350 degrees F",
 * "350 degrees Celsius"), negative values ("-18°C"), and ranges ("350-400°F",
 * "325–375°F"). A range is matched as a single token so both endpoints convert
 * together; anything matched as part of a range is excluded from single matches.
 */
export function matchTemperatures(str: string): TempMatch[] {
	const rangeRe = new RegExp(
		`(?<range1>${TEMP_NUMBER})\\s*[-\\u2013]\\s*(?<range2>${TEMP_NUMBER})\\s*(?<unit>${TEMP_UNIT})`,
		"igu",
	);
	const singleRe = new RegExp(`(?<number>${TEMP_NUMBER})\\s*(?<unit>${TEMP_UNIT})`, "igu");

	const ranges: TempMatch[] = [];
	for (const m of str.matchAll(rangeRe)) {
		ranges.push({
			index: m.index ?? 0,
			length: m[0].length,
			values: [new Fraction(m.groups!.range1), new Fraction(m.groups!.range2)],
			unit: parseTempUnit(m.groups!.unit),
		});
	}

	const singles: TempMatch[] = [];
	for (const m of str.matchAll(singleRe)) {
		const index = m.index ?? 0;
		const overlaps = ranges.some(
			(r) => index < r.index + r.length && r.index < index + m[0].length,
		);
		if (!overlaps) {
			singles.push({
				index,
				length: m[0].length,
				values: [new Fraction(m.groups!.number)],
				unit: parseTempUnit(m.groups!.unit),
			});
		}
	}

	return [...ranges, ...singles].sort((a, b) => a.index - b.index);
}

export interface BakeableTemperature {
	values: Fraction[];
	unit: TempUnit;
	unitOverride: string | null;
	matchText: string;
}

/**
 * Bake the currently displayed (unit-converted) temperatures into the raw
 * markdown text. Each temperature token is associated with its raw match in
 * document order, in the same manner as {@link bakeScaledQuantities}; ranges
 * are rewritten as a single token so both endpoints stay converted together.
 */
export function bakeScaledTemperatures(
	rawText: string,
	displayStandard: UnitSystem,
	temperatures: Array<BakeableTemperature>,
): BakeResult {
	const normalizedText = rawText.normalize("NFKD").replaceAll("\u2044", "/");
	const rawMatches = matchTemperatures(normalizedText);
	const rawPos = normToRawMap(rawText, normalizedText);

	const failures: Array<BakeFailure> = [];
	const replacements: Array<{ startRaw: number; endRaw: number; newText: string }> = [];
	let rawIdx = 0;
	let cursor = 0;

	for (const temp of temperatures) {
		const displayUnit: TempUnit = (temp.unitOverride as TempUnit) ?? tempUnitForSystem(displayStandard);
		const newText = formatTemp(
			temp.values.map((v) => convertTempValue(v, temp.unit, displayUnit)),
			displayUnit,
		);

		let match: { index: number; length: number } | null = null;
		for (let i = rawIdx; i < rawMatches.length; i++) {
			const candidate = rawMatches[i];
			if (normalizedText.slice(candidate.index, candidate.index + candidate.length) === temp.matchText) {
				rawIdx = i + 1;
				match = { index: candidate.index, length: candidate.length };
				break;
			}
		}

		if (match === null) {
			const fallbackIndex = findMatchText(normalizedText, rawMatches, temp.matchText, cursor);
			if (fallbackIndex === -1) {
				failures.push({
					matchText: temp.matchText,
					reason: "couldn't be found in the raw note text",
				});
				continue;
			}
			match = { index: fallbackIndex, length: temp.matchText.length };
		}

		cursor = match.index + match.length;
		const startRaw = rawPos[match.index];
		const endRaw = rawPos[match.index + match.length];

		replacements.push({ startRaw, endRaw, newText });
	}

	if (failures.length > 0) {
		return { text: null, failures };
	}

	let result = rawText;
	for (let i = replacements.length - 1; i >= 0; i--) {
		const { startRaw, endRaw, newText } = replacements[i];
		result = result.slice(0, startRaw) + newText + result.slice(endRaw);
	}
	return { text: result, failures: [] };
}

/**
 * Locate `matchText` in `normalizedText` as a standalone token, starting the
 * search at `fromIndex`. The match must not be immediately preceded by a
 * letter, digit or period, must not be immediately followed by a letter or
 * digit, and must not overlap any raw quantity match. Returns the character
 * index in `normalizedText`, or -1 if it can't be found.
 */
function findMatchText(
    normalizedText: string,
    rawMatches: Array<{ index: number | undefined; length: number }>,
    matchText: string,
    fromIndex: number,
): number {
    const escaped = matchText.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`(?<![\\p{L}\\p{Nd}.])${escaped}(?![\\p{L}\\p{Nd}])`, "gu");
    re.lastIndex = fromIndex;
    let m: RegExpExecArray | null;
    while ((m = re.exec(normalizedText)) !== null) {
        const idx = m.index;
        const overlapsRaw = rawMatches.some(
            (rm) =>
                rm.index !== undefined &&
                idx < rm.index + rm.length &&
                rm.index < idx + matchText.length,
        );
        if (!overlapsRaw) {
            return idx;
        }
    }
    return -1;
}
