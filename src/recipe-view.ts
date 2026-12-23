import RecipeViewPlugin from "./main";
import { Component, EditableFileView, Keymap, Menu, Notice, Scope, TFile, WorkspaceLeaf, debounce } from "obsidian";
import RecipeCard from "./RecipeCard.svelte"
import FindBar from "./FindBar.svelte";
import { ParsedRecipe, parseRecipeMarkdown } from "./parsing";
import { CardExportFormat, exportRecipeCards, exportRecipePage, exportRecipePrintSheet, readCardContent } from "./card-export";
import type { CardContent } from "./card-layout";
import { parseImageProperty } from "./images";
import { openImageZoom, closeImageZoom } from "./lightbox";
import { UnitSystem } from "./quantities";
import { getProperty, normalizeKey } from "./properties";
import { HIGHLIGHT_CURRENT, findOffsets, findRanges, scrollToRange, setHighlight } from "./find";
import store from "./store";

export const VIEW_TYPE_RECIPE = "recipe-cards";

/** How long a revealed search result stays highlighted. */
const REVEAL_HIGHLIGHT_MS = 3000;

interface RevealState {
    match?: { content: string; matches: Array<[number, number]> };
    subpath?: string;
}

export class RecipeView extends EditableFileView {
    plugin: RecipeViewPlugin
    content?: RecipeCard

    /** The recipe the current card was built from. */
    private parsedRecipe: ParsedRecipe | null = null;
    private exporting = false;

    /** Owns everything MarkdownRenderer creates for the current card. */
    private renderComponent: Component | null = null;
    /** Incremented per render, so a slow earlier render can't mount over a newer one. */
    private renderToken = 0;
    private rendering = false;
    /** The note text the current card was rendered from. */
    private renderedText: string | null = null;
    /** A search result or link target waiting for the card to finish rendering. */
    private pendingReveal: RevealState | null = null;
    private revealTimer: number | null = null;

    private findBar: FindBar | null = null;
    private findEl: HTMLElement | null = null;

    private rerenderIfChanged = debounce((data: string) => {
        if (data !== this.renderedText) this.renderRecipe();
    }, 300, true);

    constructor(leaf: WorkspaceLeaf, plugin: RecipeViewPlugin) {
        super(leaf);
        this.plugin = plugin;
        // Hotkeys active while this view is focused. Obsidian's own find bar
        // only works in markdown views, so Mod+F opens ours instead.
        this.scope = new Scope(this.app.scope);
        this.scope.register(["Mod"], "f", () => {
            this.openFind();
            return false;
        });
    }

    getViewType(): string {
        return VIEW_TYPE_RECIPE;
    }

    getDisplayText(): string {
        return this.file?.basename || "Recipe";
    }

    getIcon(): string {
        return "chef-hat";
    }

    async onOpen() {
        this.addAction("download", "Export recipe", (evt) => {
            const menu = new Menu();
            menu.addItem((item) => item
                .setTitle("Export recipe card (PNG)")
                .setIcon("image")
                .onClick(() => this.exportCard("png")));
            menu.addItem((item) => item
                .setTitle("Export as Photoshop file (PSD)")
                .setIcon("layers")
                .onClick(() => this.exportCard("psd")));
            menu.addSeparator();
            menu.addItem((item) => item
                .setTitle("Export as full page (PDF)")
                .setIcon("file-text")
                .onClick(() => this.exportCard("pdf")));
            menu.addSeparator();
            menu.addItem((item) => item
                .setTitle("Print cards, 2 per page (PDF)")
                .setIcon("printer")
                .onClick(() => this.exportCard("print")));
            menu.addItem((item) => item
                .setTitle("Print cards double-sided, 2 per page (PDF)")
                .setIcon("printer")
                .onClick(() => this.exportCard("print-duplex")));
            menu.showAtMouseEvent(evt);
        });
        this.addAction("bookmark", "Set recipe state as default", () => {
            this.content?.setAsDefault();
        });
        this.addAction("ruler", "Change unit system", (evt) => {
            this.content?.showUnitMenu(evt);
        });
        this.addAction("calendar-plus", "Mark as made today", () => {
            this.content?.markMadeToday();
        });
        this.addAction("search", "Find in recipe", () => {
            this.openFind();
        });

        // Keep the card in step with edits made elsewhere (e.g. a markdown
        // pane of the same note). Our own writes re-render explicitly, and
        // the text comparison skips those.
        this.registerEvent(this.app.metadataCache.on("changed", (file, data) => {
            if (file === this.file) this.rerenderIfChanged(data);
        }));

        // These events can be registered directly as they'll be cleaned up
        // when `containerEl` goes out of scope
        this.containerEl.on('mouseover', 'a.internal-link', (e, el) => {
            this.app.workspace.trigger('hover-link', {
                event: e,
                source: VIEW_TYPE_RECIPE,
                hoverParent: this,
                targetEl: el,
                linktext: el.getAttr("href"),
                sourcePath: this.file?.path ?? "",
            });
        });
        this.containerEl.on('click', 'a.internal-link', (e, el) => {
            if (e.target instanceof HTMLImageElement) return;
            e.preventDefault();
            const inNewLeaf = Keymap.isModEvent(e);
            this.app.workspace.openLinkText(
                el.getAttr("href")!,
                this.file?.path ?? "",
                inNewLeaf,
            )
        });
        this.containerEl.on('click', 'a.tag', (e, el) => {
            e.preventDefault();
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (this.app as any).internalPlugins?.getPluginById('global-search')
                ?.instance?.openGlobalSearch(`tag:${el.getAttr('href')}`);
        });
        this.containerEl.on('click', 'img', (e, el) => {
            const img = el as HTMLImageElement;
            if (!img.src || img.classList.contains("emoji")) return;
            e.preventDefault();
            e.stopPropagation();
            openImageZoom(img.src);
        });
    }

