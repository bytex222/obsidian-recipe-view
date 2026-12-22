import { describe, expect, beforeEach, test } from '@jest/globals';
import Fraction from "fraction.js";
import { reUnicodeFractions, matchQuantities, QtyFormatType, formatQuantity, DEFAULT_UNIT, getUnitSystem, convertUnit, convertUnitTo, getAlternates, getDefaultDisplay, resolveDisplayTarget, displayKey, displayLabel, pluralizeUnit, displayedValue, UnitSystem, bakeScaledQuantities, normToRawMap, setUnitConfig, CUP_SPOON_PRESETS, isValidUnitRegex } from './quantities'

beforeEach(() => {
    setUnitConfig({
        cupMl: CUP_SPOON_PRESETS[UnitSystem.METRIC].cupMl,
        tbspMl: CUP_SPOON_PRESETS[UnitSystem.METRIC].tbspMl,
        tspMl: CUP_SPOON_PRESETS[UnitSystem.METRIC].tspMl,
        useSingleCupSet: true,
        enabledSystems: [UnitSystem.METRIC, UnitSystem.IMPERIAL, UnitSystem.IMPERIAL_US],
    });
});

describe('re-unicoding fractions', () => {
    test('converts a lone fraction', () => {
        expect(reUnicodeFractions("1/2")).toBe("\u00B9\u2044\u2082");
    });
    test('converts a fraction in text', () => {
        expect(reUnicodeFractions("one half 1/2")).toBe("one half \u00B9\u2044\u2082");
    });
    test('converts two fractions in text', () => {
        expect(reUnicodeFractions("2/3 fractions 1/2")).toBe("\u00B2\u2044\u2083 fractions \u00B9\u2044\u2082");
    });
    test('converts multi-digit fractions in text', () => {
        expect(reUnicodeFractions("them: 3/100 us: 99/100"))
            .toBe("them: \u00B3\u2044\u2081\u2080\u2080 us: \u2079\u2079\u2044\u2081\u2080\u2080");
    });
    test('converts mixed numbers in text', () => {
        expect(reUnicodeFractions("them: 23 3/100"))
            .toBe("them: 23 \u00B3\u2044\u2081\u2080\u2080");
    });
});

const defaultUnitRegex = DEFAULT_UNIT;

describe('matching single quantities in strings', () => {
    test('matches a decimal number', () => {
        expect(matchQuantities("2.67", defaultUnitRegex))
            .toStrictEqual([{
                index: 0,
                length: 4,
                value: { value: new Fraction(267, 100), format: QtyFormatType.DECIMAL },
                unit: null,
            }]);
    });
    test('matches a fraction', () => {
        expect(matchQuantities("3/4", defaultUnitRegex))
            .toStrictEqual([{
                index: 0,
                length: 3,
                value: { value: new Fraction(3, 4), format: QtyFormatType.FRACTION },
                unit: null,
            }]);
    });
    test('matches integer with unit', () => {
        expect(matchQuantities("xxx 200g", defaultUnitRegex))
            .toStrictEqual([{
                index: 4,
                length: 4,
                value: { value: new Fraction(200, 1), format: QtyFormatType.DECIMAL },
                unit: "g",
            }]);
    });
    test('matches integer with unit, using custom regex', () => {
        expect(matchQuantities("цукини 200г", 'г'))
            .toStrictEqual([{
                index: 7,
                length: 4,
                value: { value: new Fraction(200, 1), format: QtyFormatType.DECIMAL },
                unit: "г",
            }]);
    });
    test('unit at start is retained', () => {
        expect(matchQuantities("200g of flour", defaultUnitRegex))
            .toStrictEqual([{
                index: 0,
                length: 4,
                value: { value: new Fraction(200, 1), format: QtyFormatType.DECIMAL },
                unit: "g",
            }]);
    });
    test('matches integer at start', () => {
        expect(matchQuantities("12 eggs", defaultUnitRegex))
            .toStrictEqual([{
                index: 0,
                length: 2,
                value: { value: new Fraction(12, 1), format: QtyFormatType.FRACTION },
                unit: null,
            }]);
    });
    test('matches ASCII fraction with unit', () => {
        expect(matchQuantities("xxx 1/2 cup", defaultUnitRegex))
            .toStrictEqual([{
                index: 4,
                length: 7,
                value: { value: new Fraction(1, 2), format: QtyFormatType.FRACTION },
                unit: "cup",
            }]);
    });
    test('matches ASCII fraction at start', () => {
        expect(matchQuantities("3/16 sprig", defaultUnitRegex))
            .toStrictEqual([{
                index: 0,
                length: 4,
                value: { value: new Fraction(3, 16), format: QtyFormatType.FRACTION },
                unit: null,
            }]);
    });
    test('matches normalised Unicode fraction with unit', () => {
        expect(matchQuantities("xxx \u00BD lb".normalize("NFKD").replace("\u2044", "/"), defaultUnitRegex))
            .toStrictEqual([{
                index: 4,
                length: 6,
                value: { value: new Fraction(1, 2), format: QtyFormatType.FRACTION },
                unit: "lb",
            }]);
    });
    test('matches normalised Unicode fraction at start', () => {
        expect(matchQuantities("\u2075\u2044\u2086 bunch".normalize("NFKD").replace("\u2044", "/"), defaultUnitRegex))
            .toStrictEqual([{
                index: 0,
                length: 3,
                value: { value: new Fraction(5, 6), format: QtyFormatType.FRACTION },
                unit: null,
            }]);
    });
    test('matches decimal with unit', () => {
        expect(matchQuantities("xxx 3.5L", defaultUnitRegex))
            .toStrictEqual([{
                index: 4,
                length: 4,
                value: { value: new Fraction(35, 10), format: QtyFormatType.DECIMAL },
                unit: "L",
            }]);
    });
    test('matches decimal at start', () => {
        expect(matchQuantities("1.92 something", defaultUnitRegex))
            .toStrictEqual([{
                index: 0,
                length: 4,
                value: { value: new Fraction(192, 100), format: QtyFormatType.DECIMAL },
                unit: null,
            }]);
    });
    test('matches mixed ASCII number with space with unit', () => {
        expect(matchQuantities("xxx 2 3/4 tablespoons", defaultUnitRegex))
            .toStrictEqual([{
                index: 4,
                length: 17,
                value: { value: new Fraction(11, 4), format: QtyFormatType.FRACTION },
                unit: "tablespoons",
            }]);
    });
    test('matches mixed ASCII number with space at start', () => {
        expect(matchQuantities("10 3/8 unitless", defaultUnitRegex))
            .toStrictEqual([{
                index: 0,
                length: 6,
                value: { value: new Fraction(83, 8), format: QtyFormatType.FRACTION },
                unit: null,
            }]);
    });
    test('matches mixed ASCII number with dash with unit', () => {
        expect(matchQuantities("xxx 2-3/4 tablespoons", defaultUnitRegex))
            .toStrictEqual([{
                index: 4,
                length: 17,
                value: { value: new Fraction(11, 4), format: QtyFormatType.FRACTION },
                unit: "tablespoons",
            }]);
    });
    test('matches mixed ASCII number with dash at start', () => {
        expect(matchQuantities("10-3/8 unitless", defaultUnitRegex))
            .toStrictEqual([{
                index: 0,
                length: 6,
                value: { value: new Fraction(83, 8), format: QtyFormatType.FRACTION },
                unit: null,
            }]);
    });
    test('matches mixed Unicode number with space with unit', () => {
        expect(matchQuantities("xxx 2 \u00BE tablespoons".normalize("NFKD").replace("\u2044", "/"), defaultUnitRegex))
            .toStrictEqual([{
                index: 4,
                length: 17,
                value: { value: new Fraction(11, 4), format: QtyFormatType.FRACTION },
                unit: "tablespoons",
            }]);
    });
    test('matches mixed Unicode number with space at start', () => {
        expect(matchQuantities("10 \u215C unitless".normalize("NFKD").replace("\u2044", "/"), defaultUnitRegex))
            .toStrictEqual([{
                index: 0,
                length: 6,
                value: { value: new Fraction(83, 8), format: QtyFormatType.FRACTION },
                unit: null,
            }]);
    });
    test('matches mixed Unicode number with dash with unit', () => {
        expect(matchQuantities("xxx 2-\u00BE tablespoons".normalize("NFKD").replace("\u2044", "/"), defaultUnitRegex))
            .toStrictEqual([{
                index: 4,
                length: 17,
                value: { value: new Fraction(11, 4), format: QtyFormatType.FRACTION },
                unit: "tablespoons",
            }]);
    });
    test('matches mixed Unicode number with dash at start', () => {
        expect(matchQuantities("10-\u215C unitless".normalize("NFKD").replace("\u2044", "/"), defaultUnitRegex))
            .toStrictEqual([{
                index: 0,
                length: 6,
                value: { value: new Fraction(83, 8), format: QtyFormatType.FRACTION },
                unit: null,
            }]);
    });
});

