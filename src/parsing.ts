import RecipeViewPlugin from "./main";
import RecipeLeaf from "./RecipeLeaf.svelte";
import CheckableIngredientList from "./CheckableIngredientList.svelte";
import SelectableStepList from "./SelectableStepList.svelte";
import { Component, MarkdownRenderer } from "obsidian";
import store, { DisplayStores, globalDisplay } from "./store"
import { Writable, get, writable } from "svelte/store"
import Fraction from "fraction.js";
import { matchQuantities, matchTemperatures, QtyFormatType, TempUnit, UnitSystem } from "./quantities";
import ScaledQuantity from "./ScaledQuantity.svelte";
import ScaledTemperature from "./ScaledTemperature.svelte";
import { ComponentType } from "svelte";
import { HeadingRouter } from "./headings";
import type { ExportBlockInfo } from "./card-layout";


export interface ParsedRecipeComponent {
    type: ComponentType;
    props: Record<string, unknown>;
    origIndex: number;
}

export interface ParsedRecipeSection {
    containsHeader: boolean;
    sideComponents: Array<ParsedRecipeComponent>;
    mainComponents: Array<ParsedRecipeComponent>;
}
export interface QuantityEntry {
    key: string;
    matchText: string;
    value: Fraction;
    format: QtyFormatType;
    unit: string | null;
}

export interface TemperatureEntry {
    key: string;
    matchText: string;
    values: Fraction[];
    unit: TempUnit;
}

export interface ParsedRecipe {
    title: string;
    thumbnailPath: string;
    servings: number;
    sections: Array<ParsedRecipeSection>;
    renderedMarkdownParent: HTMLElement;
    qtyScaleStore: Writable<Fraction>;
    quantityEntries: Array<QuantityEntry>;
    temperatureEntries: Array<TemperatureEntry>;
    /** How each mounted block was routed, for exporting the recipe card. */
    exportBlocks: Array<ExportBlockInfo>;
}

function parseForQty(
    plugin: RecipeViewPlugin,
    n: Node,
    qtyScaleStore: Writable<Fraction>,
    parseKeyCounter: { n: number },
    keyPrefix: string,
    onOverrideChange: (key: string, unit: string | null) => void,
    recipeStandard: UnitSystem,
    quantityEntries: Array<QuantityEntry>,
    displayStores: DisplayStores,
) {
    if (n.nodeType == Node.ELEMENT_NODE) {
        if (
            (n as HTMLElement).hasAttribute("data-qty") ||
            (n as HTMLElement).hasAttribute("data-qty-no-parse")
        ) {
            return;
        }
    }

    if (n.nodeType == Node.TEXT_NODE) {
        const parent = n.parentNode!;
        let currentIndex = 0;
        n.textContent = n.textContent!.normalize("NFKD").replaceAll("\u2044", "/");
        for (const match of matchQuantities(n.textContent!, plugin.settings.unitRegex)) {
            parent.insertBefore(
                document.createTextNode(
                    n.textContent!.slice(currentIndex, match.index)
                ),
                n
            );
            const qtyTarget = createEl("span");
            qtyTarget.setAttribute("data-qty", "true");
            parent.insertBefore(qtyTarget, n);
            const qtyKey = `${keyPrefix}-${parseKeyCounter.n++}`;
            quantityEntries.push({
                key: qtyKey,
                matchText: n.textContent!.slice(match.index, match.index + match.length),
                value: match.value.value,
                format: match.value.format,
                unit: match.unit,
            });
            new ScaledQuantity({
                target: qtyTarget,
                props: {
                    value: match.value.value,
                    format: match.value.format,
                    unit: match.unit,
                    qtyScaleStore: qtyScaleStore,
                    qtyKey: qtyKey,
                    onOverrideChange: onOverrideChange,
                    recipeStandard: recipeStandard,
                    displayStores,
                },
            });
            currentIndex = (match.index || currentIndex) + match.length;
        }
        parent.insertBefore(
            document.createTextNode(n.textContent!.slice(currentIndex)),
            n
        );
        parent.removeChild(n);
    }

    if (n.hasChildNodes()) {
        Array.from(n.childNodes).forEach((c) =>
            parseForQty(plugin, c, qtyScaleStore, parseKeyCounter, keyPrefix, onOverrideChange, recipeStandard, quantityEntries, displayStores)
        );
    }
}