    async onClose() {
        closeImageZoom();
        this.closeFind();
        this.clearRevealHighlight();
        this.content?.$destroy();
        this.content = undefined;
        this.parsedRecipe = null;
        if (this.renderComponent) this.removeChild(this.renderComponent);
        this.renderComponent = null;
    }

    async onLoadFile(file: TFile): Promise<void> {
        await super.onLoadFile(file);
        await this.renderRecipe();
    }

    async onUnloadFile(file: TFile): Promise<void> {
        this.clearRevealHighlight();
        await super.onUnloadFile(file);
    }

    /**
     * Receives transient navigation state: `match` when opened from a search
     * result, `subpath` when opened from a link to a heading.
     */
    setEphemeralState(state: unknown): void {
        super.setEphemeralState(state);
        const s = state as RevealState | null;
        if (!s || (!s.match && !s.subpath)) return;
        this.pendingReveal = s;
        if (!this.rendering && this.content) this.applyPendingReveal();
    }

    /** Open (or focus) the find bar above the card. */
    openFind() {
        if (!this.findBar) {
            this.findEl = createDiv({ cls: "recipe-find-wrapper" });
            this.containerEl.insertBefore(this.findEl, this.contentEl);
            this.findBar = new FindBar({
                target: this.findEl,
                props: {
                    getRoot: () => this.contentEl,
                    onClose: () => this.closeFind(),
                },
            });
        }
        this.findBar.focus();
    }

    closeFind() {
        this.findBar?.$destroy();
        this.findBar = null;
        this.findEl?.remove();
        this.findEl = null;
    }

    get isFindOpen(): boolean {
        return this.findBar !== null;
    }

    async renderRecipe(): Promise<boolean> {
        if (!this.file) { return false }
        const file = this.file;
        const token = ++this.renderToken;
        this.rendering = true;
        try {
            closeImageZoom();
            const text = await this.app.vault.cachedRead(file);
            if (token !== this.renderToken || this.file !== file) return false;
            this.mountRecipe(file, text);
        } finally {
            if (token === this.renderToken) this.rendering = false;
        }
        this.findBar?.refresh();
        this.applyPendingReveal();
        return true;
    }

