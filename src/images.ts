export interface ParsedImageProperty {
    kind: "url" | "link";
    value: string;
}

/**
 * Interpret the value of a note's `image` frontmatter property.
 *
 * Returns a directly-usable URL for web/data/app resources, or a vault
 * link/path (from `[[wikilinks]]`, `![[embeds]]`, markdown image syntax, or a
 * bare path) that the caller resolves against the vault. Returns null when the
 * property is absent or empty.
 */
export function parseImageProperty(image: unknown): ParsedImageProperty | null {
    if (Array.isArray(image)) image = image[0];
    if (typeof image !== "string") return null;
    const raw = image.trim();
    if (!raw) return null;

    if (/^(https?:\/\/|data:|app:\/\/|file:\/\/)/i.test(raw)) {
        return { kind: "url", value: raw };
    }

    // Wiki link, optionally an embed: [[target|alias#heading^block]]
    const wiki = raw.match(/^!?\[\[([^|\]#^]+)/);
    if (wiki) {
        const target = wiki[1].trim();
        return target ? { kind: "link", value: target } : null;
    }

    // Markdown image: ![alt](path "title")
    const markdown = raw.match(/^!?\[[^\]]*\]\(\s*([^)\s]+)(?:\s+"[^"]*")?\s*\)$/);
    if (markdown) {
        const target = markdown[1].trim();
        return target ? { kind: "link", value: target } : null;
    }

    return { kind: "link", value: raw };
}
