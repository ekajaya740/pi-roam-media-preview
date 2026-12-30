// The media preview plugin on the page: its tools kind's page (`switchesPage`: its switch in Settings), its preview
// tool's card (`toolCard`: the preview card in the transcript), the composer's pasted files (an `attach` part that
// watches the composer's paste and drop events, and a `below` part that draws their previews), and sent messages'
// picture files (a page hold that draws their thumbnails into the message bubbles, `sent-preview.tsx`), with its texts.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { CheckRow, ImageIcon, pageHold } from "@earendil-works/pi-roam/v1/web";
import { fileViewer } from "@earendil-works/pi-roam/v1/web/files";
import { switchesPage } from "@earendil-works/pi-roam/v1/web/harness";
import { composerPart, toolCard } from "@earendil-works/pi-roam/v1/web/transcript";
import { PastePreview, PasteWatcher } from "./composer-preview.tsx";
import { PREVIEW_SWITCHES, PREVIEW_TOOL, PreviewToolsKind } from "./contract.ts";
import { MERMAID_VIEWER } from "./mermaid-file-viewer.tsx";
import { messages } from "./messages.ts";
import { mediaPreviewPlugin } from "./plugin.ts";
import { PREVIEW_CARD } from "./preview-card.tsx";
import { SentPreviews } from "./sent-preview.tsx";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	switchesPage(self, PreviewToolsKind, {
		makeRow: CheckRow,
		title: messages.message("kindTitle"),
		icon: ImageIcon,
		switches: PREVIEW_SWITCHES,
		note: messages.message("toolsNote"),
		hiddenLine: messages.message("hiddenLine"),
		labels: {
			preview: { label: messages.message("toolPreview"), line: messages.message("toolPreviewLine") },
		},
	});
	toolCard(self, PREVIEW_TOOL, PREVIEW_CARD);
	// A Mermaid file in the File pane (the right sidebar) draws as its diagram.
	fileViewer(self, MERMAID_VIEWER);
	// Files pasted or dropped into a composer: a watcher (`attach`, which attaches nothing itself) and the previews
	// under the field (`below`).
	composerPart(self, { slot: "attach", part: mediaPreviewPlugin.id("paste-watch"), component: PasteWatcher });
	composerPart(self, { slot: "below", part: mediaPreviewPlugin.id("paste"), component: PastePreview });
	// Sent messages' picture files: a thumbnail in each message bubble that attaches a picture (`sent-preview.tsx`).
	pageHold(self, SentPreviews);
});