function parseForTemps(
    plugin: RecipeViewPlugin,
    n: Node,
    tempKeyCounter: { n: number },
    keyPrefix: string,
    onTempOverrideChange: (key: string, unit: string | null) => void,
    temperatureEntries: Array<TemperatureEntry>,
    displayStores: DisplayStores,
) {
    if (n.nodeType == Node.ELEMENT_NODE) {
        if (
            (n as HTMLElement).hasAttribute("data-qty") ||
            (n as HTMLElement).hasAttribute("data-qty-no-parse")
        ) {
            return;
        }
        // Temperatures are parsed across whole elements, so skip content that
        // shouldn't be treated as cooking temperatures.
        if (["PRE", "CODE", "TABLE", "KBD", "SAMP"].includes(n.nodeName)) {
            return;
        }
    }

    if (n.nodeType == Node.TEXT_NODE) {
        const parent = n.parentNode!;
        let currentIndex = 0;
        n.textContent = n.textContent!.normalize("NFKD").replaceAll("\u2044", "/");
        for (const match of matchTemperatures(n.textContent!)) {
            parent.insertBefore(
                document.createTextNode(
                    n.textContent!.slice(currentIndex, match.index)
                ),
                n
            );
            const tempTarget = createEl("span");
            // The quantity pass runs afterwards and must skip these spans.
            tempTarget.setAttribute("data-qty-no-parse", "true");
            parent.insertBefore(tempTarget, n);
            const tempKey = `${keyPrefix}-${tempKeyCounter.n++}`;
            temperatureEntries.push({
                key: tempKey,
                matchText: n.textContent!.slice(match.index, match.index + match.length),
                values: match.values,
                unit: match.unit,
            });
            new ScaledTemperature({
                target: tempTarget,
                props: {
                    values: match.values,
                    unit: match.unit,
                    tempKey: tempKey,
                    onOverrideChange: onTempOverrideChange,
                    displayStores,
                },
            });
            currentIndex = (match.index || currentIndex) + match.length;
        }
        parent.insertBefore(
            document.createTextNode(n.textContent!.slice(currentIndex)),
            n
        );
        parent.removeChild(n);
    }

    if (n.hasChildNodes()) {
        Array.from(n.childNodes).forEach((c) =>
            parseForTemps(plugin, c, tempKeyCounter, keyPrefix, onTempOverrideChange, temperatureEntries, displayStores)
        );
    }
}

function injectQuantities(
    plugin: RecipeViewPlugin,
    parsedRecipe: ParsedRecipe,
    parseKeyCounter: { n: number },
    onOverrideChange: (key: string, unit: string | null) => void,
    recipeStandard: UnitSystem,
    quantityEntries: Array<QuantityEntry>,
    displayStores: DisplayStores,
) {
    let compIdx = 0;
    parsedRecipe.sections
        .flatMap((s) => s.sideComponents.concat(s.mainComponents))
        .sort((a, b) => a.origIndex - b.origIndex)
        .map((c) => {
        const keyPrefix = `c${compIdx++}`;
        switch (c.type) {
            case RecipeLeaf:
                Array.from((c.props.childNodesOf as HTMLElement).querySelectorAll("[data-qty-parse]"))
                    .forEach((n) => parseForQty(plugin, n, parsedRecipe.qtyScaleStore, parseKeyCounter, keyPrefix, onOverrideChange, recipeStandard, quantityEntries, displayStores));
                break;

            case SelectableStepList:
                Array.from((c.props.list as HTMLElement).querySelectorAll("[data-qty-parse]"))
                    .forEach((n) => parseForQty(plugin, n, parsedRecipe.qtyScaleStore, parseKeyCounter, keyPrefix, onOverrideChange, recipeStandard, quantityEntries, displayStores));
                break;

            case CheckableIngredientList:
                parseForQty(plugin, (c.props.list as HTMLElement), parsedRecipe.qtyScaleStore, parseKeyCounter, keyPrefix, onOverrideChange, recipeStandard, quantityEntries, displayStores);
                break;

            default:
                break;
        }
    })
}

