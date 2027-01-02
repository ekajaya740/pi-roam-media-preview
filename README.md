# Media Preview

Image and file previews in Pi Roam chats: a preview card for images and files an agent shows, previews of files pasted
into the composer, and thumbnails of pictures attached to a sent message.

## What it does

- **The preview tool** (`ekajaya__media_preview__tools__preview`, in the `ekajaya__media_preview__tools` namespace,
  switched on in Settings): an agent calls `preview({ path, caption? })` to show the person a file in the chat.
  - **Images** show a square thumbnail in the chat (a press opens them full screen, with download); **sound and video**
    play in their players. A **Details** press opens a sheet with the file's kind, size, dimensions and path.
  - **Markdown, text, PDF and other files** show a compact file row in the chat; pressing it opens the file in the
    right sidebar (the File pane beside the conversation), with its viewers. Where a session has no side area, the
    press opens a details sheet instead.
  - **Mermaid** (`.mmd` / `.mermaid` files, and ` ```mermaid ` blocks inside a Markdown file) draw as their diagram
    inline in the chat; pressing the diagram opens the file in the right sidebar, where this plugin's Mermaid viewer
    in the File pane draws it larger (the text viewer shows the source).
- **The card reads the file live** through the files plugin's `Files` as the reader, so what a reader may reach is
  checked there (Use reaches the machine, Read only the place's folders and its uploads). The call keeps the file's
  path, kind, size and caption — no copy of its bytes.
- **Files pasted, dropped or picked into the composer** (also on the start screen, before a session exists) show a
  thumbnail (or a file chip) at the top of the field until the message is sent or the file's chip leaves the draft; a
  press opens their preview in a sheet, and the × removes the attachment from the draft (its chip). While the preview
  shows, the composer's own chip for the file is hidden (the preview takes its place) and Backspace or Delete skips it,
  deleting the person's text beyond it; the chip stays in the draft, so the file is still sent. A draft holding only
  the previewed files keeps no empty line where the hidden chips stood: a keystroke or a press in the field gives the
  line back. The files plugin still uploads them.
- **Pictures attached to a sent message** show a thumbnail at the top of the message's bubble (a press opens the
  picture full screen, with download), and the message's file chip for the picture is hidden while the thumbnail shows
  (a picture that can't be read keeps its chip). The chip is hidden from the first frame, also when a chat is opened
  again, and the spaces its words left in the message go with it, so nothing is drawn in its place. The thumbnail reads
  the file live through `Files` as the reader, so it shows after a reload and on every device too.

## Next milestone

- **Inline first in the chat, side pane kept** for HTML widgets: show a widget's page inline in the conversation (as
  the other previews are), with an "Open in the side pane" action so the side-by-side look stays one press away.

## Develop

```sh
npm install --ignore-scripts
npm run format
npm run check
npm test
npm run test:page
```

`npm run test:page` runs the view in a page of a real browser: it needs Chrome or Chromium (`CHROMIUM_BIN` names one it
doesn't find by itself).
