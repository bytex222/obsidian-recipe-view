import { App, Modal, Notice, Setting, TFile, normalizePath, requestUrl } from "obsidian";
import { imageExtension, parseRecipePage, recipeFileName, recipeMarkdown } from "./recipe-import";

export interface ImportOptions {
	/** Vault folder to save notes in; blank for the vault root. */
	folder: string;
	/** The plugin's recipe tag, added to the note. */
	tag: string;
}

async function ensureFolder(app: App, folder: string) {
	if (!folder || app.vault.getAbstractFileByPath(folder)) return;
	const parts = folder.split("/");
	for (let i = 1; i <= parts.length; i++) {
		const path = parts.slice(0, i).join("/");
		if (!app.vault.getAbstractFileByPath(path)) await app.vault.createFolder(path);
	}
}

/** A free path for `name` in `folder`: "Name.md", then "Name 2.md"… */
function freePath(app: App, folder: string, name: string, extension = "md"): string {
	for (let n = 1; ; n++) {
		const file = `${name}${n > 1 ? ` ${n}` : ""}.${extension}`;
		const path = normalizePath(folder ? `${folder}/${file}` : file);
		if (!app.vault.getAbstractFileByPath(path)) return path;
	}
}

/** Fetch a web page, read its recipe and save it as a note. Returns the new note. */
export async function importRecipeFromUrl(app: App, url: string, options: ImportOptions): Promise<TFile> {
	const response = await requestUrl({ url, throw: false });
	if (response.status >= 400) throw new Error(`The site answered with error ${response.status}.`);
	const recipe = parseRecipePage(response.text, url);
	if (!recipe) throw new Error("No recipe found on that page. The site may not publish recipe data.");

	const folder = normalizePath(options.folder.trim() || "/").replace(/^\/$/, "");
	await ensureFolder(app, folder);
	const path = freePath(app, folder, recipeFileName(recipe.title));
	const name = path.replace(/^.*\//, "").replace(/\.md$/, "");
	const imagePath = recipe.image ? await downloadImage(app, recipe.image, folder, name) : null;
	return app.vault.create(path, recipeMarkdown(recipe, { tag: options.tag, imagePath: imagePath ?? undefined }));
}

/**
 * Save the recipe's photo as "<folder>/Images/<name>.<ext>", returning its
 * path, or null (leaving the note to link the photo) if it can't be fetched.
 */
async function downloadImage(app: App, url: string, folder: string, name: string): Promise<string | null> {
	try {
		const response = await requestUrl({ url, throw: false });
		if (response.status >= 400) throw new Error(`error ${response.status}`);
		const data = response.arrayBuffer;
		const extension = imageExtension(new Uint8Array(data));
		if (!extension) throw new Error("not an image");
		const imageFolder = normalizePath(folder ? `${folder}/Images` : "Images");
		await ensureFolder(app, imageFolder);
		const file = await app.vault.createBinary(freePath(app, imageFolder, name, extension), data);
		return file.path;
	} catch (e) {
		console.warn("Recipe cards: couldn't download the recipe photo; linking it instead", e);
		return null;
	}
}

/** Asks for a web address and imports the recipe there. */
export class ImportRecipeModal extends Modal {
	private url = "";
	private busy = false;
	private status: HTMLElement | null = null;

	constructor(app: App, private options: ImportOptions) {
		super(app);
	}

	onOpen() {
		this.titleEl.setText("Import recipe from the web");
		this.modalEl.addClass("recipe-import-modal");
		this.contentEl.createEl("p", {
			text: "Paste the address of a recipe page. Most recipe sites publish the recipe in a form this can read.",
			cls: "setting-item-description",
		});
		let input: HTMLInputElement | null = null;
		new Setting(this.contentEl)
			.setName("Web address")
			.addText((text) => {
				input = text.inputEl;
				text.setPlaceholder("https://…").onChange((value) => (this.url = value.trim()));
				text.inputEl.addEventListener("keydown", (evt) => {
					if (evt.key === "Enter") {
						evt.preventDefault();
						void this.submit();
					}
				});
			});
		new Setting(this.contentEl).addButton((button) => button
			.setButtonText("Import")
			.setCta()
			.onClick(() => void this.submit()));
		this.status = this.contentEl.createDiv({ cls: "setting-item-description" });
		window.setTimeout(() => (input as HTMLInputElement | null)?.focus(), 0);
	}

	private setStatus(text: string, error = false) {
		this.status?.setText(text);
		this.status?.toggleClass("mod-warning", error);
	}

	private async submit() {
		if (this.busy) return;
		let url: URL;
		try {
			url = new URL(/^[a-z]+:\/\//i.test(this.url) ? this.url : `https://${this.url}`);
			if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error();
		} catch {
			this.setStatus("Enter a web address, such as https://example.com/recipe.", true);
			return;
		}
		this.busy = true;
		this.setStatus("Importing…");
		try {
			const file = await importRecipeFromUrl(this.app, url.toString(), this.options);
			this.close();
			new Notice(`Imported ${file.basename}`);
			await this.app.workspace.getLeaf(false).openFile(file);
		} catch (e) {
			console.error("Recipe cards: import failed", e);
			this.setStatus(`Couldn't import the recipe: ${e instanceof Error ? e.message : e}`, true);
		} finally {
			this.busy = false;
		}
	}

	onClose() {
		this.contentEl.empty();
	}
}
