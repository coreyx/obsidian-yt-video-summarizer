---
status: approved
---

# Move the video's description to `video_description` in Media Extended notes

Media Extended notes keep the video's own description in `description`, which OKF uses for a one-line summary. They'll now keep it in `video_description`, as summary notes do since 1.23.0, and leave `description` free. With *Add OKF fields* on, a Media Extended note gets a one-line `description`, chosen in this order:
1. copied from the video's summary note when that has one;
2. otherwise, if the new *Describe Media Extended notes* setting is on (the default), written by one small AI request.

**Related documents**
- [`type` and `resource` in Media Extended notes](../media-extended-okf/implementation_plan.md)
- [OKF fields for summary notes](../okf-fields/implementation_plan.md)
- [Keeping a one-line `description`](../okf-description-kept/implementation_plan.md)

## User Review Required

> [!IMPORTANT]
> **The video's description moves to `video_description`.** New and rebuilt Media Extended notes write it as a `|-` block, or `""` when the video has none, in the place `description` had: after `title`. No empty `description` is ever written. Media Extended itself identifies and plays notes by `mx-uid` and `video`. It reads `description` only for search and display, so those places will show the one-line description instead.

> [!IMPORTANT]
> **Existing notes follow the same rule as summary notes (1.23.1).** This applies to rebuilding a Media Extended note and to *Refresh video metadata*:
> - A note with `video_description` has it updated, and its `description` is never touched.
> - A note without `video_description` whose `description` is in the old form (a block or empty value) has that key renamed to `video_description`, in place.
> - A one-line `description` is always kept, and `video_description` is added after `title`.

> [!IMPORTANT]
> **Where the one-line `description` comes from.** Only with *Add OKF fields* on, and only for a new or rebuilt Media Extended note that doesn't already have one:
> 1. **Copied, with no AI request:**
>    - from the summary written in the same run, when the note is made while summarizing;
>    - otherwise, from the one-line `description` of the note it's made from (a summary note, or the open note for the transcript command).
> 2. **Otherwise written by AI,** when *Describe Media Extended notes* is on. It's one small request with the same prompt and checks as summary notes. It reads the transcript, or the video's own description when there's no transcript. A reply that fails the checks, or a failed request, leaves `description` out.
>
> *Create missing Media Extended notes* mostly copies, since it starts from summary notes. It makes a request only for a summary note without a one-line `description`.

> [!NOTE]
> **Placement:** the one-line `description` goes right after `type`, or first without `type`, as in summary notes.

> [!NOTE]
> ***Refresh video metadata* adds no `description`.** It still makes no AI request. A Media Extended note without a one-line `description` gets one when it's rebuilt, or from another tool.

> [!NOTE]
> **Reading the description:** *Add description to Media Extended note*, *Tag with AI* and the other commands that read a note's video description already use `frontmatterVideoDescription()`. That reads `video_description` first, then an old-form `description`, and never a one-line one. So they work on old and new Media Extended notes without change. Its doc comment is updated, and the tests cover the Media Extended shapes.

## Open Questions

None at this time.

## Proposed Changes

### Frontmatter

#### [MODIFY] `src/utils/frontmatter.ts`
- [x] **TASK-1:** Write the new shape in new Media Extended notes:
  - **`MediaExtendedMetadata`:**
    - the `description` field is still the video's own text, which also feeds the body's `# Description`; its doc comment says so;
    - new `okfDescription?: string`, the one-line OKF `description`.
  - **`buildMediaExtendedFrontmatter()`:**
    - writes the video's text as `video_description` (a `|-` block, or `""`) where `description` was, using `buildVideoDescriptionLines()`;
    - writes `okfDescription`, when set, as `description: <value>` right after `type` (or first), with `buildDescriptionLine()`.
- [x] **TASK-2:** Merge into existing Media Extended notes without losing or overwriting a `description`:
  - **New `renameLegacyMediaExtendedDescription(yaml)`:** when the YAML has no `video_description` and its `description` is in the old form (`isLegacyDescriptionValue()`), renames that key to `video_description` in place, keeping its value lines. Otherwise it returns the YAML unchanged.
  - **`withoutMediaExtendedKeys()`:** also drops the fresh `description` line.
  - **`addMissingMediaExtendedKeys()`:**
    - also adds `okfDescription` as `description`, after `type` (or first), when the YAML has no `description` key;
    - when the YAML lacks `video_description` (a note whose one-line `description` was kept), it also adds the fresh `video_description` lines after `title`.
  - **`refreshMediaExtendedNoteContent()` and `keepExtraFrontmatter(..., mediaExtendedKeys)`:** run `renameLegacyMediaExtendedDescription()` on the existing YAML before `mergeYamlBlocks()`, so a fresh `video_description` replaces the renamed one in place.

### Choosing the description

#### [MODIFY] `src/utils/summaryNote.ts`
- [x] **TASK-3:** Add `oneLineDescription(frontmatter, content): string | undefined`, with a doc comment.
  - It returns the trimmed `description` when it's a non-empty string, the note has no old-form description (`!hasLegacyDescription(content)`), and the value has no line break.
  - Otherwise it returns `undefined`.

  Update `frontmatterVideoDescription()`'s doc comment: Media Extended notes now use `video_description`, and older ones `description`.

### Settings

