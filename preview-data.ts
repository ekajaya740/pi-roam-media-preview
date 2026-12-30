// What a preview's card needs (the preview tool's details and answer, shared by the worker and the page): the file's
// machine, path, name, kind, size and the caption given. Data only: browser and worker safe.

import { int, obj, oneOf, opt, type Static, str } from "@earendil-works/pi-roam/v1";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { PREVIEW_KINDS } from "./preview-kind.ts";

/** What a preview's card needs: the file's machine, path, name, kind, size and the caption given. */
export const PreviewShown = obj({
	machine: MachineId,
	path: str(),
	name: str(),
	kind: oneOf(...PREVIEW_KINDS),
	mime: opt(str()),
	size: int({ min: 0 }),
	caption: opt(str()),
});

/** What a preview's card needs (see `PreviewShown`). */
export type PreviewShown = Static<typeof PreviewShown>;
