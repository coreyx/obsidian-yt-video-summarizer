---
status: approved
---

# Summarize into a note with only frontmatter, and show progress in it

Running the summarizer from a note has written the summary into that note only when the note counted as blank: empty, or named "Untitled…" with no body and no frontmatter key other than `tags`. A template that adds any other property, such as `type` or `status`, makes a new note fail that test, so the summarizer creates a second note instead. This change counts any note whose body is empty as a place to write the summary, whatever its frontmatter. It handles a template's placeholder `type` and `status: draft`, and shows the run's progress in the note itself, the way it already does in a new note.

## User Review Required

> [!IMPORTANT]
> **A note counts as empty when everything after its frontmatter is blank, whatever its properties and its name.** A note with any text in its body still gets a link at the cursor to a new note in the video summaries folder, as now.
> - A note whose name starts with "Untitled" (any case) is used without asking.
> - Any other empty note asks first: **Write the summary into "<name>"?**, with **Use this note** and **Cancel**. Cancel, or closing the dialog, stops the run without making a new note.

> [!IMPORTANT]
> **An empty note's `type` decides whether it's used:**
> - **No `type`:** the *Note type* value is added, as now.
> - **The new *Placeholder note type* value** (default `New`): replaced with the *Note type* value. This happens whatever *Replace existing note type* is set to, because the placeholder means the note hasn't been given a type yet.
> - **The *Note type* value itself** (e.g. `Video Summary`): kept.
> - **Any other value, e.g. `Reference`:** the summarizer doesn't start. A notice says the note's `type` is `Reference`, not `New` or `Video Summary`, so the summary wasn't written into it. No new note is created either.
>
> Values are compared after trimming and removing YAML quotes, and are case-sensitive. A blank *Placeholder note type* means only a missing `type` counts as untyped. With a blank *Note type*, no `type` is written and a placeholder `type` is left as it is.

> [!IMPORTANT]
> **`status: draft` is removed** from an empty note when the summary is written into it, because the note isn't a draft placeholder any more. Any other `status` is kept. The value `draft` is fixed, not a setting.

> [!NOTE]
> **Progress shows in the note you started from:**
> - As soon as the run starts, `Summarizing <URL>…` is written as the note's body, under its frontmatter.
> - With *Set note title from video* on (the default), the note is renamed to the video's title as soon as the title is fetched, instead of after the AI summary.
> - When the summary is written, the `Summarizing…` line is removed. Text typed into the note meanwhile is kept, and the summary goes after it, as now.
> - If the run fails, the `Summarizing…` line is removed and the note gets its old name back, when that name is still free.

> [!NOTE]
> **The rest of the frontmatter is merged as now,** as a text edit that leaves properties the plugin doesn't manage untouched and in order:
> - the plugin's own properties (`title`, `video_url`, the video and playlist fields and the like) are replaced in place, or added when missing;
> - `tags` are merged with the note's own;
> - the OKF fields are only added, never changed;
> - everything else is left exactly as it is.

## Open Questions

None at this time. Decided with you:
- An empty body is enough, whatever the name; notes not named "Untitled…" ask first.
- The placeholder type is a setting, default `New`.
- Another `type` stops the run with a notice instead of creating a new note.
- `status: draft` is removed.

## Proposed Changes

### Choosing the target note

