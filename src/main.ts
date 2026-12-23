import { App, Plugin, PluginSettingTab, Setting, TAbstractFile, TFile, TextComponent, ViewState, WorkspaceLeaf, WorkspaceWindow, addIcon, debounce } from 'obsidian';
import { DEFAULT_UNIT, UnitSystem, setUnitConfig, CUP_SPOON_PRESETS, isValidUnitRegex } from './quantities';
import { DEFAULT_HEADING_ROUTING, HeadingRoutingSettings, isValidHeadingRegex, migrateHeadingSettings } from './headings';

import { RecipeView, VIEW_TYPE_RECIPE } from './recipe-view';
import { CardExportFormat } from './card-export';
import { CARD_PRESETS, CardDesign, SavedCardDesign, cloneDesign, loadDesign, normalizeSavedDesigns } from './card-design';
import { ExportModal } from './export-modal';
import { ImportRecipeModal } from './import-modal';
import { getProperty, normalizeKey } from './properties';
import store from './store';
import { WHISK_SVG } from './whisk';

interface RecipeViewPluginSettings extends HeadingRoutingSettings {
	unitRegex: string;
	treatH1AsFilename: boolean;
	renderUnicodeFractions: boolean;
	singleColumnMaxWidth: number;
	showBulletsTwoColumn: boolean;
	hiddenTags: Array<string>;
	unitSystem: UnitSystem;
	enabledSystems: Array<UnitSystem>;
	preserveOriginalUnits: boolean;
	useSingleCupSet: boolean;
	cupMl: number;
	tbspMl: number;
	tspMl: number;
	tag: string;
	convertCookingTemps: boolean;
	/** Vault folder exports are written to; set in the export menu. */
	exportFolder: string;
	/** The look of exported cards; edited in the export menu. */
	cardDesign: CardDesign;
	/** Card designs the user saved by name, offered beside the presets. */
	savedCardDesigns: SavedCardDesign[];
	/** Vault folder recipes imported from the web are saved to. */
	importFolder: string;
	/** The format last exported from the export menu. */
	lastExportFormat: CardExportFormat;
	/** Colour of the full page's property names, `#rrggbb`; blank for the theme's accent. */
	pageAccent: string;
}

const ALL_SYSTEMS = [UnitSystem.METRIC, UnitSystem.IMPERIAL, UnitSystem.IMPERIAL_US];

type HeadingRegexKey =
	| 'ingredientHeadingRegex'
	| 'stepHeadingRegex'
	| 'leftColumnHeadingRegex'
	| 'rightColumnHeadingRegex';

type UncategorizedKey =
	| 'beforeHeadingDisplay'
	| 'beforeHeadingColumn'
	| 'unmatchedHeadingDisplay'
	| 'unmatchedHeadingColumn';

const UNCATEGORIZED_DISPLAY_OPTIONS = {
	auto: 'Detect from list type',
	text: 'Plain content',
	ingredients: 'Ingredients',
	steps: 'Steps',
};

const UNCATEGORIZED_COLUMN_OPTIONS = {
	auto: 'Automatic',
	left: 'Left',
	right: 'Right',
};

export const DEFAULT_SETTINGS: RecipeViewPluginSettings = {
	...DEFAULT_HEADING_ROUTING,
	unitRegex: DEFAULT_UNIT,
	treatH1AsFilename: false,
	renderUnicodeFractions: true,
	singleColumnMaxWidth: 600,
	showBulletsTwoColumn: false,
	hiddenTags: ["servings", "serving-type", "units", "image", "cssclasses"],
	unitSystem: UnitSystem.METRIC,
	enabledSystems: [...ALL_SYSTEMS],
	preserveOriginalUnits: true,
	useSingleCupSet: true,
	cupMl: CUP_SPOON_PRESETS[UnitSystem.METRIC].cupMl,
	tbspMl: CUP_SPOON_PRESETS[UnitSystem.METRIC].tbspMl,
	tspMl: CUP_SPOON_PRESETS[UnitSystem.METRIC].tspMl,
	tag: '',
	convertCookingTemps: false,
	exportFolder: 'Exports',
	cardDesign: cloneDesign(CARD_PRESETS.classic.design),
	savedCardDesigns: [],
	importFolder: 'Imports',
	lastExportFormat: 'print',
	pageAccent: '',
}

