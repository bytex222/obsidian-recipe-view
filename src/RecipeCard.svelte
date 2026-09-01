<script lang="ts">
	import { CachedMetadata, Notice, TFile } from "obsidian";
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
	import { UnitSystem, bakeScaledQuantities } from "./quantities";
	import { setFrontmatterServings, setFrontmatterUnitStandard } from "./frontmatter";

	let plugin: RecipeViewPlugin;
	store.plugin.subscribe((p) => (plugin = p));

	// Suppresses reactive state persistence while setAsDefault is writing the
	// baked state explicitly, so an interleaved reactive write can't clobber it.
	let isSettingDefault = false;

	// Props to be passed in
	export let parsedRecipe: ParsedRecipe;
	export let metadata: CachedMetadata | undefined;
	export let file: TFile;
	export let view: RecipeView;
	export let baseServings: number;
	export let servingType: string;
	export let recipeStandard: UnitSystem;
	export let rawText: string;

	// Initialize state from saved state or defaults
	const pluginInstance = get(store.plugin);
	const savedState = pluginInstance.getRecipeState(file.path);
	const initialServings = savedState?.servings ?? baseServings;
	let servingsNum: number = initialServings;
	let recipeDefaultUnitSystem: UnitSystem = recipeStandard;
	let unitSystemForRecipe: UnitSystem = savedState?.unitSystem ?? recipeDefaultUnitSystem;
	let currentDefaultServings: number = savedState?.defaultServings ?? baseServings;
	let currentDefaultIngredientOverrides: Record<string, string> = savedState?.defaultIngredientOverrides ?? {};

	// Keep unitSystemForRecipe in sync with the global store
	store.unitSystem.subscribe((s) => { unitSystemForRecipe = s; });

	// Recipe scaling
	let qtyScale: Fraction;
	$: parsedRecipe?.qtyScaleStore.set(qtyScale);

	// Persist state on every change
	$: if (!isSettingDefault && servingsNum !== undefined) {
		plugin.setRecipeState(file.path, {
			servings: servingsNum,
			unitSystem: unitSystemForRecipe,
			defaultUnitSystem: recipeDefaultUnitSystem,
			ingredientOverrides: get(store.ingredientOverrides),
			defaultServings: currentDefaultServings,
			defaultIngredientOverrides: currentDefaultIngredientOverrides,
		});
	}

	// Persist when ingredient overrides change
	store.ingredientOverrides.subscribe((overrides) => {
		if (isSettingDefault) return;
		plugin.setRecipeState(file.path, {
			servings: servingsNum,
			unitSystem: unitSystemForRecipe,
			defaultUnitSystem: recipeDefaultUnitSystem,
			ingredientOverrides: overrides,
			defaultServings: currentDefaultServings,
			defaultIngredientOverrides: currentDefaultIngredientOverrides,
		});
	});

	export async function setAsDefault() {
		isSettingDefault = true;
		try {
			const currentOverrides = get(store.ingredientOverrides);
			const currentUnitSystem = get(store.unitSystem);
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
				currentUnitSystem,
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

			// Persist the current servings and unit standard to frontmatter so
			// the baked note's native units are interpreted correctly on load
			const result = setFrontmatterUnitStandard(
				setFrontmatterServings(baked.text, currentServings),
				currentUnitSystem,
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

			// Save the baked state as the new per-recipe default
			plugin.setRecipeState(file.path, {
				servings: currentServings,
				unitSystem: currentUnitSystem,
				defaultUnitSystem: currentUnitSystem,
				ingredientOverrides: currentOverrides,
				defaultServings: currentServings,
				defaultIngredientOverrides: currentOverrides,
			});

			recipeDefaultUnitSystem = currentUnitSystem;
			recipeStandard = currentUnitSystem;
			currentDefaultServings = currentServings;
			currentDefaultIngredientOverrides = currentOverrides;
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
				await view.renderRecipe();
			} catch (e) {
				new Notice(`Recipe saved as default, but the card couldn't be re-rendered: ${String(e)}`);
			}
		} finally {
			isSettingDefault = false;
		}
	}

	function resetToDefault() {
		const currentState = plugin.getRecipeState(file.path);
		servingsNum = currentState?.defaultServings ?? baseServings;
		store.unitSystem.set(recipeStandard);
		store.ingredientOverrides.set(currentState?.defaultIngredientOverrides ?? {});
	}

	function resetUnitsToDefault() {
		store.unitSystem.set(recipeDefaultUnitSystem);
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
				return;
			}
		}
		if (!focusOnly) steps.item(0).checked = true;
		steps.item(0).focus();
	}

	function retreatStep() {
		const steps = container.querySelectorAll(
			"input[type=radio]"
		) as NodeListOf<HTMLInputElement>;
		for (let i = 1; i < steps.length; i++) {
			if (steps.item(i).checked) {
				steps.item(i - 1).checked = true;
				steps.item(i - 1).focus();
				return;
			}
		}
	}

	function handleKeypress(e: KeyboardEvent) {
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
	class={frontmatter?.cssclasses?.join(" ")}
	class:container={true}
	class:markdown-rendered={true}
	bind:clientWidth={containerWidth}
	bind:this={container}
	on:keypress={handleKeypress}
	role="document"
>
	{#if isBelowSingleColumnWidth != false || twoColumnSideComponents.length == 0 || twoColumnMainComponents.flat().length == 0}
		<RecipeCardOneColumn sections={singleColumnSections}>
			<ScaleSelector
				slot="scaleselector"
				bind:scale={qtyScale}
				bind:servingsNum
				bind:unitSystem={unitSystemForRecipe}
				{baseServings}
				{servingType}
				onReset={resetToDefault}
				onResetUnits={resetUnitsToDefault}
			/>

			<RecipeCardTitleBlock
				slot="titleblock"
				{title}
				{frontmatter}
				thumbnailPath={parsedRecipe?.thumbnailPath}
				singleColumn={true}
				app={plugin}
				{file}
				{view}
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
				bind:unitSystem={unitSystemForRecipe}
				{baseServings}
				{servingType}
				onReset={resetToDefault}
				onResetUnits={resetUnitsToDefault}
			/>

			<RecipeCardTitleBlock
				slot="titleblock"
				{title}
				{frontmatter}
				thumbnailPath={parsedRecipe?.thumbnailPath}
				singleColumn={false}
				app={plugin}
				{file}
				{view}
			/>
		</RecipeCardTwoColumn>
	{:else}
		<RecipeCardSplitSteps sections={parsedRecipe?.sections}>
			<ScaleSelector
				slot="scaleselector"
				bind:scale={qtyScale}
				bind:servingsNum
				bind:unitSystem={unitSystemForRecipe}
				{baseServings}
				{servingType}
				onReset={resetToDefault}
				onResetUnits={resetUnitsToDefault}
			/>

			<RecipeCardTitleBlock
				slot="titleblock"
				{title}
				{frontmatter}
				thumbnailPath={parsedRecipe?.thumbnailPath}
				singleColumn={false}
				app={plugin}
				{file}
				{view}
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
