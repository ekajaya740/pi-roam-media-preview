// The media preview plugin on the server: its tools kind's switches (`serveToolSwitches`); nothing else is stored.

import { defineFacet } from "@earendil-works/pi-roam/v1";
import { switchesValue } from "@earendil-works/pi-roam/v1/harness";
import { serveToolSwitches } from "@earendil-works/pi-roam/v1/server/harness";
import { PREVIEW_SWITCHES, PreviewToolsKind } from "./contract.ts";
import { mediaPreviewPlugin } from "./plugin.ts";

/** The media preview tools' switches, a value per thing (`switchesValue`). */
const PreviewSwitches = mediaPreviewPlugin.thingValue(PreviewToolsKind, "switches", switchesValue(PREVIEW_SWITCHES));

export default defineFacet((host) => {
	serveToolSwitches(host, PreviewToolsKind, PREVIEW_SWITCHES, PreviewSwitches);
});
