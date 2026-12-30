// The preview tool's card (`ToolCard.item`): a row of its own in the transcript showing what the agent showed — an
// image as a thumbnail (a press opens it full screen, Elanor's `ImageViewer`), text and Markdown as a snippet (a press
// opens the whole text in a sheet), sound and video in their players, a PDF or any other file as a file row — and a
// sheet with the file's details on a press. The bytes are loaded on the page through the files plugin's `Files` as the
// reader (so what a reader may reach is checked there); the call keeps no copy of them. The file's name is the
// transcript's path chip (`PathChip`), opening the file in the File pane as an answer's path does.

import { Button, ImageViewer, type ImageViewerItem } from "@earendil-works/elanor-react";
import { type Context, formatBytes, type SessionId, withAbortSignal } from "@earendil-works/pi-roam/v1";
import { Files } from "@earendil-works/pi-roam/v1/files";
import {
	ChevronRightIcon,
	CodeText,
	codeLanguage,
	DescriptionIcon,
	type PlainAccess,
	SheetFrame,
	useAction,
	useHeld,
	useMessages,
	useSheet,
} from "@earendil-works/pi-roam/v1/web";
import { FilePane } from "@earendil-works/pi-roam/v1/web/files";
import {
	type CardCall,
	type ItemCall,
	type Label,
	PathChip,
	type ToolCard,
	useSessionSide,
} from "@earendil-works/pi-roam/v1/web/transcript";
import { type ReactNode, useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import styles from "./media.module.css";
import { MermaidDiagram, mermaidBlocksOf } from "./mermaid-view.tsx";
import { messages } from "./messages.ts";
import type { PreviewShown } from "./preview-data.ts";
import { PREVIEW_KINDS, type PreviewKind } from "./preview-kind.ts";

/** The preview tool's card: its words, its step's file and its item card (`PreviewItem`). */
export const PREVIEW_CARD: ToolCard = {
	describe: (call) => labelOf(call, "cardShowed"),
	running: (call) => labelOf(call, "cardShowing"),
	description: (call) => nameOf(call) ?? pathArg(call),
	file: (call) => previewOf(call)?.path ?? pathArg(call),
	summary: (count, place) => ({ message: messages.message("cardShowedCount", count, place), count }),
	input: () => null,
	standalone: true,
	item: PreviewItem,
};

/** A call's words: the file's name it showed (or was to show), or words without one. */
function labelOf(call: CardCall, verb: "cardShowing" | "cardShowed"): Label {
	const name = nameOf(call);
	if (name === undefined)
		return {
			kind: "file",
			verb: messages.message(verb === "cardShowing" ? "cardShowingNothing" : "cardShowedNothing"),
		};
	return { kind: "file", verb: messages.message(verb, name), object: name };
}

/** The file's name a call showed: from its details (or its kept subject), else the last name of its `path` argument. */
function nameOf(call: CardCall): string | undefined {
	const shown = previewOf(call);
	if (shown !== undefined) return shown.name;
	const path = pathArg(call);
	return path === undefined ? undefined : lastNameOf(path);
}

/** The `path` argument of a call whose arguments are a whole JSON object holding one; `undefined` for any other. */
function pathArg(call: CardCall): string | undefined {
	if (call.args.kind !== "object") return undefined;
	const { path } = call.args.value;
	return typeof path === "string" && path !== "" ? path : undefined;
}

/** The last name in `path` (either system's separators), as the file's own name. */
function lastNameOf(path: string): string {
	const at = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
	return at === -1 ? path : path.slice(at + 1);
}

/** A call's preview, from the details its worker wrote (live slot, then result), else the subject a settled script kept. */
export function previewOf(
	call: CardCall & { readonly details?: unknown; readonly subject?: unknown },
): PreviewShown | undefined {
	return shownOf(call.details) ?? shownOf(call.subject);
}

/** `value` read as a preview's details (stored data: checked), `undefined` when it is not one. */
function shownOf(value: unknown): PreviewShown | undefined {
	if (value === null || typeof value !== "object" || Array.isArray(value)) return undefined;
	const record = value as Record<string, unknown>;
	const { machine, path, name, kind, mime, size, caption } = record;
	if (typeof machine !== "string" || typeof path !== "string" || typeof name !== "string") return undefined;
	if (typeof kind !== "string" || !PREVIEW_KINDS.includes(kind as PreviewKind)) return undefined;
	if (typeof size !== "number") return undefined;
	return {
		machine: machine as PreviewShown["machine"],
		path,
		name,
		kind: kind as PreviewKind,
		...(typeof mime === "string" ? { mime } : {}),
		size,
		...(typeof caption === "string" ? { caption } : {}),
	};
}

/** The preview tool's item card: the file's preview, or its path as written when its details were kept nowhere. */
export function PreviewItem({ call }: { readonly call: ItemCall }) {
	const preview = previewOf(call);
	if (preview === undefined) {
		const path = pathArg(call);
		return path === undefined ? null : (
			<div className={styles.missing} data-media-preview="missing">
				{path}
			</div>
		);
	}
	return <PreviewCard preview={preview} session={call.session} />;
}

/**
 * A diagram's card: a press opens its file in the sidebar, but a drag that scrolls the diagram (touch) is no press.
 */
function DiagramButton(props: { readonly onPress: () => void; readonly children: ReactNode }) {
	const { onPress, children } = props;
	// The scroller's position when the press began: changed means the pointer dragged the diagram, not pressed it.
	const press = useRef<{ readonly left: number; readonly top: number } | undefined>(undefined);
	const scrollerOf = (button: HTMLButtonElement): HTMLElement | null =>
		button.firstElementChild instanceof HTMLElement ? button.firstElementChild : null;
	return (
		<button
			className={styles.diagramButton}
			data-media-preview-body=""
			onClick={(event) => {
				const scroller = scrollerOf(event.currentTarget);
				const start = press.current;
				press.current = undefined;
				if (
					scroller !== null &&
					start !== undefined &&
					(scroller.scrollLeft !== start.left || scroller.scrollTop !== start.top)
				)
					return;
				onPress();
			}}
			onPointerDown={(event) => {
				const scroller = scrollerOf(event.currentTarget);
				press.current = scroller === null ? undefined : { left: scroller.scrollLeft, top: scroller.scrollTop };
			}}
			type="button"
		>
			{children}
		</button>
	);
}

/** What a preview loaded of its file: an image's URL and size, its text, or a player's address. */
type Loaded =
	| { readonly kind: "image"; readonly src: string; readonly width: number; readonly height: number }
	| { readonly kind: "text"; readonly text: string }
	| { readonly kind: "media"; readonly url: string }
	| { readonly kind: "none" };

/** A preview's load: loading, ready with what it loaded, or failed with the reader's words why. */
type Load =
	| { readonly kind: "loading" }
	| { readonly kind: "ready"; readonly value: Loaded }
	| { readonly kind: "failed"; readonly error: string };

/** A card: its preview body, its foot (the file's chip, the caption, its kind and size) and its details sheet. */
function PreviewCard({ preview, session }: { readonly preview: PreviewShown; readonly session: SessionId }) {
	const { t } = useMessages(messages);
	const { load, retry } = usePreviewLoad(session, preview);
	const sheet = useSheet();
	const [viewer] = useState(() => ImageViewer.createHandle<ImageViewerItem>());
	const detailsOpen = sheet.isOpen("details");
	const pictureOpen = sheet.isOpen("picture");
	const openDetails = useCallback(() => sheet.open("details"), [sheet]);
	// Files whose details show beside the conversation (the File pane, in the session's side area): the sidebar keeps the
	// chat's column for what is looked at inline (pictures, sound, video). Without a side area, the sheet says them.
	const side = useSessionSide();
	const openSide = useCallback(
		() => side?.open(FilePane, { machine: preview.machine, path: preview.path }),
		[side, preview.machine, preview.path],
	);
	const fileKind =
		preview.kind === "markdown" || preview.kind === "text" || preview.kind === "pdf" || preview.kind === "file";
	// A Mermaid diagram opens its file in the sidebar too (the File pane draws it with this plugin's viewer).
	const openFile = (fileKind || preview.kind === "mermaid") && side !== undefined ? openSide : openDetails;
	const pictures = useMemo<readonly ImageViewerItem[]>(
		() =>
			load.kind === "ready" && load.value.kind === "image"
				? [
						{
							src: load.value.src,
							width: load.value.width,
							height: load.value.height,
							alt: preview.name,
							filename: preview.name,
						},
					]
				: [],
		[load, preview.name],
	);
	const kindLabel = t(kindKey(preview.kind));
	const meta = t("meta", kindLabel, t("size", preview.size));
	// A Markdown file's ```mermaid blocks, drawn above its row (the row still opens the file in the right sidebar).
	const diagrams =
		preview.kind === "markdown" && load.kind === "ready" && load.value.kind === "text"
			? mermaidBlocksOf(load.value.text)
			: [];
	return (
		<article className={styles.card} data-media-preview={preview.kind} data-media-preview-state={load.kind}>
			{preview.kind === "image" ? (
				<div className={styles.body} data-media-preview-body="">
					{load.kind === "ready" && load.value.kind === "image" ? (
						<ImageViewer.Trigger
							aria-label={t("openPreview", preview.name)}
							className={styles.trigger}
							handle={viewer}
							index={0}
							pictures={pictures}
						>
							<img
								alt={preview.name}
								className={styles.thumbnail}
								data-media-preview-image=""
								height={load.value.height}
								src={load.value.src}
								width={load.value.width}
							/>
						</ImageViewer.Trigger>
					) : (
						<Placeholder load={load} onRetry={retry} />
					)}
				</div>
			) : preview.kind === "mermaid" ? (
				<DiagramButton onPress={openFile}>
					{load.kind === "ready" && load.value.kind === "text" ? (
						<MermaidDiagram label={preview.name} text={load.value.text} />
					) : (
						<Placeholder load={load} onRetry={retry} />
					)}
				</DiagramButton>
			) : preview.kind === "audio" ? (
				<div className={styles.body} data-media-preview-body="">
					{load.kind === "ready" && load.value.kind === "media" ? (
						// biome-ignore lint/a11y/useMediaCaption: a file on a machine has no captions to give.
						<audio
							aria-label={preview.name}
							controls
							data-media-preview-audio=""
							preload="metadata"
							src={load.value.url}
						/>
					) : (
						<Placeholder load={load} onRetry={retry} />
					)}
				</div>
			) : preview.kind === "video" ? (
				<div className={styles.body} data-media-preview-body="">
					{load.kind === "ready" && load.value.kind === "media" ? (
						// biome-ignore lint/a11y/useMediaCaption: a file on a machine has no captions to give.
						<video
							aria-label={preview.name}
							className={styles.video}
							controls
							data-media-preview-video=""
							playsInline
							preload="metadata"
							src={load.value.url}
						/>
					) : (
						<Placeholder load={load} onRetry={retry} />
					)}
				</div>
			) : (
				<>
					{diagrams.map((block, index) => (
						<DiagramButton key={`${index}-${block.slice(0, 32)}`} onPress={openFile}>
							<MermaidDiagram label={`${preview.name} ${index + 1}`} text={block} />
						</DiagramButton>
					))}
					<button className={styles.fileRow} data-media-preview-body="" onClick={openFile} type="button">
						<DescriptionIcon />
						<span className={styles.fileName} title={preview.name}>
							{preview.name}
						</span>
						<span className={styles.meta}>{meta}</span>
						<ChevronRightIcon className={styles.rowChevron} />
					</button>
				</>
			)}
			<footer className={styles.foot}>
				{fileKind ? null : (
					<span className={styles.name} data-media-preview-name="">
						<PathChip label={preview.name} path={preview.path} />
					</span>
				)}
				{preview.caption === undefined ? null : (
					<span className={styles.caption} data-media-preview-caption="">
						{preview.caption}
					</span>
				)}
				{fileKind ? null : <span className={styles.meta}>{meta}</span>}
				{preview.kind === "image" || preview.kind === "audio" || preview.kind === "video" ? (
					<Button
						aria-label={t("showDetails", preview.name)}
						data-media-preview-expand=""
						density="compact"
						hierarchy="tertiary"
						onClick={openDetails}
					>
						{t("details")}
					</Button>
				) : null}
			</footer>
			{preview.kind === "image" ? (
				<ImageViewer.Root
					handle={viewer}
					onOpenChange={(next) => (next ? sheet.open("picture") : sheet.close())}
					open={pictureOpen}
				>
					<ImageViewer.Popup label={() => preview.name}>
						<ImageViewer.Picture />
						<ImageViewer.Actions aria-label={t("pictureActions")}>
							<ImageViewer.Download aria-label={t("download")} />
						</ImageViewer.Actions>
						<ImageViewer.Close aria-label={t("close")} />
					</ImageViewer.Popup>
				</ImageViewer.Root>
			) : null}
			{detailsOpen ? (
				<PreviewSheet canOpen={side !== undefined} load={load} onClose={sheet.close} preview={preview} />
			) : null}
		</article>
	);
}

/**
 * A preview's load: its bytes read through the files plugin's `Files` as the reader, held while the card shows; `retry`
 * reads again after a failure.
 */
function usePreviewLoad(
	session: SessionId,
	preview: PreviewShown,
): { readonly load: Load; readonly retry: () => void } {
	const hold = useHeld(Files, { workspace: session, machine: preview.machine }, []);
	const action = useAction(hold.kind === "ready" ? hold.held : undefined);
	const [load, setLoad] = useState<Load>({ kind: "loading" });
	// Counts the attempts: `retry` makes a new one after a failure.
	const [attempt, setAttempt] = useState(0);
	const retry = useCallback(() => setAttempt((n) => n + 1), []);
	const files = hold.kind === "ready" ? hold.held.plain : undefined;
	const failure = hold.kind === "failed" ? hold.error : hold.kind === "unavailable" ? (hold.why ?? "") : undefined;
	const { kind, path } = preview;
	// The run of the language now, its answer shown as it comes: a language change loads nothing again.
	const run = useEffectEvent(action.overlap);
	// biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` is Retry's new load, read only as the dependency that runs it.
	useEffect(() => {
		if (kind === "pdf" || kind === "file") {
			setLoad({ kind: "ready", value: { kind: "none" } });
			return;
		}
		if (failure !== undefined) {
			setLoad({ kind: "failed", error: failure });
			return;
		}
		if (files === undefined) {
			setLoad({ kind: "loading" });
			return;
		}
		const aborted = new AbortController();
		let release: (() => void) | undefined;
		setLoad({ kind: "loading" });
		void run((ctx) => loadPreview(files, kind, path, withAbortSignal(aborted.signal, ctx))).then((result) => {
			if (aborted.signal.aborted) {
				if (result.kind === "done") result.value.release?.();
				return;
			}
			if (result.kind === "failed") {
				setLoad({ kind: "failed", error: result.error });
				return;
			}
			release = result.value.release;
			setLoad({ kind: "ready", value: result.value.value });
		});
		return () => {
			aborted.abort();
			release?.();
		};
	}, [attempt, failure, files, kind, path]);
	return { load, retry };
}

/** What a picture's load gives: its blob URL (released by `release`) and its size in pixels. */
export type LoadedPicture = {
	readonly src: string;
	readonly width: number;
	readonly height: number;
	readonly release: () => void;
};

/**
 * A picture file's bytes read through `files` as the reader: a blob URL of them, decoded for its size, released by
 * `release`. Shared by the preview card and a sent message's picture thumbnail (`sent-preview.tsx`).
 */
export async function loadPicture(
	files: PlainAccess<typeof Files>,
	path: string,
	ctx: Context,
): Promise<LoadedPicture> {
	const { url } = await files.download({ path, lasts: "once" }, ctx);
	const response = await fetch(url, { signal: ctx.abortSignal });
	if (!response.ok) throw new Error(`the download answered ${response.status}`);
	const src = URL.createObjectURL(await response.blob());
	const decoded = new Image();
	decoded.src = src;
	try {
		await decoded.decode();
	} catch {
		URL.revokeObjectURL(src);
		throw new Error("the browser can't decode this picture");
	}
	return {
		src,
		width: decoded.naturalWidth,
		height: decoded.naturalHeight,
		release: () => URL.revokeObjectURL(src),
	};
}

/** What the card loads of its file: the bytes of a picture (a blob URL, released by `release`), its text, or a player's address. */
async function loadPreview(
	files: PlainAccess<typeof Files>,
	kind: PreviewKind,
	path: string,
	ctx: Context,
): Promise<{ readonly value: Loaded; readonly release?: () => void }> {
	switch (kind) {
		case "image": {
			const picture = await loadPicture(files, path, ctx);
			return {
				value: { kind: "image", src: picture.src, width: picture.width, height: picture.height },
				release: picture.release,
			};
		}
		case "text":
		case "markdown":
		case "mermaid": {
			const content = await files.read({ path }, ctx);
			if (content.kind !== "text") throw new Error("the file is too large or not text");
			return { value: { kind: "text", text: content.text } };
		}
		case "audio":
		case "video": {
			const { url } = await files.download({ path, lasts: "day" }, ctx);
			return { value: { kind: "media", url } };
		}
		default:
			return { value: { kind: "none" } };
	}
}

/** The preview's body while it loads, or why it can't be shown, with Retry when it failed. */
function Placeholder({ load, onRetry }: { readonly load: Load; readonly onRetry?: () => void }) {
	const { t } = useMessages(messages);
	const error = load.kind === "failed" && load.error !== "" ? load.error : undefined;
	return (
		<span
			className={styles.placeholder}
			data-media-preview-error={load.kind === "failed" ? "" : undefined}
			data-media-preview-loading={load.kind === "loading" ? "" : undefined}
		>
			{load.kind === "failed" ? (error ?? t("failed")) : t("loading")}
			{load.kind === "failed" && onRetry !== undefined ? (
				<Button density="compact" hierarchy="secondary" onClick={onRetry}>
					{t("retry")}
				</Button>
			) : null}
		</span>
	);
}

/** The file's details (and, for text and pictures, a larger look) in a sheet of the page, Back closing it. */
function PreviewSheet(props: {
	readonly preview: PreviewShown;
	readonly load: Load;
	readonly onClose: () => void;
	/** Whether the session has a side area, where the file opens: the hint only where a press can do that. */
	readonly canOpen: boolean;
}) {
	const { preview, load, onClose, canOpen } = props;
	const { t } = useMessages(messages);
	const image = load.kind === "ready" && load.value.kind === "image" ? load.value : undefined;
	const media = load.kind === "ready" && load.value.kind === "media" ? load.value : undefined;
	const text = load.kind === "ready" && load.value.kind === "text" ? load.value.text : undefined;
	const mermaid = preview.kind === "mermaid" ? text : undefined;
	const blocks = preview.kind === "markdown" && text !== undefined ? mermaidBlocksOf(text) : [];
	return (
		<SheetFrame onClose={onClose} title={preview.name}>
			<div className={styles.sheet} data-media-preview-sheet="">
				{mermaid === undefined ? null : <MermaidDiagram label={preview.name} large text={mermaid} />}
				{blocks.map((block, index) => (
					<MermaidDiagram
						key={`${index}-${block.slice(0, 32)}`}
						label={`${preview.name} ${index + 1}`}
						large
						text={block}
					/>
				))}
				{image === undefined ? null : (
					<img
						alt={preview.name}
						className={styles.sheetImage}
						height={image.height}
						src={image.src}
						width={image.width}
					/>
				)}
				{media === undefined ? null : preview.kind === "audio" ? (
					// biome-ignore lint/a11y/useMediaCaption: a file on a machine has no captions to give.
					<audio aria-label={preview.name} controls preload="metadata" src={media.url} />
				) : (
					// biome-ignore lint/a11y/useMediaCaption: a file on a machine has no captions to give.
					<video
						aria-label={preview.name}
						className={styles.sheetVideo}
						controls
						playsInline
						preload="metadata"
						src={media.url}
					/>
				)}
				{text === undefined ? null : (
					<pre className={styles.sheetText} data-media-preview-sheet-text="">
						<CodeText code={text} language={codeLanguage(preview.name)} />
					</pre>
				)}
				{preview.caption === undefined ? null : <p className={styles.sheetCaption}>{preview.caption}</p>}
				<dl className={styles.details}>
					<dt>{t("kindRow")}</dt>
					<dd>{t(kindKey(preview.kind))}</dd>
					<dt>{t("sizeRow")}</dt>
					<dd>{t("size", preview.size)}</dd>
					{image === undefined ? null : (
						<>
							<dt>{t("dimensionsRow")}</dt>
							<dd>{t("dimensions", image.width, image.height)}</dd>
						</>
					)}
					<dt>{t("pathRow")}</dt>
					<dd>
						<PathChip label={preview.path} path={preview.path} />
					</dd>
				</dl>
				{canOpen ? <p className={styles.hint}>{t("openHint")}</p> : null}
			</div>
		</SheetFrame>
	);
}

/** The message key of a preview's kind. */
export function kindKey(
	kind: PreviewKind,
): "kindImage" | "kindMermaid" | "kindMarkdown" | "kindText" | "kindPdf" | "kindAudio" | "kindVideo" | "kindFile" {
	switch (kind) {
		case "image":
			return "kindImage";
		case "mermaid":
			return "kindMermaid";
		case "markdown":
			return "kindMarkdown";
		case "text":
			return "kindText";
		case "pdf":
			return "kindPdf";
		case "audio":
			return "kindAudio";
		case "video":
			return "kindVideo";
		case "file":
			return "kindFile";
	}
}

/** What a preview's details say of its size, in the reader's language (`formatBytes`). */
export function formatSize(bytes: number): string {
	return formatBytes(bytes);
}
