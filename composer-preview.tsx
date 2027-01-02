// The composer's attached files: a thumbnail (or a file's icon and name) of each file pasted, dropped or picked into the
// composer, in the row under it (`below`), until the message is sent or the file's chip leaves the draft. A press opens
// the file's preview (its picture, player or text, and its details) in a sheet of the page, Back closing it.
//
// The files themselves stay the files plugin's to upload (`attach`): this part (`PastePreview`) only reads the
// composer's own events — a paste, a drop on the composer or on the view around it (`AttachDrop`), and a file picked
// with Attach (its hidden file input's change) — keeping the files by the composer's place (`where`), and draws them.
// It lives in the `below` row rather than the `attach` slot because the composer renders no `attach` part outside a
// session (the start screen, where files are held until the send), and the previews must show there too. A preview
// stays while a chip of the composer's field names its file (the upload's or the mention's the upload landed as), and
// goes when the draft is sent or the chip removed.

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
import type { ComposerButtonProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import styles from "./media.module.css";
import { messages } from "./messages.ts";
import { kindKey, kindOf, type PreviewKind } from "./preview-kind.ts";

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
 * Takes the chip naming `name` out of composer `root`'s draft, as a person does: a press on the chip selects it for
 * removal (Elanor's composer editor arms a chip on a press) and Backspace removes the armed chip. Answers whether a chip
 * was found.
 */
function removeChipOf(root: Element, name: string): boolean {
	const chip = [...root.querySelectorAll<HTMLElement>("[data-chip-id]")].find((each) =>
		(each.textContent ?? "").includes(name),
	);
	if (chip === undefined) return false;
	const prompt = chip.closest<HTMLElement>('[contenteditable="true"]');
	if (prompt === null) return false;
	const box = chip.getBoundingClientRect();
	const at = {
		bubbles: true,
		cancelable: true,
		button: 0,
		clientX: box.left + box.width / 2,
		clientY: box.top + box.height / 2,
	};
	chip.dispatchEvent(new PointerEvent("pointerdown", { ...at, pointerType: "mouse", isPrimary: true }));
	chip.dispatchEvent(new MouseEvent("click", { ...at, detail: 1 }));
	chip.dispatchEvent(new PointerEvent("pointerup", { ...at, pointerType: "mouse", isPrimary: true }));
	prompt.dispatchEvent(
		new KeyboardEvent("keydown", { key: "Backspace", code: "Backspace", bubbles: true, cancelable: true }),
	);
	return true;
}

/** No composer panel found for a pasted file. */
const NO_PANELS: ReadonlyMap<string, Element> = new Map();

/** No chips hidden: the empty set of their hosts. */
const NO_CHIPS: ReadonlySet<Element> = new Set();

/** The attribute on a composer chip's host whose file this plugin previews: the preview takes the chip's place. */
const CHIP_HIDDEN = "data-media-preview-hidden";

/** Whether two panel maps name the same elements for the same files. */
function samePanels(a: ReadonlyMap<string, Element>, b: ReadonlyMap<string, Element>): boolean {
	if (a.size !== b.size) return false;
	for (const [id, element] of a) if (b.get(id) !== element) return false;
	return true;
}

/** Hides the chips whose hosts are in `marked`, and shows again the ones hidden before that are no longer marked. */
function hideChips(marked: ReadonlySet<Element>, hidden: Set<Element>): void {
	for (const host of [...hidden]) {
		if (marked.has(host)) continue;
		host.removeAttribute(CHIP_HIDDEN);
		hidden.delete(host);
	}
	for (const host of marked) {
		if (hidden.has(host)) continue;
		host.setAttribute(CHIP_HIDDEN, "");
		hidden.add(host);
	}
}

/** The zero-width space Elanor's editor puts around each chip's host, so a caret can stand beside it. */
const ZERO_WIDTH_SPACE = "\u200b";

/** Whether `text` holds anything a person sees (not only zero-width spaces). */
function hasVisibleText(text: string): boolean {
	return text.replaceAll(ZERO_WIDTH_SPACE, "") !== "";
}

/**
 * The attribute on a composer's field whose draft holds only the hidden chips of previewed files: the empty line the
 * last of them would leave goes with it, the previews standing in their place (`media.module.css`). A press or a key
 * in the field gives the line back.
 */
const CARRIED = "data-media-preview-carried";

/** The fields whose empty line a press or a key gave back, until their previews go (`CARRIED`). */
const revealed = new WeakSet<Element>();

/**
 * Whether `prompt` holds anything of the draft's besides the hidden chips of its previewed files (`CHIP_HIDDEN`): the
 * person's words (the editor's zero-width spaces left out), or any chip the preview does not stand in for (a quote, a
 * paste, another mention).
 */
function hasWords(prompt: Element): boolean {
	for (const child of prompt.childNodes) {
		if (child instanceof HTMLElement && child.hasAttribute(CHIP_HIDDEN)) continue;
		if (child instanceof HTMLElement && child.hasAttribute("data-chip-id")) return true;
		if ((child.textContent ?? "").replaceAll(ZERO_WIDTH_SPACE, "").trim() !== "") return true;
	}
	return false;
}

/**
 * Whether `field`'s draft holds only the hidden chips of its previewed files (`CARRIED`): the empty line under them
 * would be the whole of the field's text.
 */
function carriedBy(field: Element): boolean {
	const prompt = field.querySelector('[contenteditable="true"]');
	return prompt !== null && !hasWords(prompt);
}

/**
 * What a deletion at a caret in `field` may meet, in the field's order: each chip's host and each text node with
 * something a person sees. A chip's host holds the drawn chip (not the field's text, never walked into); a block the
 * browser wrapped a line in is walked into.
 */
function unitsOf(field: Element): (Text | HTMLElement)[] {
	const units: (Text | HTMLElement)[] = [];
	const walk = (parent: Node): void => {
		for (const child of parent.childNodes) {
			if (child instanceof Text) {
				if (hasVisibleText(child.data)) units.push(child);
			} else if (child instanceof HTMLElement) {
				if (child.hasAttribute("data-chip-id")) units.push(child);
				else if (child.localName !== "br") walk(child);
			}
		}
	};
	walk(field);
	return units;
}

/**
 * The edge of a text node's text a person sees: after its last visible character (Backspace's side) or before its
 * first (Delete's). Zero-width spaces are the editor's own around chips, not text to land on.
 */
function visibleEdgeOf(text: Text, backward: boolean): number {
	const data = text.data;
	if (backward) {
		let at = data.length - 1;
		while (at >= 0 && data[at] === ZERO_WIDTH_SPACE) at -= 1;
		return at + 1;
	}
	let at = 0;
	while (at < data.length && data[at] === ZERO_WIDTH_SPACE) at += 1;
	return at;
}

/** Moves the caret beside `unit` on the side the deletion comes from: past a chip, or at a text's near visible edge. */
function moveCaretBeside(unit: Text | HTMLElement, backward: boolean): void {
	const selection = document.getSelection();
	if (selection === null) return;
	const range = document.createRange();
	if (unit instanceof Text) {
		range.setStart(unit, visibleEdgeOf(unit, backward));
	} else {
		const parent = unit.parentNode;
		if (parent === null) return;
		const index = [...parent.childNodes].indexOf(unit);
		range.setStart(parent, index + (backward ? 1 : 0));
	}
	range.collapse(true);
	selection.removeAllRanges();
	selection.addRange(range);
}

/** What a deletion at the caret came to: leave it (`pass`), the caret stepped past hidden chips to a person's text
 * (`moved-text`) or to a chip a person sees (`moved-chip`), or nothing a person sees lies beyond them (`blocked` — a
 * no-op). */
type DeletionStep = "pass" | "moved-text" | "moved-chip" | "blocked";

/**
 * How a deletion at a collapsed caret in `field` — Backspace when `backward`, else Delete — goes around the chips this
 * plugin hides (`CHIP_HIDDEN`). A hidden chip is still in the draft, though unseen (its preview takes its place), so
 * the deletion skips it: the caret moves to the text (or chip a person sees) beyond the hidden ones, so the deletion
 * takes that and leaves them; with nothing beyond them, the deletion does nothing. A selection is no caret: a range
 * deletes what it covers. Only the preview's × removes a hidden chip.
 */
function stepHiddenChips(field: Element, backward: boolean): DeletionStep {
	const selection = document.getSelection();
	if (selection === null || !selection.isCollapsed || selection.anchorNode === null) return "pass";
	const { anchorNode: node, anchorOffset: offset } = selection;
	if (node !== field && !field.contains(node)) return "pass";
	// Text beside the caret is a person's text: the deletion takes it, as the browser does.
	if (node instanceof Text) {
		const beside = backward ? node.data.slice(0, offset) : node.data.slice(offset);
		if (hasVisibleText(beside)) return "pass";
	}
	const at = document.createRange();
	at.setStart(node, offset);
	at.collapse(true);
	const units = unitsOf(field).filter((unit) => unit !== node);
	let skipped = false;
	for (const unit of backward ? [...units].reverse() : units) {
		const side = at.comparePoint(unit, 0);
		if (backward ? side >= 0 : side <= 0) continue;
		if (unit instanceof HTMLElement && unit.hasAttribute(CHIP_HIDDEN)) {
			skipped = true;
			continue;
		}
		// The first thing a person sees in the deletion's way: nothing hidden was stepped over, so it is the
		// browser's and the editor's own edit (text or a chip a person sees).
		if (!skipped) return "pass";
		moveCaretBeside(unit, backward);
		return unit instanceof Text ? "moved-text" : "moved-chip";
	}
	return skipped ? "blocked" : "pass";
}

/** The editable field `target` is in within `composer`, if any. */
function fieldOf(target: EventTarget | null, composer: Element): Element | undefined {
	if (!(target instanceof Element)) return undefined;
	const field = target.closest('[contenteditable="true"]');
	return field !== null && composer.contains(field) ? field : undefined;
}

/** The DOM range of the deletion the browser's `beforeinput` means, when it gives one. */
function intendedRangeOf(event: InputEvent): Range | undefined {
	const target = event.getTargetRanges()[0];
	if (target === undefined) return undefined;
	const range = document.createRange();
	range.setStart(target.startContainer, target.startOffset);
	range.setEnd(target.endContainer, target.endOffset);
	return range;
}

/**
 * Removes the text between `host` (a hidden chip) and the caret in `field` — going backward from the caret's side after
 * the chip, forward its side before — leaving the chip, and puts the caret beside the chip. The editor is told with an
 * `input` event so it reads the draft back, as it does the browser's own edit.
 */
function deleteBesideHiddenChip(field: Element, host: HTMLElement, backward: boolean, event: InputEvent): boolean {
	const selection = document.getSelection();
	if (selection === null || selection.rangeCount === 0) return false;
	const caret = selection.getRangeAt(0);
	const text = document.createRange();
	if (backward) {
		text.setStartAfter(host);
		text.setEnd(caret.startContainer, caret.startOffset);
	} else {
		text.setStart(caret.startContainer, caret.startOffset);
		text.setEndBefore(host);
	}
	if (text.collapsed) return false;
	text.deleteContents();
	const parent = host.parentNode;
	if (parent === null) return false;
	const index = [...parent.childNodes].indexOf(host);
	const beside = document.createRange();
	beside.setStart(parent, index + (backward ? 1 : 0));
	beside.collapse(true);
	selection.removeAllRanges();
	selection.addRange(beside);
	field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: event.inputType }));
	return true;
}

