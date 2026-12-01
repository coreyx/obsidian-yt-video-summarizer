// Video summary notes: body rendering, placement and paths, prompt options, folder filtering, and description/link updates.
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { loadSource } from './helpers/loadSource.mjs';
import { createFakeApp, createFakeEditor } from './helpers/obsidianFakes.mjs';

const {
	buildSummaryBody,
	chooseSummaryTarget,
	composeSummaryNoteContent,
	findAvailableNotePath,
	insertLinkAtCursor,
	normalizeFolderSetting,
	replaceInNote,
} = await loadSource('src/utils/summaryNote.ts');
const { buildFrontmatter, convertTimestampsToLinks, filterFilesByFolder, filterFilesByFolderPaths, findMarkdownSection, getVideoNoteKind, stripWikilinksFromTechnicalTerms, upsertMarkdownSection } = await loadSource('src/utils/frontmatter.ts');
const { adaptPromptForWikilinks } = await loadSource('src/services/prompt.ts');
const { sortFolders } = await loadSource('src/ui/modals/FolderSuggestModal.ts');

const defaultsSource = readFileSync(new URL('../src/defaults.ts', import.meta.url), 'utf8');
const meFrontmatter = '---\nmx-uid: abcdefghijklmnopqrstuvwx\nvideo: https://www.youtube.com/watch?v=dQw4w9WgXcQ\ntitle: Test\ndescription: ""\n---';
const meNoteBare = `${meFrontmatter}\n\n# Related\n\n- [[Summary Note]]\n`;

// Test 11: folder filtering and sorting
console.log('Testing folder filtering and sorting...');

const mockFiles = [
	{ path: 'RootNote.md' },
	{ path: 'YouTube/Video1.md' },
	{ path: 'YouTube/2026/Video2.md' },
	{ path: 'Other/Note.md' },
	{ path: 'YouTube-Archived/Old.md' }, // Note prefix boundary test
];

// Obsidian's TFolder.isRoot is a method
const rootFolder = { path: '/', isRoot: () => true };
const ytFolder = { path: 'YouTube', isRoot: () => false };
const ytSubFolder = { path: 'YouTube/2026', isRoot: () => false };

assert.strictEqual(filterFilesByFolder(mockFiles, rootFolder).length, 5);

const ytFiltered = filterFilesByFolder(mockFiles, ytFolder);
assert.strictEqual(ytFiltered.length, 2);
assert.deepStrictEqual(ytFiltered.map((f) => f.path), [
	'YouTube/Video1.md',
	'YouTube/2026/Video2.md'
]);
// Ensures 'YouTube-Archived' was NOT incorrectly matched
assert(!ytFiltered.some((f) => f.path.startsWith('YouTube-Archived')));

const ytSubFiltered = filterFilesByFolder(mockFiles, ytSubFolder);
assert.strictEqual(ytSubFiltered.length, 1);
assert.strictEqual(ytSubFiltered[0].path, 'YouTube/2026/Video2.md');

const unsortedFolders = [
	{ path: 'Resources', isRoot: () => false },
	{ path: 'Archive', isRoot: () => false },
	{ path: '/', isRoot: () => true },
	{ path: 'YouTube', isRoot: () => false },
];
const sorted = sortFolders(unsortedFolders);
assert.strictEqual(sorted[0].path, '/');
assert.strictEqual(sorted[1].path, 'Archive');
assert.strictEqual(sorted[2].path, 'Resources');
assert.strictEqual(sorted[3].path, 'YouTube');
console.log('✓ folder filtering and sorting passed');

// Test 15: Optional note body title
console.log('Testing optional note body title...');
const mockTranscript = {
	title: 'Sample Video Title',
	author: 'Sample Author',
	channelUrl: 'https://youtube.com/@sample',
	description: 'Sample description text',
	videoId: '123',
	lines: [{ text: 'Hello there', offset: 1000, duration: 2000 }],
};
const bodyOptions = {
	transcript: mockTranscript,
	thumbnailUrl: 'https://img.youtube.com/vi/123/default.jpg',
	videoUrl: 'https://youtube.com/watch?v=123',
	summary: 'Summary content goes here',
};

// Default behavior: includeTitle = false
const bodyWithoutTitle = buildSummaryBody(bodyOptions);
assert.strictEqual(bodyWithoutTitle.includes('# Sample Video Title'), false);
assert.strictEqual(bodyWithoutTitle.startsWith('![Thumbnail](https://img.youtube.com/vi/123/default.jpg)'), true);
// The description stays in frontmatter ("Add description to video summary note" adds it to the body)
assert.strictEqual(bodyWithoutTitle.includes('Sample description text'), false);
assert.strictEqual(bodyWithoutTitle.includes('## Transcript'), false);

// Enabled behavior: includeTitle = true
const bodyWithTitle = buildSummaryBody({ ...bodyOptions, includeTitle: true });
assert.strictEqual(bodyWithTitle.startsWith('# Sample Video Title\n\n![Thumbnail]'), true);

// Layout: thumbnail, meta line, inline tags, then the summary
assert.strictEqual(
	buildSummaryBody({ ...bodyOptions, inlineTags: ['ai', 'pkm'] }),
	'![Thumbnail](https://img.youtube.com/vi/123/default.jpg)\n\n'
		+ '👤 [Sample Author](https://youtube.com/@sample)  🔗 [Watch video](https://youtube.com/watch?v=123)\n\n'
		+ '**Tags:** #ai #pkm\n\n'
		+ 'Summary content goes here'
);

