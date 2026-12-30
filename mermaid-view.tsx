// Drawing a Mermaid diagram: a `.mmd` / `.mermaid` file, or a ```mermaid block inside a Markdown file. mermaid.js draws
// the text to SVG in the page (its strict security level: labels are sanitized, no scripts), colored for the page's
// theme (light or dark, `document.documentElement`'s color scheme, else the device's), as a card's diagram and larger in
// its details sheet. A diagram mermaid refuses says so in place of the drawing.
//
// The page's CSP (`style-src 'self'`) refuses inline styles, and mermaid writes its theme as a `<style>` element inside
// the SVG and some rules as `style` attributes on its elements. So its CSS is taken out of the SVG and put in a
// constructable stylesheet (`document.adoptedStyleSheets`, which CSP allows), and each inline `style` becomes a
// `data-mp-s` attribute a rule of that sheet selects. The root `<svg>` is sized from its `viewBox` (its natural size,
// which the card's CSS shrinks to fit), since a shrink-to-fit card gives a 100%-wide SVG no width.

import { useMessages } from "@earendil-works/pi-roam/v1/web";
import mermaid from "mermaid/dist/mermaid.min.js";
import { useEffect, useState } from "react";
import styles from "./media.module.css";
import { messages } from "./messages.ts";

/** Counts the diagrams drawn, for mermaid's element ids (one per drawing). */
let drawings = 0;

/** Whether the page is in the dark theme now. */
function isDark(): boolean {
	const chosen = document.documentElement.dataset.colorScheme;
	if (chosen === "dark") return true;
	if (chosen === "light") return false;
	return typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches;
}

/** The page's dark theme, followed: `data-color-scheme` on the root, else the device's colour scheme. */
function useDark(): boolean {
	const [dark, setDark] = useState(isDark);
	useEffect(() => {
		const update = () => setDark(isDark());
		const observer = new MutationObserver(update);
		observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-color-scheme"] });
		const media = typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: dark)") : undefined;
		media?.addEventListener("change", update);
		return () => {
			observer.disconnect();
			media?.removeEventListener("change", update);
		};
	}, []);
	return dark;
}

/** Runs mermaid's draws one at a time: `initialize` and `render` work on the library's one global state. */
let queue: Promise<unknown> = Promise.resolve();
function enqueue<T>(work: () => Promise<T>): Promise<T> {
	const next = queue.then(work, work);
	queue = next.catch(() => {});
	return next;
}

/** What a drawing came to: drawing, drawn (its SVG text and the stylesheet its CSS is in), or failed. */
type Drawn =
	| { readonly kind: "drawing" }
	| { readonly kind: "drawn"; readonly svg: string; readonly sheet?: CSSStyleSheet }
	| { readonly kind: "failed" };

/**
 * The diagram `text` draws, `large` in a details sheet (taller) and as a card's preview otherwise; `label` names it for
 * assistive technology.
 */
export function MermaidDiagram(props: { readonly text: string; readonly label: string; readonly large?: boolean }) {
	const { text, label, large = false } = props;
	const { t } = useMessages(messages);
	const dark = useDark();
	const [drawn, setDrawn] = useState<Drawn>({ kind: "drawing" });
	useEffect(() => {
		let live = true;
		let sheet: CSSStyleSheet | undefined;
		setDrawn({ kind: "drawing" });
		drawings += 1;
		const id = `media-preview-mermaid-${drawings}`;
		void enqueue(async () => {
			if (!live) return;
			// The theme's base font, scoped to this drawing's ids, while mermaid measures its labels: the page's CSP
			// refuses mermaid's own inline styles, so without it labels are measured in the browser's default font (and
			// drawn clipped).
			const pre = preSheet(id);
			if (pre !== undefined) document.adoptedStyleSheets = [...document.adoptedStyleSheets, pre];
			try {
				mermaid.initialize({
					startOnLoad: false,
					securityLevel: "strict",
					theme: dark ? "dark" : "default",
					// SVG text labels, measured with the font above, rather than HTML labels in foreignObjects.
					flowchart: { htmlLabels: false },
					class: { htmlLabels: false },
				});
				const rendered = await mermaid.render(id, text);
				if (!live) return;
				const prepared = prepare(rendered.svg, id);
				sheet = prepared.sheet;
				if (sheet !== undefined) document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
				setDrawn({ kind: "drawn", svg: prepared.svg });
			} catch {
				// mermaid leaves the element of a failed drawing in the page: take it out.
				document.getElementById(`d${id}`)?.remove();
				document.getElementById(id)?.remove();
				if (live) setDrawn({ kind: "failed" });
			} finally {
				if (pre !== undefined)
					document.adoptedStyleSheets = document.adoptedStyleSheets.filter((each) => each !== pre);
			}
		});
		return () => {
			live = false;
			if (sheet !== undefined)
				document.adoptedStyleSheets = document.adoptedStyleSheets.filter((each) => each !== sheet);
		};
	}, [text, dark]);
	if (drawn.kind === "drawn") {
		return (
			<span
				aria-label={label}
				className={large ? styles.diagramLarge : styles.diagram}
				data-media-preview-mermaid="drawn"
				role="img"
				// biome-ignore lint/security/noDangerouslySetInnerHtml: mermaid drew the SVG itself (strict security level: labels sanitized, no scripts).
				dangerouslySetInnerHTML={{ __html: drawn.svg }}
			/>
		);
	}
	return (
		<span className={styles.placeholder} data-media-preview-mermaid={drawn.kind}>
			{drawn.kind === "failed" ? t("diagramFailed") : t("diagramDrawing")}
		</span>
	);
}

