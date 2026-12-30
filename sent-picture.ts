// What a sent message's picture files are, for the thumbnails a message bubble draws for them (`sent-preview.tsx`): the
// entry id a row's scroll anchor names, and the pictures a conversation entry's mentions name (the files plugin's file
// mention type, `pi.files.file`, whose subject is a machine and a path). Data only: no React, so the node tests read it.

import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { inputMentions } from "@earendil-works/pi-roam/v1/harness";
import { type ChatData, ChatEntry } from "@earendil-works/pi-roam/v1/sessions";
import type { EntryRecord } from "@earendil-works/pi-roam/v1/web";
import { kindOf } from "./preview-kind.ts";

/** The files plugin's file mention type (`pi.files.file`), as a sent message's mention stores it. */
export const FILE_MENTION = "pi.files.file";

/** A picture a message's file mention names: the file's machine and path, and the mention's label. */
export type SentPictureRef = {
	readonly machine: MachineId;
	readonly path: string;
	readonly label: string;
};

/** The entry id a row's scroll anchor names (`entry:<id>`), `undefined` for any other anchor. */
export function anchorEntry(anchor: string | null | undefined): number | undefined {
	if (anchor === null || anchor === undefined || !anchor.startsWith("entry:")) return undefined;
	const digits = anchor.slice("entry:".length);
	const id = Number(digits);
	return Number.isSafeInteger(id) && id > 0 && String(id) === digits ? id : undefined;
}

/** The last name in `label` (either system's separators). */
export function lastNameOf(label: string): string {
	const at = Math.max(label.lastIndexOf("/"), label.lastIndexOf("\\"));
	return at === -1 ? label : label.slice(at + 1);
}

/**
 * The pictures `entry`'s mentions name, in their order: a `pi.files.file` mention whose subject is a machine and a
 * path and whose label (or last name) is a picture's.
 */
export function picturesOfEntry(entry: EntryRecord): readonly SentPictureRef[] {
	const mentions =
		entry.kind === ChatEntry.kind
			? ((entry.data as ChatData | undefined)?.mentions ?? NO_MENTIONS)
			: inputMentions(entry);
	const pictures: SentPictureRef[] = [];
	for (const mention of mentions) {
		if (mention.type !== FILE_MENTION) continue;
		const subject = mention.subject;
		if (subject === null || typeof subject !== "object" || Array.isArray(subject)) continue;
		const { machine, path } = subject as { machine?: unknown; path?: unknown };
		if (typeof machine !== "string" || typeof path !== "string" || machine === "" || path === "") continue;
		if (
			kindOf(mention.label, undefined).kind !== "image" &&
			kindOf(lastNameOf(mention.label), undefined).kind !== "image"
		)
			continue;
		pictures.push({ machine: machine as MachineId, path, label: mention.label });
	}
	return pictures;
}

/** The picture a chip named `name` (its shown file name) shows among `pictures`: the `index`th mention of that name. */
export function pictureNamed(
	pictures: readonly SentPictureRef[],
	name: string,
	index: number,
): SentPictureRef | undefined {
	const named = pictures.filter((picture) => picture.label === name || lastNameOf(picture.label) === name);
	return named[index];
}

const NO_MENTIONS: readonly { readonly type: string; readonly subject: unknown; readonly label: string }[] = [];
