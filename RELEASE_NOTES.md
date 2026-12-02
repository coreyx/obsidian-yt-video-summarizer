# Release Notes - YouTube Video Summarizer

## v2.0.0

### Highlights

YouTube Video Summarizer v2.0.0 keeps your API keys out of your vault:

* 🔐 **API Keys in Obsidian's Secret Storage**: Keys are no longer saved in the plugin's `data.json`, so syncing or committing `.obsidian` never copies them. Keys you've already saved move there on their own.
* 🗝️ **Secret Pickers**: Each *API key* field, and *YouTube Data API key*, chooses or creates a secret, which other plugins can share.
* 🖥️ **Needs No API Key**: Providers you add have a switch for local servers that don't check keys, such as Ollama, LocalAI or vLLM.
* ⚠️ **Requires Obsidian 1.11.4 or Later**: The first version with secret storage.

### What's Changed in v2.0.0

#### 🔐 API Keys in Obsidian's Secret Storage
* The first time this version loads, each key in `data.json` moves to a secret named `yt-video-summarizer-<provider>` (for example `yt-video-summarizer-openai`), or `yt-video-summarizer-youtube-data-api` for the YouTube key. `data.json` is saved without the keys straight away. Nothing is needed from you.
* Secret storage belongs to each device, not to the vault. On another device, set each key once. Until you do, summarizing there shows a notice naming the secret to create.
* A provider whose secret isn't on the device stops with that notice before any request, instead of sending one without a key. *Tag with AI* checks the same way.
* When a secret's key changes, here or in another plugin that shares it, the next request uses the new key.

#### 🗝️ Secret Pickers
* Each provider's *API key*, the *Add provider* dialog and *YouTube Data API key* are now Obsidian's secret pickers. Choose an existing secret, or create one.
* The key is never shown, so the *Show API key* button is gone.
* Editing a provider's name, type or URL never changes its key settings.

#### 🖥️ Needs No API Key
* Providers you add, and the *Add provider* dialog, have a **Needs no API key** switch. With it on, requests go out without a key and the key picker is hidden.
* LM Studio, set up with **Detect & Connect**, and providers set up with `not-needed` before, have it on already.
* Built-in Gemini, OpenAI and Anthropic always need a key, so they don't have the switch.
* With the switch off and no key, a provider you added stops with a notice that suggests the switch.

#### ⚠️ Requires Obsidian 1.11.4 or Later
* Obsidian versions before 1.11.4 have no secret storage, so they stay on v1.26.0 of the plugin.

---

## v1.26.0

### Highlights

YouTube Video Summarizer v1.26.0 makes the summarizer work with note templates, and brings Media Extended notes in line with summary notes:

* 📝 **Summaries Go Into the Note You Created**: A new note whose only content is frontmatter from a template now receives the summary, instead of getting a second note.
* ⏳ **Progress in Your Note**: The note shows `Summarizing <URL>…` straight away and is renamed to the video's title as soon as the title is known.
* 🎬 **`type` and `resource` in Media Extended Notes**: Media Extended notes get a `type` property, and the OKF `resource` with *Add OKF fields* on.
* 🗒️ **`video_description` in Media Extended Notes**: The video's description moves to `video_description`, leaving `description` for a one-line summary.

### What's Changed in v1.26.0

#### 📝 Summaries Go Into the Note You Created
* A note now counts as empty when nothing follows its frontmatter, whatever properties a template gave it. Before, any property other than `tags` made the summarizer create a second note.
* A note whose name doesn't start with "Untitled" asks first: **Use this note**, or **Cancel** to stop.
* The note's `type` decides whether it's used:
  * no `type`, or the new *Placeholder note type* (default `New`): it gets your *Note type* (default `Video Summary`);
  * already your *Note type*: kept;
  * anything else, such as `Reference`: a notice explains, and the note is left alone.
* A `status: draft` is removed. Your other properties stay as they are, in order, and your tags are merged with the new ones.

#### ⏳ Progress in Your Note
* The note shows `Summarizing <URL>…` as soon as the run starts.
* With *Set note title from video* on, it's renamed to the video's title as soon as the title is fetched, rather than when the summary is done.
* If the run fails, the line is removed and the note gets its old name back.

#### 🎬 `type` and `resource` in Media Extended Notes
* Media Extended notes get a `type` property as their first line, from the new *Media Extended note type* setting (default `Video`; leave it blank to leave it out).
* With *Add OKF fields* on, they also get the OKF `resource`, the same URL as `video`, on the line after it.
* New notes, rebuilt notes and *Refresh video metadata* add whichever is missing. A value a note already has is never replaced or moved.