/** The stylesheet of mermaid's base font, scoped to drawing `id` (the svg's and mermaid's measuring element's). */
function preSheet(id: string): CSSStyleSheet | undefined {
	if (typeof CSSStyleSheet !== "function" || !("adoptedStyleSheets" in document)) return undefined;
	const font = 'font-family:"trebuchet ms",verdana,arial,sans-serif;font-size:16px;';
	try {
		const sheet = new CSSStyleSheet();
		sheet.replaceSync(
			`#${id},#d${id}{${font}} #${id} .label,#${id} span,#${id} p,#d${id} .label,#d${id} span,#d${id} p{${font}}`,
		);
		return sheet;
	} catch {
		return undefined;
	}
}

/**
 * `svg` ready for the page: its `<style>` blocks and inline `style` attributes moved into a stylesheet (see the file's
 * head), and its root sized from its `viewBox`. `diagram` names the drawing's rules.
 */
function prepare(svg: string, diagram: string): { svg: string; sheet?: CSSStyleSheet } {
	const rules: string[] = [];
	let inline = 0;
	const stripped = svg
		.replace(/<style[^>]*>([\s\S]*?)<\/style>/g, (_match, css: string) => {
			rules.push(css);
			return "";
		})
		.replace(/\sstyle="([^"]*)"/g, (_match, css: string) => {
			// The root's `max-width` is dropped: the SVG is sized by its viewBox instead.
			const body = css.replace(/max-width\s*:[^;]*;?/g, "").trim();
			if (body === "") return "";
			inline += 1;
			const key = `${diagram}-s${inline}`;
			rules.push(`[data-mp-s="${key}"]{${body}}`);
			return ` data-mp-s="${key}"`;
		});
	const sized = responsive(stripped);
	if (rules.length === 0 || typeof CSSStyleSheet !== "function" || !("adoptedStyleSheets" in document))
		return { svg: sized };
	try {
		const sheet = new CSSStyleSheet();
		sheet.replaceSync(rules.join("\n"));
		return { svg: sized, sheet };
	} catch {
		return { svg: sized };
	}
}

/**
 * `svg` sized by its drawing box rather than mermaid's pixel `max-width` style and `width="100%"`: the root `<svg>`'s
 * `width` and `height` are set from its `viewBox` (its natural size, which the card's CSS shrinks to fit), so it has a
 * size of its own in a card that fits its content.
 */
function responsive(svg: string): string {
	const box = /viewBox="([^"]*)"/
		.exec(svg)?.[1]
		?.trim()
		.split(/[\s,]+/)
		.map(Number);
	const size =
		box !== undefined && box.length === 4 && box[2] > 0 && box[3] > 0 ? ` width="${box[2]}" height="${box[3]}"` : "";
	return svg.replace(/<svg\b([^>]*)>/, (_match, attrs: string) => {
		const cleaned = attrs.replace(/\s(?:width|height)="[^"]*"/g, "");
		return `<svg${cleaned}${size}>`;
	});
}

/** The ```mermaid blocks of `markdown`, in order (each its diagram's text); none for a file without one. */
export function mermaidBlocksOf(markdown: string): readonly string[] {
	const blocks: string[] = [];
	const fence = /```[ \t]*mermaid[^\n]*\n([\s\S]*?)```/g;
	for (const found of markdown.matchAll(fence)) {
		const text = found[1]?.trim() ?? "";
		if (text !== "") blocks.push(text);
	}
	return blocks;
}
