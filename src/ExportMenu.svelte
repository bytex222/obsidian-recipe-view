<script lang="ts">
	import { onDestroy, onMount } from "svelte";
	import { TFile, setIcon } from "obsidian";
	import { renderCardDesignSettings } from "./card-design-settings";
	import { CardExportFormat, isCombinedFormat, themeAccent } from "./card-export";
	import { EXPORT_FORMATS, ExportEntry, ExportSession, Preview, isExportFormat } from "./export-modal";
	import { UnitSystem } from "./quantities";
	import type { DisplayMode } from "./quantities";

	export let session: ExportSession;
	/** Recipes to start with ticked, such as the open one. */
	export let initial: TFile[] = [];
	export let onDone: (paths: string[], format: CardExportFormat) => void;

	const plugin = session.plugin;
	const settings = plugin.settings;

	let format: CardExportFormat = isExportFormat(settings.lastExportFormat) ? settings.lastExportFormat : "print";
	let folder = settings.exportFolder;
	/** Bumped when the card design changes, to redraw the preview. */
	let designVersion = 0;
	let designOpen = false;
	let pageAccent = settings.pageAccent;
	const theme = themeAccent();
	let fileName = "Recipes";
	let filter = "";

	const allRecipes = session.recipeFiles(initial);
	let selected: ExportEntry[] = initial.map((file) => session.newEntry(file));

	$: selectedPaths = new Set(selected.map((e) => e.file.path));
	$: query = filter.trim().toLowerCase();
	$: shownRecipes = query
		? allRecipes.filter((f) => f.path.toLowerCase().includes(query))
		: allRecipes;

	function toggle(file: TFile, on: boolean) {
		if (on && !selectedPaths.has(file.path)) selected = [...selected, session.newEntry(file)];
		else if (!on) selected = selected.filter((e) => e.file !== file);
	}

	function selectShown() {
		const add = shownRecipes.filter((f) => !selectedPaths.has(f.path)).map((f) => session.newEntry(f));
		selected = [...selected, ...add];
	}

	function clearShown() {
		const shown = new Set(shownRecipes);
		selected = selected.filter((e) => !shown.has(e.file));
	}

	function move(index: number, by: number) {
		const to = index + by;
		if (to < 0 || to >= selected.length) return;
		const next = [...selected];
		[next[index], next[to]] = [next[to], next[index]];
		selected = next;
	}

	function setServings(index: number, value: string) {
		const n = parseFloat(value);
		if (!(n > 0)) return;
		selected[index] = { ...selected[index], servings: Math.round(n * 100) / 100 };
	}

	function setMode(index: number, value: string) {
		selected[index] = { ...selected[index], mode: value as DisplayMode };
	}

	function resetEntry(index: number) {
		const fresh = session.newEntry(selected[index].file);
		selected[index] = fresh;
	}

	const SYSTEM_NAMES: Record<UnitSystem, string> = {
		[UnitSystem.METRIC]: "Metric",
		[UnitSystem.IMPERIAL]: "Imperial",
		[UnitSystem.IMPERIAL_US]: "US",
	};

	/** The units a recipe can be exported in, as in the view's unit menu. */
	function unitOptions(current: DisplayMode): { value: DisplayMode; label: string }[] {
		const options: { value: DisplayMode; label: string }[] = settings.enabledSystems
			.map((s) => ({ value: s, label: SYSTEM_NAMES[s] }));
		if (settings.preserveOriginalUnits || current === "mixed") options.push({ value: "mixed", label: "As written" });
		if (!options.some((o) => o.value === current)) options.push({ value: current, label: SYSTEM_NAMES[current as UnitSystem] ?? current });
		return options;
	}

	$: usesDesign = format !== "pdf";
	$: combined = isCombinedFormat(format);
	$: needsName = combined && selected.length > 1;
	$: exportLabel = selected.length === 0
		? "Export"
		: `Export ${selected.length} recipe${selected.length === 1 ? "" : "s"}`;

	// Preview: rebuilt a moment after anything that changes it.
	let preview: Preview | null = null;
	let previewIndex = 0;
	let previewStatus = "";
	let previewEl: HTMLElement;
	let token = 0;
	let timer: number | null = null;
	let destroyed = false;

	function schedulePreview(..._deps: unknown[]) {
		if (timer !== null) window.clearTimeout(timer);
		previewStatus = selected.length === 0 ? "" : "Updating preview…";
		timer = window.setTimeout(() => {
			timer = null;
			void buildPreview();
		}, 250);
	}

	$: schedulePreview(format, designVersion, pageAccent, selected);

	/** Save the settings the menu edits, a moment after the last change. */
	let saveTimer: number | null = null;
	function saveSoon() {
		if (saveTimer !== null) window.clearTimeout(saveTimer);
		saveTimer = window.setTimeout(() => {
			saveTimer = null;
			void plugin.saveSettings();
		}, 400);
	}

	function setFolder(value: string) {
		folder = value;
		settings.exportFolder = value.trim();
		saveSoon();
	}

	function setPageAccent(value: string) {
		pageAccent = value;
		settings.pageAccent = value;
		saveSoon();
	}

	/** Svelte action: the card design controls, which save as they change. */
	function designControls(node: HTMLElement) {
		renderCardDesignSettings(node, plugin, () => designVersion++);
		return { destroy: () => node.empty() };
	}

	async function buildPreview() {
		const mine = ++token;
		if (selected.length === 0) {
			setPreview(null);
			previewStatus = "Tick some recipes to see what they'll look like.";
			return;
		}
		try {
			const next = await session.preview(selected, format);
			if (mine !== token || destroyed) {
				next.dispose();
				return;
			}
			setPreview(next);
			previewStatus = next.summary;
		} catch (e) {
			if (mine !== token || destroyed) return;
			console.error("Recipe cards: export preview failed", e);
			setPreview(null);
			previewStatus = `Couldn't draw the preview: ${e instanceof Error ? e.message : e}`;
		}
	}

	function setPreview(next: Preview | null) {
		preview?.dispose();
		preview = next;
		previewIndex = Math.min(previewIndex, Math.max(0, (next?.items.length ?? 1) - 1));
	}

	$: currentItem = preview?.items[previewIndex] ?? null;
	$: drawCurrent(currentItem, previewEl);

	function drawCurrent(item: typeof currentItem, el: HTMLElement | undefined) {
		if (!el) return;
		el.empty();
		if (!item) return;
		try {
			// Drawn at twice its shown size, to stay sharp.
			el.appendChild(item.draw(Math.max(400, el.clientWidth * 2 || 1000)));
		} catch (e) {
			console.error("Recipe cards: export preview failed", e);
			el.setText("Couldn't draw this page.");
		}
	}

	function step(by: number) {
		if (!preview) return;
		previewIndex = Math.min(preview.items.length - 1, Math.max(0, previewIndex + by));
	}

	let busy = false;
	let exportStatus = "";

	async function runExport() {
		if (busy || selected.length === 0) return;
		busy = true;
		exportStatus = `Exporting ${selected.length === 1 ? selected[0].file.basename : `${selected.length} recipes`}…`;
		try {
			const paths = await session.export(selected, format, folder, fileName);
			settings.lastExportFormat = format;
			await plugin.saveSettings();
			onDone(paths, format);
		} catch (e) {
			console.error("Recipe cards: export failed", e);
			exportStatus = `Couldn't export: ${e instanceof Error ? e.message : e}`;
		} finally {
			busy = false;
		}
	}

	function icon(node: HTMLElement, name: string) {
		setIcon(node, name);
		return { update: (next: string) => setIcon(node, next) };
	}

	function onKeydown(e: KeyboardEvent) {
		const target = e.target as HTMLElement | null;
		if (target && ["INPUT", "SELECT", "TEXTAREA"].includes(target.tagName)) return;
		if (e.key === "ArrowLeft") step(-1);
		else if (e.key === "ArrowRight") step(1);
	}

	onMount(() => {
		if (selected.length === 0) previewStatus = "Tick some recipes to see what they'll look like.";
	});

	onDestroy(() => {
		destroyed = true;
		if (timer !== null) window.clearTimeout(timer);
		if (saveTimer !== null) {
			window.clearTimeout(saveTimer);
			void plugin.saveSettings();
		}
		preview?.dispose();
		preview = null;
	});
