import { App, Editor, EditorPosition, MarkdownView, TFile } from 'obsidian';
import { NoteTypeOverwrite, PlaylistInfo, TranscriptResponse } from '../types';
import {
	buildFrontmatter,
	convertTimestampsToLinks,
	extractVideoIdFromUrl,
	formatTranscript,
	FrontmatterData,
	FrontmatterOptions,
	hasEmptyNoteBody,
	hasLegacyDescription,
	readFrontmatterType,
	updateNoteContentWithFrontmatter,
} from './frontmatter';
import { isYouTubeVideoUrl } from './videoPlatform';

/**
 * Rendering and placement decisions for video summary notes, kept apart from the plugin class so they can be
 * tested without Obsidian. The plugin gathers the inputs (settings, vault state, the editor) and does the
 * writing; these functions decide what is written and where.
 */

/**
 * Builds the line under a summary's thumbnail: the channel, a link to the video, and (when the video is part
 * of a creator playlist) a link to the playlist with the video's position in it.
 */
export function buildVideoMetaLine(
	author: string,
	channelUrl: string,
	videoUrl: string,
	playlist?: Pick<PlaylistInfo, 'title' | 'url' | 'index' | 'count'> | null
): string {
	let line = `👤 [${author}](${channelUrl})  🔗 [Watch video](${videoUrl})`;
	if (playlist) {
		let label = playlist.title ?? 'Playlist';
		if (typeof playlist.index === 'number' && typeof playlist.count === 'number') {
			label += ` (${playlist.index}/${playlist.count})`;
		} else if (typeof playlist.index === 'number') {
			label += ` (#${playlist.index})`;
		}
		line += `  📋 [Playlist: ${label}](${playlist.url})`;
	}
	return line;
}

/** Inputs to {@link buildSummaryBody}. */
export interface SummaryBodyOptions {
	transcript: Pick<TranscriptResponse, 'title' | 'author' | 'channelUrl' | 'videoId' | 'lines' | 'playlist'>;
	thumbnailUrl: string;
	/** The video link shown in the note (the URL the user gave, which may carry playlist parameters) */
	videoUrl: string;
	/** The AI summary; left out for a transcript-only note */
	summary?: string;
	inlineTags?: string[];
	/** The *Include title in note body* setting */
	includeTitle?: boolean;
	/** The *Dump transcript in summary* setting; a transcript-only note always includes it */
	includeTranscript?: boolean;
	/** The *Discover playlist from creator* setting */
	showPlaylist?: boolean;
}

/**
 * Builds the body of a video summary note: optional title heading, thumbnail, the meta line (and inline tags),
 * then the AI summary with its timestamps linked to the video and/or the timestamped transcript.
 * The description stays in frontmatter; "Add description to video summary note" adds it to the body.
 */
export function buildSummaryBody(options: SummaryBodyOptions): string {
	const { transcript } = options;
	const metaLines = [
		buildVideoMetaLine(transcript.author, transcript.channelUrl, options.videoUrl, options.showPlaylist ? transcript.playlist : undefined),
	];
	if (options.inlineTags && options.inlineTags.length > 0) {
		metaLines.push(`**Tags:** ${options.inlineTags.map((tag) => `#${tag}`).join(' ')}`);
	}

	const parts: string[] = [];
	if (options.includeTitle && transcript.title) {
		parts.push(`# ${transcript.title}`);
	}
	parts.push(`![Thumbnail](${options.thumbnailUrl})`, metaLines.join('\n\n'));

	const transcriptOnly = options.summary === undefined;
	if (!transcriptOnly) {
		// Link any timestamps the AI included to the video in standard YouTube format
		parts.push(convertTimestampsToLinks(options.summary as string, transcript.videoId, 'youtube'));
	}

	// A transcript-only note always has its Transcript section; a summary adds it only when it has lines
	if (transcriptOnly || (options.includeTranscript && transcript.lines && transcript.lines.length > 0)) {
		const formatted = formatTranscript(transcript.lines, transcript.videoId, { format: 'youtube' });
		parts.push(`## Transcript\n\n${formatted}`);
	}

	return parts.join('\n\n');
}

/**
 * Normalizes a folder setting into a vault folder path (forward slashes, no leading or trailing slash),
 * using `fallback` when the setting is empty.
 */
export function normalizeFolderSetting(value: string | undefined | null, fallback: string): string {
	return (value ?? '').trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '') || fallback;
}

/**
 * The URL a regenerated summary note is written with. The note keeps its own `video_url` when it's a YouTube URL
 * for the same video, because it may be a short link or carry playlist or time parameters the user chose, as
 * *Refresh video metadata* also keeps it. Otherwise the URL the summary is regenerated from is used.
 * @param existingVideoUrl - The note's `video_url` frontmatter value, as Obsidian parsed it (any type).
 * @param fallbackUrl - The URL the summary is regenerated from, e.g. the Media Extended note's video.
 * @param videoId - The video being summarized.
 */
