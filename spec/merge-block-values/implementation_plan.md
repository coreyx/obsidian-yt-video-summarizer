---
status: approved
---

# Drop a replaced property's block lines when merging frontmatter

When `mergeFrontmatter()` replaces a property it manages (`title`, `video_url`, `thumbnail_text` and the other target keys), it replaces only the key's own line. If the note had that value as a block (a `|-` or `>` scalar, or an indented list), the old block's indented lines are left behind. They end up under the new one-line value, and the frontmatter is no longer valid YAML.

This happens with *Refresh video metadata*, with regenerating a summary, and with the transcript command. Obsidian writes a multi-line text property such as `thumbnail_text` as a `|-` block whenever it re-saves a note's frontmatter, for example after a property is edited in the Properties panel. So any such note is affected.

## User Review Required

> [!IMPORTANT]
> **Which lines are dropped.** After a replaced key's line, every following line that is indented, starts with `- `, or is blank is treated as part of the old value and dropped, up to the next top-level key. That's the rule `topic` and `type` already use when they're replaced. A top-level comment line (`# ...`) isn't part of the value and is kept.

> [!NOTE]
> **Notes already damaged.** This fix stops new damage but doesn't repair notes that already have orphaned lines. Their frontmatter isn't valid YAML, so Obsidian shows no properties for them, and they have to be fixed by hand.

## Open Questions

None at this time.

## Proposed Changes

### Frontmatter merging

#### [MODIFY] `src/utils/frontmatter.ts`
- [x] **TASK-1:** In `mergeFrontmatter()`, when a key in `targetKeys` is replaced, skip the old value's continuation lines:
  - Add an `inReplacedBlock` flag, set when a target key's line is replaced and cleared at the next line that isn't indented, a `- ` list item or blank, using the test `inTypeBlock` uses.
  - Lines added right after the replaced line are still added: `resource`, `host` and `platform` after `video_url`.
  - Update the `mergeFrontmatter()` doc comment to say that a replaced value's block lines are dropped.

### Tests

#### [MODIFY] `tests/frontmatter.test.mjs`, `scratch/test_real_source.mjs`
- [x] **TASK-2:** Add Test 59, using made-up values only:
  - A `thumbnail_text: |-` block is replaced by the new one-line value with no orphaned lines. The result parses as YAML, with the expected value, through `mergeFrontmatter()` and through `updateNoteContentWithFrontmatter()` with `excludeTags`, as *Refresh video metadata* calls it.
  - A `title: >-` folded block and a `channel_name:` value given as an indented list are replaced the same way.
  - A block value with blank lines inside it is dropped completely.
  - The next property after the block, an unmanaged one such as `custom: kept`, is kept unchanged.
  - Properties the merge doesn't replace keep their block values: an unmanaged `notes: |-` block and the note's own OKF `description`.
  - With nothing in block form, the output is unchanged (existing exact-output tests).

  `mergeFrontmatter` is already on the mutation list in `scratch/test_real_source.mjs`. Confirm it still fails the suite when broken.

### Docs

#### [MODIFY] `CHANGELOG.md`, `DEVELOPMENT.md`
- [x] **TASK-3:** Add a `Fixed` entry under Unreleased: *Refresh video metadata*, regenerating and the transcript command no longer leave a property's old block lines behind. Add Test 59 to the test table in DEVELOPMENT.

## Verification Plan

### Automated Tests
The project's suites stand in for a scratch script, as in earlier specs:
1. `npm test`, including Test 59 and every existing exact-output test.
2. `npm run build`.
3. `node scratch/test_real_source.mjs`.

### Manual Verification
1. In a summary note, edit any property in the Properties panel so Obsidian re-saves the frontmatter. Check in source mode that a multi-line `thumbnail_text` is now a `thumbnail_text: |-` block. If the note has no multi-line `thumbnail_text`, use a note that has one.
2. Run *Refresh video metadata in current note* on it.
3. Check in source mode that `thumbnail_text` is one quoted line with no indented lines under it, and that the Properties panel shows every property.