// Timestamps the AI wrote in the summary link to the video
assert(buildSummaryBody({ ...bodyOptions, summary: 'At 01:05 it starts' }).includes('[01:05](https://www.youtube.com/watch?v=123&t=65s)'));

// A transcript-only note (no summary) always has its Transcript section
const transcriptOnlyBody = buildSummaryBody({ ...bodyOptions, summary: undefined });
assert(transcriptOnlyBody.endsWith('## Transcript\n\n- [00:01](https://www.youtube.com/watch?v=123&t=1s) Hello there'));
assert(!transcriptOnlyBody.includes('Summary content'));
console.log('✓ Optional note body title passed');

// Test 16: Optional wikilinks in technical terms
console.log('Testing optional wikilinks in technical terms...');

// Case 1: Standard wikilinks in technical terms with wikilinks in summary
const sampleSummary = [
	'## Summary',
	'This discusses [[AI]] and [[Neural Networks]].',
	'',
	'## Key points',
	'- Key point 1',
	'',
	'## Technical terms',
	'- **[[Machine Learning]]**: A subset of AI.',
	'- **[[Transformer|Transformer Architecture]]**: Attention-based model.',
	'- [[Backpropagation]]: Optimization algorithm.',
	'',
	'## Conclusion',
	'In conclusion, [[AI]] continues to evolve.'
].join('\n');

const stripped = stripWikilinksFromTechnicalTerms(sampleSummary);

// Terms should be preserved without [[ ]]
assert.strictEqual(stripped.includes('- **Machine Learning**: A subset of AI.'), true);
assert.strictEqual(stripped.includes('- **Transformer Architecture**: Attention-based model.'), true);
assert.strictEqual(stripped.includes('- Backpropagation: Optimization algorithm.'), true);

// Outside sections should maintain their wikilinks
assert.strictEqual(stripped.includes('This discusses [[AI]] and [[Neural Networks]].'), true);
assert.strictEqual(stripped.includes('In conclusion, [[AI]] continues to evolve.'), true);

// Case 2: Technical terms at the end of the text (no trailing section)
const sampleEndingTerms = [
	'## Summary',
	'Summary text.',
	'',
	'## Technical terms',
	'- **[[Kubernetes]]**: Container platform.',
	'- **[[Docker]]**: Container engine.'
].join('\n');

const strippedEnding = stripWikilinksFromTechnicalTerms(sampleEndingTerms);
assert.strictEqual(strippedEnding.includes('- **Kubernetes**: Container platform.'), true);
assert.strictEqual(strippedEnding.includes('- **Docker**: Container engine.'), true);
assert.strictEqual(strippedEnding.includes('[['), false);

// Case 3: Prompt adaptation logic
const mockDefaultPrompt = '## Technical terms\n- **[[Term 1]]**: [Explanation 1]\n- **[[Term 2]]**: [Explanation 2]';
const adaptedEnabled = adaptPromptForWikilinks(mockDefaultPrompt, true);
assert.strictEqual(adaptedEnabled.includes('**[[Term 1]]**'), true);

const adaptedDisabled = adaptPromptForWikilinks(mockDefaultPrompt, false);
assert.strictEqual(adaptedDisabled.includes('**[[Term 1]]**'), false);
assert.strictEqual(adaptedDisabled.includes('**Term 1**'), true);
assert.strictEqual(adaptedDisabled.includes('do NOT use wikilinks'), true);
console.log('✓ Optional wikilinks in technical terms passed');

// Test 23: Folder filtering and folder-scoped discovery
console.log('Testing folder filtering and folder-scoped discovery...');

// Case 1: filterFilesByFolderPaths
const mockVaultFiles = [
	{ path: 'YouTube/Rick Astley.md' },
	{ path: 'YouTube/Tutorials/Agent.md' },
	{ path: 'Notes/Videos/Conference.md' },
	{ path: 'Articles/Blog.md' },
	{ path: 'RootNote.md' }
];

const filteredByPaths = filterFilesByFolderPaths(mockVaultFiles, ['YouTube', 'Notes/Videos']);
assert.strictEqual(filteredByPaths.length, 3);
assert.deepStrictEqual(
	filteredByPaths.map((f) => f.path),
	['YouTube/Rick Astley.md', 'YouTube/Tutorials/Agent.md', 'Notes/Videos/Conference.md']
);

// Empty folder list returns all files
assert.strictEqual(filterFilesByFolderPaths(mockVaultFiles, []).length, 5);

// Case 2: filterFilesByFolder (single folder or root)
const mockSubFolder = { path: 'YouTube', isRoot: () => false };
const vaultRootFolder = { path: '/', isRoot: () => true };

const filteredByFolder = filterFilesByFolder(mockVaultFiles, mockSubFolder);
assert.strictEqual(filteredByFolder.length, 2);
assert.deepStrictEqual(
	filteredByFolder.map((f) => f.path),
	['YouTube/Rick Astley.md', 'YouTube/Tutorials/Agent.md']
);