function injectTemperatures(
    plugin: RecipeViewPlugin,
    parsedRecipe: ParsedRecipe,
    tempKeyCounter: { n: number },
    onTempOverrideChange: (key: string, unit: string | null) => void,
    temperatureEntries: Array<TemperatureEntry>,
    displayStores: DisplayStores,
) {
    let compIdx = 0;
    parsedRecipe.sections
        .flatMap((s) => s.sideComponents.concat(s.mainComponents))
        .sort((a, b) => a.origIndex - b.origIndex)
        .map((c) => {
        const keyPrefix = `c${compIdx++}`;
        switch (c.type) {
            case RecipeLeaf:
                parseForTemps(plugin, (c.props.childNodesOf as HTMLElement), tempKeyCounter, keyPrefix, onTempOverrideChange, temperatureEntries, displayStores);
                break;

            case SelectableStepList:
                parseForTemps(plugin, (c.props.list as HTMLElement), tempKeyCounter, keyPrefix, onTempOverrideChange, temperatureEntries, displayStores);
                break;

            case CheckableIngredientList:
                parseForTemps(plugin, (c.props.list as HTMLElement), tempKeyCounter, keyPrefix, onTempOverrideChange, temperatureEntries, displayStores);
                break;

            default:
                break;
        }
    })
}

