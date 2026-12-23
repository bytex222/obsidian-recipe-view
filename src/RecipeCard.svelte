<script lang="ts">
	import { CachedMetadata, Component, Menu, Notice, TFile } from "obsidian";
	import RecipeCardTitleBlock from "./RecipeCardTitleBlock.svelte";
	import RecipeViewPlugin from "./main";
	import store from "./store";
	import ScaleSelector from "./ScaleSelector.svelte";
	import Fraction from "fraction.js";
	import RecipeCardTwoColumn from "./RecipeCardTwoColumn.svelte";
	import RecipeCardSplitSteps from "./RecipeCardSplitSteps.svelte";
	import RecipeCardOneColumn from "./RecipeCardOneColumn.svelte";
	import { ParsedRecipe, ParsedRecipeComponent } from "./parsing";
	import { RecipeView } from "./recipe-view";
	import { get } from "svelte/store";
	import { onDestroy } from "svelte";
	import { UnitSystem, bakeScaledQuantities, bakeScaledTemperatures, getUnitSystem, resolveDisplayTarget } from "./quantities";
	import type { DisplayMode } from "./quantities";
	import { setFrontmatterServings, setFrontmatterUnitStandard, setFrontmatterLastMade } from "./frontmatter";
	import { getProperty } from "./properties";

	let plugin: RecipeViewPlugin;
	const unsubPlugin = store.plugin.subscribe((p) => (plugin = p));

	// Props to be passed in
	export let parsedRecipe: ParsedRecipe;
	export let metadata: CachedMetadata | undefined;
	export let file: TFile;
	/** The view showing the card; null when it is rendered off-screen for export. */
	export let view: RecipeView | null = null;
	export let renderComponent: Component;
	export let baseServings: number;
	export let servingType: string;
	export let recipeStandard: UnitSystem;
	export let rawText: string;
	/** Servings to show at first, if not the note's own. */
	export let initialServings: number | undefined = undefined;

	let servingsNum: number = initialServings ?? baseServings;

	/** The servings the card shows. */
	export function currentServings(): number {
		return servingsNum;
	}

	onDestroy(() => {
		unsubPlugin();
	});

	// Recipe scaling
	let qtyScale: Fraction;
	$: parsedRecipe?.qtyScaleStore.set(qtyScale);

	export async function setAsDefault() {
		const currentOverrides = get(store.ingredientOverrides);
		const currentTempOverrides = get(store.temperatureOverrides);
		const currentUnitSystem = get(store.unitSystem);
		const displayMode = get(store.displayMode);
		const currentServings = servingsNum;
		const scale = qtyScale ?? new Fraction(1);

		// Bake the currently displayed units (including manual overrides) and
		// scaled quantities into the markdown, so the file becomes the new base
		const quantities = parsedRecipe.quantityEntries.map((entry) => ({
			value: entry.value,
			format: entry.format,
			unit: entry.unit,
			unitOverride: currentOverrides[entry.key] ?? null,
			matchText: entry.matchText,
		}));
		const baked = bakeScaledQuantities(
			rawText,
			plugin.settings.unitRegex,
			scale,
			plugin.settings.renderUnicodeFractions,
			displayMode,
			quantities,
			recipeStandard,
		);
		if (baked.text === null) {
			const reasons = baked.failures
				.map((f) => `"${f.matchText}" ${f.reason}`)
				.join("; ");
			new Notice(`Could not save recipe as default: ${reasons}`);
			return;
		}

		// Also bake the currently displayed temperatures (if any were parsed).
		let bakedText = baked.text;
		const temperatures = parsedRecipe.temperatureEntries.map((entry) => ({
			values: entry.values,
			unit: entry.unit,
			unitOverride: currentTempOverrides[entry.key] ?? null,
			matchText: entry.matchText,
		}));
		if (temperatures.length > 0) {
			const bakedTemps = bakeScaledTemperatures(bakedText, currentUnitSystem, temperatures);
			if (bakedTemps.text === null) {
				const reasons = bakedTemps.failures
					.map((f) => `"${f.matchText}" ${f.reason}`)
					.join("; ");
				new Notice(`Could not save recipe as default: ${reasons}`);
				return;
			}
			bakedText = bakedTemps.text;
		}

		// Persist the current servings and unit standard to frontmatter so
		// the baked note's native units are interpreted correctly on load.
		// Mixed units are recorded as `mixed`.
		const detectedStandard = detectUnitStandard(quantities, displayMode, currentUnitSystem);
		const result = setFrontmatterUnitStandard(
			setFrontmatterServings(bakedText, currentServings),
			detectedStandard,
		);

		// Write the file once
		if (!plugin.app.vault.getAbstractFileByPath(file.path)) {
			new Notice("Could not save recipe as default: the note no longer exists.");
			return;
		}
		try {
			await plugin.app.vault.modify(file, result);
		} catch (e) {
			new Notice(`Could not save recipe as default: ${String(e)}`);
			return;
		}

		recipeStandard = detectedStandard === "mixed" ? recipeStandard : detectedStandard;
		baseServings = currentServings;

		// Wait for the metadata cache to pick up the new frontmatter so the
		// re-render reads the fresh base servings (otherwise the card would
		// open at scale != 1)
		await new Promise<void>((resolve) => {
			const timer = setTimeout(resolve, 200);
			const listener = (changedFile: unknown) => {
				if ((changedFile as TFile).path === file.path) {
					clearTimeout(timer);
					plugin.app.metadataCache.off("changed", listener);
					resolve();
				}
			};
			plugin.app.metadataCache.on("changed", listener);
		});

		// Re-render from the updated file
		try {
			await view?.renderRecipe();
		} catch (e) {
			new Notice(`Recipe saved as default, but the card couldn't be re-rendered: ${String(e)}`);
		}
	}

	export async function markMadeToday() {
		if (!plugin.app.vault.getAbstractFileByPath(file.path)) {
			new Notice("Could not mark recipe as made today: the note no longer exists.");
			return;
		}
		const text = await plugin.app.vault.read(file);
		const now = new Date();
		const dateStr =
			`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
		const result = setFrontmatterLastMade(text, dateStr);

		try {
			await plugin.app.vault.modify(file, result);
		} catch (e) {
			new Notice(`Could not mark recipe as made today: ${String(e)}`);
			return;
		}

		// Wait for the metadata cache to pick up the new frontmatter so the
		// re-render reflects the updated date
		await new Promise<void>((resolve) => {
			const timer = setTimeout(resolve, 200);
			const listener = (changedFile: unknown) => {
				if ((changedFile as TFile).path === file.path) {
					clearTimeout(timer);
					plugin.app.metadataCache.off("changed", listener);
					resolve();
				}
			};
			plugin.app.metadataCache.on("changed", listener);
		});

		try {
			await view?.renderRecipe();
		} catch (e) {
			new Notice(`Marked as made today, but the card couldn't be re-rendered: ${String(e)}`);
			return;
		}
		new Notice(`Marked as made today (${dateStr})`);
	}

	function defaultUnitsMode(): DisplayMode {
		return plugin.settings.preserveOriginalUnits ? "mixed" : recipeStandard;
	}

	function setDisplayMode(mode: DisplayMode) {
		store.displayMode.set(mode);
		store.unitSystem.set(mode === "mixed" ? recipeStandard : mode);
		store.ingredientOverrides.set({});
		store.temperatureOverrides.set({});
	}

	function resetToDefault() {
		servingsNum = baseServings;
	}

	function resetUnitsToDefault() {
		setDisplayMode(defaultUnitsMode());
	}

	function systemLabel(system: UnitSystem): string {
		if (system === UnitSystem.METRIC) return "Metric";
		if (system === UnitSystem.IMPERIAL) return "Imperial";
		return "US";
	}

	function detectUnitStandard(
		quantities: Array<{ unit: string | null; unitOverride: string | null }>,
		displayMode: DisplayMode,
		fallback: UnitSystem,
	): UnitSystem | "mixed" {
		const systems = new Set<UnitSystem>();
		for (const q of quantities) {
			const target = resolveDisplayTarget(q.unit, q.unitOverride, displayMode, recipeStandard);
			const system = getUnitSystem(target.unit);
			if (system) systems.add(system);
		}
		if (systems.size === 0) return fallback;
		if (systems.size === 1) {
			const only = [...systems][0];
			return only === UnitSystem.IMPERIAL && fallback === UnitSystem.IMPERIAL_US
				? UnitSystem.IMPERIAL_US
				: only;
		}
		return "mixed";
	}

	export function showUnitMenu(event: MouseEvent) {
		const menu = new Menu();
		const mode = get(store.displayMode);
		for (const system of plugin.settings.enabledSystems) {
			menu.addItem((item) =>
				item
					.setTitle(systemLabel(system))
					.setChecked(mode === system)
					.onClick(() => setDisplayMode(system))
			);
		}
		if (plugin.settings.preserveOriginalUnits) {
			menu.addItem((item) =>
				item
					.setTitle("As written")
					.setChecked(mode === "mixed")
					.onClick(() => setDisplayMode("mixed"))
			);
		}
		menu.addSeparator();
		menu.addItem((item) =>
			item
				.setTitle("Reset to default")
				.setIcon("rotate-ccw")
				.onClick(() => resetUnitsToDefault())
		);
		menu.showAtMouseEvent(event);
	}

	// Determining the recipe format
	let containerWidth: number;
	$: isBelowSingleColumnWidth =
		containerWidth < plugin.settings.singleColumnMaxWidth;
	$: twoColumnSideComponents =
		parsedRecipe?.sections.flatMap(
			({ sideComponents }) => sideComponents
		) || [];
	$: twoColumnMainComponents =
		parsedRecipe?.sections.map(({ mainComponents }) => mainComponents) ||
		[];
	$: singleColumnSections = parsedRecipe?.sections.map((s) =>
		s.sideComponents
			.concat(s.mainComponents)
			.sort(
				(a: ParsedRecipeComponent, b: ParsedRecipeComponent) =>
					a.origIndex - b.origIndex
			)
	);

	// Titleblock variables
	$: title = parsedRecipe.title ? parsedRecipe.title : file.basename;
	$: frontmatter = metadata?.frontmatter || {};
	$: cssClasses = (getProperty(frontmatter, "cssclasses") as string[] | undefined)?.join(" ");

	// DOM searching and manipulating keyboard shortcuts
	let container: HTMLDivElement;

	function checkNext(focusOnly: boolean) {
		const nextUnchecked = container.querySelector(
			"input[type=checkbox]:not(:checked)"
		) as HTMLInputElement;
		if (nextUnchecked) {
			if (!focusOnly) nextUnchecked.checked = true;
			nextUnchecked.focus();
		}
	}

	function uncheckPrevious() {
		const checked = container.querySelectorAll(
			"input[type=checkbox]:checked"
		) as NodeListOf<HTMLInputElement>;
		if (checked.length > 0) {
			const lastChecked = checked.item(checked.length - 1);
			lastChecked.checked = false;
			lastChecked.focus();
		}
	}

	function updateStepProgress() {
		const radios = container.querySelectorAll(
			"input[type=radio]"
		) as NodeListOf<HTMLInputElement>;
		let checkedIndex = -1;
		for (let i = 0; i < radios.length; i++) {
			if (radios.item(i).checked) {
				checkedIndex = i;
				break;
			}
		}
		radios.forEach((radio, i) => {
			const step = (radio as HTMLElement).closest("li") ?? (radio as HTMLElement).closest(".leaf");
			step?.classList.toggle("done", checkedIndex !== -1 && i < checkedIndex);
		});
	}

	function advanceStep(focusOnly: boolean) {
		const steps = container.querySelectorAll(
			"input[type=radio]"
		) as NodeListOf<HTMLInputElement>;
		for (let i = 0; i < steps.length; i++) {
			if (steps.item(i).checked) {
				if (!focusOnly && steps.item(i + 1))
					steps.item(i + 1).checked = true;
				if (focusOnly || steps.item(i + 1))
					steps.item(focusOnly ? i : i + 1).focus();
				if (!focusOnly) updateStepProgress();
				return;
			}
		}
		if (!focusOnly) steps.item(0).checked = true;
		steps.item(0).focus();
		if (!focusOnly) updateStepProgress();
	}

	function retreatStep() {
		const steps = container.querySelectorAll(
			"input[type=radio]"
		) as NodeListOf<HTMLInputElement>;
		for (let i = 1; i < steps.length; i++) {
			if (steps.item(i).checked) {
				steps.item(i - 1).checked = true;
				steps.item(i - 1).focus();
				updateStepProgress();
				return;
			}
		}
	}

	function handleStepChange(e: Event) {
		const target = e.target as HTMLInputElement;
		if (target.tagName === "INPUT" && target.type === "radio") {
			updateStepProgress();
		}
	}

	function handleKeydown(e: KeyboardEvent) {
		// Single-key shortcuts must not fire while typing (servings box,
		// find bar) or alongside modifier keys (app hotkeys).
		if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
		const target = e.target as HTMLElement | null;
		if (
			target &&
			(target.isContentEditable ||
				target.tagName === "TEXTAREA" ||
				(target.tagName === "INPUT" && !["checkbox", "radio"].includes((target as HTMLInputElement).type)))
		) {
			return;
		}
		if (e.key == "n") {
			checkNext(false);
		} else if (e.key == "p") {
			uncheckPrevious();
		} else if (e.key == "j") {
			advanceStep(false);
		} else if (e.key == "k") {
			retreatStep();
		} else if (e.key == "[") {
			servingsNum = Math.max(1, Math.round((servingsNum - 1) * 100) / 100);
		} else if (e.key == "]") {
			servingsNum = Math.round((servingsNum + 1) * 100) / 100;
		} else if (e.key == "h") {
			checkNext(true);
		} else if (e.key == "l") {
			advanceStep(true);
		}
	}