export default class RecipeViewPlugin extends Plugin {
	settings: RecipeViewPluginSettings = DEFAULT_SETTINGS;

	/**
	 * Leaves the user switched to markdown, with the file they were showing.
	 * A pinned leaf stays markdown for that file; opening another file in the
	 * leaf clears the pin.
	 */
	private pinnedMarkdown = new WeakMap<WorkspaceLeaf, string>();

	async onload() {
		await this.loadSettings();
		this.applyUnitConfig();

		this.registerView(VIEW_TYPE_RECIPE, (leaf) => new RecipeView(leaf, this));
		this.registerHoverLinkSource(VIEW_TYPE_RECIPE, {
			display: "Recipe cards",
			defaultMod: true,
		});
		this.redirectRecipesToRecipeView();
		// Fallback for notes opened before their frontmatter was cached (e.g.
		// at startup) or tagged while open. Pinned leaves stay markdown.
		this.registerEvent(this.app.workspace.on("active-leaf-change", (leaf) => {
			if (!leaf || leaf.view.getViewType() !== "markdown") return;
			if (this.shouldOpenAsRecipe(leaf, leaf.getViewState())) {
				this.setRecipeView(leaf);
			}
		}));

		addIcon("recipe-whisk", WHISK_SVG)
		this.addRibbonIcon("recipe-whisk", "Toggle recipe view", () => {
			this.toggleView(false);
		});
		// Registered straight after the whisk so it sits just below it in the ribbon.
		const openImport = () => new ImportRecipeModal(this.app, {
			folder: this.settings.importFolder,
			tag: this.settings.tag,
		}).open();
		this.addRibbonIcon("globe", "Import recipe from the web", openImport);

		this.addCommand({
			id: "toggle-recipe-view",
			name: "Toggle between recipe card and markdown",
			checkCallback: (c) => this.toggleView(c),
		});

		this.addCommand({
			id: "find-in-recipe",
			name: "Find in recipe",
			checkCallback: (checking) => {
				const view = this.app.workspace.getActiveViewOfType(RecipeView);
				if (!view) return false;
				if (!checking) view.openFind();
				return true;
			},
		});

		const exportCommand = (format: CardExportFormat) => (checking: boolean) => {
			const view = this.app.workspace.getActiveViewOfType(RecipeView);
			if (!view?.file) return false;
			if (!checking) view.exportCard(format);
			return true;
		};
		this.addCommand({
			id: "export-recipe-card-png",
			name: "Export recipe card (PNG)",
			checkCallback: exportCommand("png"),
		});
		this.addCommand({
			id: "export-recipe-card-psd",
			name: "Export recipe card as Photoshop file (PSD)",
			checkCallback: exportCommand("psd"),
		});
		this.addCommand({
			id: "import-recipe-from-web",
			name: "Import recipe from a web page",
			callback: openImport,
		});
		this.addCommand({
			id: "export-recipe-page-pdf",
			name: "Export recipe as full page (PDF)",
			checkCallback: exportCommand("pdf"),
		});
		this.addCommand({
			id: "print-recipe-cards",
			name: "Print recipe cards, 2 per page (PDF)",
			checkCallback: exportCommand("print"),
		});
		this.addCommand({
			id: "print-recipe-cards-double-sided",
			name: "Print recipe cards double-sided, 2 per page (PDF)",
			checkCallback: exportCommand("print-duplex"),
		});

		this.addCommand({
			id: "open-export-menu",
			name: "Export recipes…",
			callback: () => this.openExportMenu(),
		});
		this.registerEvent(this.app.workspace.on("file-menu", (menu, file) => {
			if (!(file instanceof TFile) || !this.isRecipeFile(file)) return;
			menu.addItem((item) => item
				.setTitle("Export recipe…")
				.setIcon("download")
				.onClick(() => this.openExportMenu([file])));
		}));
		this.registerEvent(this.app.workspace.on("files-menu", (menu, files: TAbstractFile[]) => {
			const notes = files.filter((f): f is TFile => f instanceof TFile && this.isRecipeFile(f));
			if (notes.length === 0) return;
			menu.addItem((item) => item
				.setTitle(`Export ${notes.length} recipe${notes.length === 1 ? "" : "s"}…`)
				.setIcon("download")
				.onClick(() => this.openExportMenu(notes)));
		}));

		// This adds a settings tab so the user can configure various aspects of the plugin
		this.addSettingTab(new RecipeViewSettingsTab(this.app, this));

		// Load style settings variables
		this.app.workspace.trigger("parse-style-settings");

		store.plugin.set(this);
	}