/**
 * A word or line deletion (Ctrl/Alt/Cmd with Backspace or Delete) reaches from the word's edge to the caret: its DOM
 * range spans any hidden chip in between, so the editor (or the browser's own word deletion, which takes elements in its
 * way) would take that chip out with the text. When the browser's range does span one, only the text between the caret
 * and the nearest such chip is deleted; the next key carries on past the chip.
 */
function deleteUpToHiddenChip(field: Element, event: InputEvent, backward: boolean): "pass" | "handled" | "blocked" {
	const selection = document.getSelection();
	if (selection === null || !selection.isCollapsed || selection.rangeCount === 0) return "pass";
	const intended = intendedRangeOf(event);
	if (intended === undefined) return "pass";
	const hosts = [...field.querySelectorAll<HTMLElement>(`[data-chip-id][${CHIP_HIDDEN}]`)].filter((host) =>
		intended.intersectsNode(host),
	);
	const host = backward ? hosts.at(-1) : hosts[0];
	if (host === undefined) return "pass";
	return deleteBesideHiddenChip(field, host, backward, event) ? "handled" : "blocked";
}

/**
 * Keeps a person's Backspace and Delete from taking a hidden chip out of the draft: the chip's host is unseen
 * (`display: none`), so a deletion there would look like writing on an empty field. Past hidden chips the deletion goes
 * on to the person's text (or chip) beyond them, the caret stepping there first; with nothing beyond, it does nothing.
 * The preview's × removes the chip itself (a press and a Backspace sent by this plugin, no person's key).
 */
