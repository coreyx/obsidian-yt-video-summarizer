---
status: approved
---

# Add a `type` property to video summary notes

Video summary notes get a `type` text property as their first frontmatter line, with the value set in a new *Note type* setting (default "Video Summary"). A second new setting decides when the plugin replaces a `type` a note already has, because the commands that write summary frontmatter also run on notes outside the video summaries folder.

## User Review Required

> [!IMPORTANT]
> **By default, notes in the video summaries folder have their `type` replaced.** The new *Replace existing note type* setting has three choices:
> - **Only in the video summaries folder** (default).
> - **Never**: `type` is only added when a note has none.
> - **Always**: every note gets the setting's value.
>
> With the default, *Refresh video metadata*, regenerating a summary and the transcript command set `type` to the setting's value in any note inside the folder, subfolders included, even if you changed it by hand. Notes outside the folder keep their `type`, and get one only if they have none.
>
> This matters because those commands treat any note with a YouTube `video_url` as a summary note, wherever it is. With the default, such a note outside the folder, for example one with `type: Reference`, keeps its value.

> [!NOTE]
> **There's no backfill command.** An existing note gets `type` the next time it's refreshed or regenerated. A note that already has the setting's value gets the same line back, where it already is.

> [!NOTE]
> **Where the line goes, and how it's written:**
> - A note without `type` gets it as its first property.
> - A note that has `type` keeps it where it is.
> - The value is written unquoted, `type: Video Summary`. Quotes are added only when YAML would otherwise misread it, for example `true`, `2024` or a value with a colon.
> - A blank *Note type* setting means new notes get no `type`, and existing values are left alone.

## Open Questions

None at this time. Decided with you:
- A blank setting leaves the property out.
- Replacing an existing `type` is a setting, defaulting to *Only in the video summaries folder*.
- Media Extended notes are out of scope.
- The plugin doesn't register the property as Text through Obsidian's undocumented API.
- `type` isn't used to recognize summary notes.

## Proposed Changes

### Writing the property

#### [MODIFY] `src/utils/frontmatter.ts`
- [x] **TASK-1:** Build and merge `type`.
  - `FrontmatterData` gets `type?: string`, documented as the note's kind from the *Note type* setting, left out when the setting is blank.
  - `FrontmatterOptions` gets `overwriteType?: boolean`: whether a `type` the note already has is replaced. It defaults to `false`.
  - `buildFrontmatter()`: when `data.type?.trim()` is non-empty, its first line after `---` is `type: <value>`. The value uses the existing `yamlListValue()` quoting, and its doc comment is widened to cover any plain YAML value.
  - `mergeFrontmatter()`, with a non-empty `data.type`:
    - an existing `type` line is replaced in place when `options.overwriteType` is true, and kept otherwise;
    - when the existing `type` is a block value (indented lines or list items after `type:`), those lines are dropped along with it on replace;
    - a note with no `type` gets `type: <value>` as its first line.
  - `mergeFrontmatter()`, with no `data.type`: an existing `type` is left exactly as it is.
  - Media Extended frontmatter code is unchanged.

### Settings

#### [MODIFY] `src/types.ts`, `src/defaults.ts`, `src/services/settingsManager.ts`
- [x] **TASK-2:** Add the two settings.
  - **`types.ts`:**
    - `export type NoteTypeOverwrite = 'summaryFolder' | 'never' | 'always'`.
    - Settings fields `noteType?: string` and `noteTypeOverwrite?: NoteTypeOverwrite`.
    - `getNoteType()`, `updateNoteType()`, `getNoteTypeOverwrite()` and `updateNoteTypeOverwrite()` on the settings interface.
  - **`defaults.ts`:** `DEFAULT_NOTE_TYPE = 'Video Summary'` and `DEFAULT_NOTE_TYPE_OVERWRITE: NoteTypeOverwrite = 'summaryFolder'`.
  - **`settingsManager.ts`:**
    - Add both settings to the defaults and to both load branches (`rawSettings.x ?? this.settings.x`).
    - `getNoteType()` returns the stored value, falling back to the default only when it's unset. A saved blank stays blank.
    - `getNoteTypeOverwrite()` returns the stored value when it's one of the three, and the default otherwise.

### Deciding whether to replace

#### [MODIFY] `src/utils/summaryNote.ts`
- [x] **TASK-3:** `shouldOverwriteNoteType(mode, filePath, summaryFolder)` returns:
  - `true` for `always` and `false` for `never`;
  - for `summaryFolder`, `true` only when `filePath` is inside `summaryFolder` or one of its subfolders, comparing normalized forward-slash paths. It returns `false` when `filePath` is undefined.
  - `composeSummaryNoteContent()` gains an optional `options?: FrontmatterOptions`, passed to `updateNoteContentWithFrontmatter()`.

### Wiring

