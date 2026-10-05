interface ActiveZoom {
    overlay: HTMLElement;
    dispose: () => void;
}

let active: ActiveZoom | null = null;

/**
 * Show `src` in a full-screen overlay so the whole image can be seen. Clicking
 * anywhere or pressing Escape dismisses it. Only one overlay is shown at a
 * time.
 */
export function openImageZoom(src: string): void {
    closeImageZoom();
    const overlay = document.body.createEl("div", { cls: "recipe-image-zoom-overlay" });
    overlay.createEl("img", { attr: { src, alt: "" } });

    const onKey = (e: KeyboardEvent) => {
        if (e.key === "Escape") closeImageZoom();
    };
    const dispose = () => {
        document.removeEventListener("keydown", onKey);
        overlay.remove();
        if (active?.overlay === overlay) active = null;
    };

    overlay.addEventListener("click", dispose);
    document.addEventListener("keydown", onKey);
    active = { overlay, dispose };
}

/** Dismiss the currently open image overlay, if any. */
export function closeImageZoom(): void {
    active?.dispose();
}
