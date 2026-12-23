import { App, Modal, Setting } from "obsidian";

/** Asks for the name to save a card design under. */
export class DesignNameModal extends Modal {
	private name: string;

	constructor(
		app: App,
		initial: string,
		/** Whether a saved design already has this name, to warn it will be replaced. */
		private exists: (name: string) => boolean,
		private onSave: (name: string) => void | Promise<void>,
	) {
		super(app);
		this.name = initial;
	}

	onOpen() {
		const { contentEl } = this;
		this.titleEl.setText("Save card design");
		const hint = contentEl.createDiv({ cls: "setting-item-description" });
		const showHint = () => hint.setText(this.exists(this.name)
			? `This replaces the saved design "${this.name.trim()}".`
			: "Saved designs are listed with the presets.");

		let save: () => void = () => {};
		new Setting(contentEl)
			.setName("Name")
			.addText((text) => {
				text.setPlaceholder("My card").setValue(this.name).onChange((value) => {
					this.name = value;
					showHint();
				});
				text.inputEl.addEventListener("keydown", (e) => {
					if (e.key === "Enter") {
						e.preventDefault();
						save();
					}
				});
				window.setTimeout(() => text.inputEl.select(), 0);
			});
		contentEl.appendChild(hint);
		showHint();

		new Setting(contentEl)
			.addButton((button) => {
				save = () => {
					const name = this.name.trim();
					if (!name) return;
					this.close();
					void this.onSave(name);
				};
				button.setButtonText("Save").setCta().onClick(save);
			})
			.addButton((button) => button.setButtonText("Cancel").onClick(() => this.close()));
	}

	onClose() {
		this.contentEl.empty();
	}
}
