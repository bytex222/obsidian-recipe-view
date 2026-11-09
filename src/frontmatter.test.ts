import { describe, expect, test } from '@jest/globals';
import { setFrontmatterServings, setFrontmatterUnitStandard, setFrontmatterLastMade } from './frontmatter'

describe('setFrontmatterServings', () => {
    test('replaces servings in an existing frontmatter block', () => {
        const raw = "---\ntitle: Cake\nservings: 4\n---\n# Cake";
        expect(setFrontmatterServings(raw, 8)).toBe("---\ntitle: Cake\nservings: 8\n---\n# Cake");
    });

    test('matches the servings key case-insensitively', () => {
        const raw = "---\nServings: 4\n---\n# Cake";
        expect(setFrontmatterServings(raw, 6)).toBe("---\nServings: 6\n---\n# Cake");
    });

    test('does not confuse a different key that normalises differently', () => {
        const raw = "---\nServing Type: Cookies\nservings: 4\n---\n# Cake";
        expect(setFrontmatterServings(raw, 6)).toBe("---\nServing Type: Cookies\nservings: 6\n---\n# Cake");
    });

    test('prepends a frontmatter block when absent', () => {
        const raw = "# Cake\n100 g sugar";
        expect(setFrontmatterServings(raw, 4)).toBe("---\nservings: 4\n---\n# Cake\n100 g sugar");
    });

    test('overwrites range values such as 4-6', () => {
        const raw = "---\nservings: 4-6\n---\n# Cake";
        expect(setFrontmatterServings(raw, 8)).toBe("---\nservings: 8\n---\n# Cake");
    });

    test('adds servings when the block has no servings key', () => {
        const raw = "---\ntitle: Cake\n---\n# Cake";
        expect(setFrontmatterServings(raw, 2)).toBe("---\nservings: 2\ntitle: Cake\n---\n# Cake");
    });

    test('does not touch servings lines in the body', () => {
        const raw = "---\nservings: 4\n---\nservings: 99";
        expect(setFrontmatterServings(raw, 6)).toBe("---\nservings: 6\n---\nservings: 99");
    });

    test('collapses a multi-line list value into a scalar', () => {
        const raw = "---\nservings:\n  - 2\n  - 4\n---\n# Cake";
        expect(setFrontmatterServings(raw, 6)).toBe("---\nservings: 6\n---\n# Cake");
    });

    test('preserves CRLF line endings', () => {
        const raw = "---\r\ntitle: Cake\r\nservings: 4\r\n---\r\n# Cake";
        expect(setFrontmatterServings(raw, 8)).toBe("---\r\ntitle: Cake\r\nservings: 8\r\n---\r\n# Cake");
    });

    test('prepends a block when the frontmatter is unterminated', () => {
        const raw = "---\nservings: 4\n# Cake";
        expect(setFrontmatterServings(raw, 6)).toBe("---\nservings: 6\n---\n---\nservings: 4\n# Cake");
    });

    test('supports a YAML closing delimiter of ...', () => {
        const raw = "---\nservings: 4\n...\n# Cake";
        expect(setFrontmatterServings(raw, 6)).toBe("---\nservings: 6\n...\n# Cake");
    });
});

describe('setFrontmatterUnitStandard', () => {
    test('replaces an existing units property', () => {
        const raw = "---\ntitle: Cake\nunits: metric\n---\n# Cake";
        expect(setFrontmatterUnitStandard(raw, "imperial")).toBe("---\ntitle: Cake\nunits: imperial\n---\n# Cake");
    });

    test('adds units when the block has none', () => {
        const raw = "---\ntitle: Cake\n---\n# Cake";
        expect(setFrontmatterUnitStandard(raw, "imperial")).toBe("---\nunits: imperial\ntitle: Cake\n---\n# Cake");
    });

    test('prepends a frontmatter block when absent', () => {
        const raw = "# Cake";
        expect(setFrontmatterUnitStandard(raw, "metric")).toBe("---\nunits: metric\n---\n# Cake");
    });

    test('leaves units lines in the body untouched', () => {
        const raw = "---\nunits: metric\n---\nunits: imperial";
        expect(setFrontmatterUnitStandard(raw, "imperial")).toBe("---\nunits: imperial\n---\nunits: imperial");
    });

    test('works alongside servings', () => {
        const raw = "---\nservings: 4\n---\n# Cake";
        expect(setFrontmatterUnitStandard(setFrontmatterServings(raw, 8), "imperial"))
            .toBe("---\nunits: imperial\nservings: 8\n---\n# Cake");
    });
});

describe('setFrontmatterLastMade', () => {
    test('replaces an existing last-made property', () => {
        const raw = "---\ntitle: Cake\nlast-made: 2026-01-01\n---\n# Cake";
        expect(setFrontmatterLastMade(raw, "2026-09-29")).toBe("---\ntitle: Cake\nlast-made: 2026-09-29\n---\n# Cake");
    });

    test('adds last-made when the block has none', () => {
        const raw = "---\ntitle: Cake\n---\n# Cake";
        expect(setFrontmatterLastMade(raw, "2026-09-29")).toBe("---\nlast-made: 2026-09-29\ntitle: Cake\n---\n# Cake");
    });

    test('prepends a frontmatter block when absent', () => {
        const raw = "# Cake";
        expect(setFrontmatterLastMade(raw, "2026-09-29")).toBe("---\nlast-made: 2026-09-29\n---\n# Cake");
    });

    test('leaves last-made lines in the body untouched', () => {
        const raw = "---\nlast-made: 2026-01-01\n---\nlast-made: 2020-01-01";
        expect(setFrontmatterLastMade(raw, "2026-09-29")).toBe("---\nlast-made: 2026-09-29\n---\nlast-made: 2020-01-01");
    });

    test('matches keys written with spaces, underscores or no separators', () => {
        expect(setFrontmatterLastMade("---\nlast_made: 2026-01-01\n---\n# Cake", "2026-09-29"))
            .toBe("---\nlast_made: 2026-09-29\n---\n# Cake");
        expect(setFrontmatterLastMade("---\nLast Made: 2026-01-01\n---\n# Cake", "2026-09-29"))
            .toBe("---\nLast Made: 2026-09-29\n---\n# Cake");
        expect(setFrontmatterLastMade("---\nLASTMADE: 2026-01-01\n---\n# Cake", "2026-09-29"))
            .toBe("---\nLASTMADE: 2026-09-29\n---\n# Cake");
    });
});