	/**
	 * Open notes with the recipe tag in the recipe view. This intercepts the
	 * markdown view being set on a leaf (rather than switching afterwards), so
	 * the ephemeral state that comes with it (a search result to reveal, a
	 * heading to scroll to) reaches the recipe view, and there's no flash of
	 * the markdown view first.
	 */
	private redirectRecipesToRecipeView() {
		// eslint-disable-next-line @typescript-eslint/no-this-alias
		const plugin = this;
		let active = true;
		const original = WorkspaceLeaf.prototype.setViewState;
		const patched = function (this: WorkspaceLeaf, viewState: ViewState, eState?: unknown) {
			if (active && plugin.shouldOpenAsRecipe(this, viewState)) {
				return original.call(this, { ...viewState, type: VIEW_TYPE_RECIPE }, eState);
			}
			return original.call(this, viewState, eState);
		};
		WorkspaceLeaf.prototype.setViewState = patched;
		this.register(() => {
			active = false;
			// Only restore if nobody has patched over us since; otherwise
			// leave our (now inactive) wrapper in their chain.
			if (WorkspaceLeaf.prototype.setViewState === patched) {
				WorkspaceLeaf.prototype.setViewState = original;
			}
		});
	}

	private shouldOpenAsRecipe(leaf: WorkspaceLeaf, viewState: ViewState): boolean {
		if (viewState.type !== "markdown") return false;
		const path = viewState.state?.file;
		if (typeof path !== "string") return false;

		const pinned = this.pinnedMarkdown.get(leaf);
		if (pinned === path) return false;
		if (pinned !== undefined) this.pinnedMarkdown.delete(leaf);

		// Only main-area tabs (including popout windows), not sidebars or
		// hover previews.
		const root = leaf.getRoot();
		if (root !== this.app.workspace.rootSplit && !(root instanceof WorkspaceWindow)) return false;

		const file = this.app.vault.getAbstractFileByPath(path);
		return file instanceof TFile && this.isRecipeFile(file);
	}

	/**
	 * Open the export menu with `files` ticked; by default the recipe in the
	 * active view, if any.
	 */
	openExportMenu(files?: TFile[]) {
		const active = this.app.workspace.getActiveViewOfType(RecipeView)?.file;
		new ExportModal(this, files ?? (active ? [active] : [])).open();
	}

	/** Whether `file` has the configured recipe tag in its frontmatter. */
	isRecipeFile(file: TFile): boolean {
		const wanted = normalizeKey(this.settings.tag);
		if (!wanted) return false;
		const frontmatter = this.app.metadataCache.getFileCache(file)?.frontmatter;
		const tagsValue = getProperty(frontmatter, "tags");
		const tags = Array.isArray(tagsValue)
			? tagsValue
			: typeof tagsValue === "string"
				? tagsValue.split(/[,\s]+/)
				: [tagsValue];
		return tags.some((tag) => normalizeKey(tag) === wanted);
	}

	toggleView(checking: boolean) {
		const activeLeaf = this.app.workspace.getMostRecentLeaf();
		const type = activeLeaf?.view.getViewType();

		if (type === "markdown" || type === VIEW_TYPE_RECIPE) {
			if (!checking) {
				if (type === "markdown") {
					this.pinnedMarkdown.delete(activeLeaf!);
					this.setRecipeView(activeLeaf!);
				} else {
					const file = (activeLeaf!.view as RecipeView).file;
					if (file) this.pinnedMarkdown.set(activeLeaf!, file.path);
					this.setMarkdownView(activeLeaf!);
				}
			}
			return true;
		}
		return false;
	}

