// Types of mermaid's single-file UMD bundle (`mermaid/dist/mermaid.min.js`): a plugin script has no dynamic imports, so
// the plugin imports the bundle (one file, no `import()`), not the ESM entry that loads diagram chunks on demand.
declare module "mermaid/dist/mermaid.min.js" {
	const mermaid: typeof import("mermaid").default;
	export default mermaid;
}
