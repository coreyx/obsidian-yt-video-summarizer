---
status: approved
---

# Add `type` and an OKF `resource` to Media Extended notes

Media Extended notes get a `type` text property as their first frontmatter line, from a new *Media Extended note type* setting (default `Video`; blank leaves it out). With *Add OKF fields* on, they also get an OKF `resource`, the video's URL, on the line after `video`. Both are only added to a note that doesn't have them, and a value already there is never replaced.

**Related documents**
- [OKF fields for summary notes](../okf-fields/implementation_plan.md)
- [`type` for summary notes](../note-type-property/implementation_plan.md)

## User Review Required

> [!IMPORTANT]
> **When they're written.** New Media Extended notes, rebuilt ones (*Create Media Extended note* on a video that already has one, then **Rebuild**) and *Refresh video metadata* add whichever of the two is missing:
> - `type` comes from the *Media Extended note type* setting. It's on by default (`Video`), like *Note type* for summaries.
> - `resource` is only added with *Add OKF fields* on.
>
> An existing `type` or `resource` is never replaced, in every mode. There's no replace setting like *Replace existing note type*.

> [!IMPORTANT]
> **Rebuild and Refresh move nothing.** Today both merge the fresh frontmatter into the note by replacing each key the plugin writes in place, and appending keys the note doesn't have at the end. `type` and `resource` are kept out of that merge, then each is inserted only when missing: `type` as the first line, and `resource` right after `video`. So they land where new notes have them, and a note's own value stays untouched.

> [!NOTE]
> **What doesn't change:**
> - Media Extended notes get no `generated` and no OKF `description`.
> - The video's own description stays in `description: |-`, as today.
> - `resource` is only written when the note's `video` is a web address (`http://` or `https://`). A note that points to its video with `media:` instead of `video:` gets no `resource`.
> - With *Media Extended note type* blank and *Add OKF fields* off, Media Extended notes are written exactly as before.

## Open Questions

None at this time.

## Proposed Changes

### Frontmatter

