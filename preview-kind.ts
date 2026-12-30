// What a file's preview is, from its name and its first bytes: the kinds the cards draw differently. Shared by the
// worker's tool (which classifies the file on the conversation's machine) and the page (which draws its card).
// Browser and worker safe: no imports.

/** The kinds a preview draws differently, in the order Settings lists them. */
export const PREVIEW_KINDS = ["image", "mermaid", "markdown", "text", "pdf", "audio", "video", "file"] as const;

/** A preview's kind (one of `PREVIEW_KINDS`). */
export type PreviewKind = (typeof PREVIEW_KINDS)[number];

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

/** What a file's preview is, and its MIME type when its name or its bytes say one. */
export type PreviewFileKind = { readonly kind: PreviewKind; readonly mime?: string };

/** Picture extensions, by their MIME type (SVG is a picture an `img` draws; scripts in it never run). */
const IMAGE_MIME: Readonly<Record<string, string>> = {
	png: "image/png",
	jpg: "image/jpeg",
	jpeg: "image/jpeg",
	gif: "image/gif",
	webp: "image/webp",
	avif: "image/avif",
	bmp: "image/bmp",
	svg: "image/svg+xml",
	ico: "image/x-icon",
};

/** Sound extensions, by their MIME type. */
const AUDIO_MIME: Readonly<Record<string, string>> = {
	mp3: "audio/mpeg",
	wav: "audio/wav",
	ogg: "audio/ogg",
	oga: "audio/ogg",
	m4a: "audio/mp4",
	flac: "audio/flac",
	aac: "audio/aac",
	opus: "audio/ogg",
	weba: "audio/webm",
};

/** Video extensions, by their MIME type. */
const VIDEO_MIME: Readonly<Record<string, string>> = {
	mp4: "video/mp4",
	m4v: "video/mp4",
	webm: "video/webm",
	mov: "video/quicktime",
	mkv: "video/x-matroska",
	ogv: "video/ogg",
};

/** Markdown's extensions. */
const MARKDOWN_EXT = new Set(["md", "markdown", "mdx"]);

/** Mermaid's extensions: a diagram drawn in the chat. */
const MERMAID_EXT = new Set(["mmd", "mermaid"]);

/** Extensions of text when no byte could be read to tell. */
const TEXT_EXT = new Set([
	"txt",
	"text",
	"log",
	"json",
	"jsonc",
	"jsonl",
	"yaml",
	"yml",
	"toml",
	"ini",
	"cfg",
	"conf",
	"csv",
	"tsv",
	"xml",
	"html",
	"htm",
	"css",
	"scss",
	"less",
	"js",
	"mjs",
	"cjs",
	"ts",
	"tsx",
	"jsx",
	"py",
	"rb",
	"go",
	"rs",
	"java",
	"kt",
	"swift",
	"c",
	"h",
	"cc",
	"cpp",
	"hpp",
	"cs",
	"php",
	"lua",
	"sh",
	"bash",
	"zsh",
	"fish",
	"ps1",
	"sql",
	"graphql",
	"gql",
	"tex",
	"diff",
	"patch",
	"env",
	"gitignore",
	"dockerfile",
	"makefile",
]);

/** `name`'s extension in lower case, without its dot (`shot.PNG` → `png`); `""` for none (a dotfile is none). */
export function extensionOf(name: string): string {
	const base = name.slice(Math.max(name.lastIndexOf("/"), name.lastIndexOf("\\")) + 1);
	const dot = base.lastIndexOf(".");
	return dot <= 0 ? "" : base.slice(dot + 1).toLowerCase();
}

/** What `name` (and its first bytes `head`, when read) says the file is. */
export function kindOf(name: string, head: Uint8Array | undefined): PreviewFileKind {
	if (head !== undefined) {
		const magic = magicOf(head);
		if (magic !== undefined) return magic;
	}
	const ext = extensionOf(name);
	if (ext === "pdf") return { kind: "pdf", mime: "application/pdf" };
	const image = IMAGE_MIME[ext];
	if (image !== undefined) return { kind: "image", mime: image };
	const audio = AUDIO_MIME[ext];
	if (audio !== undefined) return { kind: "audio", mime: audio };
	const video = VIDEO_MIME[ext];
	if (video !== undefined) return { kind: "video", mime: video };
	if (MERMAID_EXT.has(ext)) return { kind: "mermaid", mime: "text/plain" };
	if (MARKDOWN_EXT.has(ext)) return { kind: "markdown", mime: "text/markdown" };
	if (head !== undefined ? isText(head) : TEXT_EXT.has(ext)) return { kind: "text", mime: "text/plain" };
	return { kind: "file" };
}

/** What `head`'s magic bytes say it is: a picture or a PDF; `undefined` for anything else. */
function magicOf(head: Uint8Array): PreviewFileKind | undefined {
	if (starts(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { kind: "image", mime: "image/png" };
	if (starts(head, [0xff, 0xd8, 0xff])) return { kind: "image", mime: "image/jpeg" };
	if (ascii(head, 0, "GIF87a") || ascii(head, 0, "GIF89a")) return { kind: "image", mime: "image/gif" };
	if (ascii(head, 0, "RIFF") && ascii(head, 8, "WEBP")) return { kind: "image", mime: "image/webp" };
	if (ascii(head, 0, "BM")) return { kind: "image", mime: "image/bmp" };
	if (ascii(head, 4, "ftypavif") || ascii(head, 4, "ftypavis")) return { kind: "image", mime: "image/avif" };
	if (ascii(head, 0, "%PDF-")) return { kind: "pdf", mime: "application/pdf" };
	return undefined;
}

/** Whether `head` is UTF-8 text: no NUL byte and decodable (a character cut at its end is waited for, not an error). */
function isText(head: Uint8Array): boolean {
	if (head.includes(0)) return false;
	try {
		new TextDecoder("utf-8", { fatal: true }).decode(head, { stream: true });
		return true;
	} catch {
		return false;
	}
}

/** Whether `head` starts with `bytes`. */
function starts(head: Uint8Array, bytes: readonly number[]): boolean {
	return head.length >= bytes.length && bytes.every((byte, at) => head[at] === byte);
}

/** Whether `head` holds `text` (ASCII) at offset `at`. */
function ascii(head: Uint8Array, at: number, text: string): boolean {
	if (head.length < at + text.length) return false;
	for (let index = 0; index < text.length; index++) if (head[at + index] !== text.charCodeAt(index)) return false;
	return true;
}
