// What a sent message's picture files are: the entry id a row's scroll anchor names, and the pictures an entry's file
// mentions name (a `pi.files.file` mention whose subject is a machine and path, labelled by a picture's name), for the
// thumbnails a message bubble draws (`sent-preview.tsx`).
import assert from "node:assert/strict";
import { it } from "node:test";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { INPUT_ENTRY } from "@earendil-works/pi-roam/v1/harness";
import { ChatEntry } from "@earendil-works/pi-roam/v1/sessions";
import type { EntryRecord } from "@earendil-works/pi-roam/v1/web";
import { anchorEntry, lastNameOf, pictureNamed, picturesOfEntry, type SentPictureRef } from "../sent-picture.ts";

/** An entry of kind `kind` with `data` (an entry's own, as Durable stores it). */
function entryOf(kind: string, data: unknown): EntryRecord {
	return { id: 7, conversationId: 1, kind, data } as unknown as EntryRecord;
}

/** A sent mention of the file mention type. */
function fileMention(machine: string, path: string, label: string) {
	return { type: "pi.files.file", subject: { machine, path }, label, at: 0, end: label.length + 1 };
}

it("reads the entry id a row's scroll anchor names", () => {
	assert.equal(anchorEntry("entry:42"), 42);
	assert.equal(anchorEntry("entry:0"), undefined);
	assert.equal(anchorEntry("entry:-3"), undefined);
	assert.equal(anchorEntry("entry:4.5"), undefined);
	assert.equal(anchorEntry("entry:04"), undefined);
	assert.equal(anchorEntry("a:123"), undefined);
	assert.equal(anchorEntry("run:9"), undefined);
	assert.equal(anchorEntry(null), undefined);
	assert.equal(anchorEntry(undefined), undefined);
});

it("takes the last name of a label by either system's separators", () => {
	assert.equal(lastNameOf("image.png"), "image.png");
	assert.equal(lastNameOf("~/shots/image.png"), "image.png");
	assert.equal(lastNameOf("C:\\shots\\image.png"), "image.png");
	assert.equal(lastNameOf(""), "");
});

it("reads the pictures an input's file mentions name, in order", () => {
	const entry = entryOf(INPUT_ENTRY, {
		author: { kind: "person", person: "p", name: "Ada" },
		mentions: [
			fileMention("m1", "/home/ada/shot.png", "shot.png"),
			{ type: "pi.party.person", subject: { person: "p" }, label: "Ada", at: 0, end: 4 },
			fileMention("m1", "/home/ada/notes.md", "notes.md"),
			fileMention("m1", "/home/ada/photo.JPG", "photo.JPG"),
			{ type: "pi.files.file", subject: { machine: "m1" }, label: "broken.png" },
			{ type: "pi.files.file", subject: { machine: "m1", path: "/x/empty" }, label: "dir/", at: 0, end: 5 },
		],
	});
	assert.deepEqual(picturesOfEntry(entry), [
		{ machine: "m1", path: "/home/ada/shot.png", label: "shot.png" },
		{ machine: "m1", path: "/home/ada/photo.JPG", label: "photo.JPG" },
	]);
});

it("reads a chat message's picture mentions from its own data", () => {
	const entry = entryOf(ChatEntry.kind, {
		author: { kind: "person", person: "p", name: "Ada" },
		said: "look @image.png",
		mentions: [fileMention("m2", "/uploads/s/image.png", "image.png")],
		sentAt: 1,
	});
	assert.deepEqual(picturesOfEntry(entry), [{ machine: "m2", path: "/uploads/s/image.png", label: "image.png" }]);
});

it("pairs a chip's shown name with its index among the mentions of that name", () => {
	const pictures: readonly SentPictureRef[] = [
		{ machine: "m" as MachineId, path: "/a/one.png", label: "one.png" },
		{ machine: "m" as MachineId, path: "/a/two.png", label: "two.png" },
		{ machine: "m" as MachineId, path: "/b/two.png", label: "shots/two.png" },
	];
	assert.equal(pictureNamed(pictures, "two.png", 0)?.path, "/a/two.png");
	assert.equal(pictureNamed(pictures, "two.png", 1)?.path, "/b/two.png");
	assert.equal(pictureNamed(pictures, "two.png", 2), undefined);
	assert.equal(pictureNamed(pictures, "shots/two.png", 0)?.path, "/b/two.png");
	assert.equal(pictureNamed(pictures, "three.png", 0), undefined);
});