#### [MODIFY] `src/main.ts`
- [x] **TASK-4:** Set and pass `type`.
  - **The 3 `FrontmatterData` builders** set `type: this.settings.getNoteType().trim() || undefined`:
    - `buildSummaryNoteParts()`;
    - *Refresh video metadata*, in `refreshNoteVideoMetadata()`;
    - the transcript command.
  - **A new private helper** `noteTypeOptions(filePath: string | undefined): { overwriteType: boolean }` calls `shouldOverwriteNoteType(this.settings.getNoteTypeOverwrite(), filePath, this.getVideoSummaryFolderPath())`.
  - **Each merge passes it:**

    | Merge | Path passed | Other options |
    |---|---|---|
    | Summarizing into a note (`composeSummaryNoteContent`) | the target file | none |
    | Regenerating an existing summary (`updateNoteContentWithFrontmatter`) | the existing note | none |
    | *Refresh video metadata* | the refreshed file | `excludeTags: true`, as now |
    | Transcript command (`applyFrontmatter`) | `view?.file?.path` | none |

### Settings tab

#### [MODIFY] `src/ui/settings.ts`
- [x] **TASK-5:** Add the two controls under *Summary notes*, after *Video summaries folder*:
  - **Note type**, a text field.
    - Placeholder `Video Summary`; the value is saved with `updateNoteType(value.trim())`.
    - Description: "Written to the `type` property at the top of new video summary notes (defaults to "Video Summary"). Leave blank to leave the property out."
  - **Replace existing note type**, a dropdown.
    - Options: `summaryFolder` "Only in the video summaries folder", `never` "Never", `always` "Always".
    - Description: "What Refresh video metadata, regenerating a summary and the transcript command do when a note already has a `type`. Notes outside the video summaries folder can have a video URL too."

### Tests

#### [MODIFY] `tests/frontmatter.test.mjs`, `tests/settings.test.mjs`, `scratch/test_real_source.mjs`
- [x] **TASK-6:** Cover the change.
  - **Test 53** (frontmatter):
    - building with and without `type`, including quoting `true` and `a: b`;
    - merging: replacing in place with `overwriteType`, keeping without it, adding as the first line, replacing a block value, and leaving `type` alone when `data.type` is unset;
    - `shouldOverwriteNoteType()` for all three modes, a subfolder, a sibling folder with a shared prefix (`Video Summaries 2/x.md`) and an undefined path;
    - wiring checks: 3 `type: this.settings.getNoteType()` builders and 4 merges passing `noteTypeOptions(` in `main.ts`.
  - **Test 54** (settings): the defaults, a saved blank `noteType` staying blank, and an invalid `noteTypeOverwrite` falling back to `summaryFolder`.
  - **`scratch/test_real_source.mjs`:** add `shouldOverwriteNoteType` to the mutation list.

### Docs

#### [MODIFY] `README.md`, `CHANGELOG.md`, `DEVELOPMENT.md`
- [ ] **TASK-7:** Document it.
  - **README:** `type` in the property list and the example note, and both settings described under the summary-note settings.
  - **CHANGELOG:** an `Added` entry under Unreleased.
  - **DEVELOPMENT:** Tests 53 and 54 in the test table.

## Verification Plan

### Automated Tests
Each task is checked with `npm test`, `npm run build` and `node scratch/test_real_source.mjs`. The project's suites take the place of a separate scratch script, as in earlier specs. Together they confirm that:

1. New notes start with `type: Video Summary`, or a custom value, quoted only when YAML needs it, and leave `type` out when the setting is blank.
2. Merging replaces, keeps or adds `type` as `overwriteType` says, without changing other lines.
3. `shouldOverwriteNoteType()` gives the right answer for each mode and path, including a prefix-sharing sibling folder.
4. Settings default correctly, keep a blank value and reject an unknown mode.
5. All existing tests still pass, including those that expect exact frontmatter without `type`.
6. No test copies a plugin function, and breaking `shouldOverwriteNoteType` fails the suite.

### Manual Verification
These need a build of the plugin in your vault, or the next BRAT release.

1. Summarize a new video. Check that the note's first property is `type: Video Summary`.
2. In settings, change *Note type* to `Talk`, then summarize another video. Check that the note has `type: Talk`.
3. With the default *Replace existing note type*, run *Refresh video metadata* on a note in `Video Summaries`. Check that its `type` becomes `Talk`, in the same place.
4. Outside `Video Summaries`, make a note with a YouTube `video_url` and `type: Reference`. Run *Refresh video metadata* on it. Check that it keeps `type: Reference`.
5. Set *Replace existing note type* to *Never*, then refresh a note in `Video Summaries`. Check that its `type` doesn't change.
6. Clear *Note type* and summarize a video. Check that the note has no `type`. Then set *Note type* back to `Video Summary`.
