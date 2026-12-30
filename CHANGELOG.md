# Changelog

## [Unreleased]

- Mermaid previews: diagrams drawn inline in the chat (`.mmd` / `.mermaid` files and ` ```mermaid ` blocks in Markdown).
- Previews inline in the chat for images, video, sound and HTML widgets, with Open in the side pane kept.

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
