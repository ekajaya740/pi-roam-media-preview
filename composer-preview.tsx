// The composer's pasted files: a thumbnail (or a file's icon and name) of each file pasted or dropped into the composer,
// in the row under it (`below`), until the message is sent or the file's chip leaves the draft. A press opens the file's
// preview (its picture, player or text, and its details) in a sheet of the page, Back closing it.
//
// The files themselves stay the files plugin's to upload (`attach`): a watcher part there (`PasteWatcher`, rendered
// while the composer shows) reads the composer's paste and drop events and keeps the files by the composer's place
// (`where`); this part (`PastePreview`) draws them. A preview stays while a chip of the composer's field names its file
// (the upload's or the mention's the upload landed as), and goes when the draft is sent or the chip removed.

import type { MentionWhere } from "@earendil-works/pi-roam/v1/mentions";
import {
	CloseSmallIcon,
	CodeText,
	codeLanguage,
	DescriptionIcon,
	SheetFrame,
	useMessages,
	useSheet,
} from "@earendil-works/pi-roam/v1/web";
import type { AttacherProps, ComposerButtonProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import styles from "./media.module.css";
import { messages } from "./messages.ts";
import { kindKey } from "./preview-card.tsx";
import { kindOf, type PreviewKind } from "./preview-kind.ts";

/** A file pasted or dropped into a composer, as its preview shows it. */
type Pasted = {
	readonly id: string;
	readonly name: string;
	readonly size: number;
	readonly type: string;
	readonly kind: PreviewKind;
	/** When it was added (ms): a file this new is kept before its chip has drawn. */
	readonly at: number;
	/** Its object URL, for a picture, a sound or a video. */
	readonly url?: string;
	/** Its text, for a text or Markdown file of at most `TEXT_MAX` bytes. */
	readonly text?: string;
};

/** The most bytes of a pasted text file read for its preview (1 MiB). */
const TEXT_MAX = 1024 * 1024;

/** How long (ms) a newly pasted file is kept before its chip has to name it in the composer. */
const GRACE_MS = 1200;

/** No pasted files. */
const NONE: readonly Pasted[] = [];

/** One composer's pasted files and the parts watching them. */
type Entry = { files: readonly Pasted[]; readonly listeners: Set<() => void> };

/** The pasted files of each composer, by its place (`whereKey`). */
const entries = new Map<string, Entry>();

/** The key of a composer's place: its workspace, session and conversation. */
function whereKey(where: MentionWhere): string {
	return `${where.workspace}\n${where.session ?? ""}\n${where.conversation ?? ""}`;
}

/** The entry of `key`, made empty when missing. */
function entryOf(key: string): Entry {
	let entry = entries.get(key);
	if (entry === undefined) {
		entry = { files: NONE, listeners: new Set() };
		entries.set(key, entry);
	}
	return entry;
}

/** `key`'s pasted files now (the same array while they stay). */
function snapshotOf(key: string): readonly Pasted[] {
	return entries.get(key)?.files ?? NONE;
}

/** Follows `key`'s pasted files; the last follower gone releases the files' URLs and forgets them. */
function subscribe(key: string, listener: () => void): () => void {
	const entry = entryOf(key);
	entry.listeners.add(listener);
	return () => {
		entry.listeners.delete(listener);
		if (entry.listeners.size > 0) return;
		for (const file of entry.files) release(file);
		entry.files = NONE;
		entries.delete(key);
	};
}

/** Changes `key`'s pasted files, releasing those dropped, and tells the followers. */
function update(key: string, change: (before: readonly Pasted[]) => readonly Pasted[]): void {
	const entry = entryOf(key);
	const next = change(entry.files);
	if (next === entry.files) return;
	for (const file of entry.files) if (!next.includes(file)) release(file);
	entry.files = next;
	for (const listener of entry.listeners) listener();
}

/** Lets go of a pasted file's object URL, when it has one. */
function release(file: Pasted): void {
	if (file.url !== undefined) URL.revokeObjectURL(file.url);
}

/** Adds `files` to composer `key`'s pasted files, reading a text file's text (up to `TEXT_MAX`) for its preview. */
function addFiles(key: string, files: readonly File[]): void {
	for (const file of files) {
		const kind = kindOfFile(file);
		const pasted: Pasted = {
			id: crypto.randomUUID(),
			name: file.name === "" ? `pasted-${kind}` : file.name,
			size: file.size,
			type: file.type,
			kind,
			at: Date.now(),
			...(kind === "image" || kind === "audio" || kind === "video" ? { url: URL.createObjectURL(file) } : {}),
		};
		update(key, (before) => [...before, pasted]);
		if ((kind === "text" || kind === "markdown") && file.size <= TEXT_MAX) {
			void file.text().then(
				(text) => update(key, (before) => before.map((each) => (each.id === pasted.id ? { ...each, text } : each))),
				() => {},
			);
		}
	}
}

/** What a pasted file is, by its MIME type first (a pasted screenshot's name may be anything), else its name. */
function kindOfFile(file: File): PreviewKind {
	const top = file.type.split("/")[0];
	if (top === "image") return "image";
	if (top === "audio") return "audio";
	if (top === "video") return "video";
	if (file.type === "application/pdf") return "pdf";
	return kindOf(file.name, undefined).kind;
}

/** The files of a paste's or a drop's data: its files, else its file items (some browsers give only items). */
function filesOf(data: DataTransfer | null): readonly File[] {
	if (data === null) return [];
	const files = [...data.files];
	if (files.length > 0) return files;
	const items: File[] = [];
	for (const item of data.items)
		if (item.kind === "file") {
			const file = item.getAsFile();
			if (file !== null) items.push(file);
		}
	return items;
}

/** Drops `key`'s pasted files that composer `root` no longer has a chip for (its chip removed, or the draft sent). */
function pruneOf(key: string, root: Element): void {
	const entry = entries.get(key);
	if (entry === undefined || entry.files.length === 0) return;
	const now = Date.now();
	const chips = [...root.querySelectorAll("[data-chip-kind]")].map((chip) => chip.textContent ?? "");
	const kept = entry.files.filter(
		(file) => now - file.at < GRACE_MS || chips.some((label) => label.includes(file.name)),
	);
	if (kept.length !== entry.files.length) update(key, () => kept);
}

/**
 * The composer's `attach` part that watches pasted and dropped files: it reports nothing (the files plugin attaches
 * them), it only reads the composer's paste and drop events and the chips in its field, keeping the previews for
 * `PastePreview` to draw. Renders a hidden anchor, to find the composer around it.
 */
export function PasteWatcher({ where }: AttacherProps) {
	const anchor = useRef<HTMLSpanElement>(null);
	const key = whereKey(where);
	useEffect(() => {
		// The composer's panel (`[data-composer]`) is a sibling of this anchor, not an ancestor: find the nearest ancestor
		// holding one (the dock the composer stands in).
		let root = anchor.current?.parentElement ?? undefined;
		while (root !== undefined && root !== null && root.querySelector("[data-composer]") === null)
			root = root.parentElement ?? undefined;
		if (root === undefined || root === null) return;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const prune = () => pruneOf(key, root);
		const later = () => {
			if (timer !== undefined) clearTimeout(timer);
			timer = setTimeout(prune, GRACE_MS + 100);
		};
		const onPaste = (event: Event) => {
			if (!(event instanceof ClipboardEvent)) return;
			const files = filesOf(event.clipboardData);
			if (files.length === 0) return;
			addFiles(key, files);
			later();
		};
		const onDrop = (event: Event) => {
			if (!(event instanceof DragEvent)) return;
			const files = filesOf(event.dataTransfer);
			if (files.length === 0) return;
			addFiles(key, files);
			later();
		};
		const observer = new MutationObserver(prune);
		observer.observe(root, { childList: true, characterData: true, subtree: true });
		// Captured: the field's own paste handler may stop the event before it bubbles.
		root.addEventListener("paste", onPaste, true);
		root.addEventListener("drop", onDrop, true);
		return () => {
			if (timer !== undefined) clearTimeout(timer);
			observer.disconnect();
			root.removeEventListener("paste", onPaste, true);
			root.removeEventListener("drop", onDrop, true);
		};
	}, [key]);
	return <span hidden data-media-preview-watch="" ref={anchor} />;
}

/** No composer panel found for a pasted file. */
const NO_PANELS: ReadonlyMap<string, Element> = new Map();

/** Whether two panel maps name the same elements for the same files. */
function samePanels(a: ReadonlyMap<string, Element>, b: ReadonlyMap<string, Element>): boolean {
	if (a.size !== b.size) return false;
	for (const [id, element] of a) if (b.get(id) !== element) return false;
	return true;
}

/**
 * The composer's `below` part: the pasted files' previews at the top left of the composer box (the panel holding the
 * composer's chips, `[data-composer]`), through a portal into it, taking their space there (a square thumbnail for a
 * picture, a small card for any other file); a press opens the file's preview sheet. Draws nothing in the row under the
 * composer. A file's panel is the one whose field holds its chip ("Upload › name", or the file chip it lands as).
 */
export function PastePreview({ where }: ComposerButtonProps) {
	const { t } = useMessages(messages);
	const key = whereKey(where);
	const files = useSyncExternalStore(
		useCallback((listener: () => void) => subscribe(key, listener), [key]),
		useCallback(() => snapshotOf(key), [key]),
	);
	const sheet = useSheet();
	const [shown, setShown] = useState<string | undefined>(undefined);
	const [panels, setPanels] = useState<ReadonlyMap<string, Element>>(NO_PANELS);
	// The composer panel each pasted file's chip stands in, found again as the field draws (the upload chip becomes the
	// file's chip once it lands), a little after the DOM changes.
	useEffect(() => {
		if (files.length === 0) {
			setPanels(NO_PANELS);
			return;
		}
		let timer: ReturnType<typeof setTimeout> | undefined;
		const find = () => {
			timer = undefined;
			const candidates = [...document.querySelectorAll("[data-composer-field]")];
			const found = new Map<string, Element>();
			for (const file of files) {
				const panel = candidates.find((candidate) =>
					[...candidate.querySelectorAll("[data-chip-kind]")].some((chip) =>
						(chip.textContent ?? "").includes(file.name),
					),
				);
				if (panel !== undefined) found.set(file.id, panel);
			}
			setPanels((before) => (samePanels(before, found) ? before : found));
		};
		const later = () => {
			if (timer === undefined) timer = setTimeout(find, 80);
		};
		find();
		const observer = new MutationObserver(later);
		observer.observe(document.body, { childList: true, subtree: true, characterData: true });
		return () => {
			if (timer !== undefined) clearTimeout(timer);
			observer.disconnect();
		};
	}, [files]);
	const selected = files.find((file) => file.id === shown);
	const sheetOpen = sheet.isOpen("file");
	const open = (id: string) => {
		setShown(id);
		sheet.open("file");
	};
	// The files by the panel they show in: one row of previews at the top left of each.
	const grouped = new Map<Element, Pasted[]>();
	for (const file of files) {
		const panel = panels.get(file.id);
		if (panel === undefined) continue;
		const list = grouped.get(panel);
		if (list === undefined) grouped.set(panel, [file]);
		else list.push(file);
	}
	return (
		<>
			{[...grouped].map(([panel, list]) =>
				createPortal(
					<div className={styles.composerThumbs} data-media-preview-thumbs="" key={list[0]!.id}>
						{list.map((file) => (
							<span className={styles.composerThumbWrap} key={file.id}>
								<button
									aria-label={t("pastedFile", file.name)}
									className={styles.composerThumb}
									data-media-preview-thumb={file.kind}
									onClick={(event) => {
										event.preventDefault();
										event.stopPropagation();
										open(file.id);
									}}
									onMouseDown={(event) => {
										// Keep the focus in the field (a phone's keyboard stays up), as the composer's own controls do.
										event.preventDefault();
										event.stopPropagation();
									}}
									title={file.name}
									type="button"
								>
									{file.kind === "image" && file.url !== undefined ? (
										<img alt="" className={styles.composerThumbImage} src={file.url} />
									) : (
										<>
											<DescriptionIcon />
											<span className={styles.composerThumbName}>{file.name}</span>
										</>
									)}
								</button>
								<button
									aria-label={t("dismiss", file.name)}
									className={styles.composerThumbDismiss}
									onClick={(event) => {
										event.preventDefault();
										event.stopPropagation();
										update(key, (before) => before.filter((each) => each.id !== file.id));
									}}
									onMouseDown={(event) => {
										event.preventDefault();
										event.stopPropagation();
									}}
									type="button"
								>
									<CloseSmallIcon />
								</button>
							</span>
						))}
					</div>,
					panel,
					list[0]!.id,
				),
			)}
			{sheetOpen && selected !== undefined ? (
				<SheetFrame onClose={sheet.close} title={selected.name}>
					<div className={styles.sheet} data-media-preview-pasted-sheet="">
						{selected.kind === "image" && selected.url !== undefined ? (
							<img alt={selected.name} className={styles.sheetImage} src={selected.url} />
						) : null}
						{selected.kind === "audio" && selected.url !== undefined ? (
							// biome-ignore lint/a11y/useMediaCaption: a file on a machine has no captions to give.
							<audio aria-label={selected.name} controls preload="metadata" src={selected.url} />
						) : null}
						{selected.kind === "video" && selected.url !== undefined ? (
							// biome-ignore lint/a11y/useMediaCaption: a file on a machine has no captions to give.
							<video
								aria-label={selected.name}
								className={styles.sheetVideo}
								controls
								playsInline
								preload="metadata"
								src={selected.url}
							/>
						) : null}
						{selected.text !== undefined ? (
							<pre className={styles.sheetText} data-media-preview-sheet-text="">
								<CodeText code={selected.text} language={codeLanguage(selected.name)} />
							</pre>
						) : selected.kind === "text" || selected.kind === "markdown" || selected.kind === "mermaid" ? (
							<span className={styles.placeholder} data-media-preview-loading="">
								{t("loading")}
							</span>
						) : selected.kind === "image" || selected.kind === "audio" || selected.kind === "video" ? null : (
							<span className={styles.placeholder} data-media-preview-empty="">
								{t("empty")}
							</span>
						)}
						<dl className={styles.details}>
							<dt>{t("kindRow")}</dt>
							<dd>{t(kindKey(selected.kind))}</dd>
							<dt>{t("sizeRow")}</dt>
							<dd>{t("size", selected.size)}</dd>
						</dl>
					</div>
				</SheetFrame>
			) : null}
		</>
	);
}