describe('matching multiple quantities in strings', () => {
    test('decimal and fraction together', () => {
        // https://github.com/lachholden/obsidian-recipe-view/issues/20
        expect(matchQuantities("1.5 g (¼ tsp) vanilla paste".normalize("NFKD").replace("\u2044", "/"), defaultUnitRegex))
            .toStrictEqual([
                {
                    index: 0,
                    length: 5,
                    value: { value: new Fraction(3, 2), format: QtyFormatType.DECIMAL },
                    unit: "g"
                },
                {
                    index: 7,
                    length: 7,
                    value: { value: new Fraction(1, 4), format: QtyFormatType.FRACTION },
                    unit: "tsp"
                }
            ]);
    });
    test('simple range', () => {
        expect(matchQuantities("1-2 eggs", defaultUnitRegex))
            .toStrictEqual([
                {
                    index: 0,
                    length: 1,
                    value: { value: new Fraction(1, 1), format: QtyFormatType.FRACTION },
                    unit: null
                },
                {
                    index: 2,
                    length: 1,
                    value: { value: new Fraction(2, 1), format: QtyFormatType.FRACTION },
                    unit: null
                }
            ]);
    });
    test('simple range with whitespace', () => {
        expect(matchQuantities("1 - 2 eggs", defaultUnitRegex))
            .toStrictEqual([
                {
                    index: 0,
                    length: 1,
                    value: { value: new Fraction(1, 1), format: QtyFormatType.FRACTION },
                    unit: null
                },
                {
                    index: 4,
                    length: 1,
                    value: { value: new Fraction(2, 1), format: QtyFormatType.FRACTION },
                    unit: null
                }
            ]);
    });
    test('simple range with unit', () => {
        expect(matchQuantities("1-2 tbsp salt", defaultUnitRegex))
            .toStrictEqual([
                {
                    index: 0,
                    length: 1,
                    value: { value: new Fraction(1, 1), format: QtyFormatType.FRACTION },
                    unit: null
                },
                {
                    index: 2,
                    length: 6,
                    value: { value: new Fraction(2, 1), format: QtyFormatType.FRACTION },
                    unit: "tbsp"
                }
            ]);
    });
});

