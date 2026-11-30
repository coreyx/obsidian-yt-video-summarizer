---
status: approved
---

# Keep a note's one-line `description` when refreshing or regenerating

Since 1.23.0, the plugin treats every `description` in a video summary note as the old name of `video_description`. When *Refresh video metadata* or a regenerated summary writes a fresh description:
- a note with both properties loses `description`;
- a note with only `description` has it renamed and overwritten with the YouTube text.

Either command therefore deletes or overwrites a one-line `description`, such as a short summary added by hand or by another tool. After this fix, only a `description` in the form older plugin versions wrote counts as the old property. Any other `description` is left exactly as it is. This ships as patch 1.23.1.

**Related documents**
- [Video description plan](../video-description-property/implementation_plan.md)

## User Review Required

> [!IMPORTANT]
> **The new rule for which `description` counts as the old YouTube property:**
> 1. **If the note has `video_description`, `description` is never touched.** That includes a block value left over from an older version: the note simply keeps both.
> 2. **Otherwise, `description` is the old property only when its value is:**
>    - a block scalar (`|`, `|-`, `>` or `>-`, with or without an indent number), or
>    - empty (`""`, `''` or nothing after the colon).
>
>    Older versions only ever wrote `description: |-` or `description: ""`, which the git history confirms.
> 3. **Any single-line value, plain or quoted, is left alone.** A refresh then adds `video_description` the way it does for a note with neither property.

> [!IMPORTANT]
> **Reading follows the same rule.** *Add description to video summary note* and *Tag with AI* fall back to `description` only when it's the old property. A one-line `description` is never copied into the body as the YouTube description.
>
> To tell the forms apart, the check reads the note's raw frontmatter, because Obsidian's parsed frontmatter can't tell `|-` from a plain string.
>
> Media Extended notes always write their YouTube description as `description: |-` or `""`, so they keep working as before.

## Open Questions

None at this time.

## Proposed Changes

### Recognizing the old property

#### [MODIFY] `src/utils/frontmatter.ts`
- [x] **TASK-1:** Recognize the old `description` and stop merging over a new one.
  - **New `isLegacyDescriptionValue(value: string): boolean`:**
    - It takes the text after `description:` on the key line.
    - It's true for an empty value, `""`, `''`, or a block indicator matching `^[|>][-+]?[1-9]?[-+]?$`, optionally followed by a ` #` comment.
    - Its doc comment says why: these are the only forms plugin versions before 1.23.0 wrote.
  - **New exported `hasLegacyDescription(content: string): boolean`:** true when the note's frontmatter has no `video_description` key and its `description` line passes `isLegacyDescriptionValue()`.
  - **`mergeFrontmatter()`:**
    - **A `description` key** counts as the old property only when `!existingKeyNames.has('video_description') && isLegacyDescriptionValue(keyMatch[2])`.
      - Only then, with a new `data.video_description`, is it renamed in place, as today.
      - Otherwise the line and anything after it are kept unchanged, and `inDescBlock` isn't set for it.
    - **The `isLegacyBesideNew` drop branch is removed.**
    - **A note with a kept `description` and no `video_description`** gets `video_description` appended, like a note with neither.
    - **The doc comment** describes the new rule.

### Reading the description

#### [MODIFY] `src/utils/summaryNote.ts`
- [ ] **TASK-2:** `frontmatterVideoDescription(frontmatter, content)`:
  - It gains a required `content: string` parameter, the note's raw text.
  - It still returns `video_description` when that's a string.
  - It returns `description` only when it's a string and `hasLegacyDescription(content)` is true. Otherwise it returns `undefined`.

#### [MODIFY] `src/main.ts`
- [ ] **TASK-3:** Pass the note text to `frontmatterVideoDescription()` at both call sites:
  - **`getDescriptionForNote()`** reads it with `await this.app.vault.cachedRead(file)`.
  - **`generateAITagsForNote()`** passes the `content` it already has.

### Tests

#### [MODIFY] `tests/frontmatter.test.mjs`, `scratch/test_real_source.mjs`
- [ ] **TASK-4:** Update Test 51 and add Test 52.
  - **51.4** now expects a note with both properties, in either order, to keep `description` unchanged and get a single fresh `video_description`.
  - **51.6** passes raw content: a block `description` is read and a one-line one isn't.
  - **New Test 52, which keeps a one-line `description`:**
    - **Merge:** a plain value, a JSON-quoted value containing `: ` and ` #`, and a value of `|` with text after it are each kept byte-for-byte, with or without `video_description`. Without it, `video_description` is appended.
    - **`isLegacyDescriptionValue()`:** accepts an empty value, `""`, `''`, `|`, `|-`, `|+`, `>`, `>-`, `|2-` and `|- # c`. It rejects `Explains things.`, `"Compares: a #b"`, `'x'` and `|x`.
    - **`hasLegacyDescription()`:** false when `video_description` is present, even beside a block `description`.
    - **Extended-shape check:** a frontmatter with other added properties (`type`, one-line `description`, `video_url`, `resource`, `generated` mapping, `video_description` block, tags), merged with a fresh description, keeps every line except the `video_description` block.
  - **`scratch/test_real_source.mjs`:** add `isLegacyDescriptionValue` and `hasLegacyDescription` to the mutation list.

### Docs

#### [MODIFY] `README.md`, `CHANGELOG.md`, `DEVELOPMENT.md`
- [ ] **TASK-5:** Document the fix.
  - **README:** the *Add Description to Frontmatter* and *Refresh video metadata* sentences say that only an older `|-` or empty `description` is renamed, and that a one-line `description` is kept.
  - **CHANGELOG:** a `Fixed` entry under Unreleased.
  - **DEVELOPMENT:** Test 52 in the frontmatter row.

## Verification Plan

### Automated Tests
Each task is checked with `npm test`, `npm run build` and `node scratch/test_real_source.mjs`. Together they confirm that:

1. A one-line `description`, plain or quoted, survives a merge with a fresh `video_description` unchanged.
2. An older `|-` or `""` `description` is still renamed to `video_description` in place when the note has no `video_description`.
3. A note with both properties keeps both, and only `video_description` is refreshed.
4. Reading falls back to `description` only for the old form.
5. A note with other added properties changes only in its `video_description` block.
6. All other existing tests pass. No test copies a plugin function, and breaking either new function fails the suite.

### Manual Verification
These need the 1.23.1 build in your vault.

1. Pick a summary note with a one-line `description` and copy its frontmatter somewhere safe. Run *Refresh video metadata* on it. Check that:
   - `description` and any other properties you added are unchanged;
   - only `video_description` and the video stats were refreshed.
2. Do the same on a note whose `description` is double-quoted. Search the folder for `^description: "` to find one.
3. In a test note in `Video Summaries`, set `description: |-` with two indented lines and remove `video_description`. Run *Refresh video metadata*. Check that it comes back as `video_description` in the same place.
4. Empty a summary note's body and run *Add description to video summary note*. Check that the body gets the YouTube description, from `video_description`, not the one-line `description`.
5. Count the notes in `Video Summaries` whose frontmatter has a `description:` line. Run *Refresh video metadata* on the whole folder, spot-check a few notes, and count again. The count should be unchanged.