export function regeneratedNoteUrl(existingVideoUrl: unknown, fallbackUrl: string, videoId: string): string {
	const existing = typeof existingVideoUrl === 'string' ? existingVideoUrl.trim() : '';
	return existing && isYouTubeVideoUrl(existing) && extractVideoIdFromUrl(existing) === videoId ? existing : fallbackUrl;
}

/**
 * Decides whether a `type` a note already has is replaced with the *Note type* setting's value.
 * @param mode - The *Replace existing note type* setting.
 * @param filePath - The note's vault path, or `undefined` when it isn't known (then only `always` replaces).
 * @param summaryFolder - The video summaries folder (see `normalizeFolderSetting()`).
 * @returns For `summaryFolder`, true only when the note is in that folder or one of its subfolders.
 */
export function shouldOverwriteNoteType(mode: NoteTypeOverwrite, filePath: string | undefined, summaryFolder: string): boolean {
	if (mode === 'always') {
		return true;
	}
	if (mode === 'never' || filePath === undefined) {
		return false;
	}
	const folder = normalizeFolderSetting(summaryFolder, '');
	const path = filePath.replace(/\\/g, '/').replace(/^\/+/, '');
	// The trailing slash keeps a sibling such as "Video Summaries 2" from matching "Video Summaries"
	return folder === '' || path.startsWith(`${folder}/`);
}

/**
 * Where a new summary goes (see `chooseSummaryTarget()`):
 * - `new-note`: a new note in the video summaries folder, linked from the cursor;
 * - `blocked`: nowhere, because the empty note it was started from already has a `type` of its own;
 * - `current-note`: the empty note it was started from. `confirm` asks the user first, and `replaceType` replaces
 *   the note's `type` with the *Note type* value.
 */
export type SummaryTarget =
	| { target: 'new-note' }
	| { target: 'blocked'; type: string }
	| { target: 'current-note'; confirm: boolean; replaceType: boolean };

/**
 * Decides where a new summary goes. A note with nothing after its frontmatter receives it, whatever properties a
 * template gave it, unless its `type` is something other than a placeholder or the summary's own type: such a note
 * was made for something else, so the run is stopped instead of overwriting the user's choice. A note with a body,
 * or no note at all, gets a new note.
 * @param content - The text of the note the command ran in.
 * @param sourceBasename - That note's basename, or `null` when there is none.
 * @param types - The *Note type* value, and the *Placeholder note type* that new notes get from a template before
 * they're given a real one. Either may be blank.
 */
export function chooseSummaryTarget(
	content: string,
	sourceBasename: string | null,
	types: { noteType: string; placeholderType: string }
): SummaryTarget {
	if (sourceBasename === null || !hasEmptyNoteBody(content)) {
		return { target: 'new-note' };
	}

	const type = readFrontmatterType(content);
	const placeholderType = types.placeholderType.trim();
	const untyped = type === undefined || type === '' || (placeholderType !== '' && type === placeholderType);
	if (!untyped && type !== types.noteType.trim()) {
		return { target: 'blocked', type };
	}

	// A new note's default name needs no confirmation; any other name may be a note the user meant to keep for something else
	return { target: 'current-note', confirm: !/^untitled/i.test(sourceBasename.trim()), replaceType: untyped };
}

/**
 * The notice shown when the summarizer won't write into an empty note because the note's `type` is its own.
 * @param noteName - The note's basename.
 * @param type - The note's `type`, as `chooseSummaryTarget()` returned it.
 * @param types - The *Note type* and *Placeholder note type* values; only the non-blank ones are named as accepted.
 */
export function blockedSummaryTargetMessage(noteName: string, type: string, types: { noteType: string; placeholderType: string }): string {
	const accepted = [types.placeholderType.trim(), types.noteType.trim()].filter(Boolean).map((value) => `"${value}"`);
	const expected = accepted.length > 0 ? `, not ${accepted.join(' or ')}` : '';
	return `"${noteName}" has the type "${type}"${expected}, so the summary wasn't written into it. Change its type, or summarize from another note.`;
}

/**
 * The question asked before writing a summary into an empty note whose name isn't a new note's default.
 * @param noteName - The note's basename.
 * @param renames - Whether *Set note title from video* will rename the note.
 * @returns The dialog's title and message.
 */
export function confirmSummaryTargetPrompt(noteName: string, renames: boolean): { title: string; message: string } {
	return {
		title: `Write the summary into "${noteName}"?`,
		message: renames
			? `"${noteName}" has no text yet. The summary is written into it, and it's renamed to the video's title.`
			: `"${noteName}" has no text yet. The summary is written into it.`,
	};
}

