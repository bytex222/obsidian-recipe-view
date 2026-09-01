import RecipeViewPlugin from "./main";
import { EditableFileView, Keymap, Menu, TFile, WorkspaceLeaf } from "obsidian";
import RecipeCard from "./RecipeCard.svelte"
import { parseRecipeMarkdown } from "./parsing";
import { UnitSystem } from "./quantities";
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
    }

	async onClose() {
		this.content?.$destroy();
	}

	onMoreOptionsMenu(menu: Menu) {
		menu.addItem((item) => {
			item.setTitle("Set recipe state as default")
				.setIcon("bookmark")
				.onClick(() => this.content?.setAsDefault());
		});
	}

    async onLoadFile(file: TFile): Promise<void> {
        super.onLoadFile(file);
        this.renderRecipe();
        return;
    }

    async renderRecipe(): Promise<boolean> {
        if (!this.file) { return false }
        const text = await this.app.vault.cachedRead(this.file!);
        const metadata = await this.app.metadataCache.getFileCache(this.file!);
        const frontmatter = metadata?.frontmatter;
        const image = frontmatter?.["image"];

        // Read base servings and serving type from frontmatter
        const baseServings = typeof frontmatter?.servings === 'number' && frontmatter.servings > 0 ? frontmatter.servings : 1;
        const servingType = typeof frontmatter?.servingType === 'string' ? frontmatter.servingType : 'Servings';

        // Load saved state for overrides
        const savedState = this.plugin.getRecipeState(this.file!.path);
        const overrides = savedState?.ingredientOverrides ?? {};
        store.ingredientOverrides.set(overrides);

        // The recipe's unit standard: frontmatter `units:` is authoritative,
        // falling back to the saved per-recipe default then the global setting.
        const unitsProperty = typeof frontmatter?.units === 'string' ? frontmatter.units.toLowerCase() : '';
        const recipeStandard = unitsProperty === 'imperial'
            ? UnitSystem.IMPERIAL
            : unitsProperty === 'metric'
                ? UnitSystem.METRIC
                : (savedState?.defaultUnitSystem ?? this.plugin.settings.unitSystem);
        store.unitSystem.set(savedState?.unitSystem ?? recipeStandard);

        const parsedRecipe = parseRecipeMarkdown(
            this.plugin, text, this.file!.path, this,
            overrides,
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
        );

        if (this.plugin.settings.useImageProperty && image) {
            const wikiLinkMatch = image.match(/^\[\[([^|\]]+?)(?:\|[^#\]]+?)?(?:#[^]]+)?(?:\^[^]]+)?\]\]$/);
            if (wikiLinkMatch) {
                const imageFile = this.app.metadataCache.getFirstLinkpathDest(wikiLinkMatch[1], this.file.path);
                if (imageFile) {
                    parsedRecipe.thumbnailPath = this.app.vault.getResourcePath(imageFile);
                }
            } else {
                parsedRecipe.thumbnailPath = image;
            }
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
}