describe('formatting scaled quantities', () => {
    test('decimal to fraction when close', () => {
        expect(
            formatQuantity(new Fraction("0.25"), QtyFormatType.DECIMAL, new Fraction("3.0"), false)
        ).toBe(
            "3/4"
        );
    });
    test('int to mixed fraction', () => {
        expect(
            formatQuantity(new Fraction("2"), QtyFormatType.DECIMAL, new Fraction("1.25"), false)
        ).toBe(
            "2 1/2"
        );
    });
    test('fraction to fraction exact', () => {
        expect(
            formatQuantity(new Fraction("1/3"), QtyFormatType.FRACTION, new Fraction("2"), false)
        ).toBe(
            "2/3"
        );
    });
    test('fraction to nearest eighth', () => {
        expect(
            formatQuantity(new Fraction("1/7"), QtyFormatType.FRACTION, new Fraction("2"), false)
        ).toBe(
            "1/4"
        );
    });
    test('fraction to fraction not rounding thirds', () => {
        expect(
            formatQuantity(new Fraction("1/6"), QtyFormatType.FRACTION, new Fraction("4"), false)
        ).toBe(
            "2/3"
        );
    });
    test('int to fraction', () => {
        expect(
            formatQuantity(new Fraction("3"), QtyFormatType.FRACTION, new Fraction("0.25"), false)
        ).toBe(
            "3/4"
        );
    });
    test('integer stays integer', () => {
        expect(
            formatQuantity(new Fraction("2"), QtyFormatType.FRACTION, new Fraction("1"), false)
        ).toBe(
            "2"
        );
    });
    test('decimal trimmed to 3 places', () => {
        expect(
            formatQuantity(new Fraction("0.0632"), QtyFormatType.DECIMAL, new Fraction("1"), false)
        ).toBe(
            "0.063"
        );
    });
    test('355 ml renders as 1.42 cups in the single-cup system', () => {
        const converted = convertUnit(new Fraction(355), "mL", UnitSystem.IMPERIAL);
        expect(converted).not.toBeNull();
        expect(formatQuantity(converted!.value, converted!.format, new Fraction(1), false)).toBe("1.42");
    });
});

describe('detecting unit systems', () => {
    test('universal and shared units return null', () => {
        expect(getUnitSystem("cup")).toBeNull();
        expect(getUnitSystem("cups")).toBeNull();
        expect(getUnitSystem("tbsp")).toBeNull();
        expect(getUnitSystem("tablespoon")).toBeNull();
        expect(getUnitSystem("tablespoons")).toBeNull();
        expect(getUnitSystem("tsp")).toBeNull();
        expect(getUnitSystem("teaspoon")).toBeNull();
        expect(getUnitSystem("teaspoons")).toBeNull();
        expect(getUnitSystem("fl oz")).toBeNull();
    });
    test('stick is imperial', () => {
        expect(getUnitSystem("stick")).toBe(UnitSystem.IMPERIAL);
        expect(getUnitSystem("sticks")).toBe(UnitSystem.IMPERIAL);
    });
    test('imperial mass units', () => {
        expect(getUnitSystem("oz")).toBe(UnitSystem.IMPERIAL);
        expect(getUnitSystem("oz.")).toBe(UnitSystem.IMPERIAL);
        expect(getUnitSystem("ounce")).toBe(UnitSystem.IMPERIAL);
        expect(getUnitSystem("ounces")).toBe(UnitSystem.IMPERIAL);
        expect(getUnitSystem("lb")).toBe(UnitSystem.IMPERIAL);
        expect(getUnitSystem("lb.")).toBe(UnitSystem.IMPERIAL);
        expect(getUnitSystem("lbs")).toBe(UnitSystem.IMPERIAL);
        expect(getUnitSystem("pound")).toBe(UnitSystem.IMPERIAL);
        expect(getUnitSystem("pounds")).toBe(UnitSystem.IMPERIAL);
    });
    test('metric volume units', () => {
        expect(getUnitSystem("mL")).toBe(UnitSystem.METRIC);
        expect(getUnitSystem("mLs")).toBe(UnitSystem.METRIC);
        expect(getUnitSystem("millilitre")).toBe(UnitSystem.METRIC);
        expect(getUnitSystem("milliliters")).toBe(UnitSystem.METRIC);
        expect(getUnitSystem("L")).toBe(UnitSystem.METRIC);
        expect(getUnitSystem("Ls")).toBe(UnitSystem.METRIC);
        expect(getUnitSystem("litre")).toBe(UnitSystem.METRIC);
        expect(getUnitSystem("liters")).toBe(UnitSystem.METRIC);
    });
    test('metric mass units', () => {
        expect(getUnitSystem("g")).toBe(UnitSystem.METRIC);
        expect(getUnitSystem("gram")).toBe(UnitSystem.METRIC);
        expect(getUnitSystem("grams")).toBe(UnitSystem.METRIC);
        expect(getUnitSystem("kg")).toBe(UnitSystem.METRIC);
        expect(getUnitSystem("kilogram")).toBe(UnitSystem.METRIC);
        expect(getUnitSystem("kilograms")).toBe(UnitSystem.METRIC);
    });
    test('unconvertible units return null', () => {
        expect(getUnitSystem("eggs")).toBeNull();
        expect(getUnitSystem("cloves")).toBeNull();
        expect(getUnitSystem("sprig")).toBeNull();
        expect(getUnitSystem("pinch")).toBeNull();
    });
});

