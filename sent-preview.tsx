// A sent message's picture files: a thumbnail at the top of its bubble for each picture the message attaches (the
// `Upload › image.png` chip of a file mention), a press opening it full screen with Download. Pi Roam 1.12's transcript
// has no place a plugin can fill inside a person's message (upstream's `MessageFoot` is newer), so a page hold watches
// the transcript's bubbles for picture file chips and draws each thumbnail into its bubble with a portal, as the
// composer's pasted files are drawn into the composer's box (`composer-preview.tsx`).
//
// What a chip names comes from the message's entry: the row's scroll anchor names its entry id, the transcript's
// section its conversation, the session's frame its session; the entry's file mentions (`picturesOfEntry`) give the
// machine and path, and the files plugin's `Files` reads the bytes as the reader (as the preview card does). A message
// whose entry, mention or bytes can't be had shows only its chip, as before.
//
// The chip goes as the thumbnail comes: a scan hides it (and the spaces its words left in the message) in the task the
// transcript drew it, so a chat opened again, a row the transcript redraws, or a slow read never draws the chip again;
// only a picture that can't be shown gives the chip and its spaces back.

import { ImageViewer, type ImageViewerItem } from "@earendil-works/elanor-react";
import { type SessionId, sessionOf, type WorkspaceId, withAbortSignal } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { Files } from "@earendil-works/pi-roam/v1/files";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { AgentConversation, type EntriesQuery } from "@earendil-works/pi-roam/v1/sessions";
import { createPortal, type EntryRecord, useAction, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import styles from "./media.module.css";
import { messages } from "./messages.ts";
import { type LoadedPicture, loadPicture } from "./preview-card.tsx";
import { kindOf } from "./preview-kind.ts";
import { anchorEntry, pictureNamed, picturesOfEntry, type SentPictureRef } from "./sent-picture.ts";

/** A hold reading no member (`useHeld`'s read set). */
const NO_READ = [] as const;

/** The attribute on a chip a drawn thumbnail takes the place of (shared with `composer-preview.tsx`): it is hidden. */
const CHIP_HIDDEN = "data-media-preview-hidden";

/**
 * The space a hidden chip leaves beside it in a message's words, and where it was: the run before the chip (the last
 * space of it) or the one after (its first). A message's mention is wrapped in the spaces of the words it replaced
 * (`Upload › image.png nothing here`, said `@image.png nothing here`), so a chip that only goes leaves two of them
 * where it stood: one is given back with the chip.
 */
const leftSpaces = new WeakMap<HTMLElement, { readonly node: Text; readonly side: "before" | "after" }>();

/**
 * Hides `chip`, its file's thumbnail taking its place: unseen, and the space it leaves in the message taken with it.
 * The hide is an inline `!important`, not only `CHIP_HIDDEN`'s rule: a mention chip in a message is drawn
 * `display: inline-block` by its own sheet, which wins over the plugin's rule at the same weight.
 */
function hideChip(chip: HTMLElement): void {
	chip.style.setProperty("display", "none", "important");
	chip.setAttribute(CHIP_HIDDEN, "");
	takeSpaceBeside(chip);
}

/** Shows `chip` again (its picture can't be shown, or the hold ends), the space it left given back with it. */
function showChip(chip: HTMLElement): void {
	chip.style.removeProperty("display");
	chip.removeAttribute(CHIP_HIDDEN);
	giveSpaceBack(chip);
}

/**
 * The space the mention's own words had, beside `chip`: the last of the words before it, or — a mention that starts
 * its message — the first of those after. One side is always the one taken, whatever an earlier scan left: a scan
 * finds the run without its space and does nothing, and one the transcript sets again (a redraw) has the space back
 * for the next scan to take again, never both sides' spaces going.
 */
function takeSpaceBeside(chip: HTMLElement): void {
	const taken = leftSpaces.get(chip);
	if (taken !== undefined) {
		// Still taken from the same run, with the space given back by a redraw: it goes again.
		if (hasSpace(taken)) takeSpace(taken);
		return;
	}
	const before = chip.previousSibling;
	if (before instanceof Text) {
		if (!before.data.endsWith(" ")) return;
		const space = { node: before, side: "before" as const };
		takeSpace(space);
		leftSpaces.set(chip, space);
		return;
	}
	const after = chip.nextSibling;
	if (!(after instanceof Text) || !after.data.startsWith(" ")) return;
	const space = { node: after, side: "after" as const };
	takeSpace(space);
	leftSpaces.set(chip, space);
}

/** Whether the run `taken` names still holds the space at its side. */
function hasSpace(taken: { readonly node: Text; readonly side: "before" | "after" }): boolean {
	return taken.side === "before" ? taken.node.data.endsWith(" ") : taken.node.data.startsWith(" ");
}

/**
 * Takes the one space `taken` names (U+0020, as a message's words carry it). The run is the transcript's: React sets
 * it again on a redraw, the space with it, which `takeSpaceBeside` reads and takes once more.
 */
function takeSpace(taken: { readonly node: Text; readonly side: "before" | "after" }): void {
	taken.node.data = taken.side === "before" ? taken.node.data.slice(0, -1) : taken.node.data.slice(1);
}

/** The space `takeSpaceBeside` took back, where the run still has its place for it. */
function giveSpaceBack(chip: HTMLElement): void {
	const taken = leftSpaces.get(chip);
	if (taken === undefined) return;
	leftSpaces.delete(chip);
	if (!taken.node.isConnected || hasSpace(taken)) return;
	taken.node.data = taken.side === "before" ? `${taken.node.data} ` : ` ${taken.node.data}`;
}

/** No targets, and the empty map of entries read. */
const NO_TARGETS: readonly Target[] = [];
const NO_ENTRIES: ReadonlyMap<number, readonly SentPictureRef[] | null> = new Map();

/** A picture chip in a sent message bubble: the message's entry, the name the chip shows, and where its thumbnail goes. */
type Target = {
	readonly key: string;
	readonly session: SessionId;
	readonly conversation: ConversationKey;
	readonly entry: number;
	readonly name: string;
	readonly index: number;
	readonly host: HTMLElement;
	readonly chip: HTMLElement;
};

/** A picture chip found in the page, before its index among the entry's mentions of its name and its host are set. */
type Found = Omit<Target, "key" | "index" | "host"> & { readonly bubble: Element };

/**
 * The page's picture chips in sent message bubbles, each with its bubble's thumbnail host (made when missing): the
 * chips of `pi.files.file` mentions inside a message (`[data-transcript-user]`) whose shown name is a picture's, whose
 * row names an entry (`data-scroll-anchor="entry:<id>"`) and whose transcript and session are known around it.
 */
function scan(): readonly Target[] {
	const chips = document.querySelectorAll<HTMLElement>('[data-transcript-user] [data-mention-open="pi.files.file"]');
	const found: Found[] = [];
	for (const chip of chips) {
		const name = chip.querySelector("[data-file-chip='name']")?.textContent?.trim() ?? "";
		if (name === "" || kindOf(name, undefined).kind !== "image") continue;
		const entry = anchorEntry(chip.closest("[data-scroll-anchor]")?.getAttribute("data-scroll-anchor"));
		const conversation = chip.closest("[data-transcript]")?.getAttribute("data-transcript");
		const frame = chip.closest("[data-coding-session], [data-transcript-session]");
		const session = frame?.getAttribute("data-coding-session") ?? frame?.getAttribute("data-transcript-session");
		const root = chip.closest("[data-transcript-user]");
		if (entry === undefined || conversation === undefined || conversation === "") continue;
		if (session === undefined || session === null || session === "") continue;
		if (root === null) continue;
		const bubble = directChildOf(root, chip);
		if (bubble === undefined) continue;
		found.push({
			// The page's own attributes: a session's id as its frame wrote it, a conversation's key as the transcript's
			// section wrote it (`data-transcript`).
			session: sessionOf(session as WorkspaceId),
			conversation: conversation as ConversationKey,
			entry,
			name,
			bubble,
			chip,
		});
	}
	const counts = new Map<string, number>();
	const targets: Target[] = [];
	for (const each of found) {
		const key = `${each.session}\n${each.conversation}\n${each.entry}\n${each.name}`;
		const index = counts.get(key) ?? 0;
		counts.set(key, index + 1);
		targets.push({
			session: each.session,
			conversation: each.conversation,
			entry: each.entry,
			name: each.name,
			key: `${key}\n${index}`,
			index,
			host: hostOf(each.bubble),
			chip: each.chip,
		});
	}
	// A bubble that no longer holds a picture chip keeps no host.
	const used = new Set<Element>(targets.map((target) => target.host));
	for (const host of document.querySelectorAll("[data-media-preview-sent-host]")) if (!used.has(host)) host.remove();
	return targets;
}

/** `element`'s ancestor that is a direct child of `root` (the bubble `element` stands in), `undefined` for none. */
function directChildOf(root: Element, element: Element): Element | undefined {
	let at: Element | null = element;
	while (at !== null && at.parentElement !== root) at = at.parentElement;
	return at ?? undefined;
}

/**
 * `bubble`'s thumbnail host: a `div` at the top of the bubble's content (after its sender line, where the message is
 * not the reader's), made when missing. The bubble's own layout is a flex column, so the host takes its place there;
 * empty, it is hidden (`:empty`).
 */
function hostOf(bubble: Element): HTMLElement {
	for (const child of bubble.children)
		if (child.hasAttribute("data-media-preview-sent-host")) return child as HTMLElement;
	const host = document.createElement("div");
	host.className = styles.sentThumbs ?? "";
	host.setAttribute("data-media-preview-sent-host", "");
	const first = bubble.firstElementChild;
	const sender =
		first !== null &&
		(first.hasAttribute("data-transcript-sender") || first.querySelector("[data-transcript-sender]") !== null)
			? first
			: null;
	if (sender !== null) sender.after(host);
	else bubble.prepend(host);
	return host;
}

/** Whether two scans found the same targets (same keys, in the same bubbles, with the same hosts and chips). */
function sameTargets(a: readonly Target[], b: readonly Target[]): boolean {
	if (a === b) return true;
	if (a.length !== b.length) return false;
	return a.every((each, at) => {
		const other = b[at]!;
		return each.key === other.key && each.host === other.host && each.chip === other.chip;
	});
}

/**
 * The page hold (`pageHold`): watches the page for picture chips in sent message bubbles and draws a thumbnail into
 * each bubble, one group per conversation shown (`SentGroup`). Draws nothing itself.
 */
export function SentPreviews() {
	const [targets, setTargets] = useState<readonly Target[]>(NO_TARGETS);
	// The last scan's targets: the chips it hid and the hosts it made, for the hold's end.
	const last = useRef<readonly Target[]>(NO_TARGETS);
	// Laid out before the frame paints and run on the DOM's own changes as they happen, so a bubble's chip is hidden
	// in the same task the transcript drew it (a scan's own targets are hidden here, not a render later), with the
	// space its words left. A chat opened again, or a row the transcript redraws, finds its chips hidden from the first
	// frame: the chip never shows again while its picture loads, on every visit.
	useLayoutEffect(() => {
		const find = () => {
			const next = scan();
			for (const target of next) hideChip(target.chip);
			last.current = next;
			setTargets((before) => (sameTargets(before, next) ? before : next));
		};
		find();
		const observer = new MutationObserver(find);
		observer.observe(document.body, { childList: true, subtree: true });
		return () => {
			observer.disconnect();
			for (const target of last.current) showChip(target.chip);
			last.current = NO_TARGETS;
			for (const host of document.querySelectorAll("[data-media-preview-sent-host]")) host.remove();
		};
	}, []);
	const groups = useMemo(() => {
		const byPlace = new Map<
			string,
			{
				readonly key: string;
				readonly session: SessionId;
				readonly conversation: ConversationKey;
				readonly targets: Target[];
			}
		>();
		for (const target of targets) {
			const key = `${target.session}\n${target.conversation}`;
			const group = byPlace.get(key);
			if (group === undefined)
				byPlace.set(key, {
					key,
					session: target.session,
					conversation: target.conversation,
					targets: [target],
				});
			else group.targets.push(target);
		}
		return byPlace;
	}, [targets]);
	if (targets.length === 0) return null;
	return (
		<>
			{[...groups.values()].map((group) => (
				<SentGroup
					conversation={group.conversation}
					key={group.key}
					session={group.session}
					targets={group.targets}
				/>
			))}
		</>
	);
}

/**
 * The picture chips of one conversation: reads the entry of each chip's message through the conversation's held feed
 * (`AgentConversation`, the same reference the transcript holds), then draws each picture found (`SentPicture`).
 */
function SentGroup({
	session,
	conversation,
	targets,
}: {
	readonly session: SessionId;
	readonly conversation: ConversationKey;
	readonly targets: readonly Target[];
}) {
	const hold = useHeld(AgentConversation, { session, conversation }, NO_READ);
	const reader = hold.kind === "ready" ? hold.held.can.read : undefined;
	const action = useAction(hold.kind === "ready" ? hold.held : undefined);
	const run = useEffectEvent(action.overlap);
	// The pictures each entry names, by entry id: absent while read; `null` when the entry couldn't be read.
	const [entries, setEntries] = useState<ReadonlyMap<number, readonly SentPictureRef[] | null>>(NO_ENTRIES);
	const idsKey = [...new Set(targets.map((target) => target.entry))].sort((a, b) => a - b).join(",");
	useEffect(() => {
		if (reader === undefined) return;
		const abort = new AbortController();
		const ids = idsKey === "" ? [] : idsKey.split(",").map(Number);
		const put = (id: number, pictures: readonly SentPictureRef[] | null) => {
			if (abort.signal.aborted) return;
			setEntries((before) => new Map(before).set(id, pictures));
		};
		for (const id of ids) {
			void run((ctx) =>
				reader.entries(
					{ minEntry: id, maxEntry: id, order: "ascending", limit: 1 } as EntriesQuery,
					withAbortSignal(abort.signal, ctx),
				),
			).then(
				(result) => {
					if (result.kind !== "done") {
						put(id, null);
						return;
					}
					const entry = (result.value.items as readonly EntryRecord[])[0];
					put(id, entry === undefined ? null : picturesOfEntry(entry));
				},
				() => put(id, null),
			);
		}
		return () => abort.abort();
	}, [reader, idsKey]);
	return (
		<>
			{targets.map((target) => {
				const pictures = entries.get(target.entry);
				// Its conversation's feed couldn't be read: nothing more can be learned of its picture, so the chip
				// comes back rather than staying hidden for a thumbnail that never comes.
				if (hold.kind === "failed") return <ChipBack chip={target.chip} key={target.key} />;
				// Its entry not read yet: the chip stays hidden, its thumbnail's place empty meanwhile, so nothing
				// comes back while it is read.
				if (pictures === undefined) return null;
				const picture = pictures === null ? undefined : pictureNamed(pictures, target.name, target.index);
				// No picture to show (an entry that can't be read, a file that isn't one): its chip comes back.
				if (picture === undefined) return <ChipBack chip={target.chip} key={target.key} />;
				return (
					<SentPicture
						chip={target.chip}
						host={target.host}
						key={target.key}
						machine={picture.machine}
						name={target.name}
						path={picture.path}
						session={session}
					/>
				);
			})}
		</>
	);
}

/**
 * A picture chip whose picture can't be shown after all (an entry that can't be read, a file that isn't a picture):
 * its chip comes back, with the space it left. Draws nothing.
 */
function ChipBack({ chip }: { readonly chip: HTMLElement }) {
	useLayoutEffect(() => showChip(chip), [chip]);
	return null;
}

/**
 * One picture of a sent message: its bytes read through the files plugin's `Files` as the reader, drawn as a square
 * thumbnail portalled into the message bubble's host (`host`), a press opening it full screen (Elanor's
 * `ImageViewer`, as the preview card's picture does). Its chip is hidden as it mounts, in the layout pass before the
 * frame paints, and stays hidden while the bytes are read (a chat opened again, a row redrawn: the chip is hidden from
 * its first frame). Nothing while it loads, or when it can't be read or decoded: then the chip comes back.
 */
function SentPicture(props: {
	readonly session: SessionId;
	readonly machine: MachineId;
	readonly path: string;
	readonly name: string;
	readonly host: HTMLElement;
	readonly chip: HTMLElement;
}) {
	const { t } = useMessages(messages);
	const { session, machine, path, name, host, chip } = props;
	const hold = useHeld(Files, { workspace: session, machine }, NO_READ);
	const files = hold.kind === "ready" ? hold.held.plain : undefined;
	const action = useAction(hold.kind === "ready" ? hold.held : undefined);
	const run = useEffectEvent(action.overlap);
	const [picture, setPicture] = useState<LoadedPicture | undefined>(undefined);
	const [unreadable, setUnreadable] = useState(false);
	// No bytes to be had (the machine's `Files` failed: no Use there, the machine gone): the chip stays its own.
	const gone = unreadable || hold.kind === "failed";
	// The thumbnail takes the chip's place in the bubble, in the same layout pass as this mounts (a scan hid it
	// already; this keeps a row the transcript redraws hidden from its first frame).
	useLayoutEffect(() => {
		if (!gone) hideChip(chip);
	}, [chip, gone]);
	// A picture that can't be read or decoded keeps its chip: shown again, where the bubble's text holds it.
	useLayoutEffect(() => {
		if (gone) showChip(chip);
	}, [chip, gone]);
	useEffect(() => {
		if (files === undefined) return;
		const abort = new AbortController();
		let release: (() => void) | undefined;
		void run((ctx) => loadPicture(files, path, withAbortSignal(abort.signal, ctx))).then(
			(result) => {
				if (abort.signal.aborted) {
					if (result.kind === "done") result.value.release();
					return;
				}
				if (result.kind !== "done") {
					setUnreadable(true);
					return;
				}
				release = result.value.release;
				setPicture(result.value);
			},
			// The read failed: the chip comes back, as for a picture that can't be decoded.
			() => {
				if (!abort.signal.aborted) setUnreadable(true);
			},
		);
		return () => {
			abort.abort();
			release?.();
		};
	}, [files, path]);
	const [viewer] = useState(() => ImageViewer.createHandle<ImageViewerItem>());
	const items = useMemo<readonly ImageViewerItem[]>(
		() =>
			picture === undefined
				? []
				: [{ src: picture.src, width: picture.width, height: picture.height, alt: name, filename: name }],
		[picture, name],
	);
	if (picture === undefined) return null;
	return createPortal(
		<div className={styles.sentThumb} data-media-preview-sent="">
			<ImageViewer.Trigger
				aria-label={t("openPreview", name)}
				className={styles.sentThumbTrigger}
				handle={viewer}
				index={0}
				pictures={items}
			>
				<img
					alt={name}
					className={styles.sentThumbImage}
					height={picture.height}
					src={picture.src}
					width={picture.width}
				/>
			</ImageViewer.Trigger>
			<ImageViewer.Root handle={viewer}>
				<ImageViewer.Popup label={() => name}>
					<ImageViewer.Picture />
					<ImageViewer.Actions aria-label={t("pictureActions")}>
						<ImageViewer.Download aria-label={t("download")} />
					</ImageViewer.Actions>
					<ImageViewer.Close aria-label={t("close")} />
				</ImageViewer.Popup>
			</ImageViewer.Root>
		</div>,
		host,
	);
}
