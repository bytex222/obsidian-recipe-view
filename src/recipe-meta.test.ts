import { describe, expect, test } from '@jest/globals';
import { UnitSystem } from './quantities';
import { parseUnitsProperty, recipeDefaults } from './recipe-meta';

const ALL = [UnitSystem.METRIC, UnitSystem.IMPERIAL, UnitSystem.IMPERIAL_US];
const settings = { unitSystem: UnitSystem.METRIC, enabledSystems: ALL, preserveOriginalUnits: true };

describe('parseUnitsProperty', () => {
	test('reads the unit standards and their aliases', () => {
		expect(parseUnitsProperty('Metric')).toBe(UnitSystem.METRIC);
		expect(parseUnitsProperty('imperial')).toBe(UnitSystem.IMPERIAL);
		expect(parseUnitsProperty('US')).toBe(UnitSystem.IMPERIAL_US);
		expect(parseUnitsProperty('imperial-us')).toBe(UnitSystem.IMPERIAL_US);
		expect(parseUnitsProperty('US Imperial')).toBe(UnitSystem.IMPERIAL_US);
	});

	test('returns null for anything else', () => {
		expect(parseUnitsProperty('mixed')).toBeNull();
		expect(parseUnitsProperty(3)).toBeNull();
		expect(parseUnitsProperty(undefined)).toBeNull();
	});
});

describe('recipeDefaults', () => {
	test('reads servings and serving type, matching keys loosely', () => {
		const d = recipeDefaults({ Servings: 4, 'serving_type': 'Cookies' }, settings);
		expect(d.baseServings).toBe(4);
		expect(d.servingType).toBe('Cookies');
	});

	test('falls back to 1 serving for missing or bad servings', () => {
		expect(recipeDefaults({}, settings).baseServings).toBe(1);
		expect(recipeDefaults({ servings: 0 }, settings).baseServings).toBe(1);
		expect(recipeDefaults({ servings: 'four' }, settings).baseServings).toBe(1);
		expect(recipeDefaults(undefined, settings).servingType).toBe('Servings');
	});

	test('uses units: over the global setting', () => {
		expect(recipeDefaults({ units: 'us' }, settings).recipeStandard).toBe(UnitSystem.IMPERIAL_US);
		expect(recipeDefaults({}, { ...settings, unitSystem: UnitSystem.IMPERIAL }).recipeStandard)
			.toBe(UnitSystem.IMPERIAL);
	});

	test('constrains the standard to the enabled systems', () => {
		const d = recipeDefaults({ units: 'metric' }, { ...settings, enabledSystems: [UnitSystem.IMPERIAL] });
		expect(d.recipeStandard).toBe(UnitSystem.IMPERIAL);
	});

	test('opens as written, or in the standard when units are normalised', () => {
		expect(recipeDefaults({ units: 'us' }, settings).defaultMode).toBe('mixed');
		expect(recipeDefaults({ units: 'us' }, { ...settings, preserveOriginalUnits: false }).defaultMode)
			.toBe(UnitSystem.IMPERIAL_US);
	});
});