describe('converting units', () => {
    test('metric cup to mL', () => {
        const result = convertUnitTo(new Fraction(1), "cup", UnitSystem.METRIC, "mL", UnitSystem.METRIC);
        expect(result).not.toBeNull();
        expect(result!.value.valueOf()).toBeCloseTo(250, 0);
    });
    test('imperial cup to mL uses the single global cup size', () => {
        const result = convertUnitTo(new Fraction(1), "cups", UnitSystem.IMPERIAL, "mL", UnitSystem.IMPERIAL);
        expect(result).not.toBeNull();
        expect(result!.value.valueOf()).toBeCloseTo(250, 0);
    });
    test('metric tbsp to mL', () => {
        const result = convertUnitTo(new Fraction(1), "tbsp", UnitSystem.METRIC, "mL", UnitSystem.METRIC);
        expect(result).not.toBeNull();
        expect(result!.value.valueOf()).toBeCloseTo(15, 0);
    });
    test('metric tsp to mL', () => {
        const result = convertUnitTo(new Fraction(1), "tsp", UnitSystem.METRIC, "mL", UnitSystem.METRIC);
        expect(result).not.toBeNull();
        expect(result!.value.valueOf()).toBeCloseTo(5, 0);
    });
    test('metric cup to imperial cups is 1:1 with the single cup set', () => {
        const result = convertUnitTo(new Fraction(1), "cups", UnitSystem.METRIC, "cups", UnitSystem.IMPERIAL);
        expect(result).not.toBeNull();
        expect(result!.value.valueOf()).toBeCloseTo(1, 1);
    });
    test('fl oz to mL', () => {
        const result = convertUnit(new Fraction(1), "fl oz", UnitSystem.METRIC);
        expect(result).not.toBeNull();
        expect(result!.unit).toBe("mL");
        expect(result!.value.valueOf()).toBeCloseTo(29.574, 1);
    });
    test('stick to mL', () => {
        const result = convertUnit(new Fraction(1), "stick", UnitSystem.METRIC);
        expect(result).not.toBeNull();
        expect(result!.unit).toBe("mL");
        expect(result!.value.valueOf()).toBeCloseTo(118.291, 1);
    });
    test('oz to g', () => {
        const result = convertUnit(new Fraction(1), "oz", UnitSystem.METRIC);
        expect(result).not.toBeNull();
        expect(result!.unit).toBe("g");
        expect(result!.value.valueOf()).toBeCloseTo(28.3495, 1);
    });
    test('lb to g', () => {
        const result = convertUnit(new Fraction(1), "lb", UnitSystem.METRIC);
        expect(result).not.toBeNull();
        expect(result!.unit).toBe("g");
        expect(result!.value.valueOf()).toBeCloseTo(453.592, 1);
    });
    test('mL to cups by default', () => {
        const result = convertUnit(new Fraction(355), "mL", UnitSystem.IMPERIAL);
        expect(result).not.toBeNull();
        expect(result!.unit).toBe("cups");
        expect(result!.value.valueOf()).toBeCloseTo(1.42, 1);
    });
    test('mL to fl oz when preferred uses the imperial fl oz', () => {
        const result = convertUnit(new Fraction(100), "mL", UnitSystem.IMPERIAL, "fl oz");
        expect(result).not.toBeNull();
        expect(result!.unit).toBe("fl oz");
        expect(result!.value.valueOf()).toBeCloseTo(3.52, 1);
    });
    test('L to cups', () => {
        const result = convertUnit(new Fraction(1), "L", UnitSystem.IMPERIAL);
        expect(result).not.toBeNull();
        expect(result!.unit).toBe("cups");
        expect(result!.format).toBe(QtyFormatType.FRACTION);
        expect(result!.value.valueOf()).toBeCloseTo(4, 1);
    });
    test('g to oz', () => {
        const result = convertUnit(new Fraction(100), "g", UnitSystem.IMPERIAL);
        expect(result).not.toBeNull();
        expect(result!.unit).toBe("oz");
        expect(result!.value.valueOf()).toBeCloseTo(3.5274, 1);
    });
    test('kg to lb', () => {
        const result = convertUnit(new Fraction(1), "kg", UnitSystem.IMPERIAL);
        expect(result).not.toBeNull();
        expect(result!.unit).toBe("lb");
        expect(result!.value.valueOf()).toBeCloseTo(2.20462, 1);
    });
    test('returns null when already in target system', () => {
        expect(convertUnit(new Fraction(1), "cup", UnitSystem.IMPERIAL)).toBeNull();
        expect(convertUnit(new Fraction(1), "mL", UnitSystem.METRIC)).toBeNull();
        expect(convertUnit(new Fraction(1), "g", UnitSystem.METRIC)).toBeNull();
        expect(convertUnit(new Fraction(1), "oz", UnitSystem.IMPERIAL)).toBeNull();
        expect(convertUnit(new Fraction(1), "tbsp", UnitSystem.METRIC)).toBeNull();
    });
    test('returns null for unconvertible units', () => {
        expect(convertUnit(new Fraction(2), "eggs", UnitSystem.METRIC)).toBeNull();
        expect(convertUnit(new Fraction(3), "cloves", UnitSystem.IMPERIAL)).toBeNull();
    });
});