	async setRecipeView(leaf: WorkspaceLeaf) {
		await leaf.setViewState({
			type: VIEW_TYPE_RECIPE,
			state: leaf.view.getState(),
			active: true,
			// @ts-ignore
			popstate: true,
		})
	}

	async setMarkdownView(leaf: WorkspaceLeaf) {
		await leaf.setViewState({
			type: "markdown",
			state: leaf.view.getState(),
			active: true,
			// @ts-ignore
			popstate: true,
		})
	}

	async loadSettings() {
		const saved = await this.loadData();
		this.settings = Object.assign({}, DEFAULT_SETTINGS, migrateHeadingSettings(saved));
		// Guarantee at least one valid enabled system for the conversion engine.
		const valid = this.settings.enabledSystems?.filter((s) => ALL_SYSTEMS.includes(s));
		this.settings.enabledSystems = valid && valid.length > 0 ? valid : [UnitSystem.METRIC];
		if (!isValidUnitRegex(this.settings.unitRegex)) this.settings.unitRegex = DEFAULT_UNIT;
		this.settings.hiddenTags = (this.settings.hiddenTags ?? []).map((t) => t.trim()).filter((t) => t !== "");
		// Earlier versions chose one of four fixed card styles; they become presets.
		this.settings.cardDesign = loadDesign(saved ?? {});
		this.settings.savedCardDesigns = normalizeSavedDesigns(saved?.savedCardDesigns);
		const legacy = this.settings as unknown as Record<string, unknown>;
		delete legacy.cardStyle;
		delete legacy.momCornerArt;
	}

	/** Push the current unit settings into the conversion engine. */
	applyUnitConfig() {
		setUnitConfig({
			cupMl: this.settings.cupMl,
			tbspMl: this.settings.tbspMl,
			tspMl: this.settings.tspMl,
			useSingleCupSet: this.settings.useSingleCupSet,
			enabledSystems: this.settings.enabledSystems,
		});
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}
}

class RecipeViewSettingsTab extends PluginSettingTab {
	plugin: RecipeViewPlugin;
	private cupInput: TextComponent | null = null;
	private tbspInput: TextComponent | null = null;
	private tspInput: TextComponent | null = null;

	private rerenderRecipes = debounce(() => {
		this.app.workspace.getLeavesOfType(VIEW_TYPE_RECIPE).forEach((leaf) => {
			(leaf.view as RecipeView)?.renderRecipe();
		});
	}, 400, true);

