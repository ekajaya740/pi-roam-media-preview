// What a file's preview is: by its first bytes (a picture or a PDF whose name says nothing), by its extension (a
// picture, sound, video, Markdown), and text or a plain file by its bytes when they read as UTF-8.
import assert from "node:assert/strict";
import { it } from "node:test";
import { extensionOf, kindOf } from "../preview-kind.ts";

it("reads a file's extension, lower case and without its dot", () => {
	assert.equal(extensionOf("shot.PNG"), "png");
	assert.equal(extensionOf("/tmp/shots/a.b.webp"), "webp");
	assert.equal(extensionOf(".gitignore"), "");
	assert.equal(extensionOf("Makefile"), "");
});

it("classifies by magic bytes whatever the name says", () => {
	const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
	assert.deepEqual(kindOf("image", png), { kind: "image", mime: "image/png" });
	const pdf = new TextEncoder().encode("%PDF-1.7\n");
	assert.deepEqual(kindOf("file", pdf), { kind: "pdf", mime: "application/pdf" });
	const gif = new TextEncoder().encode("GIF89a...");
	assert.deepEqual(kindOf("x", gif), { kind: "image", mime: "image/gif" });
});

it("classifies by extension when the bytes say nothing", () => {
	assert.deepEqual(kindOf("diagram.svg", undefined), { kind: "image", mime: "image/svg+xml" });
	assert.deepEqual(kindOf("notes.md", undefined), { kind: "markdown", mime: "text/markdown" });
	assert.deepEqual(kindOf("flow.mmd", undefined), { kind: "mermaid", mime: "text/plain" });
	assert.deepEqual(kindOf("flow.mermaid", undefined), { kind: "mermaid", mime: "text/plain" });
	assert.deepEqual(kindOf("clip.mp4", undefined), { kind: "video", mime: "video/mp4" });
	assert.deepEqual(kindOf("voice.ogg", undefined), { kind: "audio", mime: "audio/ogg" });
	assert.deepEqual(kindOf("report.pdf", undefined), { kind: "pdf", mime: "application/pdf" });
});

it("tells text from binary by its bytes", () => {
	const text = new TextEncoder().encode("hello, world\n");
	assert.deepEqual(kindOf("noext", text), { kind: "text", mime: "text/plain" });
	const binary = new Uint8Array([0x00, 0x01, 0x02, 0xff]);
	assert.deepEqual(kindOf("noext", binary), { kind: "file" });
	assert.deepEqual(kindOf("blob.bin", undefined), { kind: "file" });
});