describe('unit cycles and defaults', () => {
    test('volume cycle starts with cups/tbsp/tsp then metric then imperial systems', () => {
        expect(getAlternates("volume", UnitSystem.METRIC).map(displayKey)).toEqual([
            "cups:metric",
            "tbsp:metric",
            "tsp:metric",
            "mL:metric",
            "L:metric",
            "fl oz:imperial",
            "fl oz:imperial_us",
        ]);
    });
    test('volume cycle tags cups/spoons with the display standard', () => {
        expect(getAlternates("volume", UnitSystem.IMPERIAL).map(displayKey)).toEqual([
            "cups:imperial",
            "tbsp:imperial",
            "tsp:imperial",
            "mL:metric",
            "L:metric",
            "fl oz:imperial",
            "fl oz:imperial_us",
        ]);
    });
    test('mass cycle spans metric then imperial systems', () => {
        expect(getAlternates("mass").map(displayKey)).toEqual([
            "g:metric",
            "kg:metric",
            "oz:imperial",
            "lb:imperial",
            "oz:imperial_us",
            "lb:imperial_us",
        ]);
    });
    test('volume cycle keeps cups/tbsp/tsp and filters systems', () => {
        setUnitConfig({
            cupMl: 250,
            tbspMl: 15,
            tspMl: 5,
            useSingleCupSet: true,
            enabledSystems: [UnitSystem.METRIC],
        });
        expect(getAlternates("volume", UnitSystem.METRIC).map(displayKey)).toEqual([
            "cups:metric",
            "tbsp:metric",
            "tsp:metric",
            "mL:metric",
            "L:metric",
        ]);
        expect(getAlternates("mass").map(displayKey)).toEqual([
            "g:metric",
            "kg:metric",
        ]);
    });
    test('default display for mL in imperial is cups', () => {
        expect(getDefaultDisplay("mL", UnitSystem.IMPERIAL)).toEqual({ unit: "cups", standard: UnitSystem.IMPERIAL });
    });
    test('default display for fl oz in metric is mL', () => {
        expect(getDefaultDisplay("fl oz", UnitSystem.METRIC)).toEqual({ unit: "mL", standard: UnitSystem.METRIC });
    });
    test('default display keeps native metric units', () => {
        expect(getDefaultDisplay("tbsp", UnitSystem.METRIC)).toEqual({ unit: "tbsp", standard: UnitSystem.METRIC });
        expect(getDefaultDisplay("mL", UnitSystem.METRIC)).toEqual({ unit: "mL", standard: UnitSystem.METRIC });
    });
    test('default display for kg in imperial is lb', () => {
        expect(getDefaultDisplay("kg", UnitSystem.IMPERIAL)).toEqual({ unit: "lb", standard: UnitSystem.IMPERIAL });
    });
    test('default display falls back to an enabled system', () => {
        setUnitConfig({
            cupMl: 250,
            tbspMl: 15,
            tspMl: 5,
            useSingleCupSet: true,
            enabledSystems: [UnitSystem.IMPERIAL],
        });
        expect(getDefaultDisplay("mL", UnitSystem.METRIC)).toEqual({ unit: "cups", standard: UnitSystem.IMPERIAL });
    });
    test('cups/tbsp/tsp are unlabelled and imperial-family units carry a suffix', () => {
        expect(displayLabel({ unit: "cups", standard: UnitSystem.IMPERIAL })).toBe("cups");
        expect(displayLabel({ unit: "tbsp", standard: UnitSystem.IMPERIAL_US })).toBe("tbsp");
        expect(displayLabel({ unit: "mL", standard: UnitSystem.METRIC })).toBe("mL");
        expect(displayLabel({ unit: "fl oz", standard: UnitSystem.IMPERIAL })).toBe("fl oz (Imperial)");
        expect(displayLabel({ unit: "fl oz", standard: UnitSystem.IMPERIAL_US })).toBe("fl oz (US)");
        expect(displayLabel({ unit: "oz", standard: UnitSystem.IMPERIAL_US })).toBe("oz (US)");
    });
    test('as-written units are shown verbatim without a system qualifier', () => {
        expect(displayLabel({ unit: "mL", standard: UnitSystem.IMPERIAL_US, asWritten: true })).toBe("mL");
        expect(displayLabel({ unit: "g", standard: UnitSystem.IMPERIAL, asWritten: true })).toBe("g");
        expect(displayLabel({ unit: "oz", standard: UnitSystem.IMPERIAL_US, asWritten: true })).toBe("oz");
        expect(displayLabel({ unit: "fl oz", standard: UnitSystem.IMPERIAL_US, asWritten: true })).toBe("fl oz");
        expect(displayLabel({ unit: "cups", standard: UnitSystem.IMPERIAL, asWritten: true })).toBe("cups");
    });
});

describe('mapping normalised offsets to raw offsets', () => {
    test('maps identical ASCII strings', () => {
        const raw = "100 g sugar";
        const norm = raw.normalize("NFKD").replaceAll("\u2044", "/");
        // 11 chars plus a trailing entry for the raw length
        expect(normToRawMap(raw, norm)).toStrictEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    });
    test('maps a unicode fraction that expands in the normalised form', () => {
        const raw = "a\u00BDb"; // a½b
        const norm = raw.normalize("NFKD").replaceAll("\u2044", "/");
        expect(raw).toBe("a\u00BDb");
        expect(norm).toBe("a1/2b");
        // a:0, 1:1, /:1, 2:1, b:2 -> [0,1,1,1,2] plus trailing raw length
        expect(normToRawMap(raw, norm)).toStrictEqual([0, 1, 1, 1, 2, 3]);
    });
});