#### 🗒️ `video_description` in Media Extended Notes
* The video's description is now kept in `video_description`, as in summary notes. *Refresh video metadata* and rebuilding rename an older note's multi-line or empty `description` to `video_description`, where it sits.
* With *Add OKF fields* on, a new or rebuilt Media Extended note without a one-line `description` gets one. It's copied from the video's summary note when that has one, with no AI request. Otherwise, the new *Describe Media Extended notes* setting (on by default) writes one with a small AI request.
* Media Extended identifies and plays notes by `mx-uid` and `video`, so playback isn't affected.

---

## v1.25.1

### Highlights

YouTube Video Summarizer v1.25.1 fixes two problems with updating notes you already have:

* 🧱 **Multi-Line Properties Kept Valid**: *Refresh video metadata* and regenerating a summary no longer break a note's frontmatter when a property such as `thumbnail_text` spans several lines.
* 🔗 **Regenerated Notes Keep Their URL**: A summary note regenerated from its Media Extended note keeps its own `video_url`.

### What's Changed in v1.25.1

#### 🧱 Multi-Line Properties Kept Valid
* When Obsidian saves a note's properties, for example after you edit one in the Properties panel, it writes multi-line text such as `thumbnail_text` as a block of indented lines.
* *Refresh video metadata*, regenerating a summary and the transcript command replaced only the first line of such a property and left the indented lines behind. The frontmatter then wasn't valid, and Obsidian showed no properties for the note.
* Now the whole old value is replaced.
* A note that was already damaged has to be fixed by hand. In source mode, delete the indented lines left under the property.

#### 🔗 Regenerated Notes Keep Their URL
* Regenerating a summary note from its Media Extended note (*Create video summary note*, then **Regenerate**) replaced the note's `video_url` with the Media Extended note's `watch?v=` link.
* A `youtu.be` link or a link with playlist parameters was lost, `host` changed with it, and an OKF `resource` no longer matched.
* Now the note keeps its own `video_url` when it's for the same video, and `host`, `resource` and the video link follow it.

---

## v1.25.0

### Highlights

YouTube Video Summarizer v1.25.0 can add Open Knowledge Format (OKF) properties to your summary notes:

* 🧾 **OKF Fields**: Turn on the new *Add OKF fields* setting to give summary notes a one-line `description`, a `resource` link and a `generated` record. It's off by default.

### What's Changed in v1.25.0

#### 🧾 OKF Fields
* The new *Add OKF fields* setting, under *Summary notes*, adds three properties:
  * `description`: a one-line summary of what the video covers, at most 25 words, right after `type`. It comes from one extra, small AI request made at the same time as the summary, so summarizing isn't slower. A reply that's empty, too long, about the creator or a placeholder is left out instead of written.
  * `resource`: the video's URL, on the line after `video_url`.
  * `generated`: `by: tool:video-summarizer` and `at`, the same moment as `created` with your UTC offset, right after `created`.
* Which commands add what:
  * Summarizing and regenerating a summary add all three.
  * *Retrieve video transcript* adds `resource` and `generated`, with no AI request.
  * *Refresh video metadata* adds `resource`.
* A field a note already has is never replaced. Regenerating skips the AI request when the note already has a one-line `description`.
* `description` here is a short summary, not the video's own description, which stays in `video_description`.
* With the setting off, notes are written exactly as before.

---

## v1.24.0

### Highlights

YouTube Video Summarizer v1.24.0 says what kind of note each summary is:

* 🏷️ **`type` Property**: Video summary notes now start with `type: Video Summary`, so a base or a search can find them by kind. You choose the value in settings.

### What's Changed in v1.24.0

#### 🏷️ `type` Property
* New summaries, regenerated summaries and the transcript command write `type` as the note's first property.
* *Refresh video metadata* adds it to the notes you already have.
* The new *Note type* setting, under *Summary notes*, sets the value. It's `Video Summary` by default. Leave it blank to write no `type`.
* The new *Replace existing note type* setting decides what happens when a note already has a `type`:
  * *Only in the video summaries folder* (default): it's replaced in notes inside your video summaries folder and its subfolders, and kept everywhere else.
  * *Never*: it's always kept.
  * *Always*: it's always replaced.
* A note without `type` gets one in every mode.

---

## v1.23.1

### Highlights

YouTube Video Summarizer v1.23.1 fixes a problem in v1.23.0 with notes that have a one-line `description`:

* 🛟 **One-Line `description` Kept**: *Refresh video metadata* and regenerating a summary no longer delete or overwrite a short `description` that another tool or you added.

### What's Changed in v1.23.1

#### 🛟 One-Line `description` Kept
* In v1.23.0, *Refresh video metadata* (with *Add description to frontmatter* on) and regenerating a summary treated every `description` as the old place for the video's description:
  * a note with both `description` and `video_description` lost its `description`;
  * a note with only `description` had it renamed to `video_description` and overwritten.