const filteredByRoot = filterFilesByFolder(mockVaultFiles, vaultRootFolder);
assert.strictEqual(filteredByRoot.length, 5);

console.log('✓ Folder filtering and folder-scoped discovery passed');

// Test 31: Video summary note placement (blank note vs. new note in fallback folder)
console.log('Testing video summary note placement, fallback folder paths, and source note link handling...');

// 31.1: Fallback folder default and normalization
assert.strictEqual(normalizeFolderSetting(undefined, 'Video Summaries'), 'Video Summaries');
assert.strictEqual(normalizeFolderSetting('   ', 'Video Summaries'), 'Video Summaries');
assert.strictEqual(normalizeFolderSetting('/Notes\\Videos/', 'Video Summaries'), 'Notes/Videos');
assert.match(defaultsSource, /DEFAULT_VIDEO_SUMMARY_FOLDER = 'Video Summaries';/);

// 31.2: Target resolution — a note with an empty body receives the summary; any other note (or none) gets a new
// note. Detailed cases for templates' properties and `type` are in Test 66.
const defaultTypes = { noteType: 'Video Summary', placeholderType: 'New' };
assert.deepStrictEqual(chooseSummaryTarget('', 'Untitled', defaultTypes), { target: 'current-note', confirm: false, replaceType: true });
assert.deepStrictEqual(chooseSummaryTarget('  \n\n ', 'My Note', defaultTypes), { target: 'current-note', confirm: true, replaceType: true });
assert.deepStrictEqual(chooseSummaryTarget('Some notes', 'Untitled', defaultTypes), { target: 'new-note' });
assert.deepStrictEqual(chooseSummaryTarget('---\ntags: [a]\n---\n', 'Untitled 2', defaultTypes).target, 'current-note');
assert.deepStrictEqual(chooseSummaryTarget('---\ntags: [a]\n---\n', 'My Note', defaultTypes).target, 'current-note');
assert.deepStrictEqual(chooseSummaryTarget('---\ntags: [a]\n---\n\nBody', 'Untitled', defaultTypes), { target: 'new-note' });
assert.deepStrictEqual(chooseSummaryTarget('', null, defaultTypes), { target: 'new-note' });

// 31.3: Collision-free paths in the fallback folder (renaming a note onto its own path is a no-op)
const existing = new Set(['Video Summaries/My Video.md', 'Video Summaries/My Video (1).md']);
const exists = (path) => existing.has(path);
assert.strictEqual(findAvailableNotePath('Video Summaries', 'Other Video', exists), 'Video Summaries/Other Video.md');
assert.strictEqual(findAvailableNotePath('Video Summaries', 'My Video', exists), 'Video Summaries/My Video (2).md');
assert.strictEqual(findAvailableNotePath('Video Summaries', 'My Video', exists, 'Video Summaries/My Video.md'), 'Video Summaries/My Video.md');
assert.strictEqual(findAvailableNotePath('', 'Root Note', () => false), 'Root Note.md');
assert.strictEqual(findAvailableNotePath('/', 'Root Note', () => false), 'Root Note.md');
assert.strictEqual(findAvailableNotePath('Media', 'cover', () => false, undefined, 'jpg'), 'Media/cover.jpg');

// 31.4: Link inserted at the cursor, updated after rename, removed on failure
const sourceBefore = 'Watch this: https://youtu.be/dQw4w9WgXcQ\nMore notes below.';
const urlStart = sourceBefore.indexOf('https://');
const urlEnd = sourceBefore.indexOf('\n');
const placeholderLink = '[[YouTube Summary dQw4w9WgXcQ]]';

// With the URL selected, the URL is kept and the link goes after it; the cursor ends up after the link
const sourceEditor = createFakeEditor(sourceBefore, { selection: [urlStart, urlEnd] });
const linkPrefix = insertLinkAtCursor(sourceEditor, placeholderLink);
assert.strictEqual(linkPrefix, ' ');
assert.strictEqual(sourceEditor.getValue(), 'Watch this: https://youtu.be/dQw4w9WgXcQ [[YouTube Summary dQw4w9WgXcQ]]\nMore notes below.');
assert.strictEqual(sourceEditor.cursorOffset(), urlEnd + ` ${placeholderLink}`.length);
assert.strictEqual(sourceEditor.somethingSelected(), false);

// With nothing selected, the link goes at the cursor with no space
const plainEditor = createFakeEditor('Notes: ', { cursor: 7 });
assert.strictEqual(insertLinkAtCursor(plainEditor, placeholderLink), '');
assert.strictEqual(plainEditor.getValue(), `Notes: ${placeholderLink}`);

// The user keeps typing elsewhere in the note while the summary runs; the rename updates only the link
sourceEditor.replaceRange('\nA new line typed during summarization.', sourceEditor.offsetToPos(sourceEditor.getValue().length));
const sourceApp = createFakeApp({ files: { 'Source.md': sourceBefore }, openEditors: { 'Source.md': sourceEditor } });
const sourceNote = { path: 'Source.md' };
const renamedLink = '[[Never Gonna Give You Up]]';
assert.strictEqual(await replaceInNote(sourceApp, sourceNote, placeholderLink, renamedLink), true);
assert(sourceEditor.getValue().includes('https://youtu.be/dQw4w9WgXcQ [[Never Gonna Give You Up]]\n'));
assert(sourceEditor.getValue().endsWith('A new line typed during summarization.'));
// Nothing to do if Obsidian already updated the link itself
assert.strictEqual(await replaceInNote(sourceApp, sourceNote, placeholderLink, renamedLink), false);