    private mountRecipe(file: TFile, text: string) {
        const metadata = this.app.metadataCache.getFileCache(file);
        const frontmatter = metadata?.frontmatter;
        const parsedImage = parseImageProperty(getProperty(frontmatter, "image"));

        // Read base servings and serving type from frontmatter. Property keys
        // are matched ignoring separators and case (e.g. `serving-type`,
        // `serving_type`, `Serving Type`).
        const servingsValue = getProperty(frontmatter, "servings");
        const baseServings = typeof servingsValue === 'number' && servingsValue > 0 ? servingsValue : 1;
        const servingTypeValue = getProperty(frontmatter, "serving-type");
        const servingType = typeof servingTypeValue === 'string' ? servingTypeValue : 'Servings';

        // The recipe's unit standard: frontmatter `units:` is authoritative,
        // falling back to the global setting. The standard is then resolved to
        // one of the enabled systems (falling back to the first enabled one).
        const unitsValue = getProperty(frontmatter, "units");
        const unitsProperty = typeof unitsValue === 'string' ? normalizeKey(unitsValue) : '';
        let recipeStandard: UnitSystem;
        if (unitsProperty === 'imperial') {
            recipeStandard = UnitSystem.IMPERIAL;
        } else if (unitsProperty === 'metric') {
            recipeStandard = UnitSystem.METRIC;
        } else if (['imperialus', 'usimperial', 'us'].includes(unitsProperty)) {
            recipeStandard = UnitSystem.IMPERIAL_US;
        } else {
            recipeStandard = this.plugin.settings.unitSystem;
        }
        if (!this.plugin.settings.enabledSystems.includes(recipeStandard)) {
            recipeStandard = this.plugin.settings.enabledSystems[0] ?? UnitSystem.METRIC;
        }
        store.unitSystem.set(recipeStandard);
        store.displayMode.set(this.plugin.settings.preserveOriginalUnits ? "mixed" : recipeStandard);
        store.ingredientOverrides.set({});
        store.temperatureOverrides.set({});

        // A fresh component per render owns the rendered markdown's children
        // (embeds, code blocks from other plugins, ...); the previous one is
        // unloaded once the new card is mounted.
        const previousComponent = this.renderComponent;
        const renderComponent = this.addChild(new Component());

        const parsedRecipe = parseRecipeMarkdown(
            this.plugin, text, file.path, renderComponent,
            (key, unit) => {
                store.ingredientOverrides.update((current) => {
                    if (unit === null) {
                        // eslint-disable-next-line @typescript-eslint/no-unused-vars
                        const { [key]: _, ...rest } = current;
                        return rest;
                    }
                    return { ...current, [key]: unit };
                });
            },
            recipeStandard,
            (key, unit) => {
                store.temperatureOverrides.update((current) => {
                    if (unit === null) {
                        // eslint-disable-next-line @typescript-eslint/no-unused-vars
                        const { [key]: _, ...rest } = current;
                        return rest;
                    }
                    return { ...current, [key]: unit };
                });
            },
            !!parsedImage,
        );

        if (parsedImage) {
            parsedRecipe.thumbnailPath = parsedImage.kind === "url"
                ? parsedImage.value
                : (this.resolveVaultImage(parsedImage.value) ?? parsedImage.value);
        }
        this.clearRevealHighlight();
        this.content?.$destroy();
        this.contentEl.empty();
        this.content = new RecipeCard({
            target: this.contentEl,
            props: {
                parsedRecipe: parsedRecipe,
                file: file,
                metadata: metadata || undefined,
                view: this,
                renderComponent: renderComponent,
                baseServings: baseServings,
                servingType: servingType,
                recipeStandard: recipeStandard,
                rawText: text,
            }
        });
        if (previousComponent) this.removeChild(previousComponent);
        this.renderComponent = renderComponent;
        this.parsedRecipe = parsedRecipe;
        this.renderedText = text;
    }

    /** The recipe as shown, ready to lay out on cards; null before it has rendered. */
    cardContent(): CardContent | null {
        const file = this.file;
        const recipe = this.parsedRecipe;
        if (!file || !recipe) return null;
        return readCardContent(this.contentEl, recipe.title || file.basename, recipe.exportBlocks);
    }

    /**
     * Save the recipe as it is shown (servings, units) in the export folder,
     * named after the note: as 6 × 4 inch cards (PNG, PSD) or a Letter page (PDF).
     */
    async exportCard(format: CardExportFormat) {
        const file = this.file;
        const recipe = this.parsedRecipe;
        if (!file || !recipe || this.exporting) return;
        this.exporting = true;
        const progress = new Notice(`Exporting ${file.basename}…`, 0);
        try {
            const request = {
                root: this.contentEl,
                title: recipe.title || file.basename,
                blocks: recipe.exportBlocks,
                folder: this.plugin.settings.exportFolder,
                baseName: file.basename,
            };
            const design = this.plugin.settings.cardDesign;
            const paths = format === "pdf"
                ? [await exportRecipePage(this.app, request)]
                : format === "print" || format === "print-duplex"
                ? [await exportRecipePrintSheet(this.app, { ...request, design, doubleSided: format === "print-duplex" })]
                : await exportRecipeCards(this.app, {
                    ...request,
                    format,
                    design,
                });
            progress.hide();
            if (format === "print" || format === "print-duplex") this.openForPrinting(paths[0]);
            new Notice(paths.length === 1
                ? `Exported ${paths[0]}`
                : `Exported ${paths.length} cards:\n${paths.join("\n")}`);
        } catch (e) {
            progress.hide();
            console.error("Recipe cards: export failed", e);
            new Notice(`Couldn't export the recipe: ${e instanceof Error ? e.message : e}`);
        } finally {
            this.exporting = false;
        }
    }