* Now only a `description` in the form older versions wrote, a `|-` block or an empty value in a note without `video_description`, is renamed to `video_description`.
* Any one-line `description`, quoted or not, stays exactly as it is, and the video's description goes in `video_description`.
* *Add description to video summary note* and *Tag with AI* no longer read a one-line `description` as the video's description.
* If v1.23.0 already removed or replaced a `description` in some of your notes, this release can't bring it back. Restore those notes from a backup or your file history.

---

## v1.23.0

### Highlights

YouTube Video Summarizer v1.23.0 makes room for other sites in your summary folder:

* 🌐 **Host and Platform**: New `host` and `platform` properties say where each video comes from, so a base can filter by platform.
* 🛡️ **Other Sites Left Alone**: Summary notes from other sites are no longer mistaken for YouTube videos.
* 📝 **`video_description`**: The video description now goes in `video_description` instead of `description`.

### What's Changed in v1.23.0

#### 🌐 Host and Platform
* Summary notes get `host`, the video's site without `www.` or a port, such as `youtube.com` or `youtu.be`.
* They also get `platform`, which is `youtube` for every YouTube host.
* Both sit right after `video_url`.
* New summaries and the transcript command write them, and *Refresh video metadata* adds them to the notes you already have.
* To list only YouTube summaries in a base, filter on `platform == "youtube"`.

#### 🛡️ Other Sites Left Alone
* Before, a note whose `video_url` pointed to another site, such as a TikTok video, could pass the YouTube check. *Refresh video metadata* could then write an unrelated YouTube video's details into it.
* Now every command skips such a note, with a message naming the site, for example `"Clip" is a video from vimeo.com, not YouTube.`
* Folder runs count these notes as skipped, not failed.

#### 📝 `video_description`
* New summaries and the transcript command write the description to `video_description`.
* For a note that still has `description`, *Refresh video metadata* renames it to `video_description` in place when *Add description to frontmatter* is on. A note never ends up with both.
* *Add description* and *Tag with AI* read `video_description` first, then `description`, so older notes keep working.
* Media Extended notes keep `description`.
* If a base or query filters your summary notes on `description`, change it to `video_description`.

---

## v1.22.0

### Highlights

YouTube Video Summarizer v1.22.0 keeps better time:

* 🕒 **Publish Time**: `published_at` now includes the time the video went up, in your local time.
* 📅 **Created**: A new `created` property records when the note was created.

### What's Changed in v1.22.0

#### 🕒 Publish Time
* `published_at` now holds the date and time the video was published, converted to your local time, such as `2009-10-24T23:57:33`. Video summary notes and Media Extended notes both get it.
* Dates are no longer off by a day. The date used to be taken in UTC, so a video published in the evening in the Americas got the next day's date.
* Run *Refresh video metadata* to update the notes you already have.
* Obsidian keeps one type per property name across your vault. If `published_at` is set to **Date**, change it to **Date & time** to see the time.

#### 📅 Created
* New summaries and the transcript command add a `created` property: the date and time the note's file was created, the same time Obsidian and your file system show.
* A note that already has `created` keeps its value, and *Refresh video metadata* never adds or changes it.

---

## v1.21.0

### Highlights

YouTube Video Summarizer v1.21.0 labels each summary with what the video is about:

* 🧭 **Topics**: Up to 3 topics inferred from the transcript, saved in a new `topic` property.
* 🔗 **Video Link Up Top**: `video_url` now sits right under `title` in new notes.

### What's Changed in v1.21.0

#### 🧭 Topics
* New and regenerated summaries get a `topic` list in their frontmatter, just above `tags`, with up to 3 topics such as *Machine Learning* or *Personal Finance*.
* Topics are readable Title Case labels for browsing and filtering your notes. They are separate from tags, which stay lowercase and reuse your vault's existing tags.
* Your AI model reads the transcript to pick them, in one small extra request that runs alongside the summary, so summaries don't take longer. For long videos, it reads samples from the beginning, middle, and end.
* Regenerating a summary replaces its topics. *Refresh video metadata* never changes them, and if the request fails, a note keeps the topics it already has.
* Turn it off with **Infer topics** in the *Tags & Metadata* settings tab. It's on by default.

#### 🔗 Frontmatter Order
* New video summary notes list `video_url` directly after `title`, ahead of the channel fields.
* Notes you already have keep their current property order.

---

## v1.20.0

### Highlights

YouTube Video Summarizer v1.20.0 adds a section to every summary that tells you what to do with what you watched:

* 🎯 **Actionable Insights**: A bullet list of practical advice, workflows, and takeaways from the video, placed just before the conclusion.

### What's Changed in v1.20.0