	constructor(app: App, plugin: RecipeViewPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	/** Save, push unit settings to the conversion engine, and refresh open cards. */
	private async save() {
		await this.plugin.saveSettings();
		this.plugin.applyUnitConfig();
		this.rerenderRecipes();
	}

	private addHeadingRegexSetting(containerEl: HTMLElement, name: string, desc: string, key: HeadingRegexKey) {
		const describe = (value: string) =>
			isValidHeadingRegex(value) ? desc : 'Invalid regular expression. This rule is ignored until it is fixed.';
		const setting = new Setting(containerEl)
			.setName(name)
			.setDesc(describe(this.plugin.settings[key]));
		setting.addText(text => text
			.setPlaceholder(DEFAULT_SETTINGS[key])
			.setValue(this.plugin.settings[key])
			.onChange(async (value) => {
				this.plugin.settings[key] = value;
				setting.setDesc(describe(value));
				await this.save();
			}));
	}

	private addUncategorizedSetting<K extends UncategorizedKey>(
		containerEl: HTMLElement,
		name: string,
		desc: string,
		key: K,
		options: Record<string, string>,
	) {
		new Setting(containerEl)
			.setName(name)
			.setDesc(desc)
			.addDropdown(dropdown => dropdown
				.addOptions(options)
				.setValue(this.plugin.settings[key])
				.onChange(async (value) => {
					this.plugin.settings[key] = value as RecipeViewPluginSettings[K];
					await this.save();
				}));
	}

	systemLabel(system: UnitSystem): string {
		if (system === UnitSystem.METRIC) return 'Metric';
		if (system === UnitSystem.IMPERIAL) return 'Imperial';
		return 'US';
	}

	async applyPreset(system: UnitSystem) {
		const preset = CUP_SPOON_PRESETS[system];
		this.plugin.settings!.cupMl = preset.cupMl;
		this.plugin.settings!.tbspMl = preset.tbspMl;
		this.plugin.settings!.tspMl = preset.tspMl;
		this.cupInput?.setValue(String(preset.cupMl));
		this.tbspInput?.setValue(String(preset.tbspMl));
		this.tspInput?.setValue(String(preset.tspMl));
		await this.save();
	}

	display(): void {
		const { containerEl } = this;

		containerEl.empty();

		new Setting(containerEl)
			.setName("Recipe parsing")
			.setHeading()

		this.addHeadingRegexSetting(containerEl, 'Ingredient headings',
			'A regular expression for headings whose lists show as checkable ingredients. Takes priority over step headings.',
			'ingredientHeadingRegex');
		this.addHeadingRegexSetting(containerEl, 'Step headings',
			'A regular expression for headings whose lists show as selectable steps.',
			'stepHeadingRegex');
		this.addHeadingRegexSetting(containerEl, 'Left column headings',
			'A regular expression for headings whose sections show in the left column. Takes priority over right column headings.',
			'leftColumnHeadingRegex');
		this.addHeadingRegexSetting(containerEl, 'Right column headings',
			'A regular expression for headings whose sections show in the right column.',
			'rightColumnHeadingRegex');

		new Setting(containerEl)
			.setName('Content before any heading')
			.setDesc('How to show content above the first heading of a section. "Detect from list type" shows bullets as ingredients and numbers as steps.')
			.setHeading()

		this.addUncategorizedSetting(containerEl, 'Display',
			'Used when no heading applies.',
			'beforeHeadingDisplay', UNCATEGORIZED_DISPLAY_OPTIONS);
		this.addUncategorizedSetting(containerEl, 'Column',
			'"Automatic" puts ingredients on the left and everything else on the right.',
			'beforeHeadingColumn', UNCATEGORIZED_COLUMN_OPTIONS);

		new Setting(containerEl)
			.setName('Content under other headings')
			.setDesc('How to show content under headings that do not match the rules above, such as "Notes" if it is not listed.')
			.setHeading()

		this.addUncategorizedSetting(containerEl, 'Display',
			'Used when a heading matches neither the ingredient nor step headings.',
			'unmatchedHeadingDisplay', UNCATEGORIZED_DISPLAY_OPTIONS);
		this.addUncategorizedSetting(containerEl, 'Column',
			'Used when a heading matches neither column. "Automatic" puts ingredients on the left and everything else on the right.',
			'unmatchedHeadingColumn', UNCATEGORIZED_COLUMN_OPTIONS);

		new Setting(containerEl)
			.setName('Quantities and temperatures')
			.setHeading()

		const unitDesc = 'A regular expression for units of quantities of ingredients.';
		const unitSetting = new Setting(containerEl)
			.setName('Units regex')
			.setDesc(unitDesc);
		unitSetting.addText(text => text
				.setPlaceholder('tsp|tbsp|g')
				.setValue(this.plugin.settings!.unitRegex)
				.onChange(async (value) => {
					// Keep the last valid pattern until this one is fixed, so a
					// typo can't break every recipe card.
					if (!isValidUnitRegex(value)) {
						unitSetting.setDesc('Invalid regular expression (or one that matches nothing). The previous pattern is used until it is fixed.');
						return;
					}
					unitSetting.setDesc(unitDesc);
					this.plugin.settings!.unitRegex = value;
					await this.save();
				}));

		new Setting(containerEl)
			.setName('Default unit system')
			.setDesc('The default unit system for recipe conversions. Can be overridden per-recipe and per-ingredient.')
			.addDropdown(dropdown => dropdown
				.addOption(UnitSystem.METRIC, 'Metric')
				.addOption(UnitSystem.IMPERIAL, 'Imperial')
				.addOption(UnitSystem.IMPERIAL_US, 'US')
				.setValue(this.plugin.settings!.unitSystem)
				.onChange(async (value) => {
					this.plugin.settings!.unitSystem = value as UnitSystem;
					await this.save();
				}));

		new Setting(containerEl)
			.setName('Convert cooking temperatures')
			.setDesc('Convert temperatures (°C/°F) to the selected unit system. When on, temperatures in recipe cards can be clicked to switch between Celsius and Fahrenheit.')
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings!.convertCookingTemps)
				.onChange(async (value) => {
					this.plugin.settings!.convertCookingTemps = value;
					await this.save();
				}));