    /** Open an exported print sheet in the system's PDF viewer, to print from there. */
    private openForPrinting(path: string) {
        // Desktop only, and not in the public API.
        // @ts-ignore
        const open = this.app.openWithDefaultApp as ((path: string) => unknown) | undefined;
        if (typeof open !== "function") return;
        try {
            open.call(this.app, path);
        } catch (e) {
            console.warn("Recipe cards: couldn't open the print sheet", e);
        }
    }

    private applyPendingReveal() {
        const state = this.pendingReveal;
        if (!state || !this.content || this.renderedText === null) return;
        this.pendingReveal = null;
        const range = state.match
            ? this.rangeForSearchMatch(state.match, this.renderedText)
            : state.subpath
                ? this.rangeForSubpath(state.subpath)
                : null;
        if (!range) return;
        scrollToRange(range);
        // The find bar owns the "current" highlight while it's open.
        if (this.isFindOpen) return;
        setHighlight(HIGHLIGHT_CURRENT, [range]);
        this.revealTimer = window.setTimeout(() => this.clearRevealHighlight(), REVEAL_HIGHLIGHT_MS);
    }

    private clearRevealHighlight() {
        if (this.revealTimer === null) return;
        window.clearTimeout(this.revealTimer);
        this.revealTimer = null;
        if (!this.isFindOpen) setHighlight(HIGHLIGHT_CURRENT, []);
    }

    /**
     * Locate a global search match in the card. The match is an offset into
     * the raw markdown, so the matched text is searched for in the rendered
     * card, picking the occurrence with the same index in the note body.
     */
    private rangeForSearchMatch(match: NonNullable<RevealState["match"]>, rawText: string): Range | null {
        const first = match.matches?.[0];
        if (!first) return null;
        const [start, end] = first;
        const matched = match.content.slice(start, end);
        // Markdown syntax in the match won't appear in the rendered text.
        const plain = matched.replace(/[*_~=`[\]#>]+/g, " ").trim();
        const bodyStart = rawText.match(/^---\r?\n[\s\S]*?\r?\n---(\r?\n|$)/)?.[0].length ?? 0;
        // `content` is the note text when searching file contents.
        const sameText = match.content === rawText;
        for (const candidate of [matched, plain]) {
            if (!candidate.trim()) continue;
            const ranges = findRanges(this.contentEl, candidate);
            if (ranges.length === 0) continue;
            let index = 0;
            if (sameText && start >= bodyStart) {
                index = findOffsets(rawText.slice(bodyStart, start), candidate).length;
            }
            return ranges[Math.min(index, ranges.length - 1)];
        }
        return null;
    }

    /** Locate the heading named by a link subpath such as `#Method`. */
    private rangeForSubpath(subpath: string): Range | null {
        const parts = subpath.split("#").filter((p) => p.trim() !== "");
        const target = parts[parts.length - 1];
        if (!target || target.startsWith("^")) return null;
        const wanted = normalizeHeading(target);
        const headings = Array.from(this.contentEl.querySelectorAll("h1, h2, h3, h4, h5, h6"));
        const heading = headings.find((h) => normalizeHeading(h.textContent ?? "") === wanted);
        if (!heading) return null;
        const range = document.createRange();
        range.selectNodeContents(heading);
        return range;
    }

    /**
     * Resolve a vault link or path to a browser-usable resource URL, so local
     * images (not just web URLs) can be shown as the recipe thumbnail. Returns
     * null when the target cannot be found in the vault.
     */
    private resolveVaultImage(target: string): string | null {
        const linkpath = target.replace(/^\/+/, "").trim();
        if (!linkpath) return null;
        const sourcePath = this.file?.path ?? "";
        const linked = this.app.metadataCache.getFirstLinkpathDest(linkpath, sourcePath);
        if (linked) return this.app.vault.getResourcePath(linked);
        const direct = this.app.vault.getAbstractFileByPath(linkpath);
        if (direct instanceof TFile) return this.app.vault.getResourcePath(direct);
        return null;
    }
}

function normalizeHeading(s: string): string {
    return s.replace(/\s+/g, " ").trim().toLowerCase();
}