describe('baking scaled quantities into markdown', () => {
    test('scales integer quantities', () => {
        const raw = "100 g sugar";
        const quantities = [{
            value: new Fraction(100),
            format: QtyFormatType.DECIMAL,
            unit: "g",
            unitOverride: null,
            matchText: "100 g",
        }];
        const result = bakeScaledQuantities(raw, DEFAULT_UNIT, new Fraction("2"), false, UnitSystem.METRIC, quantities);
        expect(result.text).toBe("200 g sugar");
    });
    test('scales a fraction quantity', () => {
        const raw = "1/2 L milk";
        const quantities = [{
            value: new Fraction(1, 2),
            format: QtyFormatType.FRACTION,
            unit: "L",
            unitOverride: null,
            matchText: "1/2 L",
        }];
        const result = bakeScaledQuantities(raw, DEFAULT_UNIT, new Fraction("2"), false, UnitSystem.METRIC, quantities);
        expect(result.text).toBe("1 L milk");
    });
    test('scales a unicode fraction quantity in the raw text', () => {
        const raw = "\u00BD teaspoon salt"; // ½ teaspoon salt
        const quantities = [{
            value: new Fraction(1, 2),
            format: QtyFormatType.FRACTION,
            unit: "teaspoon",
            unitOverride: null,
            matchText: "1/2 teaspoon",
        }];
        const result = bakeScaledQuantities(raw, DEFAULT_UNIT, new Fraction("2"), true, UnitSystem.IMPERIAL, quantities);
        expect(result.text).toBe("1 teaspoon salt");
    });
    test('scales multiple quantities', () => {
        const raw = "100 g sugar\n2 L milk";
        const quantities = [
            { value: new Fraction(100), format: QtyFormatType.DECIMAL, unit: "g", unitOverride: null, matchText: "100 g" },
            { value: new Fraction(2), format: QtyFormatType.FRACTION, unit: "L", unitOverride: null, matchText: "2 L" },
        ];
        const result = bakeScaledQuantities(raw, DEFAULT_UNIT, new Fraction("3"), false, UnitSystem.METRIC, quantities);
        expect(result.text).toBe("300 g sugar\n6 L milk");
    });
    test('keeps native metric units when scaling', () => {
        const raw = "1 cup milk";
        const quantities = [{
            value: new Fraction(1),
            format: QtyFormatType.FRACTION,
            unit: "cup",
            unitOverride: null,
            matchText: "1 cup",
        }];
        const result = bakeScaledQuantities(raw, DEFAULT_UNIT, new Fraction("2"), false, UnitSystem.METRIC, quantities);
        expect(result.text).toBe("2 cups milk");
    });
    test('applies a per-ingredient unit override', () => {
        const raw = "100 g sugar";
        const quantities = [{
            value: new Fraction(100),
            format: QtyFormatType.DECIMAL,
            unit: "g",
            unitOverride: "oz:imperial",
            matchText: "100 g",
        }];
        const result = bakeScaledQuantities(raw, DEFAULT_UNIT, new Fraction(1), false, UnitSystem.METRIC, quantities);
        expect(result.text).toBe("3 1/2 oz sugar");
    });
    test('bakes to the displayed imperial cups using the single-cup set', () => {
        const raw = "355 ml water";
        const quantities = [{
            value: new Fraction(355),
            format: QtyFormatType.DECIMAL,
            unit: "ml",
            unitOverride: null,
            matchText: "355 ml",
        }];
        const result = bakeScaledQuantities(raw, DEFAULT_UNIT, new Fraction(1), false, UnitSystem.IMPERIAL, quantities, UnitSystem.METRIC);
        expect(result.text).toBe("1.42 cups water");
    });
    test('interprets note cups per the recipe standard when baking', () => {
        const raw = "1 cup milk";
        const quantities = [{
            value: new Fraction(1),
            format: QtyFormatType.FRACTION,
            unit: "cup",
            unitOverride: null,
            matchText: "1 cup",
        }];
        const result = bakeScaledQuantities(raw, DEFAULT_UNIT, new Fraction(1), false, UnitSystem.IMPERIAL, quantities, UnitSystem.IMPERIAL);
        expect(result.text).toBe("1 cup milk");
    });
    test('metric-recipe cup stays 1 cup when baking in imperial (single cup set)', () => {
        const raw = "1 cup milk";
        const quantities = [{
            value: new Fraction(1),
            format: QtyFormatType.FRACTION,
            unit: "cup",
            unitOverride: null,
            matchText: "1 cup",
        }];
        const result = bakeScaledQuantities(raw, DEFAULT_UNIT, new Fraction(1), false, UnitSystem.IMPERIAL, quantities, UnitSystem.METRIC);
        expect(result.text).toBe("1 cup milk");
    });
    test('leaves text unchanged when no quantities were parsed', () => {
        const raw = "100 g sugar";
        const quantities: Array<{ value: Fraction; format: QtyFormatType; unit: string | null; unitOverride: string | null; matchText: string }> = [];
        const result = bakeScaledQuantities(raw, DEFAULT_UNIT, new Fraction(1), false, UnitSystem.METRIC, quantities);
        expect(result.text).toBe(raw);
        expect(result.failures).toHaveLength(0);
    });
    test('ignores extra raw quantities such as frontmatter', () => {
        const raw = "---\nservings: 4\n---\n100 g sugar";
        const quantities = [{
            value: new Fraction(100),
            format: QtyFormatType.DECIMAL,
            unit: "g",
            unitOverride: null,
            matchText: "100 g",
        }];
        const result = bakeScaledQuantities(raw, DEFAULT_UNIT, new Fraction("2"), false, UnitSystem.METRIC, quantities);
        expect(result.text).toBe("---\nservings: 4\n---\n200 g sugar");
    });
    test('ignores quantities in excluded spans (e.g. data-qty-no-parse)', () => {
        const raw = "2 cups extra\n100 g sugar";
        const quantities = [{
            value: new Fraction(100),
            format: QtyFormatType.DECIMAL,
            unit: "g",
            unitOverride: null,
            matchText: "100 g",
        }];
        const result = bakeScaledQuantities(raw, DEFAULT_UNIT, new Fraction("2"), false, UnitSystem.METRIC, quantities);
        expect(result.text).toBe("2 cups extra\n200 g sugar");
    });
    test('locates a bare mid-line number such as 3 cloves garlic', () => {
        const raw = "- 1 lb bone-in chicken thighs\n- 2 cups crushed tomatoes\n- 3 cloves garlic";
        const quantities = [
            { value: new Fraction(1), format: QtyFormatType.FRACTION, unit: "lb", unitOverride: null, matchText: "1 lb" },
            { value: new Fraction(2), format: QtyFormatType.FRACTION, unit: "cups", unitOverride: null, matchText: "2 cups" },
            { value: new Fraction(3), format: QtyFormatType.FRACTION, unit: null, unitOverride: null, matchText: "3" },
        ];
        const result = bakeScaledQuantities(raw, DEFAULT_UNIT, new Fraction("2"), false, UnitSystem.IMPERIAL, quantities);
        expect(result.text).toBe("- 2 lb bone-in chicken thighs\n- 4 cups crushed tomatoes\n- 6 cloves garlic");
    });
    test('fallback does not bind to a number inside another raw match', () => {
        const raw = "3 cups extra\n- 3 cloves garlic";
        const quantities = [
            { value: new Fraction(3), format: QtyFormatType.FRACTION, unit: null, unitOverride: null, matchText: "3" },
        ];
        const result = bakeScaledQuantities(raw, DEFAULT_UNIT, new Fraction("2"), false, UnitSystem.IMPERIAL, quantities);
        expect(result.text).toBe("3 cups extra\n- 6 cloves garlic");
    });
    test('reports failures when a parsed quantity cannot be located', () => {
        const raw = "100 g sugar";
        const quantities = [
            {
                value: new Fraction(100),
                format: QtyFormatType.DECIMAL,
                unit: "g",
                unitOverride: null,
                matchText: "100 g",
            },
            {
                value: new Fraction(1),
                format: QtyFormatType.FRACTION,
                unit: "kg",
                unitOverride: null,
                matchText: "1 kg flour",
            },
        ];
        const result = bakeScaledQuantities(raw, DEFAULT_UNIT, new Fraction("2"), false, UnitSystem.METRIC, quantities);
        expect(result.text).toBeNull();
        expect(result.failures).toHaveLength(1);
        expect(result.failures[0].matchText).toBe("1 kg flour");
    });
    test('leaves unconvertible unitless quantities unscaled when scale is 1', () => {
        const raw = "2 eggs";
        const quantities = [{
            value: new Fraction(2),
            format: QtyFormatType.FRACTION,
            unit: null,
            unitOverride: null,
            matchText: "2",
        }];
        const result = bakeScaledQuantities(raw, DEFAULT_UNIT, new Fraction(1), false, UnitSystem.METRIC, quantities);
        expect(result.text).toBe("2 eggs");
    });
});

