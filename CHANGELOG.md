# Changelog

## [0.4.6]

- A composer holding only an attached file's preview (no words in the draft) no longer keeps the empty line under the
  previews where the hidden `Upload › image.png` chip stood: the preview stands in its place, and the composer is the
  preview card over its controls. A keystroke, a paste, or a press in the field gives the line back under the caret,
  and the draft's own text (or any chip that isn't a previewed file's) keeps it from the first.

## [0.4.5]

- A sent message's picture chip leaves no space behind. Its file chip is wrapped in the spaces of the words it replaced
  (`Upload › image.png nothing here`, said `@image.png nothing here`), so hiding the chip left two spaces where it stood
  (a gap mid-sentence, an indent on a message that starts with the file); one of them goes with the chip and comes back
  with it.
- The chip is really hidden in a message now: a mention chip's own style draws it `display: inline-block`, which won
  over the plugin's rule at the same weight, so the chip stayed drawn in bubbles since 0.4.3 while its thumbnail was
  there. The hide is an inline `!important`, which that rule can't win over.
- No skeleton square while a thumbnail loads (the chip goes and the thumbnail takes its place): the bubble is left as
  it was, with nothing new drawn for a picture still on its way.

## [0.4.4]

- A sent message's chip no longer shows up again when a chat is opened again (leaving it for Home and coming back: the
  chip was drawn for the seconds its picture took to load). The chip is hidden in the same task the transcript draws it,
  before the frame paints, and a picture that can't be read still gives the chip back. The row a transcript redraws
  keeps the hide too, so the chip never comes back mid-read.

## [0.4.3]

- A sent message's picture thumbnail now takes the place of its file chip in the bubble: the chip is hidden while the
  thumbnail shows, and shown again if the picture can't be read.
- The composer's hidden chip no longer blinks back on a re-render: it is hidden in the layout pass before the frame
  paints and as the field redraws its chip (the upload chip becoming the file chip), and a re-render of the previews no
  longer shows it again between renders.

## [0.4.2]

- Deleting past a file's hidden composer chip goes on through: Backspace, Delete, and word or line deletions
  (Ctrl/Alt/Cmd) skip the hidden chip and delete the person's text beyond it, leaving the file attached; with nothing
  beyond the chips, the key does nothing. The preview's × still removes the chip.

## [0.4.1]

- A composer preview's hidden chip no longer goes with Backspace or Delete at an empty-looking caret: the deletion is
  held back when it would meet the hidden chip first, so a person clearing the field keeps the file; the preview's ×
  still removes it. Text beside the chip and a selection over it delete as before.

## [0.4.0]

- Composer previews show on the start screen too (where the composer renders no `attach` part), and for files picked
  with Attach or dropped on the view around the composer, not only pasted or dropped on the field.
- A composer preview's × removes the attachment from the draft (its chip), not only the preview.
- A composer preview hides the composer's own chip for its file (the `Upload › image.png 378.2 kB` chip): the preview
  takes its place. The chip stays in the draft, so the file is still sent, and the preview's × removes it.

## [0.3.0]

- **Sent messages' picture attachments**: a picture attached to a sent message (the `Upload › image.png` chip of a file
  mention) shows a square thumbnail at the top of the message's bubble; a press opens it full screen, with download.
  The file is read from the message's own file mention through the files plugin's `Files` as the reader, so it shows
  after a reload and on every device.

## [0.2.0]

- **Mermaid preview**: `.mmd` / `.mermaid` files draw as their diagram inline in the chat (mermaid.js bundled, strict
  security level, colored for the light or dark theme), and ` ```mermaid ` blocks inside a Markdown file draw above
  its row. A press opens the file in the right sidebar, where the File pane's Mermaid viewer draws it larger (the text
  viewer shows the source); a diagram mermaid refuses says so in place.
- Mermaid's CSS goes in a constructable stylesheet and its inline styles become rules there (the page's CSP refuses
  inline styles), and labels are measured with the theme font, so diagrams draw correctly on the page.

## [0.1.1]

- The transcript card fits its content: a 12rem square thumbnail for pictures (cropped to the square), sound and video
  players inline, and a Details sheet with kind, size, dimensions and path.
- Markdown, text, PDF and other files show a file row in the chat; pressing it opens the file in the right sidebar (the
  File pane beside the conversation), with the details sheet as the fallback where a session has no side area.
- Files pasted or dropped into the composer show their preview at the top left inside the composer box (a square
  thumbnail for a picture, a small card for any other file) while their chip is in the field; a press opens the preview
  sheet. The paste watcher now finds the composer panel (a sibling of the attach part, not an ancestor) and listens in
  the capture phase.

## [0.1.0]

- The preview tool (`ekajaya__media_preview__tools__preview`): an agent shows an image, text, Markdown, PDF, sound or
  video file in the chat as a preview card.
- Preview cards in the transcript: a square image thumbnail (opens full screen), sound and video players, a details
  sheet, and a file row for Markdown, text, PDF and other files opening in the right sidebar (the File pane).
- Previews of files pasted or dropped into the composer, under the field, until the message is sent.
