// The plugin's texts people read: its tools kind's page, the preview cards' words, the sheet's details and the
// composer's pasted files.

import { formatBytes } from "@earendil-works/pi-roam/v1";
import { mediaPreviewPlugin } from "./plugin.ts";

/** The media preview plugin's texts, by key. */
export const messages = mediaPreviewPlugin.messages({
	en: {
		kindTitle: "Media preview",
		toolsNote:
			"Agents can show images and files to you in the chat: a preview card for pictures, text, Markdown, PDF, sound and video.",
		hiddenLine: "Disabled here: agents here and below get no preview tool.",
		toolPreview: "Show files in the chat",
		toolPreviewLine: "Shows a picture, text, Markdown, PDF, sound or video the agent names as a preview card.",
		// The tool's card: its line in the run's summary and in the steps view.
		cardShowing: (name: string) => `Showing ${name}`,
		cardShowed: (name: string) => `Showed ${name}`,
		cardShowingNothing: "Showing a file",
		cardShowedNothing: "Showed a file",
		cardShowedCount: (count: number, place: "first" | "later") =>
			`${place === "first" ? "Showed" : "showed"} ${count} ${count === 1 ? "file" : "files"}`,
		// A preview's kind, as its card's details say it.
		kindImage: "Image",
		kindMermaid: "Mermaid",
		kindMarkdown: "Markdown",
		kindText: "Text",
		kindPdf: "PDF",
		kindAudio: "Sound",
		kindVideo: "Video",
		kindFile: "File",
		/** A preview's kind and size on one line ("Image · 1.5 kB"). */
		meta: (kind: string, size: string) => `${kind} · ${size}`,
		details: "Details",
		showDetails: (name: string) => `Details of ${name}`,
		openPreview: (name: string) => `Open the preview of ${name}`,
		close: "Close",
		pictureActions: "Picture actions",
		download: "Download",
		loading: "Loading preview…",
		failed: "The preview can't be shown here.",
		retry: "Retry",
		empty: "Nothing to preview here.",
		diagramDrawing: "Drawing the diagram…",
		diagramFailed: "The diagram can't be drawn here.",
		tooLarge: "The file is too large to show here.",
		notText: "The file is not text this page can show.",
		// The details sheet: its rows' names.
		fileDetails: "Details",
		kindRow: "Kind",
		sizeRow: "Size",
		dimensionsRow: "Dimensions",
		pathRow: "Path",
		dimensions: (width: number, height: number) => `${width} × ${height} px`,
		size: (bytes: number) => formatBytes(bytes),
		openHint: "Select the path to open the file in the File pane.",
		open: "Open",
		// The composer's pasted files, under the field.
		pasted: "Pasted files",
		pastedFile: (name: string) => `Preview ${name}`,
		dismiss: (name: string) => `Dismiss the preview of ${name}`,
	},
});