#### 🎯 Actionable Insights
* New summaries include an **Actionable insights** section between *Technical terms* and *Conclusion*.
* It pulls out practical advice, workflows, implementation details, best practices, recommendations, lessons learned, warnings, and concrete takeaways you can apply in your own work.
* For videos that are informational rather than instructional, it picks the most useful insights and explains how they could be applied.
* Notes you already have aren't changed. The section appears in new summaries and in ones you regenerate.

#### 📝 Your Summary Prompt
* The summary prompt is saved with your settings. If yours is still the unedited default, it is replaced with the new default automatically the next time the plugin loads.
* If you have edited your prompt, it is left exactly as it is. To get the new section, add an `## Actionable insights` section to your prompt's output structure.

---

## v1.19.1

### Highlights

YouTube Video Summarizer v1.19.1 removes one more one-time command:

* 🧹 **Upgrade Video Summary Frontmatter in Folder... Is Gone**: It existed to add the `watch_later` and `favorite` properties to notes made before v1.18.0.

### What's Changed in v1.19.1

#### 🧹 Removed Command
* **Upgrade video summary frontmatter in folder...** has been removed from the Command Palette.
* Nothing changes for your notes: new video summary notes still get `watch_later` and `favorite`, and an existing note without them gets them (unticked) when you refresh its metadata or regenerate it.
* If you ran the command in v1.18.0 or v1.19.0, note that it set every note's last-modified time to the moment it ran, which changes the order of notes sorted by modified date.

---

## v1.19.0

### Highlights

YouTube Video Summarizer v1.19.0 keeps you informed while it works:

* ⏱️ **Live Status**: A notice now stays on screen for the whole operation, showing what the plugin is doing and for how long, instead of a short message that disappears while the AI is still working.

### What's Changed in v1.19.0

#### ⏱️ Live Status
* One notice stays up until the operation ends and updates in place, for example `Summarizing "Video Title" · Generating summary with qwen2.5-coder-7b-instruct… 1:12`.
* It moves through the stages as they happen: fetching the transcript, generating the summary, generating tags, creating the Media Extended note, and writing the note.
* On desktop, the same stage and timer appear in the status bar, so you can dismiss the notice or switch notes and still see progress.
* It covers summarizing (with or without a custom prompt), getting a transcript, creating either companion note, adding a description or transcript, tagging with AI or YouTube, and refreshing a note's metadata. Batch operations keep their note counter.
* There is no percentage for the AI step: the plugin only receives the summary when it's complete, so the timer is the honest indicator.

#### 🛠️ Other Changes
* Error notices stay for 10 seconds and say which stage failed, e.g. `(while generating summary with ...)`.
* Starting a command while another is running now tells you what is running and for how long.
* **Add description** and **Add transcript** now wait for a running operation to finish, like the other commands.

---

## v1.18.0

### Highlights

YouTube Video Summarizer v1.18.0 adds two checkboxes to your video notes and clears out commands that were only needed once:

* ☑️ **Watch Later & Favorite**: Video summary notes now have `watch_later` and `favorite` checkbox properties.
* 🧹 **Fewer Commands**: The one-time upgrade commands for notes from old plugin versions are gone, taking the Command Palette from 28 commands to 17.

### What's Changed in v1.18.0

#### ☑️ Watch Later & Favorite
* New video summary notes include `watch_later: false` and `favorite: false` in their frontmatter. Obsidian shows them as checkboxes you can tick.
* To add them to notes you already have, run **Upgrade video summary frontmatter in folder...** and pick a folder (pick the vault root for every note). It adds only the missing properties: nothing is fetched, no AI model is used, and the rest of each note is left exactly as it is.
* A box you've ticked is never reset, including when you refresh metadata or regenerate a note.

#### 🧹 Removed Commands
* **Upgrade current note with YouTube frontmatter**, **Upgrade YouTube notes in folder...** and **Upgrade all YouTube notes in vault**.
* The three **Upgrade video summary notes with tags and description** commands and the three **Upgrade video summary notes with playlist** commands.
* **Fix playlist title placeholder in folder...**.
* Their folder right-click items and settings buttons, and the **Video notes folders to scan** setting that only they used.
* **Create Media Extended notes for video summaries** is now a single folder command in the Command Palette. The settings tab still has both **Create in Folder...** and **Create All in Vault**.

If you still need what these did: **Refresh video metadata** (current note or folder) brings frontmatter up to date, and **Tag with AI** / **Tag with YouTube** add tags to a note.

#### 🛠️ Other Changes
* The **Maintenance** settings tab now has a single **Refresh video metadata** row with a **Refresh in Folder...** button.
* Adding new properties to an existing note's frontmatter no longer leaves a blank line in front of them.

---

## v1.17.3

### Highlights

YouTube Video Summarizer v1.17.3 fixes the link that's inserted when you summarize from an existing note:

* 🔗 **Summary Link Always Gets the Video Title**: The link no longer sometimes stays as `YouTube Summary <video id>` after the new note is renamed.

### What's Changed in v1.17.3

#### 🔗 Summarizing From an Existing Note
* The link at your cursor is now reliably renamed to the video title along with the new summary note. Before, it depended on whether Obsidian had already saved your note when the title arrived.
* If a run fails, the link is now reliably removed along with the unfinished note, instead of sometimes being left behind pointing at nothing.
* Links left over from earlier runs aren't changed. You can delete them, or point them at the right note by hand.

---

## v1.17.2

### Highlights

YouTube Video Summarizer v1.17.2 fixes summarizing with LM Studio and other local servers:

* 🏠 **LM Studio Works Without Enabling CORS**: Summaries no longer fail with `Connection error.` when LM Studio's *Enable CORS* setting is off (its default).

### What's Changed in v1.17.2

#### 🏠 LM Studio & Local Servers
* Requests to OpenAI-compatible providers were being blocked because the server didn't allow Obsidian as an origin (CORS). They now go through Obsidian's own request API, which isn't affected.
* You don't need to change any setting in LM Studio. If you turned on *Enable CORS* as a workaround, you can leave it on or turn it off.
* The same fix applies to other local OpenAI-compatible servers, such as Ollama and LocalAI.

---

## v1.17.1

### Highlights

YouTube Video Summarizer v1.17.1 fixes LM Studio model detection:

* 🏠 **LM Studio Picks the Loaded Model**: *Detect & Connect* and *Refresh from LM Studio* now set the active model to the one actually loaded in LM Studio, instead of the first model in alphabetical order.

### What's Changed in v1.17.1

#### 🏠 LM Studio
* The plugin now asks LM Studio which model is loaded (via its native `/api/v0/models` endpoint). The endpoint it used before lists every downloaded model without saying which one is loaded.
* If several models are loaded and your current model is one of them, it stays selected.
* If no model is loaded, your current LM Studio model stays selected instead of switching to another one.
* Embedding models are no longer added to the LM Studio model list.
* Older LM Studio versions and other OpenAI-compatible servers work as before.

---

## v1.17.0

### Highlights

YouTube Video Summarizer v1.17.0 makes Media Extended clearly optional and tidies up the settings screen:

* 🧩 **Media Extended Is Optional**: The plugin works fully without Media Extended. Companion notes are now off by default, and the settings tell you whether Media Extended is installed.
* 🗂️ **Reorganized Settings**: Settings are grouped into five tabs with section headings, with every Media Extended setting in one place.

### What's Changed in v1.17.0

#### 🧩 Media Extended
* **Create Media Extended notes** is now **off by default** for new installs. Your existing setting is kept, and you can still choose per video in the summary popup.
* The new **Media Extended** settings tab shows whether the Media Extended plugin is installed and enabled, with a button to open its page in Community plugins.
* Turning the setting on without Media Extended installed (or with it disabled) asks whether you'd like to open that page. The setting stays on either way: companion notes are regular Markdown, and their timestamp links open in your browser.

#### 🗂️ Settings
* **AI Providers**: unchanged.
* **Summary**: the prompt, generation options, and where summary notes go.
* **Media Extended**: plugin status, the create toggle, folder, note contents (cover, description, transcript), and creating missing notes.
* **Tags & Metadata**: tags, the video description, playlist discovery, and the YouTube Data API key.
* **Maintenance**: batch upgrades and the last batch report.
* No settings were removed or renamed; they've only moved.

---

## v1.16.0

### Highlights

YouTube Video Summarizer v1.16.0 lets you fill in what's missing on the notes you already have:

* 🏷️ **Tag With AI or YouTube**: Add tags to a video note on demand, from your AI model or from YouTube.
* 🔗 **Create the Other Note**: Turn a summary note into a Media Extended note, or a YouTube Media Extended note into an AI summary, with one command.

### What's Changed in v1.16.0

#### 🏷️ Tag With AI / Tag With YouTube
* **Tag with AI** suggests topic tags from the note's summary using your active AI model and your vault's existing tags (same as *Generate semantic topic tags*).
* **Tag with YouTube** adds the video's YouTube tags plus creator hashtags from the title and description.
* New tags are merged into frontmatter with the same deduplication as summarizing; nothing else in the note changes.

#### 🔗 Create Companion Note for Current Note
* **Create Media Extended note for current note** (from a summary note) builds the Media Extended note in your *Media Extended notes folder*.
* **Create video summary note for current note** (from a Media Extended note for a YouTube video) generates the AI summary in your *Video summaries folder*.
* Both link the two notes under `# Related` and are also available by right-clicking a note in the File Explorer.
* If a note for the same video already exists in the target folder, you're asked before it's rebuilt or regenerated. Properties and tags you added are kept.
* Summarizing a video again now also keeps properties and tags you added to its existing Media Extended note.

