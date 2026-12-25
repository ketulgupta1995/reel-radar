# Planner: photos, voice notes, files

- **Media** (photos, voice notes and files on list items and tasks): one `media-<id>` doc each, through `readDoc`/`writeDoc`/`deleteDoc` in `api/media/[id]`, never `/api/sync` (they stay out of `DOC_KEY` and out of `localStorage`).
  Ids are random and files are never rewritten, so GET answers `private, immutable`.
  Only the types in `MEDIA_TYPES` are stored or served (images, voice, `application/pdf`, `text/plain`, `text/markdown`, `text/csv`; no SVG or HTML), up to `MAX_MEDIA_BYTES`; every GET sends `nosniff`, and text is always served as `text/plain` with a `sandbox` CSP (the UI shows it in a `<pre>`, PDFs open in a new tab).
  Pick a file's type with `fileMime()` (browsers often give `.md`/`.csv` none).
  List items keep `MediaRef`s (photos and voice only; their photo picker refuses anything else); whoever drops an item, photo or list deletes its media.
  Links on items go through `cleanLink()` (http/https only) before they reach an `href`.
  `next.config.mjs` allows `microphone=(self)` for voice notes.
- **Task attachments** (`Todo.media`, additive, at most `MAX_ITEM_MEDIA`): on one day's copy only.
  Repeating templates, day templates and new daily copies never carry them.
  `moveTodoToDate` and `moveTodoToList` keep the refs;
  `copyTodoToDate` and `addTodoToList` upload copies (`copyMedia`) in the background so each copy owns its files.
  Removing one in task details deletes the file at once.
  Binned tasks keep theirs;
  `putInBin` deletes an expired entry's files, except ones a task on this device still points to (this device's Bin can be stale).
  Backups keep refs only, through `cleanMedia()`.
  `GET /api/media` (`listMedia()`, one read: id, type, size from the base64 length, never the bytes) and `DELETE /api/media` `{ids}` (`deleteDocs()`, one write, at most 500) serve the Attachments card in Stats → App.
  That card pulls every planner month, the lists and the Bin first and turns its clean-ups off if any pull failed, so "leftover" (no task, item or Bin entry points to it) is never judged from a partial copy.
  PUT stores the upload time (`at`) and a file younger than `LEFTOVER_AFTER` (1 hour) is never leftover, since another device may not have pushed the task holding it yet; files from before `at` existed have none and count as old.
  Deleting there is permanent and `forgetMedia()` takes the refs off tasks, items and Bin entries.
