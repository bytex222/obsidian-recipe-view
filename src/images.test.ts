import { describe, expect, test } from '@jest/globals';
import { parseImageProperty } from './images';

describe('parseImageProperty', () => {
    test('returns null for missing or empty values', () => {
        expect(parseImageProperty(undefined)).toBeNull();
        expect(parseImageProperty(null)).toBeNull();
        expect(parseImageProperty("")).toBeNull();
        expect(parseImageProperty("   ")).toBeNull();
        expect(parseImageProperty(42)).toBeNull();
        expect(parseImageProperty({})).toBeNull();
    });

    test('uses the first element of an array', () => {
        expect(parseImageProperty(["[[one.png]]", "two.png"])).toEqual({ kind: "link", value: "one.png" });
    });

    test('recognises web and data URLs', () => {
        expect(parseImageProperty("https://example.com/a.png")).toEqual({ kind: "url", value: "https://example.com/a.png" });
        expect(parseImageProperty("http://example.com/a.png")).toEqual({ kind: "url", value: "http://example.com/a.png" });
        expect(parseImageProperty("data:image/png;base64,AAAA")).toEqual({ kind: "url", value: "data:image/png;base64,AAAA" });
        expect(parseImageProperty("app://local/foo.png")).toEqual({ kind: "url", value: "app://local/foo.png" });
    });

    test('parses wiki links', () => {
        expect(parseImageProperty("[[foo.png]]")).toEqual({ kind: "link", value: "foo.png" });
        expect(parseImageProperty("[[attachments/foo bar.png]]")).toEqual({ kind: "link", value: "attachments/foo bar.png" });
    });

    test('strips alias, heading and block refs', () => {
        expect(parseImageProperty("[[foo.png|thumbnail]]")).toEqual({ kind: "link", value: "foo.png" });
        expect(parseImageProperty("[[foo.png#section]]")).toEqual({ kind: "link", value: "foo.png" });
        expect(parseImageProperty("[[foo.png^block]]")).toEqual({ kind: "link", value: "foo.png" });
    });

    test('parses embeds', () => {
        expect(parseImageProperty("![[foo.png]]")).toEqual({ kind: "link", value: "foo.png" });
    });

    test('parses markdown image syntax', () => {
        expect(parseImageProperty("![](foo.png)")).toEqual({ kind: "link", value: "foo.png" });
        expect(parseImageProperty("![alt text](attachments/foo.png)")).toEqual({ kind: "link", value: "attachments/foo.png" });
        expect(parseImageProperty('![alt](foo.png "title")')).toEqual({ kind: "link", value: "foo.png" });
    });

    test('treats bare paths as vault links', () => {
        expect(parseImageProperty("foo.png")).toEqual({ kind: "link", value: "foo.png" });
        expect(parseImageProperty("attachments/foo.png")).toEqual({ kind: "link", value: "attachments/foo.png" });
        expect(parseImageProperty("./foo.png")).toEqual({ kind: "link", value: "./foo.png" });
    });
});