describe('per-unit cup sizes', () => {
    test('disables the single cup set: each system uses its fixed preset', () => {
        setUnitConfig({
            cupMl: 250,
            tbspMl: 15,
            tspMl: 5,
            useSingleCupSet: false,
            enabledSystems: [UnitSystem.METRIC, UnitSystem.IMPERIAL, UnitSystem.IMPERIAL_US],
        });
        const metric = convertUnitTo(new Fraction(1), "cups", UnitSystem.METRIC, "mL", UnitSystem.METRIC)!;
        expect(metric.value.valueOf()).toBeCloseTo(CUP_SPOON_PRESETS[UnitSystem.METRIC].cupMl, 1);
        const imperial = convertUnitTo(new Fraction(1), "cups", UnitSystem.IMPERIAL, "mL", UnitSystem.IMPERIAL)!;
        expect(imperial.value.valueOf()).toBeCloseTo(CUP_SPOON_PRESETS[UnitSystem.IMPERIAL].cupMl, 1);
        const us = convertUnitTo(new Fraction(1), "cups", UnitSystem.IMPERIAL_US, "mL", UnitSystem.IMPERIAL_US)!;
        expect(us.value.valueOf()).toBeCloseTo(CUP_SPOON_PRESETS[UnitSystem.IMPERIAL_US].cupMl, 1);
    });
    test('per-unit imperial spoons differ from metric spoons', () => {
        setUnitConfig({
            cupMl: 250,
            tbspMl: 15,
            tspMl: 5,
            useSingleCupSet: false,
            enabledSystems: [UnitSystem.METRIC, UnitSystem.IMPERIAL],
        });
        const tbsp = convertUnitTo(new Fraction(1), "tbsp", UnitSystem.IMPERIAL, "mL", UnitSystem.IMPERIAL)!;
        expect(tbsp.value.valueOf()).toBeCloseTo(17.76, 1);
        const tsp = convertUnitTo(new Fraction(1), "tsp", UnitSystem.IMPERIAL, "mL", UnitSystem.IMPERIAL)!;
        expect(tsp.value.valueOf()).toBeCloseTo(5.92, 1);
    });
    test('imperial fl oz is the UK value and imperial US is the US value', () => {
        setUnitConfig({
            cupMl: 250,
            tbspMl: 15,
            tspMl: 5,
            useSingleCupSet: true,
            enabledSystems: [UnitSystem.METRIC, UnitSystem.IMPERIAL, UnitSystem.IMPERIAL_US],
        });
        const uk = convertUnitTo(new Fraction(1), "fl oz", UnitSystem.IMPERIAL, "mL", UnitSystem.IMPERIAL)!;
        expect(uk.value.valueOf()).toBeCloseTo(28.41, 1);
        const us = convertUnitTo(new Fraction(1), "fl oz", UnitSystem.IMPERIAL_US, "mL", UnitSystem.IMPERIAL_US)!;
        expect(us.value.valueOf()).toBeCloseTo(29.574, 1);
    });
    test('single-cup mode uses the configured cup size for every system', () => {
        setUnitConfig({
            cupMl: 300,
            tbspMl: 20,
            tspMl: 6,
            useSingleCupSet: true,
            enabledSystems: [UnitSystem.METRIC, UnitSystem.IMPERIAL, UnitSystem.IMPERIAL_US],
        });
        for (const system of [UnitSystem.METRIC, UnitSystem.IMPERIAL, UnitSystem.IMPERIAL_US]) {
            const cup = convertUnitTo(new Fraction(1), "cups", system, "mL", system)!;
            expect(cup.value.valueOf()).toBeCloseTo(300, 0);
        }
    });
});

