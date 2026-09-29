import { describe, expect, test } from '@jest/globals';
import Fraction from "fraction.js";
import {
    UnitSystem,
    matchTemperatures,
    convertTempValue,
    formatTempValue,
    formatTemp,
    tempUnitForSystem,
    bakeScaledTemperatures,
} from './quantities'

describe('matching temperatures', () => {
    test('matches degree symbol form', () => {
        expect(matchTemperatures("350°F")).toStrictEqual([{
            index: 0,
            length: 5,
            values: [new Fraction(350)],
            unit: "F",
        }]);
    });
    test('matches degree symbol with spaces', () => {
        expect(matchTemperatures("Preheat to 180 °C")).toStrictEqual([{
            index: 11,
            length: 6,
            values: [new Fraction(180)],
            unit: "C",
        }]);
    });
    test('matches degree symbol with word units', () => {
        expect(matchTemperatures("350° Fahrenheit")).toStrictEqual([{
            index: 0,
            length: 15,
            values: [new Fraction(350)],
            unit: "F",
        }]);
    });
    test('matches the word "degrees" form', () => {
        expect(matchTemperatures("350 degrees F")).toStrictEqual([{
            index: 0,
            length: 13,
            values: [new Fraction(350)],
            unit: "F",
        }]);
    });
    test('matches the word "degrees Celsius" form', () => {
        expect(matchTemperatures("350 degrees Celsius")).toStrictEqual([{
            index: 0,
            length: 19,
            values: [new Fraction(350)],
            unit: "C",
        }]);
    });
    test('matches a range with a hyphen as a single token', () => {
        expect(matchTemperatures("Bake at 350-400°F.")).toStrictEqual([{
            index: 8,
            length: 9,
            values: [new Fraction(350), new Fraction(400)],
            unit: "F",
        }]);
    });
    test('matches a range with an en dash as a single token', () => {
        expect(matchTemperatures("Bake at 325–375°F.")).toStrictEqual([{
            index: 8,
            length: 9,
            values: [new Fraction(325), new Fraction(375)],
            unit: "F",
        }]);
    });
    test('matches negative temperatures', () => {
        expect(matchTemperatures("Freeze at -18°C")).toStrictEqual([{
            index: 10,
            length: 5,
            values: [new Fraction(-18)],
            unit: "C",
        }]);
    });
    test('matches multiple temperatures', () => {
        expect(matchTemperatures("100°C to 110°C")).toStrictEqual([
            { index: 0, length: 5, values: [new Fraction(100)], unit: "C" },
            { index: 9, length: 5, values: [new Fraction(110)], unit: "C" },
        ]);
    });
    test('does not match a bare number without a degree symbol', () => {
        expect(matchTemperatures("Bake for 20 minutes")).toStrictEqual([]);
    });
    test('does not match quantities or plain letters', () => {
        expect(matchTemperatures("Add 5 mg of Vitamin C and 1 cup of flour")).toStrictEqual([]);
    });
});

describe('converting temperatures', () => {
    test('converts 32°F to 0°C', () => {
        expect(convertTempValue(new Fraction(32), "F", "C").valueOf()).toBeCloseTo(0);
    });
    test('converts 212°F to 100°C', () => {
        expect(convertTempValue(new Fraction(212), "F", "C").valueOf()).toBeCloseTo(100);
    });
    test('converts 0°C to 32°F', () => {
        expect(convertTempValue(new Fraction(0), "C", "F").valueOf()).toBeCloseTo(32);
    });
    test('converts 100°C to 212°F', () => {
        expect(convertTempValue(new Fraction(100), "C", "F").valueOf()).toBeCloseTo(212);
    });
    test('leaves same-unit conversions unchanged', () => {
        expect(convertTempValue(new Fraction(42), "C", "C")).toStrictEqual(new Fraction(42));
        expect(convertTempValue(new Fraction(42), "F", "F")).toStrictEqual(new Fraction(42));
    });
});

describe('formatting temperatures', () => {
    test('rounds to the nearest 5 degrees', () => {
        expect(formatTempValue(convertTempValue(new Fraction(350), "F", "C"))).toBe("175");
        expect(formatTempValue(convertTempValue(new Fraction(375), "F", "C"))).toBe("190");
        expect(formatTempValue(convertTempValue(new Fraction(180), "C", "F"))).toBe("355");
    });
    test('renders a single temperature with its unit', () => {
        expect(formatTemp([new Fraction(175)], "C")).toBe("175°C");
    });
    test('renders a range with an en dash', () => {
        expect(formatTemp([new Fraction(175), new Fraction(200)], "C")).toBe("175–200°C");
    });
});

describe('temperature unit per system', () => {
    test('metric displays Celsius', () => {
        expect(tempUnitForSystem(UnitSystem.METRIC)).toBe("C");
    });
    test('imperial and US display Fahrenheit', () => {
        expect(tempUnitForSystem(UnitSystem.IMPERIAL)).toBe("F");
        expect(tempUnitForSystem(UnitSystem.IMPERIAL_US)).toBe("F");
    });
});

describe('baking temperatures', () => {
    test('bakes a converted temperature into the raw text', () => {
        const result = bakeScaledTemperatures("Preheat the oven to 350°F.", UnitSystem.METRIC, [{
            values: [new Fraction(350)],
            unit: "F",
            unitOverride: null,
            matchText: "350°F",
        }]);
        expect(result).toStrictEqual({ text: "Preheat the oven to 175°C.", failures: [] });
    });
    test('bakes a converted range into the raw text', () => {
        const result = bakeScaledTemperatures("Bake at 350-400°F.", UnitSystem.METRIC, [{
            values: [new Fraction(350), new Fraction(400)],
            unit: "F",
            unitOverride: null,
            matchText: "350-400°F",
        }]);
        expect(result).toStrictEqual({ text: "Bake at 175–205°C.", failures: [] });
    });
    test('honours a per-temperature unit override', () => {
        const result = bakeScaledTemperatures("Set to 180°C.", UnitSystem.METRIC, [{
            values: [new Fraction(180)],
            unit: "C",
            unitOverride: "F",
            matchText: "180°C",
        }]);
        expect(result).toStrictEqual({ text: "Set to 355°F.", failures: [] });
    });
    test('reports failures when a temperature cannot be located', () => {
        const result = bakeScaledTemperatures("No temperature here.", UnitSystem.METRIC, [{
            values: [new Fraction(180)],
            unit: "C",
            unitOverride: null,
            matchText: "180°C",
        }]);
        expect(result.text).toBeNull();
        expect(result.failures.length).toBe(1);
    });
});