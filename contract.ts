// The media preview tools kind (`ekajaya.media-preview.tools`): whether the session's agents get the preview tool
// (`ekajaya__media_preview__tools__preview`), one switch each. The plugin seeds one in Pi, so every session has it unless
// a place hides it or a nearer one overrides it. Data only: every facet imports it.

import { agentTool, type IdOf } from "@earendil-works/pi-roam/v1";
import { toolSwitches } from "@earendil-works/pi-roam/v1/harness";
import { mediaPreviewPlugin } from "./plugin.ts";

// The plugin's message catalog, for translations (`translations`).
export { messages } from "./messages.ts";

/** The media preview tools' switches, in the order Settings shows them. */
export const PREVIEW_SWITCHES = ["preview"] as const;

/** The media preview tools: one switch per tool; Use gives the agents those switched on. */
export const PreviewToolsKind = mediaPreviewPlugin.thing("tools", toolSwitches(PREVIEW_SWITCHES, "Media preview"));

/** A media preview tools thing's id. */
export type PreviewToolsId = IdOf<typeof PreviewToolsKind>;

/** The preview tool's installed name (`ekajaya__media_preview__tools__preview`), the name its calls carry. */
export const PREVIEW_TOOL = agentTool(PreviewToolsKind.name, "preview");