---

## v1.15.0

### Highlights

YouTube Video Summarizer v1.15.0 keeps summary notes lean and makes new notes work the way you'd expect:

* 📝 **Description on Demand**: Add the video description to a summary note only when you want it, with clickable chapter timestamps.
* 🗒️ **Smarter Blank Notes**: A new "Untitled" note that only has tags (for example, from a template) now gets the summary written into it.

### What's Changed in v1.15.0

#### 📝 Add Description to Video Summary Note
* New command **Add description to video summary note** adds a `## Description` section (before `# Related`) with every timestamp as a clickable YouTube link.
* If the note already has a `## Description`, you're asked before it's replaced.
* Uses the note's frontmatter description first, otherwise fetches it from YouTube. The setting is now called **Use frontmatter description when adding description to body** and applies to both "Add description" commands (your existing choice is kept).
* **Removed** the *Include video description in summary note* setting: summaries no longer copy the description into the body. It's still saved in frontmatter, where you can always find it.

#### 🗒️ Untitled Notes With Only Tags Count as Blank
* The summary is written into the current note when its name starts with "Untitled", it has no body, and `tags` is its only frontmatter. Your tags are kept and merged with any new ones.
* Any other note with content still gets a new summary note in your video summaries folder, linked at the cursor.

---

## v1.14.0

### Highlights

YouTube Video Summarizer v1.14.0 puts the video's cover image right in your notes:

* 🖼️ **Cover at the Top of Media Extended Notes**: New Media Extended notes now open with the video's cover image, above the description and transcript.
* 📌 **Insert a Cover Anywhere**: A new command drops the video's cover image into any note at your cursor.

### What's Changed in v1.14.0

#### 🖼️ Cover Embed in Media Extended Notes
* New setting **Embed cover in Media Extended notes** (on by default) adds `![Cover](https://i.ytimg.com/...)` at the top of the body of new companion notes.
* The image uses the same URL as the note's `cover` property, including the high-quality fallback for older videos.
* Adding a description or transcript later keeps the cover at the top, and refreshing metadata never moves or duplicates it. Existing notes aren't changed; use the new command to add a cover to them.

#### 📌 Insert Video Cover at Cursor
* Run **Insert video cover at cursor** in any note with a YouTube video to insert `![Cover](url)` where your cursor is.
* Uses the note's `cover` property when it's a URL, otherwise the YouTube thumbnail (so older notes with a broken cover still get a working image).
* Doesn't check for an existing cover image, so you can place it wherever you like.

---

## v1.13.0

### Highlights

YouTube Video Summarizer v1.13.0 is about richer, more reliable metadata, and keeping your existing notes up to date with it:

* 🔄 **Refresh Video Metadata**: Refresh the frontmatter of a single note or a whole folder of video summary and Media Extended notes, picking up new fields and fixes without touching your summaries, tags, or custom properties.
* 📊 **Video Stats in Summary Notes**: Summary notes now record `duration`, `published_at`, `view_count`, `like_count`, and `aspect_ratio`.
* 🎬 **Fill In Media Extended Notes**: New commands add a `# Description` or `# Transcript` section to a Media Extended note, with Media Extended timestamp links.
* 🖼️ **Images That Load**: Media Extended covers now point to the real YouTube thumbnail, and thumbnails fall back gracefully for older videos.

### What's Changed in v1.13.0

#### 🔄 Refresh Video Metadata
* Run **Refresh video metadata in current note** or **Refresh video metadata in folder...**, or right-click a note or folder in the File Explorer.
* **Summary notes**: title, channel, thumbnail, video stats, playlist, and description (per your settings) are refreshed.
* **Media Extended notes**: all Media Extended frontmatter, including `cover` and `aspect_ratio`, is refreshed while keeping `mx-uid`.
* Never changes the note body, tags, AI-extracted thumbnail text, `video_url`, or properties you added. No AI model is used, and folder runs show live progress and a report.

#### 📊 Video Stats
* `duration` (seconds), `published_at`, `view_count`, `like_count`, and `aspect_ratio` (e.g. `16 / 9`) are added to summary notes when YouTube provides them, in the same format Media Extended notes use.
* Media Extended notes use the video's real aspect ratio (e.g. `9 / 16` for Shorts) instead of always `427 / 240`.

#### 🎬 Media Extended Notes
* **Add description to Media Extended note** and **Add transcript to Media Extended note** write a body section with Media Extended timestamp links. If the section already exists, you're asked before it's replaced, and `# Description` always stays above `# Transcript`.
* New setting **Use frontmatter description for Media Extended notes** (on by default) copies the note's frontmatter description into the body; otherwise the description is fetched from the YouTube Data API (with a no-key fallback).