/**
 * Returns a vault path for `baseName` in `folderPath` that doesn't collide with an existing file, appending
 * " (1)", " (2)", ... as needed. `currentPath` counts as free, so renaming a note onto its own path is a no-op.
 * @param exists - Whether a file already exists at a vault path.
 */
export function findAvailableNotePath(
	folderPath: string,
	baseName: string,
	exists: (path: string) => boolean,
	currentPath?: string,
	extension = 'md'
): string {
	const parentDir = folderPath && folderPath !== '/' ? `${folderPath}/` : '';
	let targetPath = `${parentDir}${baseName}.${extension}`;
	let counter = 1;
	while (exists(targetPath) && targetPath !== currentPath) {
		targetPath = `${parentDir}${baseName} (${counter}).${extension}`;
		counter++;
	}
	return targetPath;
}

/**
 * The line a note shows while its summary is generated.
 * @param url - The video being summarized.
 */
export function summarizingPlaceholder(url: string): string {
	return `Summarizing ${url}…`;
}

/**
 * Puts the `Summarizing…` line in a note the summary will be written into, after its frontmatter and a blank line,
 * so the note shows what it's waiting for. `withoutSummarizingPlaceholder()` undoes it exactly.
 * @param content - The note's text; its body is empty, apart from whitespace.
 * @param url - The video being summarized.
 */
export function withSummarizingPlaceholder(content: string, url: string): string {
	const frontmatter = content.match(/^---\r?\n(?:[\s\S]*?\r?\n)?---[ \t]*(?:\r?\n|$)/)?.[0];
	if (frontmatter === undefined) {
		return `${summarizingPlaceholder(url)}\n${content}`;
	}
	const separator = /\n$/.test(frontmatter) ? '' : '\n';
	return `${frontmatter}${separator}\n${summarizingPlaceholder(url)}\n${content.slice(frontmatter.length)}`;
}

/**
 * Removes the `Summarizing…` line `withSummarizingPlaceholder()` added, with the blank line before it, and leaves
 * everything else, including text the user typed while the summary ran.
 * @param content - The note's current text.
 * @param url - The video being summarized.
 */
export function withoutSummarizingPlaceholder(content: string, url: string): string {
	const line = summarizingPlaceholder(url).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	const afterBlankLine = new RegExp(`(\\r?\\n)\\r?\\n${line}[ \\t]*(?:\\r?\\n|$)`);
	if (afterBlankLine.test(content)) {
		return content.replace(afterBlankLine, '$1');
	}
	return content.replace(new RegExp(`^${line}[ \\t]*(?:\\r?\\n|$)`, 'm'), '');
}

/**
 * The content a summary note ends up with. A new note, or an empty one, gets the frontmatter and body. An empty
 * note with frontmatter, or one the user typed into while the summary ran, keeps what it has: the body is appended
 * and the frontmatter merged in, so the note's own properties are kept and its tags merged with the new ones.
 * @param current - The note's content just before writing.
 * @param isNewNote - Whether the note was created for this summary (its placeholder text is replaced).
 * @param options - How the merge treats properties the note already has, such as its `type`.
 * @param placeholderUrl - The video URL of the `Summarizing…` line put in an existing note, removed before writing.
 */
export function composeSummaryNoteContent(
	current: string,
	isNewNote: boolean,
	fmData: FrontmatterData,
	body: string,
	options?: FrontmatterOptions,
	placeholderUrl?: string
): string {
	const existing = placeholderUrl === undefined ? current : withoutSummarizingPlaceholder(current, placeholderUrl);
	return isNewNote || existing.trim() === ''
		? `${buildFrontmatter(fmData)}\n\n${body}`
		: updateNoteContentWithFrontmatter(`${existing.trimEnd()}\n\n${body}`, fmData, options);
}

/** The editor methods the insertion helpers use (a subset of Obsidian's `Editor`). */
type InsertionEditor = Pick<Editor, 'replaceRange' | 'setCursor' | 'offsetToPos' | 'posToOffset'>;

/** Inserts `text` at `position` and puts the cursor right after it. */
export function insertTextAt(editor: InsertionEditor, position: EditorPosition, text: string): void {
	editor.replaceRange(text, position);
	editor.setCursor(editor.offsetToPos(editor.posToOffset(position) + text.length));
}

/**
 * Inserts a link to a new summary note at the cursor. When text is selected (typically the video URL the
 * command ran on), the selection is kept and the link goes after it, separated by a space.
 * @returns The text put in front of the link (`' '` or `''`), so the exact insertion can be removed later.
 */
