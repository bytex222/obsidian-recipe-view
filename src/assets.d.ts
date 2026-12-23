/** Fonts and images are bundled as bytes by esbuild's binary loader (see esbuild.config.mjs). */
declare module "*.ttf" {
	const data: Uint8Array;
	export default data;
}

declare module "*.png" {
	const data: Uint8Array;
	export default data;
}
