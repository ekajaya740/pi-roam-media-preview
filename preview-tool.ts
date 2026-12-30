// The agents' preview tool (`ekajaya__media_preview__tools__preview`): shows an image or a file to the person in the
// chat, as the preview card the transcript draws (`preview-card.tsx`). It classifies the file on the conversation's
// machine (through the call's environment: its kind, MIME type and size) and writes the details the card needs (the
// machine, the file's path and name, its kind, size and the caption given). The card loads the bytes itself on the
// page, as the reader, through the files plugin's `Files` (so what a reader may reach is checked there); the call keeps
// no copy of them.

import { type Context, described, invalid, obj, opt, str } from "@earendil-works/pi-roam/v1";
import { type ConversationKey, conversationKey, type Location } from "@earendil-works/pi-roam/v1/harness";
import type { ExecutionEnv, ToolExecutionApi } from "@earendil-works/pi-roam/v1/worker";
import { type CodeModeTool, defineTool } from "@earendil-works/pi-roam/v1/worker/harness";
import { PREVIEW_TOOL } from "./contract.ts";
import { PreviewShown } from "./preview-data.ts";
import { kindOf } from "./preview-kind.ts";

/** Where a conversation works now (`OpenHarness.location`); none when it works nowhere. */
export type LocationOf = (conversation: ConversationKey, context: Context) => Promise<Location | undefined>;

/** The namespace's one line in every request's `codemode` section. */
export const PREVIEW_DESCRIPTION =
	"Media preview: show an image or a file to the person in the chat, as a preview card they can open.";

/**
 * What every preview tool call needs, on demand (`api("ekajaya__media_preview__tools")`). A tool's own rules are in its
 * description, gone with it while its switch is off. Under code mode's 400 characters.
 */
export const PREVIEW_INSTRUCTIONS =
	"Call `preview` whenever the person should see a file: a screenshot, a chart or a diagram you made, an image you " +
	"read, a document or a video. A path relative to where the conversation works is fine. Give a short `caption` " +
	"when it helps (what they are looking at).";

/** How many bytes of the file the classification reads (pictures' and PDF's signatures are in the first few). */
const HEAD_BYTES = 512;

/** The preview tool, reading where a conversation works through `locationOf`. */
export function previewTool(locationOf: LocationOf): CodeModeTool {
	return defineTool({
		name: PREVIEW_TOOL,
		description:
			"Shows a file to the person in the chat as a preview card: an image as a thumbnail (a press opens it full " +
			"screen), text and Markdown as a snippet (a press shows it whole), sound and video in their players, and a " +
			"PDF or any other file as a file card opening in the File pane. `path` is the file on the machine where this " +
			"conversation works: a full path, or one relative to the conversation's folder. Use it whenever the person " +
			"should see a file (a screenshot, a chart you made, an image you read, a document). Answers `{ machine, path, " +
			"name, kind, mime?, size, caption? }`; the card shows the file as it is when drawn.",
		parameters: obj({
			path: described(
				str({ min: 1, max: 4096 }),
				"The file to show: a full path, or one relative to where this conversation works.",
			),
			caption: opt(
				described(str({ min: 1, max: 500 }), "A line shown with the preview: what the person is looking at."),
			),
		}),
		structuredOutputSchema: PreviewShown,
		// A read: a rerun after a restart shows the same file again, nothing changes.
		replay: "safe",
		// A settled script keeps this of each call, not its details: the file it showed, as the card needs it.
		subject: (_args, outcome) => subjectOf(outcome?.details),
		execute: async ({ path, caption }, api, context) => {
			const shown = await shownAt(locationOf, api, path, caption, context);
			// Before the result: the call's live slot carries it too, so the card draws while the script runs.
			await api.details(shown, context);
			return {
				output: [
					{
						type: "text" as const,
						text: `Showed ${shown.name} to the person in the chat (${shown.kind}${caption === undefined ? "" : `: ${caption}`}).`,
					},
				],
				structuredOutput: shown,
				details: shown,
			};
		},
	});
}

/** The file `path` (a full path, or one relative to where the conversation works) as a preview's details. */
async function shownAt(
	locationOf: LocationOf,
	api: ToolExecutionApi,
	path: string,
	caption: string | undefined,
	context: Context,
): Promise<PreviewShown> {
	const conversation = conversationKey(api.conversationId);
	const location = await locationOf(conversation, context);
	if (location === undefined)
		throw invalid(
			"args",
			"media-preview: this conversation works on no machine or folder, so it has no file to show; set a location first",
		);
	const env = api.env;
	if (env === undefined)
		throw invalid("args", "media-preview: this conversation has no environment to read the file on");
	const placed = await env.absolutePath(path, context);
	if (!placed.ok) throw invalid("args", `media-preview: ${path}: ${placed.error.message}`);
	const info = await env.fileInfo(placed.value, context);
	if (!info.ok) throw invalid("args", `media-preview: ${path}: ${info.error.message}`);
	if (info.value.kind !== "file") throw invalid("args", `media-preview: ${path} is no file`);
	const head = await readHead(env, placed.value, context);
	const { kind, mime } = kindOf(info.value.name, head);
	return {
		machine: location.machine,
		path: placed.value,
		name: info.value.name,
		kind,
		...(mime === undefined ? {} : { mime }),
		size: info.value.size,
		...(caption === undefined ? {} : { caption }),
	};
}

/** The first `HEAD_BYTES` of file `path`, `undefined` when they can't be read (the name alone classifies it then). */
async function readHead(env: ExecutionEnv, path: string, context: Context): Promise<Uint8Array | undefined> {
	const opened = await env.openBinaryReader(path, undefined, context);
	if (!opened.ok) return undefined;
	const reader = opened.value;
	try {
		const read = await reader.read(0, HEAD_BYTES, context);
		return read.ok ? read.value : undefined;
	} finally {
		await reader.close(context);
	}
}

/** The details a call kept as its subject: what the card reads for a settled script's call. */
function subjectOf(details: unknown): Record<string, string | number> {
	if (details === null || typeof details !== "object" || Array.isArray(details)) return {};
	const record = details as Record<string, unknown>;
	const kept: Record<string, string | number> = {};
	for (const key of ["machine", "path", "name", "kind", "mime", "caption"] as const) {
		const value = record[key];
		if (typeof value === "string") kept[key] = value;
	}
	if (typeof record.size === "number") kept.size = record.size;
	return kept;
}