export function insertLinkAtCursor(editor: InsertionEditor & Pick<Editor, 'somethingSelected' | 'getCursor'>, link: string): string {
	const linkPrefix = editor.somethingSelected() ? ' ' : '';
	insertTextAt(editor, editor.getCursor('to'), `${linkPrefix}${link}`);
	return linkPrefix;
}

/**
 * Returns a note's one-line OKF `description`, to copy into the video's other note instead of asking the AI model
 * for one: the trimmed `description` when it's a non-empty, single-line string and not the video's own text in the
 * form older plugin versions wrote (see `hasLegacyDescription()`).
 * @param frontmatter - The note's parsed frontmatter, as Obsidian's metadata cache gives it.
 * @param content - The note's full text, used to tell an old-form `description` from a one-line one.
 * @returns The description, or `undefined` when the note has no one-line description.
 */
export function oneLineDescription(frontmatter: Record<string, unknown> | undefined | null, content: string): string | undefined {
	const value = frontmatter?.description;
	if (typeof value !== 'string' || /[\r\n]/.test(value.trim()) || hasLegacyDescription(content)) {
		return undefined;
	}
	return value.trim() || undefined;
}

/**
 * Returns a note's video description from its frontmatter: `video_description`, or `description` for notes
 * written before the property was renamed (summary notes before 1.23.0, Media Extended notes before 1.26.0).
 * `description` is used only when it's in the form the plugin wrote (see `hasLegacyDescription()`), so a one-line
 * summary another tool put there is never taken for the YouTube description.
 * Returns `undefined` when neither applies.
 * @param frontmatter - The note's parsed frontmatter, as Obsidian's metadata cache gives it.
 * @param content - The note's full text, used to tell the plugin's `description` from other tools' ones.
 */
export function frontmatterVideoDescription(frontmatter: Record<string, unknown> | undefined | null, content: string): string | undefined {
	if (typeof frontmatter?.video_description === 'string') {
		return frontmatter.video_description;
	}
	return typeof frontmatter?.description === 'string' && hasLegacyDescription(content) ? frontmatter.description : undefined;
}

/**
 * Returns the frontmatter description to copy into a note body, or `null` when the description should be
 * fetched from YouTube instead: the setting is off, or the frontmatter has no non-empty description.
 * @param useFrontmatter - The *Use frontmatter description when adding description to body* setting.
 */
export function frontmatterDescriptionToUse(useFrontmatter: boolean, frontmatterDescription: unknown): string | null {
	return useFrontmatter && typeof frontmatterDescription === 'string' && frontmatterDescription.trim()
		? frontmatterDescription
		: null;
}

/**
 * Changes a note's whole text with `edit`. A note that is open in an editor is changed through that editor, for the
 * same reason as `replaceInNote()`, and only the changed part is replaced, so the cursor elsewhere stays put.
 * @param edit - Returns the note's new text from its current text.
 */
export async function editNote(app: Pick<App, 'workspace' | 'vault'>, file: TFile, edit: (content: string) => string): Promise<void> {
	for (const leaf of app.workspace.getLeavesOfType('markdown')) {
		const view = leaf.view;
		if (!(view instanceof MarkdownView) || view.file?.path !== file.path) {
			continue;
		}
		const editor = view.editor;
		const before = editor.getValue();
		const after = edit(before);
		if (after === before) {
			return;
		}
		let start = 0;
		while (start < before.length && start < after.length && before[start] === after[start]) {
			start++;
		}
		let end = 0;
		while (end < before.length - start && end < after.length - start
			&& before[before.length - 1 - end] === after[after.length - 1 - end]) {
			end++;
		}
		editor.replaceRange(after.slice(start, after.length - end), editor.offsetToPos(start), editor.offsetToPos(before.length - end));
		return;
	}

	await app.vault.process(file, edit);
}

/**
 * Replaces the first occurrence of `search` in a note and returns whether it was found.
 * A note that is open in an editor is changed through that editor: its latest edits may not be saved
 * yet, and vault.process() only sees what is on disk.
 */
export async function replaceInNote(
	app: Pick<App, 'workspace' | 'vault'>,
	file: TFile,
	search: string,
	replacement: string
): Promise<boolean> {
	for (const leaf of app.workspace.getLeavesOfType('markdown')) {
		const view = leaf.view;
		if (!(view instanceof MarkdownView) || view.file?.path !== file.path) {
			continue;
		}
		const editor = view.editor;
		const index = editor.getValue().indexOf(search);
		if (index !== -1) {
			editor.replaceRange(replacement, editor.offsetToPos(index), editor.offsetToPos(index + search.length));
			return true;
		}
	}

	let found = false;
	await app.vault.process(file, (content) => {
		found = content.includes(search);
		return content.replace(search, () => replacement);
	});
	return found;
}
