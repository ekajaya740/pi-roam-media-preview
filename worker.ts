// The media preview plugin on a session's worker: the preview tool, given through the media preview tools thing in
// effect, while its switch is on (`switchedTools`), in the kind's namespace `ekajaya__media_preview__tools` with its own
// make, config and switch (`switchesTools`). Code mode lists the namespace in every request in one line; how to use
// the tool comes on demand (`api("ekajaya__media_preview__tools")`).

import { type Context, contribute, defineFacet } from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { SessionHarness, switchedTools, switchesTools } from "@earendil-works/pi-roam/v1/worker/harness";
import { PREVIEW_SWITCHES, PreviewToolsKind } from "./contract.ts";
import { mediaPreviewPlugin } from "./plugin.ts";
import { PREVIEW_DESCRIPTION, PREVIEW_INSTRUCTIONS, previewTool } from "./preview-tool.ts";

export default defineFacet((host, self) => {
	// The tool reads where the calling conversation works (`OpenHarness.location`): a registry is read from an object's
	// `self` (a facet's setup only contributes), so the part comes from a host-lifetime object of its own.
	contribute(host, mediaPreviewPlugin.id("agent-part"), (part) => {
		const harness = part.registry(SessionHarness);
		const locationOf = async (conversation: ConversationKey, context: Context) =>
			harness.value?.location(conversation, context);
		switchedTools(part, PreviewToolsKind, [previewTool(locationOf)]);
	});
	switchesTools(self, PreviewToolsKind, {
		description: PREVIEW_DESCRIPTION,
		instructions: PREVIEW_INSTRUCTIONS,
		names: PREVIEW_SWITCHES,
		seed: "Media preview",
	});
});