#### 🖼️ Fixes
* Media Extended `cover` now uses the full thumbnail URL (`https://i.ytimg.com/vi_webp/<id>/maxresdefault.webp`) instead of a link to a missing local file. Run **Refresh video metadata** on your Media Extended folder to fix existing notes.
* Covers and summary note thumbnails fall back to the high-quality thumbnail when YouTube has no max-resolution one (common for older videos).

---

## v1.12.0

### Highlights

YouTube Video Summarizer v1.12.0 changes where summaries go, so your existing notes stay as you wrote them:

* 📂 **New Video Summaries Folder**: Choose a default / fallback folder for new summary notes (default `Video Summaries` in the vault root).
* 🔗 **Summarize From Any Note**: Running the summarizer from a note that already has content or frontmatter now creates a new summary note in that folder and drops a link to it at your cursor. Your note is otherwise left untouched.
* 🧭 **Keep Working While It Runs**: The summary is written to the right note when it's ready, even if you've switched to another note or tab.

### What's Changed in v1.12.0

#### 📂 Note Placement
* **Blank note** → the summary is written into that note (as before); *Set note title from video* still renames it.
* **Note with a body and/or frontmatter** → a new note is created in the *Video summaries folder* and linked at the cursor (after the selected URL, if you selected one). It's named after the video as soon as the title is fetched, and the link updates to match.
* Links follow your Obsidian link format preference (wikilinks or markdown links).

#### 🛟 Safer Runs
* Summaries are written through the vault instead of the active editor, so changing focus mid-run can't send them to the wrong note.
* If a run fails, the new note is moved to the trash and its link is removed from your note.
* If you type into a blank note while it's being summarized, the summary is appended instead of overwriting your text.

---

## v1.11.0

### Highlights

YouTube Video Summarizer v1.11.0 makes timestamps reliably clickable everywhere, gives you per-video control over Media Extended companion notes, and fixes playlist titles:

* ⏱️ **Every Timestamp Is a Link**: In video summary notes, every timestamp — in the transcript, the description, or the AI summary — now links to that moment in the YouTube video (`[01:05](https://www.youtube.com/watch?v=...&t=65s)`). Plain chapter timestamps in descriptions (`0:00 Intro`, `[04:20]`, `(05:15)`) are converted automatically. Media Extended companion notes always use Media Extended playback links (`#t=01:05.61`).
* 🎬 **Per-Video Media Extended Choices**: The summary and transcript popups now let you include or skip the description and the transcript in the Media Extended note for that video only, alongside the existing "Create Media Extended note" toggle. Your permanent settings are never changed.
* 📋 **Playlist Titles Fixed**: Playlist titles no longer show up as a generic "Playlist". A new **Fix playlist title placeholder** command repairs notes created by earlier versions.
* 📊 **Batch Progress & Reports**: Batch upgrade commands show live progress and keep a detailed report you can review and export.

### What's Changed in v1.11.0

#### ⏱️ Timestamp Links
* **Summary notes** link every timestamp to YouTube in standard format; code blocks, inline code, wikilinks, times of day (`10:00 AM`), and other links are left untouched.
* **Media Extended notes** link every timestamp in Media Extended format.
* The *Link transcript timestamps to YouTube* and *Format timestamps for Media Extended* settings were removed, since each note type now has a fixed format.

#### 🎬 Media Extended Notes
* New per-run toggles: *Include description in Media Extended note* and *Include transcript in Media Extended note* (greyed out when note creation is off).
* New permanent setting: *Include transcript in Media Extended note* (on by default).

#### ⚙️ New Defaults
* The video description is now **off by default** in the summary note body (it remains on by default in Media Extended notes and in frontmatter). Existing saved settings are kept.

#### 📋 Playlists
* Titles come from the YouTube Data API when a key is set, with a no-key fallback; if no real title is found, the placeholder is omitted rather than saved.
* **Fix playlist title placeholder** (Command Palette and folder right-click menu) repairs existing notes using only the stored `playlist_id`.

#### 📊 Batch Operations
* Live progress notices and status bar updates for all batch upgrade commands.
* **View last batch operation report & logs** opens a report with per-note results, filters, clickable note links, and Markdown export.

---

## v1.10.0

### Highlights

YouTube Video Summarizer v1.10.0 brings major enhancements to semantic tagging, local model integration, creator playlist discovery, and folder-scoped workflow execution:

* 🧠 **Context-Aware AI Semantic Topic Tagging**: Automatically indexes your entire vault's tag taxonomy into a compressed cache prior to inference, allowing the AI model to reuse existing tags, identify missing topics, and organize tags hierarchically (e.g. `ai/machine-learning` instead of flat `ai-machine-learning`). See [`AI_TAGGING.md`](AI_TAGGING.md) for full architectural documentation.
* 💻 **LM Studio One-Click Auto-Detection & OpenAI-Compatible Servers**: Connect local offline models running in LM Studio (`http://localhost:1234/v1`) with a single click. Plus full support for running any custom OpenAI-compatible server (LM Studio, Ollama, LocalAI, vLLM, OpenRouter) as the Active Model with zero API costs.
* 📋 **Upgrade Notes with Creator Playlists Command**: Automatically scan notes missing playlist frontmatter, discover playlist membership via YouTube Data API and metadata fallbacks, and merge playlist metadata safely without altering summaries or overwriting tags.
* 📁 **Folder-Scoped Batch Operations**: Restrict batch upgrades to specific folders, comma-separated configured scan folders, whole vault, or directly via Obsidian File Explorer right-click folder context menus.
* 🎬 **Media Extended Enhancements**: Organized companion notes under clean section headings (`# Description`, `# Transcript`, `# Related`), added an option to include creator descriptions with automatically converted Media Extended playback timestamps (`#t=mm:ss.ms`), and added an interactive per-run companion note checkbox in summary modals.

---

### What's Changed in v1.10.0

#### 🧠 Improved AI Topic Tagging & Compressed Vault Tag Cache
* **Whole-Vault Tag Indexing**: Automatically builds a compressed cache of all existing tags across your vault immediately prior to inference, passing established group prefixes and existing tags into the prompt.
* **Strict Taxonomy Rules**: Prompts the AI model to answer what topic(s) the video belongs to and what obvious tag is missing, strictly prioritizing the reuse of existing vault tags, kebab-case formatting, and hierarchical grouping under established prefixes (e.g. `ai/machine-learning` instead of `ai-machine-learning`).
* **Hierarchical Deduplication**: Normalization logic in `deduplicateTags()` explicitly favors nested tags with `/` over flat hyphenated variants.
* **Zero Overhead**: Inactive and completely bypassed when `Generate semantic topic tags` is toggled off.

#### 💻 Local LLMs: LM Studio Auto-Detection & OpenAI-Compatible Server Support
* **Auto-Discovery**: Click **Detect & Connect** in settings (or run Command Palette command `Detect and connect local LM Studio instance`) to detect LM Studio, fetch loaded models, and configure the active model instantly.
* **Refresh Support**: Click **Refresh from LM Studio** to sync newly loaded model weights without re-entering configurations.
* **OpenAI-Compatible Active Model**: Connect any OpenAI-compatible API gateway (Ollama, LocalAI, vLLM, OpenRouter) as the Active Model with automatic `/v1` endpoint normalization and fallback parameter handling (`max_completion_tokens` vs `max_tokens`).

#### 📋 Upgrade Notes with Creator Playlists
* **Command Palette**: Run `Upgrade video summary notes with playlist from YouTube Data API`, `...in folder...`, or `...in entire vault`.
* **Settings Card**: Action buttons under *Upgrade playlist frontmatter* to process selected folders or the whole vault.
* **Safe Frontmatter Merging**: Safely populates `playlist_title`, `playlist_url`, `playlist_id`, `playlist_index`, and `playlist_count` while strictly preserving custom properties, tags, and summary body text.

#### 📁 Folder-Scoped Batch Operations
* **Configured Scan Folders**: Specify comma-separated folders under `Scan folders for batch upgrades` (e.g. `YouTube, Media/Summaries`) to automatically restrict batch runs.
* **Folder Picker**: Dedicated commands open an interactive folder search modal (`FuzzySuggestModal`).
* **File Explorer Context Menu**: Right-click any folder in Obsidian's navigation tree to trigger targeted upgrades for notes inside that folder.

#### 🎬 Media Extended Enhancements
* **Section Headings & Spacing**: Companion notes now feature distinct `# Description`, `# Transcript`, and `# Related` sections with standardized spacing.
* **Description Timestamp Conversion**: Video description timestamps (e.g. `01:23`, `[04:20]`, `1:05:30`) are converted into clickable Media Extended playback links.
* **Per-Run Checkbox Toggle**: Summary prompt modals feature an interactive checkbox to choose whether to generate companion notes on a per-video basis without changing your permanent setting.

---

## Installation via BRAT

1. In Obsidian, open **Settings > Community plugins**.
2. Install and enable the **BRAT** (Beta Reviewers Auto-update Tester) plugin.
3. Open BRAT settings and click **Add Beta plugin**.
4. Enter the repository URL: `https://github.com/coreyx/obsidian-yt-video-summarizer`
5. Click **Add Plugin**, then enable **YouTube Video Summarizer** in Community plugins.