export function parseRecipeMarkdown(
    plugin: RecipeViewPlugin, text: string, path: string, component: Component,
    onOverrideChange: (key: string, unit: string | null) => void = () => {},
    recipeStandard: UnitSystem = UnitSystem.METRIC,
    onTempOverrideChange: (key: string, unit: string | null) => void = () => {},
    hasImageProperty = false,
    displayStores: DisplayStores = globalDisplay,
) {
    // Create our object to store the result.
    // - When we want to render HTML elements created from rendering the markdown, we need
    // to reparent them rather than clone them (or e.g. callout icons, transclusions,
    // etc. get lost.) As such, every element being rendered directly from the rendered
    // markdown needs to be wrapped in a RecipeLeaf, which ensures it doesn't get
    // destroyed if the components get rebuilt e.g. because the layout changes.
    const result: ParsedRecipe = {
        title: "",
        thumbnailPath: "",
        servings: 1,
        sections: [{
            containsHeader: false,
            sideComponents: [],
            mainComponents: [],
        }],
        renderedMarkdownParent: createDiv(),
        qtyScaleStore: writable(new Fraction(1)),
        quantityEntries: [],
        temperatureEntries: [],
        exportBlocks: [],
    };

    MarkdownRenderer.render(plugin.app, text, result.renderedMarkdownParent, path, component);

    const radioName = `selectable-steps-${get(store.counter)}`;
    store.counter.update((n) => n + 1);

    const headingRouter = new HeadingRouter(plugin.settings);

    let currentSection = 0;
    let exportIndex = 0;

    for (let i = 0; i < result.renderedMarkdownParent.children.length; i++) {
        const item = result.renderedMarkdownParent.children.item(i)!;

        // Horizontal rules will create a new section
        if (item.nodeName == "HR") {
            result.sections.push({
                containsHeader: false,
                sideComponents: [],
                mainComponents: [],
            });
            currentSection++;
            headingRouter.startSection();
            continue; // Don't include the HR to be rendered
        }

        // Headers can change how items are displayed and which column they go to
        if (item.nodeName.match(/H[1-6]/)) {
            const headerLevel = parseInt(item.nodeName.at(1)!);
            if (
                plugin.settings.treatH1AsFilename &&
                headerLevel == 1 &&
                result.sections[currentSection].containsHeader == false
            ) {
                result.title = item?.textContent || "";
                continue;
            } else {
                result.sections[currentSection].containsHeader = true;
            }
            headingRouter.enterHeading(headerLevel, item.textContent || "");
        }

        // To stop margins from not collapsing below the title block,
        // get rid of the display: none frontmatter
        if (item.matches("pre.frontmatter")) {
            continue;
        }

        // Extract the first image as a thumbnail
        if (
            !hasImageProperty && 
            item.getElementsByTagName("IMG").length > 0 &&
            currentSection == 0 &&
            !result.thumbnailPath &&
            !result.sections[0].containsHeader
        ) {
            result.thumbnailPath = item
                .getElementsByTagName("IMG")
                .item(0)?.getAttribute("src") || "";
            continue; // Don't send to either column
        }

        const { display, column } = headingRouter.route(item.nodeName);
        const currentColumn = column == "left" ? "sideComponents" : "mainComponents";
        const isList = item.nodeName == "UL" || item.nodeName == "OL";
        const headingLevel = item.nodeName.match(/^H([1-6])$/)?.[1];

        // Tagged on the mounted component so card export can read what it shows.
        const exportInfo: ExportBlockInfo = {
            index: exportIndex++,
            role: isList && display != "text" ? display : headingLevel ? "heading" : "text",
            column,
        };
        if (headingLevel) {
            exportInfo.level = parseInt(headingLevel);
            exportInfo.structural = headingRouter.matchesRouting(item.textContent || "");
        }
        result.exportBlocks.push(exportInfo);

        if (isList && display == "ingredients") {
            result.sections[currentSection][currentColumn].push({
                type: CheckableIngredientList,
                props: { list: item, bullets: plugin.settings.showBulletsTwoColumn, exportIndex: exportInfo.index },
                origIndex: i,
            });
            continue;
        }

        if (isList && display == "steps") {
            result.sections[currentSection][currentColumn].push({
                type: SelectableStepList,
                props: {
                    list: item,
                    radioName: radioName,
                    exportIndex: exportInfo.index,
                },
                origIndex: i,
            });
            continue;
        }

        // If it's a callout, that's a top-level div so we need to wrap it or we'll
        // steal its children without the actual <div class='callout'> around them
        if (item.hasClass("callout")) {
            const calloutWrapper = createDiv();
            calloutWrapper.appendChild(item);
            result.sections[currentSection][currentColumn].push({
                type: RecipeLeaf,
                props: { childNodesOf: calloutWrapper, asTag: "div", exportIndex: exportInfo.index },
                origIndex: i,
            });
            // because we reparented the callout, if we don't fix the index it'll skip
            // the next block
            i -= 1;
            continue;
        }

        // Add current item to current column
        result.sections[currentSection][currentColumn].push({
            type: RecipeLeaf,
            props: { childNodesOf: item, asTag: item.nodeName, exportIndex: exportInfo.index },
            origIndex: i,
        });
    }

    const parseKeyCounter = { n: 0 };
    // Temperatures are injected before quantities so that tokens like "350°F"
    // at the start of a text node aren't split up by the quantity number matcher.
    if (plugin.settings.convertCookingTemps) {
        const tempKeyCounter = { n: 0 };
        injectTemperatures(plugin, result, tempKeyCounter, onTempOverrideChange, result.temperatureEntries, displayStores);
    }
    injectQuantities(plugin, result, parseKeyCounter, onOverrideChange, recipeStandard, result.quantityEntries, displayStores);

    return result;
}