#### [MODIFY] `src/utils/frontmatter.ts`
- [x] **TASK-1:** Write `type` and `resource` in new Media Extended notes:
  - **`MediaExtendedMetadata`:** add `type?: string` (the note's kind, written first; left out when unset or blank) and `resource?: boolean` (whether to write the OKF `resource`, the same URL as `video`), each with a doc comment.
  - **`buildMediaExtendedFrontmatter()`:** writes `type` with the private `buildTypeLine()` the summary notes use, right after `---`, and `resource: <video URL>` right after the `video:` line. It writes them in the same unquoted form as `video`.
- [x] **TASK-2:** Add them to existing notes only when missing:
  - New exported `addMissingMediaExtendedKeys(yaml: string, data: Pick<MediaExtendedMetadata, 'type' | 'resource'>): string`, with a doc comment:
    - it puts the `type` line first when the YAML has no `type` key;
    - it puts `resource` after the `video:` line when the YAML has no `resource` key and its `video` value is an `http(s)` URL (the value is read from that line, so a note's own URL is used);
    - it changes nothing else.
  - **`refreshMediaExtendedNoteContent()` and `keepExtraFrontmatter()`:**
    - drop the `type` and `resource` lines from the fresh YAML before `mergeYamlBlocks()`, so an existing value is never replaced and a missing one isn't appended at the end;
    - then run `addMissingMediaExtendedKeys()` on the merged result.

    `keepExtraFrontmatter()` takes the two values in a new optional `mediaExtendedKeys` parameter.

### Settings

#### [MODIFY] `src/types.ts`, `src/defaults.ts`, `src/services/settingsManager.ts`
- [x] **TASK-3:** Add the `mediaExtendedNoteType` setting:
  - `DEFAULT_MEDIA_EXTENDED_NOTE_TYPE = 'Video'`;
  - in the defaults and both load branches;
  - `getMediaExtendedNoteType()`, which keeps a saved blank value, as `getNoteType()` does, and `updateMediaExtendedNoteType(value)`;
  - in `PluginSettings` too.

#### [MODIFY] `src/ui/settings.ts`
- [x] **TASK-4:** Add a *Media Extended note type* text field under *Media Extended notes*, after *Media Extended notes folder*.
  - Placeholder: `Video`. The value is saved trimmed.
  - Description: "The value written to the `type` property at the top of Media Extended notes. Leave it blank to leave `type` out. A `type` a note already has is never replaced."

### Wiring

#### [MODIFY] `src/main.ts`
- [x] **TASK-5:** Pass the values everywhere a Media Extended note is built:
  - **The metadata in `createMediaExtendedCompanionNote()`** (new notes, rebuilds, and *Create missing Media Extended notes*) sets:
    - `type: this.settings.getMediaExtendedNoteType().trim() || undefined`;
    - `resource: this.settings.getAddOkfFields()`.
  - **The rebuild** passes the same two values to `keepExtraFrontmatter()`.
  - ***Refresh video metadata*'s Media Extended branch** passes both to `refreshMediaExtendedNoteContent()`.

### Tests and docs

#### [MODIFY] `tests/media-extended.test.mjs`, `tests/settings.test.mjs`, `scratch/test_real_source.mjs`
- [x] **TASK-6:** Add tests, using made-up values only:
  - **Test 61, Media Extended frontmatter** (`tests/media-extended.test.mjs`):
    - **Settings off:** with `type` blank and `resource` off, the output is byte for byte as before.
    - **Settings on:** a new note starts with `type: Video`, and `resource` follows `video` with the same URL.
    - **`addMissingMediaExtendedKeys()`:**
      - adds only what's missing, in place;
      - keeps a note's own `type` and `resource`;
      - skips `resource` for a non-web `video` and for a note with only `media:`.
    - **Refresh and rebuild:** `refreshMediaExtendedNoteContent()` and `keepExtraFrontmatter()` never replace or move an existing `type` or `resource`, add missing ones in place, and keep the `description: |-` block.
    - **Wiring in `main.ts`:** the three places pass the settings.
  - **Test 62, settings** (`tests/settings.test.mjs`): the default is `Video`, a saved blank value stays blank, and the setter saves.
  - **`scratch/test_real_source.mjs`:** add `addMissingMediaExtendedKeys` to the mutation list.

#### [MODIFY] `README.md`, `CHANGELOG.md`, `DEVELOPMENT.md`
- [ ] **TASK-7:** Document the work:
  - **README:**
    - a *Media Extended Note Type* paragraph;
    - the *Add OKF Fields* paragraph says Media Extended notes get `resource` only;
    - the companion note format example starts with `type: Video`;
    - the Refresh list mentions both properties.
  - **CHANGELOG:** an `Added` entry under Unreleased.
  - **DEVELOPMENT:** Tests 61 and 62 in the test table.

## Verification Plan

### Automated Tests
The project's suites stand in for a scratch script, as in earlier specs:
1. `npm test`, including Tests 61 and 62 and every existing exact-output Media Extended test.
2. `npm run build`.
3. `node scratch/test_real_source.mjs`.

### Manual Verification
1. With the defaults, run `Create Media Extended note for current note` from a summary note. Check that the new note starts with `type: Video`, and that it has no `resource`, since *Add OKF fields* is off.
2. Turn on *Add OKF fields*, and run the command again from the same summary note, choosing **Rebuild**. Check that:
   - `type: Video` is still first;
   - `resource` is now right after `video`, with the same URL;
   - `description` is still the video's description block.
3. Change the note's `type` to `Clip` by hand. Run *Refresh video metadata in current note*. Check that `type` is still `Clip`, in the same place.
4. Clear *Media Extended note type*, then make a Media Extended note for another video. Check that it has no `type`. Set the setting back to `Video`.
