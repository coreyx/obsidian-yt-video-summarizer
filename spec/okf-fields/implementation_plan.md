---
status: approved
---

# Add an opt-in setting for OKF fields in video summary notes

A new *Add OKF fields* setting, off by default, adds three properties from the Open Knowledge Format (OKF) to video summary notes:
- `description`: a one-line summary of the video from a separate small AI request;
- `resource`: the video's URL;
- `generated`: which tool made the note, and when.

Properties a note already has are never replaced. With the setting off, the plugin writes exactly what it writes today.

## User Review Required

> [!IMPORTANT]
> **Which commands write which fields** (only with the setting on; each field is added only when the note doesn't have it):
>
> | Command | `description` | `resource` | `generated` |
> |---|---|---|---|
> | Summarize a video (new note) | ✓ | ✓ | ✓ |
> | Regenerate an existing summary | ✓ | ✓ | ✓ |
> | Transcript command | (no AI request) | ✓ | ✓ |
> | *Refresh video metadata* | | ✓ | |

> [!IMPORTANT]
> **`generated.at` matches `created`.** It's the same moment as `created`, written with the UTC offset (`"2026-01-15T09:30:00-08:00"`); `created` stays without one, as Obsidian's *Date & time* type needs. When a regenerated note already has a `created` date and time, `generated.at` is that value read as local time, so the two still agree. When the note's `created` is missing or a bare date, it's the moment the plugin would have written as `created`.

> [!IMPORTANT]
> **The extra AI request.** With the setting on, each new or regenerated summary makes one more small request, run at the same time as the summary, like topic inference. It sends the title and a sample of the transcript, not the summary, so it doesn't make summarizing slower. Regenerating skips the request when the note already has a one-line `description`.

> [!NOTE]
> **A `description` that doesn't pass the checks is left out, not fixed up.** The reply is trimmed to its first line, and a label like `Description:`, list markers and wrapping quotes are removed. An opening like "This video …" is removed. The reply is rejected if it's:
> - empty;
> - longer than 25 words;
> - about the author ("the creator", "the YouTuber", "the speaker" and the like);
> - a placeholder ("N/A", "no description", "I can't …", a mention of "the transcript").
>
> A failed request also leaves `description` out. The summary is saved either way.

> [!NOTE]
> **How each field is written:**
> - `description` is unquoted when YAML allows it and JSON-quoted otherwise (for example with `:` or `#`), with the same rule `type` uses.
> - `resource` is always JSON-quoted, like `video_url`.
> - `generated` is a mapping:
>   ```yaml
>   generated:
>     by: tool:video-summarizer
>     at: "2026-01-15T09:30:00-08:00"
>   ```

> [!NOTE]
> **Where the fields go:**
> - `description` goes right after `type`, or first when there's no `type`;
> - `resource` goes on the line after `video_url`, before `host` and `platform`;
> - `generated` goes after `created`.
>
> In an existing note, a missing field goes in the same place, next to the note's own `type`, `video_url` or `created`. When that neighbor is missing too, the field goes where it would in a new note.

> [!NOTE]
> **Older notes:** a `description` in the form versions before 1.23.0 wrote (a `|-` block or empty value, in a note without `video_description`) is still treated as the video's description. If regenerating renames it to `video_description`, the note gets an OKF `description` in its place. If it stays (*Add description to frontmatter* off), no second `description` is added.

## Open Questions

None at this time.

## Proposed Changes

### Dates and times

#### [MODIFY] `src/utils/dateTime.ts`
- [x] **TASK-1:** Add date and time helpers for `generated.at`:
  - `formatLocalDateTimeWithOffset(date: Date): string`: the `formatLocalDateTime()` value plus the computer's UTC offset for that moment, as `±HH:MM` (`+00:00` for UTC, never `Z`), from `date.getTimezoneOffset()`, so summer and winter time each get their own offset.
  - `noteCreatedMoment(creationTimeMs, now): Date`: the moment behind `created` (the file's creation time, or `now` when the file system reports none). `noteCreatedDateTime()` is rewritten to use it, with no change to its output.
  - `parseLocalDateTime(value: string): Date | undefined`: reads a `YYYY-MM-DDTHH:mm[:ss]` value as local time, and returns `undefined` for a bare date or anything else.

### The description request

#### [NEW] `src/utils/videoDescription.ts`
- [x] **TASK-2:** Add the prompt and the reply check for the OKF `description`:
  - `MAX_DESCRIPTION_WORDS = 25`;
  - `buildVideoDescriptionPrompt(transcriptText, title?)`: asks for one plain sentence of at most 25 words saying what the video covers, starting with a verb such as *Explains*, *Shows* or *Compares*. It forbids filler openings, naming the author or channel, quotes and Markdown. It reuses `sampleTranscriptForTopics()`.
  - `parseVideoDescription(text): string | undefined`: cleans the reply and accepts or rejects it, following the rules in *User Review Required*. When an opening is removed, the first letter of what's left is capitalized.

#### [MODIFY] `src/types.ts`, `src/services/providers/anthropic.ts`, `gemini.ts`, `openai.ts`
- [x] **TASK-3:** Add the `describeVideo()` request to the providers:
  - **`src/types.ts`:** add `describeVideo?(transcriptText: string, title?: string): Promise<string>` to `AIModelProvider`, with a doc comment. It returns the checked description, or `''` when there is none.
  - **Each provider:** implement it the same way as `inferVideoTopics()`, with the same model, temperature 0.2 and a small token limit (100). The reply goes through `parseVideoDescription()`. A failed request logs a `console.warn` and returns `''`.

### Frontmatter

#### [MODIFY] `src/utils/frontmatter.ts`
- [x] **TASK-4:** Add the OKF fields to `FrontmatterData`, each with a doc comment:
  - `description?: string`: the OKF one-line summary, which is not the YouTube description;
  - `resource?: string`;
  - `generated?: { at: string }`: `by` is always the constant `OKF_GENERATED_BY = 'tool:video-summarizer'`.

  `buildFrontmatter()` writes each field that's set, in the places listed in *User Review Required*. The new private builders are `buildDescriptionLine()` (with `yamlListValue()`), `buildResourceLine()` and `buildGeneratedLines()`. With none of the fields set, the output is unchanged.
- [x] **TASK-5:** Teach `mergeFrontmatter()` to add each OKF field only when the note doesn't have the key, and never change an existing one:
  - **`description`:** added only when no `description` line is left after the merge (see *Older notes*). It goes after the note's `type` line, or first.
  - **`resource`:** goes after the note's `video_url`.
  - **`generated`:** goes after the note's `created`, or where `created` is appended.
    - `at` is the note's existing `created` value when `parseLocalDateTime()` can read it, re-formatted with `formatLocalDateTimeWithOffset()`; otherwise it's `data.generated.at`.
    - An existing `generated` block, with its indented lines, is passed through as it is.

  Also add `needsOkfDescription(content): boolean`: true when the note has no `description`, or has one from before 1.23.0 (`hasLegacyDescription()`). Update the `mergeFrontmatter()` doc comment.

### Settings

#### [MODIFY] `src/types.ts`, `src/defaults.ts`, `src/services/settingsManager.ts`
- [x] **TASK-6:** Add the `addOkfFields` setting:
  - in StoredSettings: `addOkfFields?: boolean`;
  - `DEFAULT_ADD_OKF_FIELDS = false`;
  - in the defaults and both load branches;
  - `getAddOkfFields()` and `updateAddOkfFields(value)`, in `PluginSettings` too.

#### [MODIFY] `src/ui/settings.ts`
- [x] **TASK-7:** Add an *Add OKF fields* toggle under *Summary notes*, after *Replace existing note type*.
  - Description: "Add the Open Knowledge Format properties `description` (a one-line AI summary), `resource` and `generated` to summary notes. Existing values are never replaced. Makes one extra, small AI request per summary (off by default)."

### Wiring

#### [MODIFY] `src/main.ts`
- [x] **TASK-8:** Write the fields from each command, only when `getAddOkfFields()` is on:
  - **`buildSummaryNoteParts()`:**
    - Takes a new `describe` flag. When it's set and the provider has `describeVideo()`, it starts `describeVideo(transcriptText, transcript.title)` together with the summary, thumbnail and topic requests, and puts a non-empty result in `fmData.description`.
    - Sets `fmData.resource = url`.
    - The summarize command passes `describe: true`. Regenerating passes `needsOkfDescription()` of the existing note's text.
  - **The three places that set `fmData.created`** (summarize, regenerate an existing note, create a new note):
    - compute the moment once with `noteCreatedMoment()`;
    - set `created` from it;
    - set `generated: { at: formatLocalDateTimeWithOffset(moment) }`.
  - **The transcript command:** `resource` and `generated` in the same way, no `description`.
  - ***Refresh video metadata*:** `resource` only.

### Tests and docs

#### [MODIFY] `tests/frontmatter.test.mjs`, `tests/providers.test.mjs`, `tests/settings.test.mjs`, `scratch/test_real_source.mjs`
- [x] **TASK-9:** Add tests, using made-up values only:
  - **Test 55, frontmatter** (`tests/frontmatter.test.mjs`):
    - **Option off:** `buildFrontmatter()` and `mergeFrontmatter()` output, compared byte for byte with expected strings, is the same with OKF fields unset as before.
    - **Option on:** all three fields in order, with and without `type`.
    - **Quoting:** a description with `:` and `#` is JSON-quoted and reads back the same; a plain one isn't quoted.
    - **Description left out:** an empty or missing description writes no `description`.
    - **Merging:**
      - existing `description`, `resource` and `generated` (including a block `generated`) are kept;
      - missing ones are added in place;
      - `generated.at` comes from an existing `created`;
      - a pre-1.23.0 `description` is handled both ways;
      - a Refresh-shaped `data` (only `resource`) adds only `resource`.
    - **`needsOkfDescription()`.**
  - **Test 56, offsets** (`tests/frontmatter.test.mjs`): `formatLocalDateTimeWithOffset()` with `process.env.TZ` set, then restored:
    - `America/Los_Angeles` in January (`-08:00`) and July (`-07:00`);
    - `Asia/Kolkata` (`+05:30`);
    - `UTC` (`+00:00`).

    Also `parseLocalDateTime()` and `noteCreatedMoment()`.
  - **Test 57, description request** (`tests/providers.test.mjs`):
    - the prompt holds the title, the word limit and a transcript sample;
    - `parseVideoDescription()`: a clean reply; quotes, a label and an opening removed; and rejection for empty, over 25 words, author wording and placeholders.
  - **Test 58, settings** (`tests/settings.test.mjs`): the default is off, a saved value loads and the setter saves.
  - **Wiring in `main.ts`:** `describeVideo` is called only behind `getAddOkfFields()`; Refresh's builder sets `resource` and not `generated` or `description`.
  - **`scratch/test_real_source.mjs`:** adds the new functions to the mutation list.

#### [MODIFY] `README.md`, `CHANGELOG.md`, `DEVELOPMENT.md`
- [ ] **TASK-10:** Document the work:
  - **README:**
    - an *Add OKF fields* paragraph with the three properties and the table of which command writes what;
    - the properties in the Features list, marked as optional;
    - the Refresh list mentions `resource`.
  - **CHANGELOG:** an `Added` entry under Unreleased.
  - **DEVELOPMENT:** Tests 55–58 in the test table.

## Verification Plan

### Automated Tests
The project's own suites stand in for a separate scratch script, as in earlier specs. Each task runs:
1. `npm test`: every suite, including new Tests 55–58 and every existing exact-output frontmatter test unchanged (the option-off guarantee).
2. `npm run build`: type check and bundle.
3. `node scratch/test_real_source.mjs`: no test copies a plugin function, and breaking any listed function, the new ones included, fails the suite.

### Manual Verification
1. With *Add OKF fields* off (the default), summarize a video. Check that the note has no `description`, `resource` or `generated`.
2. Turn the setting on and summarize another video. Check the fields:
   - `description` is one line after `type`;
   - `resource` equals `video_url`, on the next line;
   - `generated` follows `created`, with `by: tool:video-summarizer`;
   - `at` matches `created` plus your UTC offset.
3. Change the new note's `description` by hand. Regenerate the summary, then run *Refresh video metadata*. Check that `description`, `resource` and `generated` are unchanged.
4. Take a note made with the setting off, and run *Refresh video metadata* with the setting on. Check that only `resource` is added.
5. Regenerate that note's summary. Check that it gets `description` and `generated`, and that `generated.at` matches its `created`.
6. In an empty note, run the transcript command with the setting on. Check that the note has `resource` and `generated`, but no `description`.
7. Turn the setting off again.
