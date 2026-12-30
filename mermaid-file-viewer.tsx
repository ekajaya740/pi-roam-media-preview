// The File pane's Mermaid viewer (`fileViewer`): a `.mmd` / `.mermaid` file drawn as its diagram in the right sidebar,
// with the text viewer as a choice after it (the source). It reads the file's text through the files plugin's `ViewedFile`
// and draws it with `MermaidDiagram` (mermaid.js, strict security level, the page's theme); a file past what `read`
// answers as text says it can't be shown here.

import { useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { FileViewer, FileViewerProps } from "@earendil-works/pi-roam/v1/web/files";
import { useEffect, useEffectEvent, useState } from "react";
import styles from "./media.module.css";
import { MermaidDiagram } from "./mermaid-view.tsx";
import { messages } from "./messages.ts";
import { mediaPreviewPlugin } from "./plugin.ts";

/** The File pane's viewer for Mermaid files: the diagram drawn, the text viewer the source. */
export const MERMAID_VIEWER: FileViewer = {
	viewer: mediaPreviewPlugin.id("mermaid"),
	title: messages.message("kindMermaid"),
	extensions: ["mmd", "mermaid"],
	holds: "text",
	component: MermaidViewer,
};

/** A Mermaid file in the File pane: its diagram drawn large once its text is read. */
function MermaidViewer({ file, onStatus }: FileViewerProps) {
	const { t } = useMessages(messages);
	const action = useAction();
	const run = useEffectEvent(action.overlap);
	const [text, setText] = useState<string | undefined>(undefined);
	useEffect(() => {
		let live = true;
		setText(undefined);
		void run((ctx) => file.text(ctx)).then((result) => {
			if (!live) return;
			if (result.kind === "failed") {
				onStatus({ kind: "failed", text: result.error });
				return;
			}
			if (result.value === undefined) {
				onStatus({ kind: "failed", text: t("tooLarge") });
				return;
			}
			setText(result.value);
			onStatus({ kind: "shown" });
		});
		return () => {
			live = false;
		};
	}, [file, onStatus, t]);
	return text === undefined ? null : (
		<div className={styles.viewerDiagram} data-media-preview-mermaid-file="">
			<MermaidDiagram label={file.name} large text={text} />
		</div>
	);
}
