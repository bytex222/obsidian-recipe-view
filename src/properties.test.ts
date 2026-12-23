import { describe, expect, test } from '@jest/globals';
import { formatPropertyLabel, formatUnitsValue, getProperty, normalizeKey } from './properties';

describe('normalizeKey', () => {
    test('ignores spaces, dashes and underscores', () => {
        expect(normalizeKey('Serving Type')).toBe('servingtype');
        expect(normalizeKey('serving-type')).toBe('servingtype');
        expect(normalizeKey('serving_type')).toBe('servingtype');
        expect(normalizeKey('servingtype')).toBe('servingtype');
    });

    test('ignores capitalisation and surrounding whitespace', () => {
        expect(normalizeKey('  LAST-MADE  ')).toBe('lastmade');
        expect(normalizeKey('Imperial_US')).toBe('imperialus');
    });

    test('strips a leading hash from tags', () => {
        expect(normalizeKey('#word1-word2')).toBe('word1word2');
        expect(normalizeKey('#Word1Word2')).toBe('word1word2');
    });

    test('treats empty and nullish values as an empty key', () => {
        expect(normalizeKey('')).toBe('');
        expect(normalizeKey(null)).toBe('');
        expect(normalizeKey(undefined)).toBe('');
    });
});

describe('getProperty', () => {
    const frontmatter = {
        'Serving Type': 'Cookies',
        'last_made': '2026-01-01',
        tags: ['recipe'],
    };

    test('finds a property regardless of separators or case', () => {
        expect(getProperty(frontmatter, 'serving-type')).toBe('Cookies');
        expect(getProperty(frontmatter, 'SERVING TYPE')).toBe('Cookies');
        expect(getProperty(frontmatter, 'last-made')).toBe('2026-01-01');
        expect(getProperty(frontmatter, 'tags')).toEqual(['recipe']);
    });

    test('returns undefined for absent properties or non-objects', () => {
        expect(getProperty(frontmatter, 'image')).toBeUndefined();
        expect(getProperty(undefined, 'units')).toBeUndefined();
        expect(getProperty(null, 'units')).toBeUndefined();
    });
});

describe('formatPropertyLabel', () => {
    test('joins separator-delimited words with spaces and title case', () => {
        expect(formatPropertyLabel('word1-word2-word3')).toBe('Word1 Word2 Word3');
        expect(formatPropertyLabel('word1_word2_word3')).toBe('Word1 Word2 Word3');
        expect(formatPropertyLabel('word1 word2 word3')).toBe('Word1 Word2 Word3');
    });

    test('splits camelCase at case boundaries', () => {
        expect(formatPropertyLabel('Word1Word2Word3')).toBe('Word1 Word2 Word3');
        expect(formatPropertyLabel('wordOneWordTwo')).toBe('Word One Word Two');
    });

    test('strips a leading hash and leaves unsplittable values intact', () => {
        expect(formatPropertyLabel('#word1-word2')).toBe('Word1 Word2');
        expect(formatPropertyLabel('word1word2word3')).toBe('Word1word2word3');
    });

    test('handles empty values', () => {
        expect(formatPropertyLabel('')).toBe('');
        expect(formatPropertyLabel(null)).toBe('');
    });

    test('formats property names', () => {
        expect(formatPropertyLabel('serving-type')).toBe('Serving Type');
        expect(formatPropertyLabel('last-made')).toBe('Last Made');
        expect(formatPropertyLabel('units')).toBe('Units');
    });
});

describe('formatUnitsValue', () => {
    test('uses the unit picker names', () => {
        expect(formatUnitsValue('imperial_us')).toBe('US');
        expect(formatUnitsValue('Imperial US')).toBe('US');
        expect(formatUnitsValue('us')).toBe('US');
        expect(formatUnitsValue('imperial')).toBe('Imperial');
        expect(formatUnitsValue('metric')).toBe('Metric');
        expect(formatUnitsValue('mixed')).toBe('As written');
    });

    test('falls back to generic formatting', () => {
        expect(formatUnitsValue('some_other')).toBe('Some Other');
    });
});