#### [MODIFY] `src/types.ts`, `src/defaults.ts`, `src/services/settingsManager.ts`
- [x] **TASK-4:** Add the `describeMediaExtendedNotes` setting:
  - `DEFAULT_DESCRIBE_MEDIA_EXTENDED_NOTES = true`;
  - in the defaults and both load branches;
  - `getDescribeMediaExtendedNotes()` and `updateDescribeMediaExtendedNotes(value)`, in `PluginSettings` too.

#### [MODIFY] `src/ui/settings.ts`
- [x] **TASK-5:** Add a *Describe Media Extended notes* toggle under *Media Extended notes*, after *Media Extended note type*.
  - Description: "With Add OKF fields on, give new and rebuilt Media Extended notes a one-line `description`. It's copied from the video's summary note when that has one; otherwise it's written by one extra, small AI request (on by default)."

### Wiring

#### [MODIFY] `src/main.ts`
- [x] **TASK-6:** Choose and pass the description where Media Extended notes are made:
  - **New optional parameter:** `createMediaExtendedCompanionNote()` takes `knownDescription?: string`. Summarizing passes the summary's `fmData.description`.
  - **New private `mediaExtendedOkfDescription(transcript, originalFile, existingContent, knownDescription)`:** with *Add OKF fields* off, or when the existing Media Extended note already has a `description` that isn't in the old form (`!needsOkfDescription(existingContent)`), it returns nothing. Otherwise it tries, in order:
    1. `knownDescription`;
    2. `oneLineDescription()` of `originalFile`'s cached frontmatter;
    3. when *Describe Media Extended notes* is on and the provider has `describeVideo()`: `describeVideo()` on the transcript text, or on the video's own description when there's no transcript;
    4. nothing.

    A failed request logs a warning and returns nothing.
  - **The result** goes into the metadata's `okfDescription` and into `mediaExtendedKeys()` for the rebuild merge.

### Tests and docs

#### [MODIFY] `tests/media-extended.test.mjs`, `tests/summary-note.test.mjs`, `tests/settings.test.mjs`, `scratch/test_real_source.mjs`
- [x] **TASK-7:** Add tests, using made-up values only:
  - **Test 63, the Media Extended description** (`tests/media-extended.test.mjs`):
    - **New notes:** `video_description` replaces `description`, as a `|-` block or `""`, and no `description` without `okfDescription`.
    - **`okfDescription`:** written after `type` (or first), quoted only when YAML needs it.
    - **Refresh and rebuild:**
      - an old-form block or empty `description` is renamed in place;
      - a note with `video_description` has it updated and its one-line `description` kept;
      - a one-line `description` without `video_description` is kept, and `video_description` is added after `title`;
      - a missing one-line `description` is added only when `okfDescription` is given, and Refresh never adds one.
    - **Body:** the `# Description` section still uses the video's own text.
    - **`frontmatterVideoDescription()`** reads old and new Media Extended shapes, and never a one-line `description`.
    - **Wiring in `main.ts`:**
      - summarizing passes `fmData.description`;
      - the order is: copy first, then the AI request;
      - the AI request only runs behind both settings.
    - **Existing Test 61 expectations** that show `description: |-` in Media Extended frontmatter are updated to `video_description: |-`.
  - **Test 64, `oneLineDescription()`** (`tests/summary-note.test.mjs`): a plain value, a JSON-quoted value, an old-form block, an empty value, a multi-line string and a missing key.
  - **Test 65, the setting** (`tests/settings.test.mjs`): the default is on, a saved value loads and the setter saves.
  - **`scratch/test_real_source.mjs`:** add `renameLegacyMediaExtendedDescription` and `oneLineDescription` to the mutation list.

#### [MODIFY] `README.md`, `CHANGELOG.md`, `DEVELOPMENT.md`
- [ ] **TASK-8:** Document the work:
  - **README:**
    - the companion note example uses `video_description`;
    - the *Add OKF Fields* section explains the Media Extended `description`;
    - a *Describe Media Extended Notes* paragraph;
    - the Refresh list explains the rename.
  - **CHANGELOG:** `Changed` and `Added` entries under Unreleased.
  - **DEVELOPMENT:** Tests 63–65 in the test table.

## Verification Plan

### Automated Tests
The project's suites stand in for a scratch script, as in earlier specs:
1. `npm test`, including Tests 63–65, with Test 61 updated.
2. `npm run build`.
3. `node scratch/test_real_source.mjs`.

### Manual Verification
1. **Off.** With *Add OKF fields* off, make a Media Extended note from a summary note. Check that the video's description is in `video_description` and that there's no `description`.
2. **Copied.** Turn on *Add OKF fields*. Rebuild that Media Extended note from a summary note that has a one-line `description`. Check that the Media Extended note gets the same `description`, after `type`.
3. **Written by AI.** Change the summary note's `description` to a multi-line block in source mode, or delete it. Rebuild the Media Extended note after deleting its `description`. Check that a new one-line `description` appears, written by AI.
4. **No AI.** Turn off *Describe Media Extended notes*, delete the Media Extended note's `description` again, and repeat step 3. Check that no `description` is added.
5. **Old form.** In a Media Extended note made by an older version (with `description: |-`), run *Refresh video metadata in current note*. Check that the block is now `video_description`, in the same place, and that no `description` is added.
6. **Commands that read it.** Run *Add description to Media Extended note* on the notes from steps 2 and 5. Check that it uses the video's description, not the one-line one.
