---
status: approved
---

# Keep the summary note's own URL when regenerating it from a Media Extended note

`Create video summary note for current note`, run from a Media Extended note, regenerates the video's existing summary note in place. It uses the Media Extended note's URL (`https://www.youtube.com/watch?v=<id>`), so a summary note made from a `youtu.be` link changes its `video_url` and `host` on every regenerate. It also keeps an OKF `resource` that no longer matches `video_url`.

*Refresh video metadata* already keeps the note's own URL, because it may carry playlist parameters or a short link the user chose. Regenerating should do the same.

## User Review Required

> [!IMPORTANT]
> **Which URL a regenerated note keeps.** When the existing summary note's `video_url` is a YouTube URL for the same video, it is kept. That includes `youtu.be`, `m.youtube.com` and URLs with playlist or time parameters. `host`, `platform`, `resource` (with *Add OKF fields* on) and the body's video link are then written from it. Otherwise (no `video_url`, not a YouTube URL, or a different video), the Media Extended note's URL is used, as today. A brand-new summary note always uses the Media Extended note's URL.

## Open Questions

None at this time.

## Proposed Changes

### Choosing the URL

#### [MODIFY] `src/utils/summaryNote.ts`
- [x] **TASK-1:** Add `regeneratedNoteUrl(existingVideoUrl: unknown, fallbackUrl: string, videoId: string): string`, with a doc comment.
  - It returns `existingVideoUrl` trimmed, when it's a string that `isYouTubeVideoUrl()` accepts and whose `extractVideoIdFromUrl()` is `videoId`.
  - Otherwise it returns `fallbackUrl`.

#### [MODIFY] `src/main.ts`
- [x] **TASK-2:** In `createSummaryNoteForMediaExtendedNote()`, when an existing summary note is being regenerated:
  - set `noteUrl = regeneratedNoteUrl(<its cached frontmatter video_url>, url, videoId)`;
  - pass `noteUrl` to `buildSummaryNoteParts()` instead of `url`.

  The transcript is still fetched with the Media Extended note's URL. A new summary note keeps using `url`.

### Tests

#### [MODIFY] `tests/summary-note.test.mjs`, `scratch/test_real_source.mjs`
- [x] **TASK-3:** Add Test 60, using made-up video IDs:
  - **`regeneratedNoteUrl()`:**
    - keeps a `youtu.be` URL, a `watch?v=` URL with `&list=` and `&t=` parameters, and an `m.youtube.com` URL for the same video;
    - falls back for `undefined`, a number, an empty string, a non-YouTube URL and a different video's URL;
    - trims surrounding spaces.
  - **Wiring in `main.ts`:**
    - the regenerate path passes `noteUrl` to `buildSummaryNoteParts()`;
    - `regeneratedNoteUrl(` is called with the existing note's cached `video_url`.

  Add `regeneratedNoteUrl` to the mutation list.

### Docs

#### [MODIFY] `CHANGELOG.md`, `README.md`, `DEVELOPMENT.md`
- [x] **TASK-4:**
  - **CHANGELOG:** a `Fixed` entry under Unreleased.
  - **README:** Method 13 says a regenerated summary note keeps its own `video_url`.
  - **DEVELOPMENT:** Test 60 in the test table.

## Verification Plan

### Automated Tests
1. `npm test`, including Test 60.
2. `npm run build`.
3. `node scratch/test_real_source.mjs`.

### Manual Verification
1. Summarize a video from a `youtu.be` link, with *Add OKF fields* on.
2. From the summary note, run `Create Media Extended note for current note`.
3. From the new Media Extended note, run `Create video summary note for current note` and choose **Regenerate**.
4. Check that the summary note keeps:
   - its `youtu.be` `video_url`;
   - `host: youtu.be`;
   - a `resource` equal to `video_url`.
5. Check that its frontmatter shows correctly in the Properties panel.