#### [MODIFY] `src/utils/frontmatter.ts`
- [x] **TASK-1:** Replace `isBlankNoteForSummary()` with `hasEmptyNoteBody(content)`: true when the text after the frontmatter (or the whole text, when there's none) is whitespace only. CRLF line endings and an empty `---\n---` block are handled as before.

#### [MODIFY] `src/utils/summaryNote.ts`
- [x] **TASK-2:** Replace `chooseSummaryTarget()` with `chooseSummaryTarget(content, sourceBasename, frontmatterType, types)`, where `types` holds the *Note type* and *Placeholder note type* values. It returns one of:
  - `{ target: 'new-note' }` when there's no source note or its body isn't empty;
  - `{ target: 'blocked', type }` when the note's `type` is set and is neither value;
  - `{ target: 'current-note', confirm, replaceType }`, where `confirm` is true when the name doesn't start with "Untitled" (any case), and `replaceType` is true when the `type` is the placeholder value.
  
  `frontmatterType` is the parsed value from Obsidian's metadata cache; a non-string value counts as set and other than both values.
- [x] **TASK-3:** Placeholder helpers: `summarizingPlaceholder(url)` returns the `Summarizing <URL>…` line, and `withoutSummarizingPlaceholder(content, url)` removes that one line (and the blank line written with it), leaving everything else. `composeSummaryNoteContent()` removes it before appending the summary, so the `current.trim() === ''` case and the merge both see the note without it.

#### [MODIFY] `src/utils/frontmatter.ts`
- [x] **TASK-4:** `FrontmatterOptions` gets `removeDraftStatus?: boolean`. With it, `mergeFrontmatter()` drops a `status` line whose value is `draft` (plain or quoted), and leaves any other `status` alone.

### Settings

#### [MODIFY] `src/types.ts`, `src/defaults.ts`, `src/services/settingsManager.ts`
- [x] **TASK-5:** `placeholderNoteType` (default `'New'`; a blank value is kept as blank), with `getPlaceholderNoteType()` and `updatePlaceholderNoteType()`, loaded like `noteType`.

#### [MODIFY] `src/ui/settings.ts`
- [x] **TASK-6:** A *Placeholder note type* text field after *Note type*: "A `type` that new notes get from a template before they're given a real one (defaults to "New"). Summarizing into an empty note with this type replaces it with the note type. Leave blank if your new notes have no `type`."

### The summarize command

#### [MODIFY] `src/main.ts`
- [x] **TASK-7:** In `summarizeVideo()`, choose the target before `beginOperation()` (after the busy check, so nothing else is running while the dialog is open):
  - `blocked`: show the notice and return;
  - `current-note` with `confirm`: `ConfirmModal.confirm(app, 'Write the summary into "<name>"?', '<name> has no text yet. The summary is written into it, and it is renamed to the video's title when Set note title from video is on.', 'Use this note')`, returning if it's declined. The rename part of the message is left out when the setting is off;
  - `new-note`: `createPendingSummaryNote()` as now.
- [x] **TASK-8:** Progress in the current note:
  - at the start, write `summarizingPlaceholder(url)` after the frontmatter through `vault.process()`;
  - move the *Set note title from video* rename to right after the transcript is fetched, remembering the old path;
  - write with `composeSummaryNoteContent()` and the options `{ ...this.noteTypeOptions(path), overwriteType: replaceType || <existing rule>, removeDraftStatus: true }`;
  - on failure, in `finally`: remove the placeholder line with `withoutSummarizingPlaceholder()`, and rename the note back to its old path when nothing else has taken it.

### Docs

#### [MODIFY] `README.md`, `CHANGELOG.md`, `DEVELOPMENT.md`
- [ ] **TASK-9:** README: rewrite *Where the summary goes* for empty notes, the confirmation, the `type` rules and `status: draft`, and the progress line; add *Placeholder Note Type*; update *Set Note Title from Video* for the earlier rename. CHANGELOG `Changed` and `Added` entries under Unreleased. DEVELOPMENT test table rows for the new tests.

## Verification Plan

### Automated Tests
Updated and new tests in `tests/frontmatter.test.mjs`, `tests/summary-note.test.mjs` and `tests/settings.test.mjs`, plus the new functions added to `scratch/test_real_source.mjs`:
1. `hasEmptyNoteBody()`: empty text; frontmatter only, with any keys (`tags`, `type: New`, `status: draft`, `aliases`); `---\n---`; CRLF; body with text, with and without frontmatter.
2. `chooseSummaryTarget()`:
   - frontmatter only with `type: New` → current note, `replaceType`;
   - `type: New` and `status: draft` → current note;
   - no `type` → current note, no `replaceType`;
   - `type: Video Summary` → current note, no `replaceType`;
   - `type: Reference` → blocked, with the value;
   - extra user keys → current note;
   - body with text → new note;
   - "Untitled 2" → no `confirm`; "Meeting notes" → `confirm`;
   - blank placeholder setting with `type: New` → blocked;
   - quoted `type: "New"` → treated as `New`.
3. Merge with `removeDraftStatus`: `status: draft` and `status: "draft"` removed; `status: active` kept; other user keys kept in order; `type: New` replaced in place with `overwriteType`.
4. Placeholder: written after the frontmatter; removed by `withoutSummarizingPlaceholder()` with typed text kept; `composeSummaryNoteContent()` never leaves it in.
5. Settings: default `New`, a saved value and a blank value load, and the setter saves.
6. Wiring in `main.ts`: the target is chosen before `beginOperation()`, a blocked note returns before anything is written, and the failure path removes the placeholder and renames back.
7. `npm test`, `npm run build` and `node scratch/test_real_source.mjs` pass.

### Manual Verification
Run in a separate test instance of Obsidian (the `obsidian-plugin-testing` skill), with synthetic notes:
1. An "Untitled" note with `type: New` and `status: draft` and an empty body: run the summarizer. Check that `Summarizing <URL>…` appears at once, the note is renamed when the title is fetched, and the finished note has `type: Video Summary`, no `status`, the user's other properties in order, and no new note in the video summaries folder.
2. The same note with `type: Reference`: check the notice, and that nothing was written or created.
3. An empty note named "Reading list" with `type: New`: check that the dialog appears. **Cancel** changes nothing; **Use this note** fills it.
4. A note with body text: check that a new note is created and linked, as now.
5. Make a run fail (e.g. an invalid video URL) from an empty "Untitled" note: check that the placeholder is gone and the old name is back.
