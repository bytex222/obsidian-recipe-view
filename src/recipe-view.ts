import RecipeViewPlugin from "./main";
import { EditableFileView, Keymap, TFile, WorkspaceLeaf } from "obsidian";
import RecipeCard from "./RecipeCard.svelte"
import { parseRecipeMarkdown } from "./parsing";
import { parseImageProperty } from "./images";
import { openImageZoom, closeImageZoom } from "./lightbox";
import { UnitSystem } from "./quantities";
import { getProperty, normalizeKey } from "./properties";
import store from "./store";

export const VIEW_TYPE_RECIPE = "recipe-view";

export class RecipeView extends EditableFileView {
    plugin: RecipeViewPlugin
    content?: RecipeCard

    constructor(leaf: WorkspaceLeaf, plugin: RecipeViewPlugin) {
        super(leaf);
        this.plugin = plugin;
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
        this.renderRecipe();
        this.addAction("bookmark", "Set recipe state as default", () => {
            this.content?.setAsDefault();
        });
        this.addAction("ruler", "Change unit system", (evt) => {
            this.content?.showUnitMenu(evt);
        });
        this.addAction("calendar-plus", "Mark as made today", () => {
            this.content?.markMadeToday();
        });
        // These events can be registered directly as they'll be cleaned up
        // when `containerEl` goes out of scope
        this.containerEl.on('mouseover', 'a.internal-link', (e, el) => {
            this.app.workspace.trigger('hover-link', {
                event: e,
                source: this,
                hoverParent: this,
                el,
                linktext: el.getAttr("href"),
                sourcePath: this.file!.path,
            });
        });
        this.containerEl.on('click', 'a.internal-link', (e, el) => {
            if (e.target instanceof HTMLImageElement) return;
            const inNewLeaf = Keymap.isModEvent(e);
            this.app.workspace.openLinkText(
                el.getAttr("href")!,
                this.file!.path,
                inNewLeaf,
            )
        });
        this.containerEl.on('click', 'a.tag', (e, el) => {
            (this.app as any).internalPlugins.getPluginById('global-search')
                .instance.openGlobalSearch(`tag:${el.getAttr('href')}`);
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
		this.content?.$destroy();
	}

    async onLoadFile(file: TFile): Promise<void> {
        super.onLoadFile(file);
        this.renderRecipe();
        return;
    }

    async renderRecipe(): Promise<boolean> {
        if (!this.file) { return false }
        closeImageZoom();
        const text = await this.app.vault.cachedRead(this.file!);
        const metadata = await this.app.metadataCache.getFileCache(this.file!);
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

        const parsedRecipe = parseRecipeMarkdown(
            this.plugin, text, this.file!.path, this,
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
        this.content?.$destroy();
        this.contentEl.empty();
        this.content = new RecipeCard({
            target: this.contentEl,
            props: {
                parsedRecipe: parsedRecipe,
                file: this.file!,
                metadata: metadata || undefined,
                view: this,
                baseServings: baseServings,
                servingType: servingType,
                recipeStandard: recipeStandard,
                rawText: text,
            }
        });

        return true;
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