// Failure cleanup removes exactly the inserted text
await replaceInNote(sourceApp, sourceNote, `${linkPrefix}${renamedLink}`, '');
assert.strictEqual(sourceEditor.getValue(), `${sourceBefore}\nA new line typed during summarization.`);

// 31.5: What the summary note ends up containing
const summaryFm = {
	title: 'T',
	video_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
	channel_name: 'C',
	channel_username: '',
	channel_url: 'https://www.youtube.com/@c',
	thumbnail: 'thumb',
	thumbnail_text: '',
	tags: ['new-tag'],
};
const fmBlock = buildFrontmatter(summaryFm);
// A new note's placeholder text, or a blank note, is replaced by frontmatter and body
assert.strictEqual(composeSummaryNoteContent('Summarizing https://youtu.be/x…\n', true, summaryFm, 'Body'), `${fmBlock}\n\nBody`);
assert.strictEqual(composeSummaryNoteContent('', false, summaryFm, 'Body'), `${fmBlock}\n\nBody`);
// Text typed into the blank note meanwhile is kept: the body is appended and the frontmatter added
assert.strictEqual(composeSummaryNoteContent('Typed meanwhile\n', false, summaryFm, 'Body'), `${fmBlock}\n\nTyped meanwhile\n\nBody`);
// An "Untitled" note's own tags are kept alongside the new ones
const mergedIntoTagged = composeSummaryNoteContent('---\ntags:\n  - mine\n---\n', false, summaryFm, 'Body');
assert(mergedIntoTagged.includes('tags:\n  - mine\n  - new-tag\n---'));
assert(mergedIntoTagged.includes('title: "T"'));
assert(mergedIntoTagged.trimEnd().endsWith('Body'));

console.log('✓ Video summary note placement, fallback folder paths, and source note link handling passed');

// Test 37: "Add description to video summary note" (## Description with YouTube timestamp links)
console.log('Testing add description to video summary note...');

const summaryNoteFm = '---\ntitle: "Video"\nvideo_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ"\nvideo_description: |-\n  Chapters\n  0:00 Intro\n  01:23 Setup\n---';
const summaryNoteBody = '![Thumbnail](https://img.youtube.com/vi/dQw4w9WgXcQ/maxresdefault.jpg)\n\n## Summary\n\nText\n\n## Key points\n\n- Point\n\n# Related\n\n- [[Media Library/Video]]';
const summaryNoteFull = `${summaryNoteFm}\n\n${summaryNoteBody}\n`;
const ytDescriptionBody = convertTimestampsToLinks('Chapters\n0:00 Intro\n01:23 Setup', 'dQw4w9WgXcQ', 'youtube');

// 37.1: Description timestamps become clickable standard YouTube links
assert(ytDescriptionBody.includes('[0:00](https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=0s) Intro'));
assert(ytDescriptionBody.includes('[01:23](https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=83s) Setup'));
assert(!ytDescriptionBody.includes('#t='));

// 37.2: Classified as a summary note (and Media Extended notes are not)
assert.strictEqual(getVideoNoteKind(summaryNoteFull, 'Video Summaries/Video.md', 'Media Library'), 'summary');
assert.strictEqual(getVideoNoteKind(meNoteBare, 'Media Library/Video.md', 'Media Library'), 'mediaExtended');

// 37.3: Inserted as ## Description before # Related (Media Extended link stays last)
const withSummaryDesc = upsertMarkdownSection(summaryNoteFull, 'Description', ytDescriptionBody, ['Related'], 2);
assert(withSummaryDesc.includes(`## Key points\n\n- Point\n\n## Description\n\n${ytDescriptionBody}\n\n# Related\n\n- [[Media Library/Video]]\n`));
assert(withSummaryDesc.startsWith(summaryNoteFm));

// 37.4: Appended at the end when there's no # Related
const noRelated = `${summaryNoteFm}\n\n## Summary\n\nText\n`;
assert.strictEqual(upsertMarkdownSection(noRelated, 'Description', 'D', ['Related'], 2), `${summaryNoteFm}\n\n## Summary\n\nText\n\n## Description\n\nD\n`);

