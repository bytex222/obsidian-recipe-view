import { DropdownComponent, ExtraButtonComponent, Setting, SliderComponent, TextComponent } from "obsidian";
import type RecipeViewPlugin from "./main";
import {
	ACCENT_LOCATION_NAMES, ACCENT_STYLE_NAMES, CARD_PRESETS, CardDesign, CardPresetId, DIVIDER_STYLE_NAMES,
	FONT_TYPE_NAMES, LAYOUT_NAMES, TEXT_LINE_STYLE_NAMES, TEXT_SIZE_RANGE, applyPreset, cloneDesign, findSaved,
	LINES_RANGE, matchPreset, matchSaved, normalizeLines, normalizeSize, saveDesignAs,
} from "./card-design";
import { linesPerCard, textSizeForLines } from "./card-compose";
import { DesignNameModal } from "./design-name-modal";

/**
 * The card design controls, shown in the export menu: a preset, then a
 * control for each part. Choosing a preset fills in the controls; changing a
 * control makes the design custom. Every change is saved to the settings,
 * then `onChange` is called.
 */
export function renderCardDesignSettings(
	el: HTMLElement, plugin: RecipeViewPlugin, onChange: () => void,
): void {
	el.empty();
	const settings = plugin.settings;
	const design = settings.cardDesign;
	let presetDropdown: DropdownComponent | null = null;
	/** The dropdown's value for a design: a preset id, "saved:<n>", or "custom". */
	const designChoice = () => {
		// A saved design shows by its own name, even if it equals a preset.
		const at = matchSaved(design, settings.savedCardDesigns);
		return at >= 0 ? `saved:${at}` : matchPreset(design) ?? 'custom';
	};
	let deleteButton: ExtraButtonComponent | null = null;
	const showPreset = () => {
		const choice = designChoice();
		presetDropdown?.setValue(choice);
		deleteButton?.extraSettingsEl.toggle(choice.startsWith('saved:'));
	};
	/** Shows the lines a full card has, which the text size and layout can change. */
	let refreshLines = () => {};
	/** Save a change; redraw when the controls shown depend on it. */
	const changed = async (redraw = false) => {
		await plugin.saveSettings();
		if (redraw) renderCardDesignSettings(el, plugin, onChange);
		else {
			showPreset();
			refreshLines();
		}
		onChange();
	};

	new Setting(el)
		.setName('Card design')
		.setDesc('Start from a preset or a saved design, then change any part below. Save a design to use it again later. Changes are kept for later exports.')
		.addDropdown((dropdown) => {
			presetDropdown = dropdown;
			const group = (label: string) => dropdown.selectEl.createEl('optgroup', { attr: { label } });
			const presets = group('Presets');
			for (const [id, preset] of Object.entries(CARD_PRESETS)) {
				presets.createEl('option', { value: id, text: preset.name });
			}
			if (settings.savedCardDesigns.length > 0) {
				const saved = group('Saved designs');
				settings.savedCardDesigns.forEach((d, i) => saved.createEl('option', { value: `saved:${i}`, text: d.name }));
			}
			dropdown.addOption('custom', 'Custom (unsaved)');
			dropdown.onChange(async (value) => {
				if (value in CARD_PRESETS) {
					settings.cardDesign = applyPreset(value as CardPresetId, design);
				} else if (value.startsWith('saved:')) {
					const saved = settings.savedCardDesigns[Number(value.slice(6))];
					if (!saved) return;
					settings.cardDesign = cloneDesign(saved.design);
				} else {
					return;
				}
				await changed(true);
			});
		})
		.addExtraButton((button) => button
			.setIcon('save')
			.setTooltip('Save this design')
			.onClick(() => {
				const at = matchSaved(design, settings.savedCardDesigns);
				const initial = at >= 0 ? settings.savedCardDesigns[at].name : '';
				new DesignNameModal(plugin.app, initial,
					(name) => findSaved(settings.savedCardDesigns, name) !== undefined,
					async (name) => {
						settings.savedCardDesigns = saveDesignAs(settings.savedCardDesigns, name, design);
						await changed(true);
					}).open();
			}))
		.addExtraButton((button) => {
			deleteButton = button;
			button
				.setIcon('trash')
				.setTooltip('Delete this saved design')
				.onClick(async () => {
					const at = matchSaved(design, settings.savedCardDesigns);
					if (at < 0) return;
					// The design stays in use; it just isn't saved any more.
					settings.savedCardDesigns = settings.savedCardDesigns.filter((_, i) => i !== at);
					await changed(true);
				});
		});
	showPreset();

	new Setting(el)
		.setName('Layout')
		.setDesc('Two columns puts the ingredients beside the directions. Index card writes one column on ruled lines, ingredients on the front and directions on the back, like Mom\'s cards.')
		.addDropdown((dropdown) => dropdown
			.addOptions(LAYOUT_NAMES)
			.setValue(design.layout)
			.onChange(async (value) => {
				design.layout = value as CardDesign['layout'];
				await changed();
			}));

	new Setting(el)
		.setName('Font')
		.setDesc('Typeface and colour of the title and text.')
		.addDropdown((dropdown) => dropdown
			.addOptions(FONT_TYPE_NAMES)
			.setValue(design.font.type)
			.onChange(async (value) => {
				design.font.type = value as CardDesign['font']['type'];
				await changed(true);
			}))
		.addColorPicker((picker) => picker
			.setValue(design.font.color)
			.onChange(async (value) => {
				design.font.color = value;
				await changed();
			}));
	const sizeSlider = (name: string, desc: string, key: 'size' | 'titleSize') => {
		let slider: SliderComponent | null = null;
		let box: TextComponent | null = null;
		/** Set while the box moves the slider, so the slider doesn't round what's being typed. */
		let typing = false;
		const setting = new Setting(el)
			.setName(name)
			.setDesc(desc)
			.addSlider((s) => {
				slider = s;
				s.setLimits(TEXT_SIZE_RANGE.min, TEXT_SIZE_RANGE.max, TEXT_SIZE_RANGE.step)
					.setValue(design.font[key])
					.onChange(async (value) => {
						if (typing) return;
						design.font[key] = value;
						box?.setValue(String(value));
						await changed();
					});
			})
			.addText((text) => {
				box = text;
				text.inputEl.type = 'number';
				text.inputEl.min = String(TEXT_SIZE_RANGE.min);
				text.inputEl.max = String(TEXT_SIZE_RANGE.max);
				text.inputEl.addClass('recipe-card-size-input');
				text.setValue(String(design.font[key]))
					.onChange(async (value) => {
						// Apply sizes as they're typed, once they're in range; the
						// box is tidied up when it loses focus.
						const n = parseFloat(value);
						if (!Number.isFinite(n) || n < TEXT_SIZE_RANGE.min || n > TEXT_SIZE_RANGE.max) return;
						design.font[key] = normalizeSize(n, design.font[key]);
						typing = true;
						slider?.setValue(design.font[key]);
						typing = false;
						await changed();
					});
				text.inputEl.addEventListener('blur', async () => {
					const size = normalizeSize(text.getValue(), design.font[key]);
					text.setValue(String(size));
					if (size === design.font[key]) return;
					design.font[key] = size;
					typing = true;
					slider?.setValue(size);
					typing = false;
					await changed();
				});
			})
			.addExtraButton((button) => button
				.setIcon('reset')
				.setTooltip('Reset to 100%')
				.onClick(async () => {
					design.font[key] = 100;
					await changed(true);
				}));
		const unit = setting.controlEl.createSpan({ cls: 'recipe-card-size-unit', text: '%' });
		(box as TextComponent | null)?.inputEl.after(unit);
		return setting;
	};
	sizeSlider('Text size', design.font.linesLinked
		? 'Size of the ingredients, directions and notes, as a percentage of the layout\'s own. Linked to the lines per card below: larger text spaces the lines further apart, so it may need more cards.'
		: 'Size of the ingredients, directions and notes, as a percentage of the layout\'s own. The lines per card below stay as they are.', 'size');

	let linesBox: TextComponent | null = null;
	refreshLines = () => linesBox?.setValue(String(linesPerCard(design)));
	new Setting(el)
		.setName('Lines per card')
		.setDesc(design.font.linesLinked
			? 'Lines on a full card (an index card\'s back). Linked to the text size: changing one changes the other. Click the link to set them separately.'
			: 'Lines on a full card (an index card\'s back), spaced evenly whatever the text size. Click the link to tie them to the text size again.')
		.addText((text) => {
			linesBox = text;
			text.inputEl.type = 'number';
			text.inputEl.min = String(LINES_RANGE.min);
			text.inputEl.max = String(LINES_RANGE.max);
			text.inputEl.addClass('recipe-card-size-input');
			text.setValue(String(linesPerCard(design)));
			// Applied once typing is done, as linked lines move the text size slider.
			text.inputEl.addEventListener('change', async () => {
				const lines = normalizeLines(text.getValue(), linesPerCard(design));
				if (design.font.linesLinked) {
					design.font.size = textSizeForLines(design, lines);
					await changed(true);
				} else {
					design.font.lines = lines;
					text.setValue(String(lines));
					await changed();
				}
			});
		})
		.addExtraButton((button) => button
			.setIcon(design.font.linesLinked ? 'link' : 'unlink')
			.setTooltip(design.font.linesLinked
				? 'Linked to the text size: click to set the lines separately'
				: 'Set separately: click to link the lines to the text size')
			.onClick(async () => {
				if (design.font.linesLinked) {
					// Keep the lines as they are now, then let the text size change alone.
					design.font.lines = linesPerCard(design);
					design.font.linesLinked = false;
				} else {
					design.font.linesLinked = true;
				}
				await changed(true);
			}));

	sizeSlider('Title size', 'Size of the title, as a percentage of the layout\'s own. A title too long for the card is still made smaller to fit.', 'titleSize');
	if (design.font.type === 'custom') {
		new Setting(el)
			.setName('Installed font')
			.setDesc('Name of a font installed on this computer. Photoshop needs it too to keep it in PSD text layers.')
			.addText((text) => text
				.setPlaceholder('Georgia')
				.setValue(design.font.custom)
				.onChange(async (value) => {
					design.font.custom = value.trim();
					await changed();
				}));
	}

	const styled = (
		name: string, desc: string, options: Record<string, string>,
		part: { style: string; color: string },
	) => new Setting(el)
		.setName(name)
		.setDesc(desc)
		.addDropdown((dropdown) => dropdown
			.addOptions(options)
			.setValue(part.style)
			.onChange(async (value) => {
				part.style = value;
				await changed();
			}))
		.addColorPicker((picker) => picker
			.setValue(part.color)
			.onChange(async (value) => {
				part.color = value;
				await changed();
			}));
	styled('Title divider', 'The line under the title: the template\'s ornament, a line, or none.',
		DIVIDER_STYLE_NAMES, design.titleDivider);
	styled('Ingredients divider', 'Between the ingredients and the directions. On an index card it\'s a line across the blank row between them (an ornament is drawn as a solid line).',
		DIVIDER_STYLE_NAMES, design.ingredientsDivider);
	styled('Text lines', 'Ruled lines under the text, as on a lined card.', TEXT_LINE_STYLE_NAMES, design.textLines);

	new Setting(el)
		.setName('Corner accent')
		.setDesc('A picture in one corner of the first card. The colour is used for drawn accents; the scan and an image keep their own colours.')
		.addDropdown((dropdown) => dropdown
			.addOptions(ACCENT_STYLE_NAMES)
			.setValue(design.accent.style)
			.onChange(async (value) => {
				design.accent.style = value as CardDesign['accent']['style'];
				await changed(true);
			}))
		.addDropdown((dropdown) => dropdown
			.addOptions(ACCENT_LOCATION_NAMES)
			.setValue(design.accent.location)
			.onChange(async (value) => {
				design.accent.location = value as CardDesign['accent']['location'];
				await changed();
			}))
		.addColorPicker((picker) => picker
			.setValue(design.accent.color)
			.onChange(async (value) => {
				design.accent.color = value;
				await changed();
			}));
	if (design.accent.style === 'image') {
		new Setting(el)
			.setName('Accent image')
			.setDesc('Vault path of the picture, such as art cut from a photo of a card; a PNG with a transparent background works best. If it can\'t be loaded, the card gets drawn blueberries.')
			.addText((text) => text
				.setPlaceholder('Images/Card art.png')
				.setValue(design.accent.image)
				.onChange(async (value) => {
					design.accent.image = value.trim();
					await changed();
				}));
	}
}