</script>

<!-- svelte-ignore a11y-no-noninteractive-element-interactions -->
<div
	class={cssClasses}
	class:container={true}
	class:markdown-rendered={true}
	bind:clientWidth={containerWidth}
	bind:this={container}
	on:keydown={handleKeydown}
	on:change={handleStepChange}
	role="document"
>
	{#if isBelowSingleColumnWidth != false || twoColumnSideComponents.length == 0 || twoColumnMainComponents.flat().length == 0}
		<RecipeCardOneColumn sections={singleColumnSections}>
			<ScaleSelector
				slot="scaleselector"
				bind:scale={qtyScale}
				bind:servingsNum
				{baseServings}
				{servingType}
				onReset={resetToDefault}
			/>

			<RecipeCardTitleBlock
				slot="titleblock"
				{title}
				{frontmatter}
				thumbnailPath={parsedRecipe?.thumbnailPath}
				singleColumn={true}
				app={plugin}
				{file}
				{renderComponent}
			/>
		</RecipeCardOneColumn>
	{:else if parsedRecipe?.sections.length <= 3}
		<RecipeCardTwoColumn
			sideColumnComponents={twoColumnSideComponents}
			mainColumnSections={twoColumnMainComponents}
		>
			<ScaleSelector
				slot="scaleselector"
				bind:scale={qtyScale}
				bind:servingsNum
				{baseServings}
				{servingType}
				onReset={resetToDefault}
			/>

			<RecipeCardTitleBlock
				slot="titleblock"
				{title}
				{frontmatter}
				thumbnailPath={parsedRecipe?.thumbnailPath}
				singleColumn={false}
				app={plugin}
				{file}
				{renderComponent}
			/>
		</RecipeCardTwoColumn>
	{:else}
		<RecipeCardSplitSteps sections={parsedRecipe?.sections}>
			<ScaleSelector
				slot="scaleselector"
				bind:scale={qtyScale}
				bind:servingsNum
				{baseServings}
				{servingType}
				onReset={resetToDefault}
			/>

			<RecipeCardTitleBlock
				slot="titleblock"
				{title}
				{frontmatter}
				thumbnailPath={parsedRecipe?.thumbnailPath}
				singleColumn={false}
				app={plugin}
				{file}
				{renderComponent}
			/>
		</RecipeCardSplitSteps>
	{/if}
</div>

<style>
	.container {
		position: relative;
		top: 0;
		left: 0;
		right: 0;
		height: 100%;
		width: 100%;
		display: block;
	}

	/* Hide strange mobile frontmatter stuff */
	:global(.recipe-card div:has(> .frontmatter-section)) {
		display: none;
	}
</style>