// 37.5: Existing ## Description is detected and replaced in place; level-2 sections end at the next ## or #
assert.notStrictEqual(findMarkdownSection(withSummaryDesc, 'Description', 2), null);
assert.strictEqual(findMarkdownSection(withSummaryDesc, 'Description', 1), null);
const replacedSummaryDesc = upsertMarkdownSection(withSummaryDesc, 'Description', 'New', ['Related'], 2);
assert(replacedSummaryDesc.includes('## Description\n\nNew\n\n# Related'));
assert.strictEqual((replacedSummaryDesc.match(/^## Description$/gm) || []).length, 1);
const midDesc = `${summaryNoteFm}\n\n## Description\n\nOld\n\n### Sub\n\nx\n\n## Key points\n\n- P\n`;
const replacedMid = upsertMarkdownSection(midDesc, 'Description', 'New', ['Related'], 2);
assert(replacedMid.includes('## Description\n\nNew\n\n## Key points\n\n- P\n'));
assert(!replacedMid.includes('### Sub'));

// 37.6: Level-1 behavior unchanged — ## subsections belong to a # section
const level1WithSub = '# Description\n\nA\n\n## Links\n\n- x\n\n# Related\n\n- y';
assert.deepStrictEqual(findMarkdownSection(level1WithSub, 'Description'), { start: 0, end: 8 });

console.log('✓ Add description to video summary note passed');

// Test 41: The link to a new summary note is updated even when the source note's editor is unsaved
console.log('Testing summary link update against unsaved editor content...');

const unsavedLink = '[[YouTube Summary MdxaU0l3FzI]]';
const titledLink = '[[Some $1 Video Title]]';
const note = { path: 'Note.md' };

// 41.1: The link was just inserted, so it is in the editor but not yet on disk
const unsavedEditor = createFakeEditor(`Intro\n${unsavedLink}`);
const unsavedApp = createFakeApp({ files: { 'Note.md': 'Intro\n' }, openEditors: { 'Note.md': unsavedEditor } });
assert.strictEqual(await replaceInNote(unsavedApp, note, unsavedLink, titledLink), true);
assert.strictEqual(unsavedEditor.getValue(), `Intro\n${titledLink}`);
assert.strictEqual(unsavedApp.files['Note.md'], 'Intro\n'); // disk is left for the editor's own save

// 41.2: The note is no longer open: the saved file is changed ("$1" in the link is kept literally)
const closedApp = createFakeApp({ files: { 'Note.md': `Intro\n${unsavedLink}` } });
assert.strictEqual(await replaceInNote(closedApp, note, unsavedLink, titledLink), true);
assert.strictEqual(closedApp.files['Note.md'], `Intro\n${titledLink}`);

// 41.3: Another note open in an editor is never touched, and a link Obsidian already updated is a no-op
const otherEditor = createFakeEditor(unsavedLink);
const updatedApp = createFakeApp({ files: { 'Note.md': `Intro\n${titledLink}` }, openEditors: { 'Other.md': otherEditor } });
assert.strictEqual(await replaceInNote(updatedApp, note, unsavedLink, titledLink), false);
assert.strictEqual(otherEditor.getValue(), unsavedLink);
assert.strictEqual(updatedApp.files['Note.md'], `Intro\n${titledLink}`);

// 41.4: Failure cleanup removes the unsaved link the same way
const cleanupEditor = createFakeEditor(`https://youtu.be/MdxaU0l3FzI ${unsavedLink} tail`);
await replaceInNote(createFakeApp({ files: { 'Note.md': '' }, openEditors: { 'Note.md': cleanupEditor } }), note, ` ${unsavedLink}`, '');
assert.strictEqual(cleanupEditor.getValue(), 'https://youtu.be/MdxaU0l3FzI tail');

// 41.5: Both the rename and the cleanup go through replaceInNote, not vault.process on the source note
const mainSource = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
assert(mainSource.includes('await replaceInNote(this.app, sourceFile, oldLink, newLink);'));
assert(mainSource.includes("await replaceInNote(this.app, sourceFile, `${linkPrefix}${link}`, '');"));
assert(!/vault\.process\(sourceFile,/.test(mainSource));

console.log('✓ Summary link update against unsaved editor content passed');

// Test 60: A summary note regenerated from a Media Extended note keeps its own video_url
console.log('Testing the URL a regenerated summary note keeps...');
const { regeneratedNoteUrl } = await loadSource('src/utils/summaryNote.ts');
const regenVideoId = 'abc123def45';
const regenFallback = `https://www.youtube.com/watch?v=${regenVideoId}`;

// 60.1: The note's own YouTube URL for the same video is kept, in any of its forms
for (const own of [
	`https://youtu.be/${regenVideoId}`,
	`https://www.youtube.com/watch?v=${regenVideoId}&list=PLexample0001&t=42s`,
	`https://m.youtube.com/watch?v=${regenVideoId}`,
]) {
	assert.strictEqual(regeneratedNoteUrl(own, regenFallback, regenVideoId), own);
}
assert.strictEqual(regeneratedNoteUrl(`  https://youtu.be/${regenVideoId} `, regenFallback, regenVideoId), `https://youtu.be/${regenVideoId}`);

// 60.2: Anything else falls back to the URL the summary is regenerated from
for (const other of [undefined, null, 42, '', '   ', 'https://vimeo.com/76979871', 'https://youtu.be/zzzzzzzzzzz']) {
	assert.strictEqual(regeneratedNoteUrl(other, regenFallback, regenVideoId), regenFallback, String(other));
}

// 60.3: Regenerating reads the existing note's video_url and builds the note from it; a new note uses the Media Extended URL
assert(mainSource.includes('regeneratedNoteUrl(this.app.metadataCache.getFileCache(existing)?.frontmatter?.video_url, url, videoId)'));
assert(/const noteUrl = existing\s*\?\s*regeneratedNoteUrl\([^;]*?, url, videoId\)\s*:\s*url;/.test(mainSource));
assert(mainSource.includes('await this.buildSummaryNoteParts(transcript, noteUrl, thumbnailUrl, undefined, progress, describe)'));
assert(mainSource.includes("await this.youtubeService.fetchTranscript(url, 'en', this.settings.getYoutubeApiKey());"));

console.log('✓ URL a regenerated summary note keeps passed');

// Test 64: oneLineDescription() reads a note's one-line description to copy, and nothing else
console.log('Testing oneLineDescription...');
const { oneLineDescription } = await loadSource('src/utils/summaryNote.ts');
assert.strictEqual(oneLineDescription({ description: 'Explains HTTP caching' }, '---\ndescription: Explains HTTP caching\n---\n'), 'Explains HTTP caching');
assert.strictEqual(oneLineDescription({ description: 'Shows a melody: arranging' }, '---\ndescription: "Shows a melody: arranging"\n---\n'), 'Shows a melody: arranging');
assert.strictEqual(oneLineDescription({ description: '  Padded  ' }, '---\ndescription: "  Padded  "\n---\n'), 'Padded');
assert.strictEqual(oneLineDescription({ description: 'Old\ntext' }, '---\ndescription: |-\n  Old\n  text\n---\n'), undefined);
assert.strictEqual(oneLineDescription({ description: 'Old' }, '---\ndescription: |-\n  Old\n---\n'), undefined); // old form, even on one line
assert.strictEqual(oneLineDescription({ description: '' }, '---\ndescription: ""\n---\n'), undefined);
assert.strictEqual(oneLineDescription({ description: 'a\nb' }, '---\ndescription: "a\\nb"\n---\n'), undefined);
assert.strictEqual(oneLineDescription({ description: ['a'] }, '---\ndescription:\n  - a\n---\n'), undefined);
assert.strictEqual(oneLineDescription({ title: 'T' }, '---\ntitle: T\n---\n'), undefined);
assert.strictEqual(oneLineDescription(undefined, ''), undefined);

console.log('✓ oneLineDescription passed');

// Test 66: Summarizing into an empty note a template made: any properties, a placeholder or missing type
console.log('Testing summary targets for empty notes with template properties...');
const types66 = { noteType: 'Video Summary', placeholderType: 'New' };
const target66 = (content, name = 'Untitled', types = types66) => chooseSummaryTarget(content, name, types);

// 66.1: Frontmatter only, with the placeholder type, with and without status: draft → the note, type replaced
assert.deepStrictEqual(target66('---\ntype: New\n---\n'), { target: 'current-note', confirm: false, replaceType: true });
assert.deepStrictEqual(target66('---\ntype: New\nstatus: draft\n---\n'), { target: 'current-note', confirm: false, replaceType: true });
assert.deepStrictEqual(target66('---\ntype: "New"\n---\n'), { target: 'current-note', confirm: false, replaceType: true });

// 66.2: Missing or empty type → the note, type added; the summary's own type → the note, kept
assert.deepStrictEqual(target66('---\ntags: [inbox]\n---\n'), { target: 'current-note', confirm: false, replaceType: true });
assert.deepStrictEqual(target66('---\ntype:\n---\n'), { target: 'current-note', confirm: false, replaceType: true });
assert.deepStrictEqual(target66('---\ntype: Video Summary\n---\n'), { target: 'current-note', confirm: false, replaceType: false });

// 66.3: A real type of the user's own → blocked, with the value for the notice
assert.deepStrictEqual(target66('---\ntype: Reference\n---\n'), { target: 'blocked', type: 'Reference' });
assert.deepStrictEqual(target66('---\ntype: new\n---\n'), { target: 'blocked', type: 'new' }); // case-sensitive
assert.deepStrictEqual(target66('---\ntype:\n  - New\n---\n'), { target: 'blocked', type: '- New' });

// 66.4: Extra user keys don't matter; only the body does
assert.deepStrictEqual(target66('---\ntype: New\naliases: [Later]\nsource: book\ncreated: 2026-11-30\n---\n'), { target: 'current-note', confirm: false, replaceType: true });
assert.deepStrictEqual(target66('---\ntype: New\n---\n\nSome text'), { target: 'new-note' });
assert.deepStrictEqual(target66('---\ntype: Reference\n---\nSome text'), { target: 'new-note' }); // a note with a body is never blocked

// 66.5: Only a name starting with "Untitled" (any case) skips the confirmation
assert.strictEqual(target66('---\ntype: New\n---\n', 'untitled 2').confirm, false);
assert.strictEqual(target66('---\ntype: New\n---\n', 'Reading list').confirm, true);
assert.strictEqual(target66('', 'My Untitled idea').confirm, true);

// 66.6: A blank placeholder setting makes the placeholder an ordinary type; a blank note type keeps only untyped notes
assert.deepStrictEqual(target66('---\ntype: New\n---\n', 'Untitled', { noteType: 'Video Summary', placeholderType: '' }), { target: 'blocked', type: 'New' });
assert.deepStrictEqual(target66('---\ntags: [a]\n---\n', 'Untitled', { noteType: 'Video Summary', placeholderType: '' }).target, 'current-note');
assert.deepStrictEqual(target66('---\ntype: Video Summary\n---\n', 'Untitled', { noteType: '', placeholderType: 'New' }), { target: 'blocked', type: 'Video Summary' });
assert.deepStrictEqual(target66('---\ntype: New\n---\n', 'Untitled', { noteType: ' ', placeholderType: ' New ' }).target, 'current-note');

console.log('✓ Summary targets for empty notes with template properties passed');

// Test 67: The Summarizing… line shown in an existing note while its summary is generated
console.log('Testing the Summarizing placeholder in an existing note...');
const {
	summarizingPlaceholder,
	withSummarizingPlaceholder,
	withoutSummarizingPlaceholder,
} = await loadSource('src/utils/summaryNote.ts');
const url67 = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1s';
const line67 = `Summarizing ${url67}…`;
assert.strictEqual(summarizingPlaceholder(url67), line67);

// 67.1: Written after the frontmatter and a blank line, or alone when there's no frontmatter
const fm67 = '---\ntype: New\nstatus: draft\n---\n';
assert.strictEqual(withSummarizingPlaceholder(fm67, url67), `${fm67}\n${line67}\n`);
assert.strictEqual(withSummarizingPlaceholder('---\ntype: New\n---', url67), `---\ntype: New\n---\n\n${line67}\n`);
assert.strictEqual(withSummarizingPlaceholder('', url67), `${line67}\n`);
assert.strictEqual(withSummarizingPlaceholder('---\r\ntype: New\r\n---\r\n', url67), `---\r\ntype: New\r\n---\r\n\n${line67}\n`);

// 67.2: Removing it gives the note back exactly (a frontmatter block without a final line break gets one), and
// keeps text typed meanwhile
for (const original of [fm67, '', '---\r\ntype: New\r\n---\r\n', `${fm67}\n  \n`]) {
	assert.strictEqual(withoutSummarizingPlaceholder(withSummarizingPlaceholder(original, url67), url67), original);
}
assert.strictEqual(withoutSummarizingPlaceholder(withSummarizingPlaceholder('---\ntype: New\n---', url67), url67), '---\ntype: New\n---\n');
const typed67 = `${withSummarizingPlaceholder(fm67, url67)}My own note.\n`;
assert.strictEqual(withoutSummarizingPlaceholder(typed67, url67), `${fm67}My own note.\n`);
const typedAbove67 = `${fm67}Typed first.\n\n${line67}\n`;
assert.strictEqual(withoutSummarizingPlaceholder(typedAbove67, url67), `${fm67}Typed first.\n`);
// Another video's line and a note without the line are left alone
assert.strictEqual(withoutSummarizingPlaceholder(`${fm67}\nSummarizing https://youtu.be/other…\n`, url67), `${fm67}\nSummarizing https://youtu.be/other…\n`);
assert.strictEqual(withoutSummarizingPlaceholder(fm67, url67), fm67);

// 67.3: composeSummaryNoteContent never leaves the line in
const data67 = {
	title: 'Video', channel_name: 'C', channel_username: '@c', channel_url: 'https://www.youtube.com/@c',
	video_url: url67, thumbnail: 't.jpg', thumbnail_text: '', tags: ['music'],
};
const composed67 = composeSummaryNoteContent(withSummarizingPlaceholder(fm67, url67), false, data67, '## Summary\n\nText', {}, url67);
assert(!composed67.includes('Summarizing'));
assert(/\n---\n+## Summary\n\nText$/.test(composed67.trimEnd()));
assert(composed67.includes('\ntype: New\n'));
const composedTyped67 = composeSummaryNoteContent(typed67, false, data67, '## Summary\n\nText', {}, url67);
assert(!composedTyped67.includes('Summarizing'));
assert(composedTyped67.includes('---\nMy own note.\n\n## Summary\n\nText'));
const composedBare67 = composeSummaryNoteContent(withSummarizingPlaceholder('', url67), false, data67, '## Summary', {}, url67);
assert(composedBare67.startsWith('---\n') && !composedBare67.includes('Summarizing'));

console.log('✓ Summarizing placeholder in an existing note passed');

// Test 70: The summarize command asks before using a named empty note, and stops on a note with a type of its own
console.log('Testing the summarize command target checks...');
const { blockedSummaryTargetMessage, confirmSummaryTargetPrompt } = await loadSource('src/utils/summaryNote.ts');

// 70.1: The notice names the note's type and the accepted ones that aren't blank
assert.strictEqual(
	blockedSummaryTargetMessage('Reading list', 'Reference', { noteType: 'Video Summary', placeholderType: 'New' }),
	'"Reading list" has the type "Reference", not "New" or "Video Summary", so the summary wasn\'t written into it. Change its type, or summarize from another note.'
);
assert(blockedSummaryTargetMessage('Untitled', 'New', { noteType: 'Video Summary', placeholderType: '' }).includes('"New", not "Video Summary", so'));
assert(blockedSummaryTargetMessage('Untitled', 'Book', { noteType: ' ', placeholderType: '' }).includes('"Book", so'));

// 70.2: The confirmation mentions the rename only when the note will be renamed
assert.deepStrictEqual(confirmSummaryTargetPrompt('Reading list', true), {
	title: 'Write the summary into "Reading list"?',
	message: '"Reading list" has no text yet. The summary is written into it, and it\'s renamed to the video\'s title.',
});
assert.strictEqual(confirmSummaryTargetPrompt('Reading list', false).message, '"Reading list" has no text yet. The summary is written into it.');

// 70.3: summarizeVideo() decides the target before the run starts: a blocked note gets the notice, a named one the
// dialog, and declining returns before anything is written or created
const mainSource70 = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const summarize70 = mainSource70.slice(mainSource70.indexOf('private async summarizeVideo('), mainSource70.indexOf('private beginOperation('));
const at70 = (text) => {
	const index = summarize70.indexOf(text);
	assert(index >= 0, `summarizeVideo() should contain ${text}`);
	return index;
};
assert(at70('if (this.isProcessing)') < at70('chooseSummaryTarget('));
assert(at70('placeholderType: this.settings.getPlaceholderNoteType()') < at70('chooseSummaryTarget('));
assert(at70('chooseSummaryTarget(') < at70("target.target === 'blocked'"));
assert(at70("target.target === 'blocked'") < at70('blockedSummaryTargetMessage('));
assert(at70('blockedSummaryTargetMessage(') < at70('target.confirm'));
assert(at70('target.confirm') < at70("ConfirmModal.confirm(this.app, prompt.title, prompt.message, 'Use this note')"));
assert(at70("'Use this note'") < at70("this.beginOperation('Summarizing video')"));
assert(at70("this.beginOperation('Summarizing video')") < at70('this.createPendingSummaryNote('));
assert.match(summarize70, /blockedSummaryTargetMessage\([^;]*\);\s*return;/);
assert.match(summarize70, /'Use this note'\)\) \{\s*return;/);

console.log('✓ Summarize command target checks passed');

// Test 71: The empty note shows the run's progress, and is put back when the run fails
console.log('Testing progress in the empty note a summary goes into...');
const { editNote } = await loadSource('src/utils/summaryNote.ts');
const url71 = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
const note71 = { path: 'Untitled.md' };
const fm71 = '---\ntype: New\nstatus: draft\n---\n';

// 71.1: editNote changes an open note through its editor (unsaved edits included), leaving the cursor where it was
const editor71 = createFakeEditor(fm71, { cursor: 4 });
const app71 = createFakeApp({ files: { 'Untitled.md': '---\ntype: New\n---\n' }, openEditors: { 'Untitled.md': editor71 } });
await editNote(app71, note71, (content) => withSummarizingPlaceholder(content, url71));
assert.strictEqual(editor71.getValue(), `${fm71}\nSummarizing ${url71}…\n`);
assert.strictEqual(editor71.cursorOffset(), 4);
assert.strictEqual(app71.files['Untitled.md'], '---\ntype: New\n---\n'); // on disk: untouched, the editor saves it
await editNote(app71, note71, (content) => withoutSummarizingPlaceholder(content, url71));
assert.strictEqual(editor71.getValue(), fm71);
await editNote(app71, note71, (content) => content); // no change, no edit
assert.strictEqual(editor71.getValue(), fm71);

// 71.2: A note that isn't open is changed on disk
const closedApp71 = createFakeApp({ files: { 'Untitled.md': fm71 } });
await editNote(closedApp71, note71, (content) => withSummarizingPlaceholder(content, url71));
assert.strictEqual(closedApp71.files['Untitled.md'], `${fm71}\nSummarizing ${url71}…\n`);

// 71.3: summarizeVideo() writes the line before fetching, renames the note as soon as the title is known, writes with
// the placeholder type replaced and status: draft removed, and puts the note back after a failure
const at71 = (text) => {
	const index = summarize70.indexOf(text);
	assert(index >= 0, `summarizeVideo() should contain ${text}`);
	return index;
};
assert(at71('filledNote = { file: sourceFile, originalPath: sourceFile.path, replaceType: target.replaceType };')
	< at71('await editNote(this.app, sourceFile, (current) => withSummarizingPlaceholder(current, url));'));
assert(at71('withSummarizingPlaceholder(current, url)') < at71('this.youtubeService.fetchTranscript('));
assert(at71('this.youtubeService.fetchTranscript(') < at71('} else if (this.settings.getSetNoteTitleFromVideo()) {'));
assert(at71('await this.setNoteTitle(targetFile, transcript.title);') < at71('this.buildSummaryNoteParts('));
assert.strictEqual(summarize70.split('this.setNoteTitle(').length - 1, 1);
assert(summarize70.includes('{ ...typeOptions, overwriteType: typeOptions.overwriteType || filledNote.replaceType, removeDraftStatus: true }'));
assert.match(summarize70, /if \(filledNote && !succeeded\) \{\s*await this\.restoreFilledSummaryNote\(filledNote, url\);/);
const restore71 = mainSource70.slice(mainSource70.indexOf('private async restoreFilledSummaryNote('), mainSource70.indexOf('private beginOperation('));
assert(restore71.includes('await editNote(this.app, filled.file, (current) => withoutSummarizingPlaceholder(current, url));'));
assert.match(restore71, /filled\.file\.path !== filled\.originalPath && !this\.app\.vault\.getAbstractFileByPath\(filled\.originalPath\)/);
assert(restore71.includes('await this.app.fileManager.renameFile(filled.file, filled.originalPath);'));
// A new note in the video summaries folder starts with the same line
assert(mainSource70.includes('await this.app.vault.create(path, `${summarizingPlaceholder(url)}\\n`);'));

console.log('✓ Progress in the empty note a summary goes into passed');
