// Builds the plugin and copies it into an Obsidian vault for testing.
//
// Usage:
//   npm run deploy                 build, then copy
//   npm run deploy -- --no-build   copy the current main.js without building
//
// The vault comes from the OBSIDIAN_VAULT environment variable, or else from
// "vaultPath" in deploy.config.json (gitignored), for example:
//   { "vaultPath": "C:/Users/you/Documents/Obsidian/Recipes" }
//
// The plugin's data.json (its settings) in the vault is left alone.

import { execSync } from "child_process";
import fs from "fs";
import path from "path";
import process from "process";
import { fileURLToPath } from "url";

const root = path.dirname(fileURLToPath(import.meta.url));
const configFile = path.join(root, "deploy.config.json");

function fail(message) {
	console.error(`deploy: ${message}`);
	process.exit(1);
}

let vaultPath = process.env.OBSIDIAN_VAULT;
if (!vaultPath && fs.existsSync(configFile)) {
	vaultPath = JSON.parse(fs.readFileSync(configFile, "utf8")).vaultPath;
}
if (!vaultPath) {
	fail(`no vault set. Set OBSIDIAN_VAULT or create deploy.config.json with { "vaultPath": "..." }.`);
}
if (!fs.existsSync(path.join(vaultPath, ".obsidian"))) {
	fail(`${vaultPath} is not an Obsidian vault (no .obsidian folder).`);
}

if (!process.argv.includes("--no-build")) {
	execSync("npm run build", { cwd: root, stdio: "inherit" });
}

const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
const pluginDir = path.join(vaultPath, ".obsidian", "plugins", manifest.id);
fs.mkdirSync(pluginDir, { recursive: true });

for (const file of ["main.js", "manifest.json", "styles.css"]) {
	const src = path.join(root, file);
	if (!fs.existsSync(src)) fail(`${file} is missing; run without --no-build.`);
	fs.copyFileSync(src, path.join(pluginDir, file));
}

console.log(`deploy: ${manifest.name} ${manifest.version} copied to ${pluginDir}`);
console.log("deploy: reload it in Obsidian (Settings > Community plugins, toggle it off and on, or restart Obsidian).");
