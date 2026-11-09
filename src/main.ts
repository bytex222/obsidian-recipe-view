import { App, Plugin, PluginSettingTab, Setting, TextComponent, WorkspaceLeaf, addIcon, TFile, FileView, debounce } from 'obsidian';
import { DEFAULT_UNIT, UnitSystem, setUnitConfig, CUP_SPOON_PRESETS } from './quantities';
import { DEFAULT_HEADING_ROUTING, HeadingRoutingSettings, isValidHeadingRegex, migrateHeadingSettings } from './headings';

import { RecipeView, VIEW_TYPE_RECIPE } from './recipe-view';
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
}

export default class RecipeViewPlugin extends Plugin {
	settings: RecipeViewPluginSettings = DEFAULT_SETTINGS;
	
	private manualViewChange = false;

	async onload() {
		await this.loadSettings();
		this.applyUnitConfig();

		this.registerView(VIEW_TYPE_RECIPE, (leaf) => new RecipeView(leaf, this));

		addIcon("recipe-whisk", WHISK_SVG)
		this.addRibbonIcon("recipe-whisk", "Toggle recipe view", () => {
			this.toggleView(false);
		});

		this.addCommand({
			id: "toggle-recipe-view",
			name: "Toggle between recipe card and markdown",
			checkCallback: (c) => this.toggleView(c),
		});
	
		this.registerEvent(
			this.app.workspace.on('active-leaf-change', this.handleFileOpen.bind(this))
		);

		// This adds a settings tab so the user can configure various aspects of the plugin
		this.addSettingTab(new RecipeViewSettingsTab(this.app, this));

		// Load style settings variables
		this.app.workspace.trigger("parse-style-settings");

		store.plugin.set(this);
	}

	onunload() {

	}
	
	async handleFileOpen() {
		const leaf = this.app.workspace.getMostRecentLeaf();
		const file = leaf?.view instanceof FileView ? leaf.view.file : null;
		
		// Skip handling the file change if the view was changed manually
		if (this.manualViewChange) {
			this.manualViewChange = false; // Reset the flag after handling
			return;
		}
		
		if (file instanceof TFile) {
			const fileCache = this.app.metadataCache.getFileCache(file);
			const tagsValue = getProperty(fileCache?.frontmatter, "tags");
			const tags = Array.isArray(tagsValue) ? tagsValue : [tagsValue];
			const wanted = normalizeKey(this.settings.tag);

			if (wanted && tags.some((tag) => normalizeKey(tag) === wanted)) {
				this.setRecipeView(leaf!);
			}
		}
	}

	toggleView(checking: boolean) {
		const activeLeaf = this.app.workspace.getMostRecentLeaf();

		if (activeLeaf?.getViewState().type == "markdown") {
			if (!checking) {
				// Set the flag to indicate that this is a manual view change
				this.manualViewChange = true;
				this.setRecipeView(activeLeaf!);
			}
		} else if (activeLeaf?.getViewState().type == VIEW_TYPE_RECIPE) {
			if (!checking) {
				this.manualViewChange = true;
				this.setMarkdownView(activeLeaf!);
			}
		} else {
			return false;
		}
		return true;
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
		this.settings = Object.assign({}, DEFAULT_SETTINGS, migrateHeadingSettings(await this.loadData()));
		// Guarantee at least one valid enabled system for the conversion engine.
		const valid = this.settings.enabledSystems?.filter((s) => ALL_SYSTEMS.includes(s));
		this.settings.enabledSystems = valid && valid.length > 0 ? valid : [UnitSystem.METRIC];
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
				await this.plugin.saveSettings();
				this.rerenderRecipes();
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
					await this.plugin.saveSettings();
					this.rerenderRecipes();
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
		await this.plugin.saveSettings();
		this.plugin.applyUnitConfig();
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

		new Setting(containerEl)
			.setName('Units regex')
			.setDesc('A regular expression for units of quantities of ingredients')
			.addText(text => text
				.setPlaceholder('tsp|tbsp|g')
				.setValue(this.plugin.settings!.unitRegex)
				.onChange(async (value) => {
					this.plugin.settings!.unitRegex = value;
					await this.plugin.saveSettings();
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
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('Convert cooking temperatures')
			.setDesc('Convert temperatures (°C/°F) to the selected unit system. When on, temperatures in recipe cards can be clicked to switch between Celsius and Fahrenheit.')
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings!.convertCookingTemps)
				.onChange(async (value) => {
					this.plugin.settings!.convertCookingTemps = value;
					await this.plugin.saveSettings();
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
						await this.plugin.saveSettings();
						this.plugin.applyUnitConfig();
					}));
		}

		new Setting(containerEl)
			.setName('Always show units as written')
			.setDesc('When on, recipes open showing each ingredient in the unit it was written with, and the unit menu (ruler icon) is the only way to convert. When off, recipes are normalised to their units setting. Turning this on also lets "Set as default" keep mixed units in the note.')
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings!.preserveOriginalUnits)
				.onChange(async (value) => {
					this.plugin.settings!.preserveOriginalUnits = value;
					await this.plugin.saveSettings();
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
					await this.plugin.saveSettings();
					this.plugin.applyUnitConfig();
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
						await this.plugin.saveSettings();
						this.plugin.applyUnitConfig();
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
						await this.plugin.saveSettings();
						this.plugin.applyUnitConfig();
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
						await this.plugin.saveSettings();
						this.plugin.applyUnitConfig();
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
			.setDesc('If turned on, then in recipes that have a "# Level one heading", there should only be one – and it will be used as the recipe title. Turn this on if you usually start your notes with a level one heading that matches the filename, and turn it off if you would ever use headings like "# Ingredients", "# Directons", etc.')
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings!.treatH1AsFilename)
				.onChange(async (value) => {
					this.plugin.settings!.treatH1AsFilename = value;
					await this.plugin.saveSettings();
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
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName("Hidden Tags")
			.setDesc("Properties and tags that will be hidden from the recipe card. Spaces, dashes and underscores are ignored, as is capitalisation.")
		.addTextArea(text => text
			.setValue(this.plugin.settings!.hiddenTags.join("\n"))
			.onChange(async (value) => {
			this.plugin.settings!.hiddenTags = value.split("\n");
			await this.plugin.saveSettings();
		}));

		new Setting(containerEl)
			.setName('Display ingredients in two-column view with bullets')
			.setDesc('If turned on, will display bullets for all checkable ingredient lists – not just in single-column view.')
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings!.showBulletsTwoColumn)
				.onChange(async (value) => {
					this.plugin.settings!.showBulletsTwoColumn = value;
					await this.plugin.saveSettings();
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
					await this.plugin.saveSettings()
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
						await this.plugin.saveSettings(); // Save the setting
					})
			);
	}
}