</script>

<svelte:window on:keydown={onKeydown} />

<div class="recipe-export">
	<div class="recipe-export-options">
		<div class="recipe-export-field">
			<label for="recipe-export-format">Format</label>
			<select id="recipe-export-format" class="dropdown" bind:value={format}>
				{#each Object.entries(EXPORT_FORMATS) as [value, label]}
					<option {value}>{label}</option>
				{/each}
			</select>
		</div>

		{#if format === "pdf"}
			<div class="recipe-export-field">
				<label for="recipe-export-accent">Accent colour</label>
				<div class="recipe-export-accent">
					<input
						id="recipe-export-accent"
						type="color"
						value={pageAccent || theme}
						on:input={(e) => setPageAccent(e.currentTarget.value)}
					/>
					<span class="recipe-export-path">{pageAccent ? "Property names" : "Property names · theme colour"}</span>
					{#if pageAccent}
						<button class="clickable-icon" aria-label="Use the theme's accent colour" use:icon={"rotate-ccw"} on:click={() => setPageAccent("")} />
					{/if}
				</div>
			</div>
		{/if}

		<div class="recipe-export-field">
			<label for="recipe-export-folder">Folder</label>
			<input
				id="recipe-export-folder"
				type="text"
				placeholder="Vault root"
				value={folder}
				on:input={(e) => setFolder(e.currentTarget.value)}
			/>
		</div>

		{#if needsName}
			<div class="recipe-export-field">
				<label for="recipe-export-name">File name</label>
				<input id="recipe-export-name" type="text" placeholder="Recipes" bind:value={fileName} />
			</div>
		{/if}

		{#if usesDesign}
			<details class="recipe-export-design" bind:open={designOpen}>
				<summary>Card design</summary>
				{#if designOpen}
					<div class="recipe-export-design-controls" use:designControls></div>
				{/if}
			</details>
		{/if}

		<div class="recipe-export-section">
			<div class="recipe-export-heading">
				<span>Recipes</span>
				<span class="recipe-export-links">
					<button class="clickable-icon" on:click={selectShown}>Select all</button>
					<button class="clickable-icon" on:click={clearShown}>None</button>
				</span>
			</div>
			<input type="search" placeholder="Filter recipes…" bind:value={filter} />
			<div class="recipe-export-list">
				{#each shownRecipes as file (file.path)}
					<label class="recipe-export-recipe">
						<input
							type="checkbox"
							checked={selectedPaths.has(file.path)}
							on:change={(e) => toggle(file, e.currentTarget.checked)}
						/>
						<span class="recipe-export-name">{file.basename}</span>
						{#if file.parent && file.parent.path !== "/"}
							<span class="recipe-export-path">{file.parent.path}</span>
						{/if}
					</label>
				{:else}
					<div class="recipe-export-empty">
						{#if allRecipes.length === 0}
							{settings.tag.trim()
								? `No notes have the "${settings.tag}" tag.`
								: "Set the recipe tag in the plugin settings to list your recipes here."}
						{:else}
							No recipes match.
						{/if}
					</div>
				{/each}
			</div>
		</div>

		{#if selected.length > 0}
			<div class="recipe-export-section">
				<div class="recipe-export-heading"><span>In order</span></div>
				<div class="recipe-export-selected">
					{#each selected as entry, i (entry.file.path)}
						<div class="recipe-export-entry">
							<div class="recipe-export-entry-title">
								<span class="recipe-export-name">{entry.file.basename}</span>
								{#if session.matchingView(entry)}
									<span class="recipe-export-path" title="Exported as its open card shows it, including units changed by hand">as shown</span>
								{/if}
							</div>
							<div class="recipe-export-entry-controls">
								<input
									type="number"
									min="0.25"
									step="1"
									title={entry.servingType}
									aria-label={entry.servingType}
									value={entry.servings}
									on:change={(e) => setServings(i, e.currentTarget.value)}
								/>
								<span class="recipe-export-path">{entry.servingType.toLowerCase()}</span>
								<select
									class="dropdown"
									aria-label="Units"
									value={entry.mode}
									on:change={(e) => setMode(i, e.currentTarget.value)}
								>
									{#each unitOptions(entry.mode) as option}
										<option value={option.value}>{option.label}</option>
									{/each}
								</select>
								<button class="clickable-icon" aria-label="Reset servings and units" use:icon={"rotate-ccw"} on:click={() => resetEntry(i)} />
								<button class="clickable-icon" aria-label="Move up" disabled={i === 0} use:icon={"arrow-up"} on:click={() => move(i, -1)} />
								<button class="clickable-icon" aria-label="Move down" disabled={i === selected.length - 1} use:icon={"arrow-down"} on:click={() => move(i, 1)} />
								<button class="clickable-icon" aria-label="Remove" use:icon={"x"} on:click={() => toggle(entry.file, false)} />
							</div>
						</div>
					{/each}
				</div>
			</div>
		{/if}
	</div>

	<div class="recipe-export-preview">
		<div class="recipe-export-pager">
			<button class="clickable-icon" aria-label="Previous" disabled={!preview || previewIndex === 0} use:icon={"chevron-left"} on:click={() => step(-1)} />
			<span class="recipe-export-page-label">{currentItem?.label ?? ""}</span>
			<button class="clickable-icon" aria-label="Next" disabled={!preview || previewIndex >= preview.items.length - 1} use:icon={"chevron-right"} on:click={() => step(1)} />
		</div>
		<div class="recipe-export-canvas" class:is-page={format !== "png" && format !== "psd"} bind:this={previewEl}></div>
		<div class="recipe-export-status">{previewStatus}</div>
	</div>
</div>

<div class="modal-button-container recipe-export-footer">
	<span class="recipe-export-status" class:mod-warning={exportStatus.startsWith("Couldn't")}>{exportStatus}</span>
	<button class="mod-cta" disabled={busy || selected.length === 0} on:click={runExport}>{exportLabel}</button>
</div>