		new Setting(containerEl)
			.setName('Unit options')
			.setHeading()

		new Setting(containerEl)
			.setName('Enabled unit systems')
			.setDesc('Choose which unit systems are available in recipe cards and while clicking ingredient units. cups/tbsp/tsp are always shown. At least one system must stay enabled.')
		for (const system of ALL_SYSTEMS) {
			new Setting(containerEl)
				.setName(this.systemLabel(system))
				.addToggle(toggle => toggle
					.setValue(this.plugin.settings!.enabledSystems.includes(system))
					.onChange(async (value) => {
						const current = this.plugin.settings!.enabledSystems;
						if (value && !current.includes(system)) {
							this.plugin.settings!.enabledSystems = [...current, system];
						} else if (!value && current.length > 1) {
							this.plugin.settings!.enabledSystems = current.filter((s) => s !== system);
						} else {
							toggle.setValue(true);
							return;
						}
						await this.save();
					}));
		}

		new Setting(containerEl)
			.setName('Always show units as written')
			.setDesc('When on, recipes open showing each ingredient in the unit it was written with, and the unit menu (ruler icon) is the only way to convert. When off, recipes are normalised to their units setting. Turning this on also lets "Set as default" keep mixed units in the note.')
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings!.preserveOriginalUnits)
				.onChange(async (value) => {
					this.plugin.settings!.preserveOriginalUnits = value;
					await this.save();
					this.app.workspace.getLeavesOfType(VIEW_TYPE_RECIPE).forEach((leaf) => {
						(leaf.view as RecipeView)?.renderRecipe();
					});
				}));

		new Setting(containerEl)
			.setName('Single cup system')
			.setDesc('Use one global set of cup/tbsp/tsp sizes for all unit systems. When off, each system uses its fixed standard sizes (Metric 250/15/5, Imperial 284.13/17.76/5.92, US 236.59/14.79/4.93 mL).')
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings!.useSingleCupSet)
				.onChange(async (value) => {
					this.plugin.settings!.useSingleCupSet = value;
					await this.save();
					this.cupInput?.setDisabled(!value);
					this.tbspInput?.setDisabled(!value);
					this.tspInput?.setDisabled(!value);
				}));

		new Setting(containerEl)
			.setName('Cup size (mL)')
			.setDesc('The volume of one cup in the single-cup system.')
			.addText(text => {
				text.setValue(String(this.plugin.settings!.cupMl))
					.setDisabled(!this.plugin.settings!.useSingleCupSet)
					.onChange(async (value) => {
						const parsed = parseFloat(value);
						if (isNaN(parsed) || parsed <= 0) return;
						this.plugin.settings!.cupMl = parsed;
						await this.save();
					});
				this.cupInput = text;
			});

		new Setting(containerEl)
			.setName('Tablespoon size (mL)')
			.setDesc('The volume of one tablespoon in the single-cup system.')
			.addText(text => {
				text.setValue(String(this.plugin.settings!.tbspMl))
					.setDisabled(!this.plugin.settings!.useSingleCupSet)
					.onChange(async (value) => {
						const parsed = parseFloat(value);
						if (isNaN(parsed) || parsed <= 0) return;
						this.plugin.settings!.tbspMl = parsed;
						await this.save();
					});
				this.tbspInput = text;
			});

		new Setting(containerEl)
			.setName('Teaspoon size (mL)')
			.setDesc('The volume of one teaspoon in the single-cup system.')
			.addText(text => {
				text.setValue(String(this.plugin.settings!.tspMl))
					.setDisabled(!this.plugin.settings!.useSingleCupSet)
					.onChange(async (value) => {
						const parsed = parseFloat(value);
						if (isNaN(parsed) || parsed <= 0) return;
						this.plugin.settings!.tspMl = parsed;
						await this.save();
					});
				this.tspInput = text;
			});

		new Setting(containerEl)
			.setName('Cup size presets')
			.setDesc('Fill the single-cup sizes with a standard preset.')
			.addButton(btn => btn.setButtonText('Metric').onClick(() => this.applyPreset(UnitSystem.METRIC)))
			.addButton(btn => btn.setButtonText('Imperial').onClick(() => this.applyPreset(UnitSystem.IMPERIAL)))
			.addButton(btn => btn.setButtonText('US').onClick(() => this.applyPreset(UnitSystem.IMPERIAL_US)));

		new Setting(containerEl)
			.setName('Treat level one heading as filename')
			.setDesc('If turned on, then in recipes that have a "# Level one heading", there should only be one – and it will be used as the recipe title. Turn this on if you usually start your notes with a level one heading that matches the filename, and turn it off if you would ever use headings like "# Ingredients", "# Directions", etc.')
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings!.treatH1AsFilename)
				.onChange(async (value) => {
					this.plugin.settings!.treatH1AsFilename = value;
					await this.save();
				}));

		new Setting(containerEl)
			.setName("Recipe card appearance")
			.setDesc("More options are available using the style settings plugin.")
			.setHeading()

		new Setting(containerEl)
			.setName('Render fractions in quantities as unicode')
			.setDesc('If on, fractions will appear like e.g. "½ cup". If off, they will appear like e.g. "1/2 cup".')
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings!.renderUnicodeFractions)
				.onChange(async (value) => {
					this.plugin.settings!.renderUnicodeFractions = value;
					await this.save();
				}));

		new Setting(containerEl)
			.setName("Hidden tags")
			.setDesc("Properties and tags that will be hidden from the recipe card. Spaces, dashes and underscores are ignored, as is capitalisation.")
		.addTextArea(text => text
			.setValue(this.plugin.settings!.hiddenTags.join("\n"))
			.onChange(async (value) => {
			this.plugin.settings!.hiddenTags = value.split("\n").map((t) => t.trim()).filter((t) => t !== "");
			await this.save();
		}));

		new Setting(containerEl)
			.setName('Display ingredients in two-column view with bullets')
			.setDesc('If turned on, will display bullets for all checkable ingredient lists – not just in single-column view.')
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings!.showBulletsTwoColumn)
				.onChange(async (value) => {
					this.plugin.settings!.showBulletsTwoColumn = value;
					await this.save();
				}));

		new Setting(containerEl)
			.setName('Maximum pixel width for single-column view')
			.setDesc('Recipe cards shown wider than this view will switch to two-column layout.')
			.addSlider(slider => slider
				.setDynamicTooltip()
				.setLimits(50, 2000, 10)
				.setValue(this.plugin.settings!.singleColumnMaxWidth)
				.onChange(async (value) => {
					this.plugin.settings!.singleColumnMaxWidth = value;
					await this.save();
				}))
		
		new Setting(containerEl)
			.setName('Recipe tag')
			.setDesc('The tag for recipes to set the view automatically. Spaces, dashes and underscores are ignored, as is capitalisation.')
			.addText((text) =>
				text
					.setPlaceholder('Enter a tag, e.g., recipe')
					.setValue(this.plugin.settings.tag)
					.onChange(async (value) => {
						this.plugin.settings.tag = value; // Update the setting
						await this.save(); // Save the setting
					})
			);

		new Setting(containerEl)
			.setName("Recipe import")
			.setHeading();

		new Setting(containerEl)
			.setName('Import folder')
			.setDesc('Vault folder that recipes imported from web pages are saved to, named after the recipe. Imported notes get the recipe tag above, so they open as recipes. Leave blank for the vault root.')
			.addText((text) =>
				text
					.setPlaceholder('Imports')
					.setValue(this.plugin.settings.importFolder)
					.onChange(async (value) => {
						this.plugin.settings.importFolder = value.trim();
						await this.save();
					})
			);
	}
}