export function guardHiddenChipDeletions(composer: Element): () => void {
	const onKeyDown = (event: Event) => {
		if (!(event instanceof KeyboardEvent) || !event.isTrusted || event.isComposing) return;
		if (event.key !== "Backspace" && event.key !== "Delete") return;
		const field = fieldOf(event.target, composer);
		if (field === undefined || stepHiddenChips(field, event.key === "Backspace") !== "blocked") return;
		event.preventDefault();
		event.stopPropagation();
	};
	// The rest is done at the browser's `beforeinput`, where the range the deletion means is known: a caret beside hidden
	// chips steps past them first (a soft keyboard's key comes with no key this plugin knows), and a word or line
	// deletion's range that would span a hidden chip further off is narrowed to the text on this side of it. A caret
	// moved to text takes the browser's own edit (the input event reads it back), so the editor's handler is not given
	// the old range.
	const onBeforeInput = (event: Event) => {
		if (!(event instanceof InputEvent) || !event.inputType.startsWith("delete")) return;
		const backward = event.inputType.includes("Backward");
		if (!backward && !event.inputType.includes("Forward")) return;
		const field = fieldOf(event.target, composer);
		if (field === undefined) return;
		const step = stepHiddenChips(field, backward);
		if (step === "blocked" || step === "moved-chip") {
			// Nothing a person sees beyond the hidden chips, or a chip a person sees just past them (left for the next key,
			// from the caret now beside it): this deletion does nothing.
			event.preventDefault();
			event.stopPropagation();
			return;
		}
		if (step === "moved-text") {
			event.stopPropagation();
			return;
		}
		const clamped = deleteUpToHiddenChip(field, event, backward);
		if (clamped === "pass") return;
		event.preventDefault();
		event.stopPropagation();
	};
	composer.addEventListener("keydown", onKeyDown, true);
	composer.addEventListener("beforeinput", onBeforeInput, true);
	return () => {
		composer.removeEventListener("keydown", onKeyDown, true);
		composer.removeEventListener("beforeinput", onBeforeInput, true);
	};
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
	const anchor = useRef<HTMLSpanElement>(null);
	const [root, setRoot] = useState<Element | undefined>(undefined);
	const [shown, setShown] = useState<string | undefined>(undefined);
	const [panels, setPanels] = useState<ReadonlyMap<string, Element>>(NO_PANELS);
	// The chip hosts this part hides while their previews show.
	const hidden = useRef(new Set<Element>());
	// Watches this composer for attached files: a paste, a drop on the composer or on the view around it (AttachDrop),
	// and a file picked with Attach (its hidden file input's change). The files plugin attaches them; this only keeps
	// their previews. The composer's panel (`[data-composer]`) is a sibling of this row, not an ancestor: find the
	// nearest ancestor holding one (the dock the composer stands in; the start screen's block), and the drop zone.
	useEffect(() => {
		const at = anchor.current;
		if (at === null) return;
		let found: Element | null = at.parentElement;
		while (found !== null && found.querySelector("[data-composer]") === null) found = found.parentElement;
		if (found === null) return;
		const composer = found;
		setRoot(composer);
		const zone = at.closest("[data-attach-drop]");
		let timer: ReturnType<typeof setTimeout> | undefined;
		const prune = () => pruneOf(key, composer);
		const later = () => {
			if (timer !== undefined) clearTimeout(timer);
			timer = setTimeout(prune, GRACE_MS + 100);
		};
		const inside = (target: EventTarget | null, extra: Element | null) =>
			target instanceof Node && (composer.contains(target) || extra?.contains(target) === true);
		const onPaste = (event: Event) => {
			if (!(event instanceof ClipboardEvent) || !inside(event.target, null)) return;
			const files = filesOf(event.clipboardData);
			if (files.length === 0) return;
			addFiles(key, files);
			later();
		};
		const onDrop = (event: Event) => {
			if (!(event instanceof DragEvent) || !inside(event.target, zone)) return;
			const files = filesOf(event.dataTransfer);
			if (files.length === 0) return;
			addFiles(key, files);
			later();
		};
		// A file picked with the composer's Attach: its hidden input's change (the picker's own change event).
		const onChange = (event: Event) => {
			const target = event.target;
			if (!(target instanceof HTMLInputElement) || target.type !== "file" || !composer.contains(target)) return;
			const picked = [...(target.files ?? [])];
			if (picked.length === 0) return;
			addFiles(key, picked);
			later();
		};
		const observer = new MutationObserver(prune);
		observer.observe(composer, { childList: true, characterData: true, subtree: true });
		// Captured on the page: the field's own paste and drop handlers may stop the event before it bubbles, and a drop
		// on the view around the composer lands outside the composer's own elements.
		document.addEventListener("paste", onPaste, true);
		document.addEventListener("drop", onDrop, true);
		document.addEventListener("change", onChange, true);
		const unguard = guardHiddenChipDeletions(composer);
		return () => {
			if (timer !== undefined) clearTimeout(timer);
			observer.disconnect();
			unguard();
			document.removeEventListener("paste", onPaste, true);
			document.removeEventListener("drop", onDrop, true);
			document.removeEventListener("change", onChange, true);
		};
	}, [key]);
	// The composer panel each attached file's chip stands in, found again as the field draws (the upload chip becomes the
	// file's chip once it lands). The chip itself is hidden while its preview shows (the preview takes its place); it
	// stays in the draft, so the file is still sent, and the preview's × removes it. Laid out before the frame paints and
	// run on the DOM's own changes as they happen, so the chip is never drawn a frame before its preview hides it.
	useLayoutEffect(() => {
		const chips = hidden.current;
		const scope = root ?? document;
		/** Every field of the scope with the empty line taken (`CARRIED`) gives it back. */
		const giveLinesBack = () => {
			for (const field of scope.querySelectorAll(`[data-composer-field][${CARRIED}]`)) {
				field.removeAttribute(CARRIED);
				revealed.delete(field);
			}
		};
		if (files.length === 0) {
			hideChips(NO_CHIPS, chips);
			setPanels(NO_PANELS);
			giveLinesBack();
			return;
		}
		const find = () => {
			const fields = [...scope.querySelectorAll("[data-composer-field]")];
			const found = new Map<string, Element>();
			const marked = new Set<Element>();
			// A chip belongs to one file: two files of the same name hide two chips, in order.
			const claimed = new Set<Element>();
			for (const file of files) {
				for (const field of fields) {
					const chip = [...field.querySelectorAll("[data-chip-kind]")].find(
						(each) => !claimed.has(each) && (each.textContent ?? "").includes(file.name),
					);
					if (chip === undefined) continue;
					claimed.add(chip);
					found.set(file.id, field);
					const host = chip.closest("[data-chip-id]");
					if (host !== null) marked.add(host);
					break;
				}
			}
			hideChips(marked, chips);
			// A field whose draft is only its previewed files' hidden chips keeps no empty line under them: the preview
			// shows the files, and a press or a key in the field gives the line back (see `reveal` below).
			const shown = new Set<Element>(found.values());
			for (const field of fields) {
				if (!shown.has(field)) revealed.delete(field);
				if (shown.has(field) && carriedBy(field) && !revealed.has(field)) field.setAttribute(CARRIED, "");
				else field.removeAttribute(CARRIED);
			}
			setPanels((before) => (samePanels(before, found) ? before : found));
		};
		// A press or a key in a carried field is the person asking for the line: it comes back under the caret, at the
		// end of the draft (a press that missed the hidden line puts the caret where they meant to type). The press is
		// `mousedown`, its own default (focus going to what was clicked, and so off the editor) held back, so the caret
		// stays in the editor the person just asked for.
		const reveal = (event: Event) => {
			const target = event.target;
			if (!(target instanceof Element)) return;
			const field = target.closest(`[data-composer-field][${CARRIED}]`);
			if (field === null) return;
			// A press on a preview or its × is the preview's own.
			if (target.closest("[data-media-preview-thumbs]") !== null) return;
			revealed.add(field);
			field.removeAttribute(CARRIED);
			if (event.type === "input") return;
			const prompt = field.querySelector<HTMLElement>('[contenteditable="true"]');
			if (prompt === null || document.activeElement === prompt) return;
			// A press on one of the composer's own controls (Attach, a model picker) is that control's: the line comes
			// back, the focus stays with the control.
			if (target.closest("button, a, input, textarea, select, [role='button']") !== null) return;
			if (event.cancelable) event.preventDefault();
			prompt.focus();
			const range = document.createRange();
			range.selectNodeContents(prompt);
			range.collapse(false);
			const selection = document.getSelection();
			selection?.removeAllRanges();
			selection?.addRange(range);
		};
		find();
		const observer = new MutationObserver(find);
		observer.observe(scope, { childList: true, subtree: true, characterData: true });
		document.addEventListener("mousedown", reveal, true);
		document.addEventListener("keydown", reveal, true);
		document.addEventListener("input", reveal, true);
		return () => {
			observer.disconnect();
			document.removeEventListener("mousedown", reveal, true);
			document.removeEventListener("keydown", reveal, true);
			document.removeEventListener("input", reveal, true);
			giveLinesBack();
		};
	}, [files, root]);
	// A preview part that goes away (its plugin off, its place left) shows again the chips whose previews it hid.
	useEffect(() => {
		const chips = hidden.current;
		return () => hideChips(NO_CHIPS, chips);
	}, []);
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
			<span hidden data-media-preview-watch="" ref={anchor} />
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
										// The × takes the attachment out of the draft with its preview: the chip is removed as a
										// person removes it (a press on it, then Backspace), and the preview goes with it.
										removeChipOf(root ?? document.body, file.name);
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
