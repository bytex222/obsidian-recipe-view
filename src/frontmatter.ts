function escapeRegExp(str: string): string {
    return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Set a `key: value` property in a markdown note's frontmatter block, preserving
 * the rest of the block verbatim.
 *
 * Only the leading `---\n ... \n---` block is considered; matching lines
 * elsewhere in the body are left untouched. If the note has no frontmatter
 * block, one is prepended. Any existing value is overwritten (multi-line list
 * values are collapsed). The key is matched case-insensitively.
 */
function setFrontmatterKey(text: string, key: string, value: string | number): string {
    if (!/^---\r?\n/.test(text)) {
        return `---\n${key}: ${value}\n---\n${text}`;
    }

    const lines = text.split("\n");

    // Find the closing delimiter line of the frontmatter block.
    let end = -1;
    for (let i = 1; i < lines.length; i++) {
        const line = lines[i].replace(/\r$/, "");
        if (line === "---" || line === "...") {
            end = i;
            break;
        }
    }
    if (end === -1) {
        return `---\n${key}: ${value}\n---\n${text}`;
    }

    const keyPattern = new RegExp(`^\\s*${escapeRegExp(key)}\\s*:`, "i");
    const replacePattern = new RegExp(`^(\\s*${escapeRegExp(key)}\\s*:).*$`, "i");
    let replaced = false;
    for (let i = 1; i < end; i++) {
        const line = lines[i].replace(/\r$/, "");
        if (keyPattern.test(line)) {
            lines[i] = line.replace(replacePattern, `$1 ${value}`) + (/\r$/.test(lines[i]) ? "\r" : "");
            // Drop continuation lines of a multi-line value (indented list items).
            while (i + 1 < end && /^\s+\S/.test(lines[i + 1])) {
                lines.splice(i + 1, 1);
                end--;
            }
            replaced = true;
            break;
        }
    }
    if (!replaced) {
        const crlf = /\r$/.test(lines[1] ?? "");
        lines.splice(1, 0, `${key}: ${value}${crlf ? "\r" : ""}`);
    }
    return lines.join("\n");
}

/**
 * Set the `servings` property in a markdown note's frontmatter block.
 * Any existing `servings` value (including ranges such as `4-6`) is overwritten.
 */
export function setFrontmatterServings(text: string, servings: number): string {
    return setFrontmatterKey(text, "servings", servings);
}

/**
 * Set the `units` property (the measurement standard) in a markdown note's
 * frontmatter block, so the note's native units can be interpreted correctly on
 * load. Expected values are "metric" or "imperial".
 */
export function setFrontmatterUnitStandard(text: string, standard: string): string {
    return setFrontmatterKey(text, "units", standard);
}

/**
 * Set the `last-made` property (the date the recipe was last prepared) in a
 * markdown note's frontmatter block. Any existing value is overwritten.
 */
export function setFrontmatterLastMade(text: string, date: string): string {
    return setFrontmatterKey(text, "last-made", date);
}