describe('as-written (mixed) display', () => {
    test('resolveDisplayTarget keeps the original unit in mixed mode', () => {
        expect(resolveDisplayTarget("mL", null, "mixed", UnitSystem.IMPERIAL)).toEqual({ unit: "mL", standard: UnitSystem.IMPERIAL, asWritten: true });
        expect(resolveDisplayTarget("oz", null, "mixed", UnitSystem.METRIC)).toEqual({ unit: "oz", standard: UnitSystem.METRIC, asWritten: true });
    });
    test('resolveDisplayTarget normalises to a concrete system', () => {
        expect(resolveDisplayTarget("oz", null, UnitSystem.METRIC, UnitSystem.METRIC)).toEqual({ unit: "g", standard: UnitSystem.METRIC });
    });
    test('resolveDisplayTarget lets an override win', () => {
        expect(resolveDisplayTarget("g", "oz:imperial", "mixed", UnitSystem.METRIC)).toEqual({ unit: "oz", standard: UnitSystem.IMPERIAL });
    });
    test('bakes mixed units as written while scaling', () => {
        const raw = "200 mL milk\n8 oz chocolate";
        const quantities = [
            { value: new Fraction(200), format: QtyFormatType.DECIMAL, unit: "mL", unitOverride: null, matchText: "200 mL" },
            { value: new Fraction(8), format: QtyFormatType.DECIMAL, unit: "oz", unitOverride: null, matchText: "8 oz" },
        ];
        const result = bakeScaledQuantities(raw, DEFAULT_UNIT, new Fraction("2"), false, "mixed", quantities, UnitSystem.METRIC);
        expect(result.text).toBe("400 mL milk\n16 oz chocolate");
    });
    test('a concrete system converts all baked units', () => {
        const raw = "200 mL milk\n8 oz chocolate";
        const quantities = [
            { value: new Fraction(200), format: QtyFormatType.DECIMAL, unit: "mL", unitOverride: null, matchText: "200 mL" },
            { value: new Fraction(8), format: QtyFormatType.DECIMAL, unit: "oz", unitOverride: null, matchText: "8 oz" },
        ];
        const result = bakeScaledQuantities(raw, DEFAULT_UNIT, new Fraction("1"), false, UnitSystem.METRIC, quantities, UnitSystem.METRIC);
        expect(result.text).toBe("200 mL milk\n226.796 g chocolate");
    });
});
describe('pluralizeUnit', () => {
    test('singular for amounts up to 1, plural above', () => {
        expect(pluralizeUnit("cups", new Fraction(1))).toBe("cup");
        expect(pluralizeUnit("cups", new Fraction(1, 2))).toBe("cup");
        expect(pluralizeUnit("cups", new Fraction(3, 2))).toBe("cups");
        expect(pluralizeUnit("stick", new Fraction(2))).toBe("sticks");
        expect(pluralizeUnit("stick", new Fraction(1))).toBe("stick");
        expect(pluralizeUnit("cup", new Fraction(0))).toBe("cups");
    });
    test('handles units as written in the note', () => {
        expect(pluralizeUnit("tablespoon", new Fraction(2))).toBe("tablespoons");
        expect(pluralizeUnit("Teaspoons", new Fraction(1))).toBe("Teaspoon");
        expect(pluralizeUnit("kilograms", new Fraction(1))).toBe("kilogram");
        expect(pluralizeUnit("fluid ounce", new Fraction(4))).toBe("fluid ounces");
        expect(pluralizeUnit("millilitre", new Fraction(250))).toBe("millilitres");
        expect(pluralizeUnit("CUP", new Fraction(2))).toBe("CUPS");
    });
    test('leaves abbreviations and unknown units unchanged', () => {
        for (const u of ["tbsp", "tsp", "mL", "L", "g", "kg", "oz", "fl oz", "lb", "cloves"]) {
            expect(pluralizeUnit(u, new Fraction(1))).toBe(u);
            expect(pluralizeUnit(u, new Fraction(3))).toBe(u);
        }
    });
    test('displayLabel pluralises using the displayed quantity', () => {
        expect(displayLabel({ unit: "cups", standard: UnitSystem.METRIC }, new Fraction(1))).toBe("cup");
        expect(displayLabel({ unit: "stick", standard: UnitSystem.IMPERIAL }, new Fraction(2))).toBe("sticks (Imperial)");
    });
    test('displayedValue reflects scaling and rounding', () => {
        expect(displayedValue(new Fraction(1, 2), new Fraction(2)).equals(1)).toBe(true);
        expect(displayedValue(new Fraction(1), new Fraction(3, 2)).equals(new Fraction(3, 2))).toBe(true);
    });
});

describe('bake pluralisation', () => {
    test('scaling an as-written unit up pluralises it', () => {
        const raw = "1 cup milk";
        const quantities = [{ value: new Fraction(1), format: QtyFormatType.FRACTION, unit: "cup", unitOverride: null, matchText: "1 cup" }];
        const result = bakeScaledQuantities(raw, DEFAULT_UNIT, new Fraction(2), false, "mixed", quantities, UnitSystem.METRIC);
        expect(result.text).toBe("2 cups milk");
    });
    test('scaling down singularises it', () => {
        const raw = "2 sticks butter";
        const quantities = [{ value: new Fraction(2), format: QtyFormatType.FRACTION, unit: "sticks", unitOverride: null, matchText: "2 sticks" }];
        const result = bakeScaledQuantities(raw, DEFAULT_UNIT, new Fraction(1, 2), false, "mixed", quantities, UnitSystem.IMPERIAL);
        expect(result.text).toBe("1 stick butter");
    });
});

describe('validating the units regex', () => {
    test('accepts the default and simple alternations', () => {
        expect(isValidUnitRegex(DEFAULT_UNIT)).toBe(true);
        expect(isValidUnitRegex('tsp|tbsp|g')).toBe(true);
    });

    test('rejects broken, empty and empty-matching patterns', () => {
        expect(isValidUnitRegex('(cup')).toBe(false);
        expect(isValidUnitRegex('')).toBe(false);
        expect(isValidUnitRegex('g?')).toBe(false);
        expect(isValidUnitRegex('\\q')).toBe(false); // invalid escape under the u flag
    });
});
