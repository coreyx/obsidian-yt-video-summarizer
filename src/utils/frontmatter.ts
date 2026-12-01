import { Editor } from 'obsidian';
import { TranscriptLine } from '../types';
import { formatLocalDateTimeWithOffset, isFrontmatterDateValue, parseLocalDateTime } from './dateTime';
import { isYouTubeVideoUrl, videoHost, videoPlatform } from './videoPlatform';

export interface FrontmatterData {
	/**
	 * The note's kind, from the *Note type* setting (e.g. `Video Summary`), written as the first property. Left out
	 * when the setting is blank.
	 */
	type?: string;
	title: string;
	video_url: string;
	/** The `video_url` hostname without the port or a leading `www.` (see `videoHost()`) */
	host?: string;
	/** The video's platform, grouping its hosts: `youtube` for every YouTube host (see `videoPlatform()`) */
	platform?: string;
	channel_name: string;
	channel_username: string;
	channel_url: string;
	thumbnail: string;
	thumbnail_text: string;
	/** The YouTube video description, written as `video_description` (older notes have it as `description`) */
	video_description?: string;
	/** Up to three AI-inferred subject areas (Title Case). Left out when none were inferred. */
	topic?: string[];
	tags?: string[];
	duration?: number;
	published_at?: string;
	view_count?: number;
	like_count?: number;
	aspect_ratio?: string;
	playlist_title?: string;
	playlist_url?: string;
	playlist_id?: string;
	playlist_index?: number;
	playlist_count?: number;
	/**
	 * Local date and time the note was summarized and saved (`YYYY-MM-DDTHH:mm:ss`). Written once: a note that
	 * already has `created` keeps its value. Left out by commands that only refresh metadata.
	 */
	created?: string;
	/**
	 * OKF `description`: a one-line summary of what the video covers, from a separate AI request. Not the YouTube
	 * description (that's `video_description`). Written after `type`; left out when unset or blank.
	 */
	description?: string;
	/** OKF `resource`: the video's URL, the same as `video_url`, written on the line after it. */
	resource?: string;
	/**
	 * OKF `generated`: when the note was made (`at`, a local date and time with the UTC offset, the same moment as
	 * `created`). Written as a mapping after `created`, with `by` set to `OKF_GENERATED_BY`.
	 */
	generated?: { at: string };
}

/** The OKF `generated.by` value: which tool made the note */
export const OKF_GENERATED_BY = 'tool:video-summarizer';

/**
 * How `mergeFrontmatter()` treats properties the note already has.
 */
export interface FrontmatterOptions {
	/** Keep the note's tags as they are instead of merging in `data.tags`. */
	excludeTags?: boolean;
	/**
	 * Replace a `type` the note already has with `data.type`. Off by default, so a `type` set by hand is kept and
	 * `type` is only added to notes without one.
	 */
	overwriteType?: boolean;
	/**
	 * Drop a `status` whose value is `draft`. Used when a summary is written into an empty note: a template's
	 * `status: draft` marks a note still waiting for content, which it no longer is. Any other `status` is kept.
	 */
	removeDraftStatus?: boolean;
}

/**
 * Checkbox properties every video summary note starts with, for the user to tick.
 * They are written as `false` and never overwritten once a note has them.
 */
export const USER_FLAG_KEYS = ['watch_later', 'favorite'];

/**
 * Maps fetched video metadata to the video stats frontmatter properties.
 */
export function videoStatsFrontmatter(metadata: {
	duration?: number;
	publishedAt?: string;
	viewCount?: number;
	likeCount?: number;
	aspectRatio?: string;
}): Pick<FrontmatterData, 'duration' | 'published_at' | 'view_count' | 'like_count' | 'aspect_ratio'> {
	return {
		duration: metadata.duration,
		published_at: metadata.publishedAt,
		view_count: metadata.viewCount,
		like_count: metadata.likeCount,
		aspect_ratio: metadata.aspectRatio,
	};
}

/**
 * Maps a note's video URL to its `host` and `platform` properties, leaving out whichever can't be worked out.
 */
export function videoSourceFrontmatter(url: string): Pick<FrontmatterData, 'host' | 'platform'> {
	const host = videoHost(url);
	const platform = videoPlatform(host);
	return {
		...(host ? { host } : {}),
		...(platform ? { platform } : {}),
	};
}

/**
 * Builds the video stats frontmatter lines (duration, published_at, view_count, like_count, aspect_ratio)
 * for the values that are available, keyed by property name. Uses the same formats as Media Extended notes
 * (duration in seconds, unquoted local date and time like 2009-10-24T23:57:33 or a bare YYYY-MM-DD date when
 * YouTube gave no time, aspect ratio like "16 / 9").
 */
function buildVideoStatsLines(data: FrontmatterData): Record<string, string> {
	const lines: Record<string, string> = {};
	if (typeof data.duration === 'number' && data.duration > 0) {
		lines['duration'] = `duration: ${Math.round(data.duration)}`;
	}
	if (data.published_at && isFrontmatterDateValue(data.published_at)) {
		lines['published_at'] = `published_at: ${data.published_at}`;
	}
	if (typeof data.view_count === 'number' && !isNaN(data.view_count)) {
		lines['view_count'] = `view_count: ${data.view_count}`;
	}
	if (typeof data.like_count === 'number' && !isNaN(data.like_count)) {
		lines['like_count'] = `like_count: ${data.like_count}`;
	}
	if (data.aspect_ratio && /^\d+ \/ \d+$/.test(data.aspect_ratio)) {
		lines['aspect_ratio'] = `aspect_ratio: ${data.aspect_ratio}`;
	}
	return lines;
}

/**
 * Formats a string as a plain YAML value (a list item or a property value), quoting it only when YAML would
 * otherwise read it as something other than plain text (e.g. a colon, a leading dash, or a value like `true` or `2024`).
 */
function yamlListValue(value: string): string {
	const needsQuotes = /[:#[\]{},&*!|>'"%@`]/.test(value)
		|| /^[-?\s]|\s$/.test(value)
		|| /^(?:true|false|yes|no|on|off|null|~|[-+.\d]+)$/i.test(value);
	return needsQuotes ? JSON.stringify(value) : value;
}

/**
 * Builds the `topic` list lines, or none when there are no topics. Duplicates (case-insensitive) are dropped.
 */
function buildTopicLines(topics: string[] | undefined): string[] {
	const seen = new Set<string>();
	const unique = (topics ?? [])
		.map((topic) => (typeof topic === 'string' ? topic.trim() : ''))
		.filter((topic) => {
			const key = topic.toLowerCase();
			if (!topic || seen.has(key)) return false;
			seen.add(key);
			return true;
		});
	return unique.length > 0 ? ['topic:', ...unique.map((topic) => `  - ${yamlListValue(topic)}`)] : [];
}

/**
 * Builds the `type` line from the trimmed `data.type`, unquoted unless YAML needs quotes, or `undefined` when
 * it's unset or blank.
 */
function buildTypeLine(data: Pick<FrontmatterData, 'type'>): string | undefined {
	const type = typeof data.type === 'string' ? data.type.trim() : '';
	return type ? `type: ${yamlListValue(type)}` : undefined;
}

/**
 * Builds the `host` and `platform` frontmatter lines, keyed by property, leaving out whichever is unset.
 */
function buildVideoSourceLines(data: Pick<FrontmatterData, 'host' | 'platform'>): Record<string, string> {
	const lines: Record<string, string> = {};
	if (data.host) {
		lines['host'] = `host: ${JSON.stringify(data.host)}`;
	}
	if (data.platform) {
		lines['platform'] = `platform: ${JSON.stringify(data.platform)}`;
	}
	return lines;
}

/**
 * Builds the OKF `description` line from the trimmed value, quoted only when YAML needs it, or nothing for an
 * unset or blank value. Line breaks are joined with spaces so the value stays on one line.
 */
function buildDescriptionLine(data: Pick<FrontmatterData, 'description'>): string | undefined {
	const description = typeof data.description === 'string' ? data.description.replace(/\s+/g, ' ').trim() : '';
	return description ? `description: ${yamlListValue(description)}` : undefined;
}

/**
 * Builds the OKF `resource` line, or nothing when it's unset or blank.
 */
function buildResourceLine(data: Pick<FrontmatterData, 'resource'>): string | undefined {
	const resource = typeof data.resource === 'string' ? data.resource.trim() : '';
	return resource ? `resource: ${JSON.stringify(resource)}` : undefined;
}

/**
 * Builds the OKF `generated` mapping lines (`by` and `at`), or none when `at` is unset or blank.
 * @param at - The local date and time with the UTC offset, e.g. `2026-01-15T09:30:00-08:00`.
 */
function buildGeneratedLines(at: string | undefined): string[] {
	const value = typeof at === 'string' ? at.trim() : '';
	return value ? ['generated:', `  by: ${OKF_GENERATED_BY}`, `  at: ${JSON.stringify(value)}`] : [];
}

/**
 * Inserts lines right after a top-level property, past its indented or list lines if it has a block value.
 * @returns Whether the property was found (nothing is inserted when it wasn't).
 */
function insertAfterKey(lines: string[], key: string, toInsert: string[]): boolean {
	const index = lines.findIndex((line) => line.startsWith(`${key}:`));
	if (index === -1) {
		return false;
	}
	let end = index + 1;
	while (end < lines.length && (/^\s+\S/.test(lines[end]) || /^-(\s|$)/.test(lines[end]))) {
		end++;
	}
	lines.splice(end, 0, ...toInsert);
	return true;
}

/**
 * Builds a YAML frontmatter string from structured metadata.
 */
export function buildFrontmatter(data: FrontmatterData): string {
	const lines: string[] = ['---'];
	const typeLine = buildTypeLine(data);
	if (typeLine) {
		lines.push(typeLine);
	}
	const descriptionLine = buildDescriptionLine(data);
	if (descriptionLine) {
		lines.push(descriptionLine);
	}
	lines.push(`title: ${JSON.stringify(data.title)}`);
	lines.push(`video_url: ${JSON.stringify(data.video_url)}`);
	const resourceLine = buildResourceLine(data);
	if (resourceLine) {
		lines.push(resourceLine);
	}
	lines.push(...Object.values(buildVideoSourceLines(data)));
	lines.push(`channel_name: ${JSON.stringify(data.channel_name)}`);
	lines.push(`channel_username: ${JSON.stringify(data.channel_username || '')}`);
	lines.push(`channel_url: ${JSON.stringify(data.channel_url)}`);
	lines.push(`thumbnail: ${JSON.stringify(data.thumbnail)}`);
	lines.push(`thumbnail_text: ${JSON.stringify(data.thumbnail_text || '')}`);
	lines.push(...Object.values(buildVideoStatsLines(data)));

	if (data.playlist_title) {
		lines.push(`playlist_title: ${JSON.stringify(data.playlist_title)}`);
	}
	if (data.playlist_url) {
		lines.push(`playlist_url: ${JSON.stringify(data.playlist_url)}`);
	}
	if (data.playlist_id) {
		lines.push(`playlist_id: ${JSON.stringify(data.playlist_id)}`);
	}
	if (typeof data.playlist_index === 'number') {
		lines.push(`playlist_index: ${data.playlist_index}`);
	}
	if (typeof data.playlist_count === 'number') {
		lines.push(`playlist_count: ${data.playlist_count}`);
	}

	if (data.created && isFrontmatterDateValue(data.created)) {
		lines.push(`created: ${data.created}`);
	}
	lines.push(...buildGeneratedLines(data.generated?.at));

	for (const key of USER_FLAG_KEYS) {
		lines.push(`${key}: false`);
	}

	if (data.video_description !== undefined && data.video_description !== null) {
		lines.push(...buildVideoDescriptionLines(data.video_description));
	}

	lines.push(...buildTopicLines(data.topic));

	if (data.tags && data.tags.length > 0) {
		lines.push('tags:');
		for (const tag of deduplicateTags(data.tags)) {
			lines.push(`  - ${tag}`);
		}
	}

	lines.push('---');
	return lines.join('\n');
}

/**
 * Builds the `video_description` lines: a `|-` block with the description's lines indented, or `""` when it's blank.
 */
function buildVideoDescriptionLines(description: string): string[] {
	if (!description.trim()) {
		return ['video_description: ""'];
	}
	const descLines = description.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
	return ['video_description: |-', ...descLines.map((dLine) => (dLine.trim().length > 0 ? `  ${dLine}` : ''))];
}

/**
 * Tells whether the text after `description:` on a summary note's key line is in a form plugin versions before
 * 1.23.0 wrote for the YouTube description: a block scalar (`|-` and its variants) or an empty value. Those are the
 * only forms they wrote, so any other value, such as a one-line summary added by another tool, isn't the old property.
 * @param value - The rest of the key line after the colon, e.g. ` |-` or ` Explains how to ...`.
 */
export function isLegacyDescriptionValue(value: string): boolean {
	const trimmed = value.replace(/\s+#.*$/, '').trim();
	return trimmed === '' || trimmed === '""' || trimmed === "''" || /^[|>](?:[-+]?[1-9]?|[1-9][-+])$/.test(trimmed);
}

/**
 * Tells whether a note keeps its YouTube description in the `description` property used before 1.23.0: it has no
 * `video_description`, and its `description` is in a form older versions wrote (see `isLegacyDescriptionValue()`).
 * Obsidian's parsed frontmatter can't tell a `|-` block from a plain string, so this reads the raw text.
 * @param content - The note's full text.
 */
export function hasLegacyDescription(content: string): boolean {
	const yaml = content.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1];
	if (yaml === undefined || /^video_description:/m.test(yaml)) {
		return false;
	}
	const descriptionLine = yaml.match(/^description:(.*)$/m);
	return descriptionLine !== null && isLegacyDescriptionValue(descriptionLine[1]);
}

/**
 * Tells whether regenerating a note's summary should ask the AI model for an OKF `description`: the note has no
 * `description`, or only one from before 1.23.0 (see `hasLegacyDescription()`), which may be renamed to
 * `video_description` and leave room for one. A one-line `description` the note has is never replaced, so asking
 * for another would be a wasted request.
 * @param content - The note's full text.
 */
export function needsOkfDescription(content: string): boolean {
	const yaml = content.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1];
	return yaml === undefined || !/^description:/m.test(yaml) || hasLegacyDescription(content);
}

/**
 * Merges new frontmatter metadata into an existing raw YAML string.
 * Preserves other frontmatter properties and merges tags (unless excludeTags is true).
 * A managed property that is replaced (`title`, `video_url`, `thumbnail_text` and the other video metadata) is
 * written on one line, and the lines of its old value are dropped when it was a block or an indented list.
 * New topics replace the note's `topic` list; when no topics are given, the existing list is kept.
 * `created` is added only when the note doesn't have it yet. `host` and `platform` replace the note's values, or
 * are inserted right after `video_url` when the note doesn't have them. A new `video_description` replaces the note's
 * `video_description`, or is written in place of a `description` property from before 1.23.0 (a block or empty value, in a note
 * without `video_description`; see `isLegacyDescriptionValue()`). Any other `description` is kept unchanged.
 * A non-blank `data.type` is added as the first line of a note without `type`. A `type` the note already has is
 * replaced in place only with `options.overwriteType`, and kept as it is otherwise. With `options.removeDraftStatus`,
 * a `status: draft` line is dropped.
 * The OKF fields are only ever added, never changed: `description` after `type` (or first) when no `description`
 * is left after the merge, `resource` after `video_url`, and `generated` after `created`, with `at` read from
 * the note's own `created` date and time when it has one.
 */
export function mergeFrontmatter(
	rawYaml: string,
	data: FrontmatterData,
	options?: FrontmatterOptions
): string {
	// Trailing blank lines would otherwise end up in front of any properties appended below
	const lines = rawYaml.replace(/\s+$/, '').split(/\r?\n/);
	const updatedKeys = new Set<string>();
	const existingKeys = new Set<string>();
	const newLines: string[] = [];

	const videoSourceLines = buildVideoSourceLines(data);
	// A note without `host` / `platform` gets them right after its `video_url`, where new notes have them
	const existingKeyNames = new Set(
		lines.map((line) => line.match(/^([a-zA-Z0-9_-]+):/)?.[1]).filter((key): key is string => Boolean(key))
	);
	const targetKeys: Record<string, string> = {
		title: `title: ${JSON.stringify(data.title)}`,
		video_url: `video_url: ${JSON.stringify(data.video_url)}`,
		...videoSourceLines,
		channel_name: `channel_name: ${JSON.stringify(data.channel_name)}`,
		channel_username: `channel_username: ${JSON.stringify(data.channel_username || '')}`,
		channel_url: `channel_url: ${JSON.stringify(data.channel_url)}`,
		thumbnail: `thumbnail: ${JSON.stringify(data.thumbnail)}`,
		thumbnail_text: `thumbnail_text: ${JSON.stringify(data.thumbnail_text || '')}`,
		...buildVideoStatsLines(data),
	};

	if (data.playlist_title) {
		targetKeys['playlist_title'] = `playlist_title: ${JSON.stringify(data.playlist_title)}`;
	}
	if (data.playlist_url) {
		targetKeys['playlist_url'] = `playlist_url: ${JSON.stringify(data.playlist_url)}`;
	}
	if (data.playlist_id) {
		targetKeys['playlist_id'] = `playlist_id: ${JSON.stringify(data.playlist_id)}`;
	}
	if (typeof data.playlist_index === 'number') {
		targetKeys['playlist_index'] = `playlist_index: ${data.playlist_index}`;
	}
	if (typeof data.playlist_count === 'number') {
		targetKeys['playlist_count'] = `playlist_count: ${data.playlist_count}`;
	}

	// The OKF `resource` is only ever added, right after `video_url`; a note's own `resource` passes through untouched
	const resourceLine = buildResourceLine(data) ?? '';
	const addResource = resourceLine !== '' && !existingKeyNames.has('resource');

	// Topics are a fixed-size AI answer, so fresh ones replace the old list instead of merging like tags
	const topicLines = buildTopicLines(data.topic);
	const typeLine = buildTypeLine(data);
	let inTopicBlock = false;
	// Set while skipping the indented or list lines of a `type` block value that is being replaced
	let inTypeBlock = false;
	// Set while skipping the old value's lines after a managed property (`targetKeys`) is replaced: a `|-` or `>`
	// block, or an indented list. Obsidian writes multi-line text such as `thumbnail_text` as a block whenever it
	// re-saves the frontmatter, and leaving those lines under the new one-line value would break the YAML.
	let inReplacedBlock = false;
	let inTagsBlock = false;
	let inDescBlock = false;
	const existingTags: string[] = [];

	for (let i = 0; i < lines.length; i++) {
		const line = lines[i];

		if (inTopicBlock) {
			if (/^\s/.test(line) || /^-(\s|$)/.test(line) || line.trim() === '') {
				continue;
			}
			inTopicBlock = false;
		}

		if (inTypeBlock) {
			if (/^\s/.test(line) || /^-(\s|$)/.test(line) || line.trim() === '') {
				continue;
			}
			inTypeBlock = false;
		}

		if (inReplacedBlock) {
			if (/^\s/.test(line) || /^-(\s|$)/.test(line) || line.trim() === '') {
				continue;
			}
			inReplacedBlock = false;
		}

		if (inDescBlock) {
			if (/^\s+/.test(line) || line.trim() === '') {
				if (data.video_description !== undefined) {
					continue;
				}
			} else {
				inDescBlock = false;
			}
		}

		if (inTagsBlock) {
			const itemMatch = line.match(/^\s*-\s+(.*)$/);
			if (itemMatch) {
				existingTags.push(itemMatch[1].trim().replace(/^['"]|['"]$/g, ''));
				continue;
			} else if (line.trim().length > 0) {
				inTagsBlock = false;
			}
		}

		const keyMatch = line.match(/^([a-zA-Z0-9_-]+):(.*)$/);

		if (keyMatch) {
			const key = keyMatch[1];
			existingKeys.add(key);

			if (key === 'tags') {
				inTagsBlock = true;
				inDescBlock = false;
				updatedKeys.add('tags');
				const inlineVal = keyMatch[2].trim();
				if (inlineVal.startsWith('[') && inlineVal.endsWith(']')) {
					const parsed = inlineVal
						.slice(1, -1)
						.split(',')
						.map(s => s.trim().replace(/^['"]|['"]$/g, ''))
						.filter(Boolean);
					existingTags.push(...parsed);
				} else if (inlineVal) {
					existingTags.push(inlineVal.replace(/^['"]|['"]$/g, '').trim());
				}
				continue;
			} else {
				inTagsBlock = false;
			}

			if (key === 'status' && options?.removeDraftStatus && unquoteYamlScalar(keyMatch[2].trim()) === 'draft') {
				inDescBlock = false;
				continue;
			}

			if (key === 'type' && typeLine && options?.overwriteType) {
				newLines.push(typeLine);
				inTypeBlock = true;
				inDescBlock = false;
				continue;
			}

			if (key === 'topic' && topicLines.length > 0) {
				if (!updatedKeys.has('topic')) {
					newLines.push(...topicLines);
					updatedKeys.add('topic');
				}
				inTopicBlock = true;
				inDescBlock = false;
				continue;
			}

			// Notes summarized before the rename have their YouTube description in `description`, and a fresh
			// description takes over its place. Any other `description` (e.g. a one-line summary written by another
			// tool) isn't ours, so it's kept as it is.
			const isOwnDescription = key === 'video_description'
				|| (key === 'description' && !existingKeyNames.has('video_description') && isLegacyDescriptionValue(keyMatch[2]));
			if (isOwnDescription) {
				if (data.video_description === undefined) {
					newLines.push(line);
					continue;
				}
				inDescBlock = true;
				if (!updatedKeys.has('video_description')) {
					newLines.push(...buildVideoDescriptionLines(data.video_description));
					updatedKeys.add('video_description');
				}
				continue;
			}

			if (key in targetKeys) {
				newLines.push(targetKeys[key]);
				updatedKeys.add(key);
				inReplacedBlock = true;
				inDescBlock = false;
				if (key === 'video_url') {
					if (addResource) {
						newLines.push(resourceLine);
					}
					for (const [sourceKey, sourceLine] of Object.entries(videoSourceLines)) {
						if (!existingKeyNames.has(sourceKey)) {
							newLines.push(sourceLine);
							updatedKeys.add(sourceKey);
						}
					}
				}
				continue;
			}
		}

		newLines.push(line);
	}

	// A note without `type` gets it as its first property, where new notes have it
	if (typeLine && !existingKeys.has('type')) {
		newLines.unshift(typeLine);
	}

	// The OKF `description` goes after `type`, as in new notes. A `description` still left after the loop (the
	// note's own, or one from before 1.23.0 that wasn't renamed) is kept, so a second one is never added.
	const descriptionLine = buildDescriptionLine(data);
	if (descriptionLine && !newLines.some((line) => /^description:/.test(line))) {
		if (!insertAfterKey(newLines, 'type', [descriptionLine])) {
			newLines.unshift(descriptionLine);
		}
	}

	// Add any target keys that were not present in the original frontmatter
	for (const [key, line] of Object.entries(targetKeys)) {
		if (!updatedKeys.has(key)) {
			newLines.push(line);
			if (key === 'video_url' && addResource) {
				newLines.push(resourceLine);
			}
		}
	}

	// `created` records when the note was first summarized, so a value the note already has is never replaced
	if (data.created && isFrontmatterDateValue(data.created) && !existingKeys.has('created')) {
		newLines.push(`created: ${data.created}`);
	}

	// The OKF `generated` goes after `created` and names the same moment. A note that already has a `created`
	// date and time keeps it, so `generated.at` is read from that value rather than from `data.generated.at`.
	if (data.generated?.at && !existingKeyNames.has('generated')) {
		const existingCreated = lines.find((line) => /^created:/.test(line))
			?.replace(/^created:/, '').trim().replace(/^["']|["']$/g, '');
		const createdMoment = existingCreated ? parseLocalDateTime(existingCreated) : undefined;
		const generatedLines = buildGeneratedLines(createdMoment ? formatLocalDateTimeWithOffset(createdMoment) : data.generated.at);
		if (!insertAfterKey(newLines, 'created', generatedLines)) {
			newLines.push(...generatedLines);
		}
	}

	// Add the user's checkbox properties if the note doesn't have them yet; existing values are kept
	for (const key of USER_FLAG_KEYS) {
		if (!existingKeys.has(key)) {
			newLines.push(`${key}: false`);
		}
	}

	// Add the description if it was provided and the note had neither property
	if (data.video_description !== undefined && !updatedKeys.has('video_description')) {
		newLines.push(...buildVideoDescriptionLines(data.video_description));
	}

	if (!updatedKeys.has('topic') && !existingKeys.has('topic')) {
		newLines.push(...topicLines);
	}

	// Handle tags
	if (options?.excludeTags) {
		// When excluding tags during upgrades, preserve any existing tags
		if (existingTags.length > 0) {
			newLines.push('tags:');
			for (const tag of deduplicateTags(existingTags)) {
				newLines.push(`  - ${tag}`);
			}
		}
	} else {
		// Normal mode: merge existing tags with new tags and deduplicate
		const combinedTags = deduplicateTags([...existingTags, ...(data.tags || [])]);

		if (combinedTags.length > 0) {
			newLines.push('tags:');
			for (const tag of combinedTags) {
				newLines.push(`  - ${tag}`);
			}
		}
	}

	return newLines.join('\n').trim();
}

/**
 * Applies frontmatter to an Obsidian editor document.
 * If frontmatter already exists, merges properties into it.
 * Otherwise, prepends a new frontmatter block at the top of the file.
 */
export function applyFrontmatter(
	editor: Editor,
	data: FrontmatterData,
	options?: FrontmatterOptions
): void {
	const fullText = editor.getValue();
	const match = fullText.match(/^---\r?\n([\s\S]*?\r?\n)---(\r?\n)?/);

	if (match) {
		const rawYaml = match[1];
		const merged = mergeFrontmatter(rawYaml, data, options);
		const newBlock = `---\n${merged}\n---\n`;
		const endOffset = match[0].length;
		const endPos = editor.offsetToPos(endOffset);
		editor.replaceRange(newBlock, { line: 0, ch: 0 }, endPos);
	} else {
		const fmData = options?.excludeTags ? { ...data, tags: undefined } : data;
		const newBlock = `${buildFrontmatter(fmData)}\n\n`;
		editor.replaceRange(newBlock, { line: 0, ch: 0 });
	}
}

/**
 * Updates a full note text string with new or merged frontmatter.
 * Useful for batch upgrading files in the vault.
 */
export function updateNoteContentWithFrontmatter(
	fullText: string,
	data: FrontmatterData,
	options?: FrontmatterOptions
): string {
	const match = fullText.match(/^---\r?\n([\s\S]*?\r?\n)---(\r?\n)?/);

	if (match) {
		const rawYaml = match[1];
		const merged = mergeFrontmatter(rawYaml, data, options);
		const afterFrontmatter = fullText.slice(match[0].length);
		return `---\n${merged}\n---\n${afterFrontmatter.startsWith('\n') ? afterFrontmatter.slice(1) : afterFrontmatter}`;
	} else {
		const fmData = options?.excludeTags ? { ...data, tags: undefined } : data;
		return `${buildFrontmatter(fmData)}\n\n${fullText}`;
	}
}

/**
 * Reads a URL-valued property from a note's frontmatter (quotes removed), or `null` when it's missing.
 */
function frontmatterUrlValue(content: string, key: string): string | null {
	const fmMatch = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
	const valueMatch = fmMatch?.[1].match(new RegExp(`^${key}:\\s*["']?([^"'\\r\\n]+)["']?`, 'm'));
	return valueMatch?.[1].trim() || null;
}

/**
 * Returns the host of a note's `video_url` when the video isn't on YouTube (e.g. `vimeo.com`), or `null` when
 * the note has no `video_url` or it's a YouTube URL. Other tools' summary notes can share the summary folder,
 * and commands use this to say why they skipped one.
 */
export function otherPlatformVideoHost(content: string): string | null {
	const videoUrl = frontmatterUrlValue(content, 'video_url');
	if (!videoUrl || isYouTubeVideoUrl(videoUrl)) {
		return null;
	}
	return videoHost(videoUrl);
}

/**
 * The message a command shows when a note has no YouTube video to work on. It names the other site when the
 * note's `video_url` is on one, since the note is then another tool's summary rather than a broken one.
 * @param noteName - How the note is named in the message, e.g. `"My note"` (with quotes) or `this note`.
 */
export function missingYouTubeVideoMessage(content: string, noteName: string): string {
	const otherHost = otherPlatformVideoHost(content);
	return otherHost
		? `${noteName.charAt(0).toUpperCase()}${noteName.slice(1)} is a video from ${otherHost}, not YouTube.`
		: `No YouTube video found in ${noteName}.`;
}

/**
 * Extracts a YouTube URL from note content or frontmatter. A note whose `video_url` is on another site has
 * no YouTube video, even when its body links to one: the note is about the other site's video.
 */
export function extractYouTubeUrlFromNote(content: string): string | null {
	// 1. Check YAML frontmatter video_url (summary notes), then video / media (Media Extended notes)
	const videoUrl = frontmatterUrlValue(content, 'video_url');
	if (videoUrl) {
		return isYouTubeVideoUrl(videoUrl) ? videoUrl : null;
	}
	for (const key of ['video', 'media']) {
		const value = frontmatterUrlValue(content, key);
		if (value && /^https?:\/\/(?:www\.|m\.)?(?:youtube\.com|youtu\.be)\//i.test(value)) {
			return value;
		}
	}

	// 2. Check for markdown link: [Watch video](URL) or [any](URL)
	const mdLinkMatch = content.match(
		/\[[^\]]*\]\((https?:\/\/(?:www\.)?(?:youtube\.com\/(?:watch\?[^\s\)]*v=|embed\/|shorts\/)|youtu\.be\/)[a-zA-Z0-9_-]{11}[^\s\)]*)\)/i
	);
	if (mdLinkMatch) {
		return mdLinkMatch[1];
	}

	// 3. Check for any YouTube URL in text
	const urlMatch = content.match(
		/https?:\/\/(?:www\.)?(?:youtube\.com\/(?:watch\?[^\s"'\)<>]*v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11}[^\s"'\)<>]*)/i
	);
	if (urlMatch) {
		return urlMatch[0];
	}

	return null;
}

/**
 * Checks if a note is a Media Extended companion note (has mx-uid in frontmatter or is in mediaFolder).
 */
export function isMediaExtendedCompanionNote(
	content: string,
	filePath?: string,
	mediaFolder = 'Media Library'
): boolean {
	if (filePath) {
		const normalizedFolder = mediaFolder.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
		const normalizedPath = filePath.replace(/\\/g, '/');
		if (normalizedFolder && (normalizedPath.startsWith(normalizedFolder + '/') || normalizedPath === normalizedFolder)) {
			return true;
		}
	}
	const fmMatch = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
	if (fmMatch && /^mx-uid:\s*[a-zA-Z0-9_-]+/m.test(fmMatch[1])) {
		return true;
	}
	return false;
}

/**
 * Detects whether a note contains a # Related section with a wikilink to a Media Extended companion note.
 */
export function hasRelatedMediaExtendedLink(
	content: string,
	mediaFolder = 'Media Library',
	expectedBasename?: string
): boolean {
	const relatedMatch = content.match(/(?:^|\r?\n)#{1,6}\s+Related[^\r\n]*([\s\S]*?)(?=(?:\r?\n#{1,6}\s+|$))/i);
	if (!relatedMatch) {
		return false;
	}
	const relatedBody = relatedMatch[1];

	if (expectedBasename) {
		const cleanBase = expectedBasename.trim();
		const escapedBase = cleanBase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
		const specificRegex = new RegExp(`\\[\\[(?:.*\\/)?${escapedBase}(?:\\|[^\\]]+)?\\]\\]`, 'i');
		if (specificRegex.test(relatedBody)) {
			return true;
		}
	}

	const cleanFolder = mediaFolder.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
	if (cleanFolder) {
		const escapedFolder = cleanFolder.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
		const folderRegex = new RegExp(`\\[\\[${escapedFolder}\\/[^\\]]+\\]\\]`, 'i');
		if (folderRegex.test(relatedBody)) {
			return true;
		}
	}

	return false;
}

/**
 * Extracts hashtags from text (such as YouTube video titles and descriptions).
 * Matches patterns like #ai, #web-development, #coding_tutorial, #React
 * Ignores pure numbers like #123, markdown headings like ## Title, and empty hashes.
 */
export function extractTagsFromText(text: string): string[] {
	if (!text) return [];
	const tagRegex = /(?:^|\s)#([\p{L}\p{N}_\-]+)/gu;
	const tags: string[] = [];
	let match;
	while ((match = tagRegex.exec(text)) !== null) {
		const rawTag = match[1];
		if (/[a-zA-Z\p{L}]/.test(rawTag)) {
			const sanitized = sanitizeTag(rawTag);
			if (sanitized && sanitized.length > 1) {
				tags.push(sanitized);
			}
		}
	}
	return Array.from(new Set(tags));
}

/**
 * Sanitizes a video title so it can be safely used as a filename
 * across Windows, macOS, Linux, and Obsidian wikilinks.
 */
export function sanitizeFileName(name: string): string {
	let sanitized = name
		// Strip characters not allowed in file systems or Obsidian wikilinks: / \ : * ? " < > | # ^ [ ]
		.replace(/[\\/:*?"<>|#^[\]]/g, '')
		// Strip ASCII control characters 0x00-0x1F and 0x7F
		.replace(/[\x00-\x1f\x7f]/g, '')
		// Collapse whitespace
		.replace(/\s+/g, ' ')
		.trim();

	// Remove leading and trailing dots, hyphens, and spaces
	sanitized = sanitized.replace(/^[.\-\s]+|[.\-\s]+$/g, '');

	// Prevent reserved Windows names: CON, PRN, AUX, NUL, COM1-9, LPT1-9
	const reserved = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;
	if (reserved.test(sanitized)) {
		sanitized = `${sanitized}-video`;
	}

	// Limit length to 100 characters to prevent path length issues
	if (sanitized.length > 100) {
		sanitized = sanitized.substring(0, 100).trim();
		sanitized = sanitized.replace(/^[.\-\s]+|[.\-\s]+$/g, '');
	}

	return sanitized || 'YouTube Summary';
}

/**
 * Sanitizes a tag string for Obsidian.
 */
export function sanitizeTag(tag: string): string {
	return tag
		.trim()
		.toLowerCase()
		.replace(/^#+/, '')
		.replace(/[\s_]+/g, '-')
		.replace(/[^a-z0-9\-\/]/gi, '')
		.replace(/[-\/]+/g, (m) => (m.includes('/') ? '/' : '-'))
		.replace(/^[\-\/]+|[\-\/]+$/g, '');
}

/**
 * Sanitizes and deduplicates a list of tag candidates.
 * Strips '#' and special characters, converts to lowercase kebab-case,
 * and collapses duplicates (including case variations and hyphenated vs non-hyphenated variants).
 */
export function deduplicateTags(tags: string[]): string[] {
	if (!tags || tags.length === 0) return [];

	const sanitizedList: string[] = [];
	for (const raw of tags) {
		if (typeof raw !== 'string') continue;
		const sanitized = sanitizeTag(raw);
		if (sanitized && sanitized.length > 0) {
			sanitizedList.push(sanitized);
		}
	}

	// First pass: exact matches after sanitization
	const seen = new Set<string>();
	const uniqueTags: string[] = [];
	for (const tag of sanitizedList) {
		if (!seen.has(tag)) {
			seen.add(tag);
			uniqueTags.push(tag);
		}
	}

	// Second pass: collapse tags that only differ by hyphens/slashes, e.g. "rick-astley" vs "rickastley"
	// We prefer hierarchical tags with '/' (e.g. "ai/machine-learning" over "ai-machine-learning"),
	// followed by versions with hyphens/separators (e.g. "rick-astley") over run-together words ("rickastley")
	const normalizedMap = new Map<string, string>();
	for (const tag of uniqueTags) {
		const key = tag.replace(/[\-\/]/g, '');
		const existing = normalizedMap.get(key);
		if (!existing) {
			normalizedMap.set(key, tag);
		} else {
			const existingHasSlash = existing.includes('/');
			const currentHasSlash = tag.includes('/');
			if (currentHasSlash && !existingHasSlash) {
				normalizedMap.set(key, tag);
			} else if (!currentHasSlash && existingHasSlash) {
				// Keep existing hierarchical tag
			} else {
				const existingDelimCount = (existing.match(/[\-\/]/g) || []).length;
				const currentDelimCount = (tag.match(/[\-\/]/g) || []).length;
				if (currentDelimCount > existingDelimCount) {
					normalizedMap.set(key, tag);
				}
			}
		}
	}

	return Array.from(normalizedMap.values());
}

/**
 * Strips Obsidian [[wikilinks]] from terms in the "Technical terms" section,
 * keeping the terms themselves (e.g. - **[[Term]]**: ... becomes - **Term**: ...).
 */
export function stripWikilinksFromTechnicalTerms(content: string): string {
	const sectionRegex = /(^|\r?\n)(#{1,4}\s+[^\r\n]*technical\s+term[^\r\n]*\r?\n)([\s\S]*?)(?=(?:\r?\n#{1,4}\s+|\r?\n---\s*|$))/gi;
	return content.replace(sectionRegex, (match, prefix, heading, body) => {
		const strippedBody = body.replace(
			/\[\[([^\]\|]+)(?:\|([^\]]+))?\]\]/g,
			(_: string, target: string, display?: string) => display || target
		);
		return `${prefix}${heading}${strippedBody}`;
	});
}

/**
 * Formats a duration in seconds into a mm:ss or hh:mm:ss timestamp string.
 */
export function formatTimestamp(seconds: number): string {
	const totalSeconds = Math.max(0, Math.floor(seconds));
	const hours = Math.floor(totalSeconds / 3600);
	const minutes = Math.floor((totalSeconds % 3600) / 60);
	const secs = totalSeconds % 60;

	if (hours > 0) {
		return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
	}
	return `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Formats duration / offset information into display timestamp, rounded seconds,
 * and Media Extended millisecond timestamp string.
 */
export function formatTimestampParts(offsetMs: number): {
	timeStr: string;
	roundedSeconds: number;
	meTimeStr: string;
} {
	const safeMs = Math.max(0, Math.round(offsetMs));
	const totalSeconds = Math.floor(safeMs / 1000);
	const roundedSeconds = Math.round(safeMs / 1000);
	const hours = Math.floor(totalSeconds / 3600);
	const minutes = Math.floor((totalSeconds % 3600) / 60);
	const seconds = totalSeconds % 60;
	const hundredths = Math.floor((safeMs % 1000) / 10);

	const timeStr = hours > 0
		? `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
		: `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;

	const meTimeStr = `${timeStr}.${String(hundredths).padStart(2, '0')}`;

	return { timeStr, roundedSeconds, meTimeStr };
}

/**
 * Timestamp link styles:
 * - `youtube`: standard YouTube link (`https://www.youtube.com/watch?v=ID&t=66s`), used in video summary notes.
 * - `mediaExtended`: Media Extended playback link (`https://www.youtube.com/watch?v=ID&t=66#t=01:05.61`),
 *   used in Media Extended companion notes.
 */
export type TimestampLinkFormat = 'youtube' | 'mediaExtended';

/**
 * Builds a timestamp URL for a video at the given offset in the requested link format.
 */
export function buildTimestampUrl(videoId: string, offsetMs: number, format: TimestampLinkFormat): string {
	const { roundedSeconds, meTimeStr } = formatTimestampParts(offsetMs);
	if (format === 'mediaExtended') {
		return `https://www.youtube.com/watch?v=${videoId}&t=${roundedSeconds}#t=${meTimeStr}`;
	}
	// Floor so the link never starts after the displayed timestamp
	const seconds = Math.floor(Math.max(0, offsetMs) / 1000);
	return `https://www.youtube.com/watch?v=${videoId}&t=${seconds}s`;
}

export interface FormatTranscriptOptions {
	format?: TimestampLinkFormat;
}

/**
 * Formats an array of TranscriptLine objects into markdown transcript text
 * with every timestamp linked to the video (standard YouTube or Media Extended format).
 */
export function formatTranscript(
	lines: TranscriptLine[],
	videoId: string,
	options: FormatTranscriptOptions = {}
): string {
	const format = options.format ?? 'youtube';

	return lines
		.map((line) => {
			const { timeStr } = formatTimestampParts(line.offset);
			const url = buildTimestampUrl(videoId, line.offset, format);
			const text = line.text.replace(/\r?\n+/g, ' ').trim();
			return `- [${timeStr}](${url}) ${text}`;
		})
		.join('\n');
}

export interface MediaExtendedMetadata {
	mxUid?: string;
	videoId: string;
	title: string;
	/**
	 * The video's own description from YouTube. Written to the `video_description` property (older notes have it as
	 * `description`) and used for the body's `# Description` section.
	 */
	description?: string;
	/**
	 * OKF `description`: a one-line summary of the video, written right after `type` (or first). Left out when unset
	 * or blank. A note that already has a one-line `description` keeps it.
	 */
	okfDescription?: string;
	duration?: number;
	creator: string;
	publishedAt?: string;
	viewCount?: number;
	likeCount?: number;
	cover?: string;
	aspectRatio?: string;
	/**
	 * The note's kind, from the *Media Extended note type* setting (e.g. `Video`), written as the first property.
	 * Left out when unset or blank. A note that already has `type` keeps it.
	 */
	type?: string;
	/**
	 * Whether to write the OKF `resource` property (the same URL as `video`) on the line after `video`. Set from the
	 * *Add OKF fields* setting. A note that already has `resource` keeps it.
	 */
	resource?: boolean;
}

/**
 * Generates a 24-character random lowercase alphanumeric UID matching Media Extended's format.
 */
export function generateMxUid(): string {
	const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
	let id = '';
	for (let i = 0; i < 24; i++) {
		id += chars.charAt(Math.floor(Math.random() * chars.length));
	}
	return id;
}

/**
 * Returns the cover image URL for a Media Extended note: the given cover, or the max-resolution WebP thumbnail.
 */
export function getMediaExtendedCoverUrl(data: Pick<MediaExtendedMetadata, 'cover' | 'videoId'>): string {
	return data.cover?.replace(/^"|"$/g, '') || `https://i.ytimg.com/vi_webp/${data.videoId}/maxresdefault.webp`;
}

/**
 * Builds an inline markdown image embed for a video cover.
 */
export function buildCoverEmbed(coverUrl: string): string {
	return `![Cover](${coverUrl})`;
}

/**
 * Builds YAML frontmatter specifically formatted for the Media Extended Obsidian plugin.
 */
export function buildMediaExtendedFrontmatter(data: MediaExtendedMetadata): string {
	const mxUid = data.mxUid || generateMxUid();
	const videoUrl = `https://www.youtube.com/watch?v=${data.videoId}`;
	const cover = getMediaExtendedCoverUrl(data);
	const aspectRatio = data.aspectRatio || '427 / 240';

	const lines: string[] = ['---'];
	const typeLine = buildTypeLine(data);
	if (typeLine) {
		lines.push(typeLine);
	}
	const descriptionLine = buildDescriptionLine({ description: data.okfDescription });
	if (descriptionLine) {
		lines.push(descriptionLine);
	}
	lines.push(`mx-uid: ${mxUid}`);
	lines.push(`video: ${videoUrl}`);
	if (data.resource) {
		lines.push(`resource: ${videoUrl}`);
	}
	if (data.title.includes(':') || data.title.includes('"') || data.title.includes("'") || data.title.includes('#')) {
		lines.push(`title: ${JSON.stringify(data.title)}`);
	} else {
		lines.push(`title: ${data.title}`);
	}

	// The video's own text goes in `video_description`, as in summary notes, leaving `description` for OKF's one-line summary
	lines.push(...buildVideoDescriptionLines(data.description ?? ''));

	if (typeof data.duration === 'number') {
		lines.push(`duration: ${Math.round(data.duration)}`);
	}
	lines.push(`creator: ${data.creator}`);
	if (data.publishedAt) {
		lines.push(`published_at: ${data.publishedAt}`);
	}
	if (typeof data.viewCount === 'number') {
		lines.push(`view_count: ${data.viewCount}`);
	}
	if (typeof data.likeCount === 'number') {
		lines.push(`like_count: ${data.likeCount}`);
	}
	lines.push(`cover: ${cover.startsWith('"') ? cover : `"${cover}"`}`);
	lines.push(`aspect_ratio: ${aspectRatio}`);
	lines.push('---');

	return lines.join('\n');
}

/**
 * Parses a timestamp string (e.g. "0:00", "01:23", "1:23:45") into total seconds.
 */
export function parseTimestampToSeconds(timeStr: string): number | null {
	const parts = timeStr.split(':').map((p) => parseInt(p, 10));
	if (parts.some((n) => isNaN(n))) return null;

	let hours = 0;
	let minutes = 0;
	let seconds = 0;

	if (parts.length === 3) {
		[hours, minutes, seconds] = parts;
	} else if (parts.length === 2) {
		[minutes, seconds] = parts;
	} else {
		return null;
	}

	return hours * 3600 + minutes * 60 + seconds;
}

/**
 * Converts a timestamp string (e.g. "0:00", "01:23", "1:23:45") into a timestamp URL in the given format.
 */
export function parseTimestampToUrl(timeStr: string, videoId: string, format: TimestampLinkFormat): string | null {
	const totalSeconds = parseTimestampToSeconds(timeStr);
	return totalSeconds === null ? null : buildTimestampUrl(videoId, totalSeconds * 1000, format);
}

/**
 * Converts a timestamp string (e.g. "0:00", "01:23", "1:23:45") into a Media Extended playback URL.
 */
export function parseTimestampToMediaExtendedUrl(timeStr: string, videoId: string): string | null {
	return parseTimestampToUrl(timeStr, videoId, 'mediaExtended');
}

/**
 * Scans markdown text (a video description, AI summary, etc.) for timestamps
 * (e.g. "0:00", "01:23", "[01:23]", "(01:23)", "1:05:30") and converts them into markdown links
 * to the video in the given format, re-pointing existing timestamp links at the video.
 * Preserves existing non-timestamp markdown links, wikilinks, raw URLs, and code.
 */
export function convertTimestampsToLinks(
	text: string,
	videoId: string,
	format: TimestampLinkFormat
): string {
	if (!text || !text.trim()) {
		return text;
	}

	// Placeholders to protect already processed or existing links/URLs
	const protectedTokens: string[] = [];
	const createPlaceholder = (content: string): string => {
		const placeholder = `@@@TS_PROTECTED_TOKEN_${protectedTokens.length}@@@`;
		protectedTokens.push(content);
		return placeholder;
	};

	let processed = text;

	// Pattern for matching timestamp digits: H:MM:SS, HH:MM:SS, M:SS, or MM:SS
	// Seconds must be 00-59. Minutes in 3-part must be 00-59.
	const TS_PATTERN = '(?:\\d{1,2}:[0-5]\\d:[0-5]\\d|\\d{1,2}:[0-5]\\d)';

	// Step 1: Protect fenced code blocks, inline code, and wikilinks
	processed = processed.replace(/```[\s\S]*?```|`[^`\n]+`|\[\[[^\]\n]+\]\]/g, (match) => createPlaceholder(match));

	// Step 2: Re-point existing markdown links where the link text is a timestamp
	// e.g. [01:23](https://youtube.com/...)
	const existingMdLinkRegex = new RegExp(`\\[(${TS_PATTERN})\\]\\(([^)]+)\\)`, 'g');
	processed = processed.replace(existingMdLinkRegex, (_match, ts) => {
		const url = parseTimestampToUrl(ts, videoId, format);
		return url ? createPlaceholder(`[${ts}](${url})`) : createPlaceholder(_match);
	});

	// Step 3: Protect any other existing markdown links [text](url)
	const otherMdLinkRegex = /\[([^\]]+)\]\(([^)]+)\)/g;
	processed = processed.replace(otherMdLinkRegex, (match) => createPlaceholder(match));

	// Step 4: Protect existing URLs (http:// or https://)
	const rawUrlRegex = /https?:\/\/[^\s)]+/g;
	processed = processed.replace(rawUrlRegex, (match) => createPlaceholder(match));

	// Step 5: Convert bracketed timestamps e.g. [01:23] or [1:23:45]
	const bracketedRegex = new RegExp(`\\[(${TS_PATTERN})\\]`, 'g');
	processed = processed.replace(bracketedRegex, (_match, ts) => {
		const url = parseTimestampToUrl(ts, videoId, format);
		return url ? createPlaceholder(`[${ts}](${url})`) : _match;
	});

	// Step 6: Convert standalone timestamps
	// Preceded by start of string, whitespace, '(', '>', '•', '-', or '*'
	// Followed by end of string, whitespace, ')', ':', '.', ',', '!', '?', '-', or '*'
	// Not followed by AM or PM (e.g. 10:00 AM)
	const standaloneRegex = new RegExp(
		`(?<=^|[\\s(>•*-])(${TS_PATTERN})(?=$|[\\s):.,!?*-])(?!\\s*(?:am|pm)\\b)`,
		'gi'
	);
	processed = processed.replace(standaloneRegex, (ts) => {
		const url = parseTimestampToUrl(ts, videoId, format);
		return url ? `[${ts}](${url})` : ts;
	});

	// Step 7: Restore protected placeholders, newest first, so tokens nested inside
	// later tokens (e.g. inline code inside link text) are restored too
	for (let i = protectedTokens.length - 1; i >= 0; i--) {
		const placeholder = `@@@TS_PROTECTED_TOKEN_${i}@@@`;
		processed = processed.replace(placeholder, () => protectedTokens[i]);
	}

	return processed;
}

/**
 * Converts description timestamps into standard YouTube timestamp links ([MM:SS](https://...&t=SECONDSs)).
 */
export function convertDescriptionTimestampsToYouTube(description: string, videoId: string): string {
	return convertTimestampsToLinks(description, videoId, 'youtube');
}

/**
 * Converts description timestamps into Media Extended markdown links ([MM:SS](https://...&t=SECONDS#t=MM:SS.00)).
 */
export function convertDescriptionTimestampsToMediaExtended(description: string, videoId: string): string {
	return convertTimestampsToLinks(description, videoId, 'mediaExtended');
}

/**
 * Appends or merges a wikilink into the "# Related" section of a markdown document.
 * If the section does not exist, it appends it to the end of the document.
 * Always ensures an empty line after the "# Related" heading before link items begin.
 */
export function addRelatedLink(content: string, linkTarget: string): string {
	const trimmed = content.trimEnd();
	const wikilink = `[[${linkTarget}]]`;
	const linkLine = `- ${wikilink}`;

	if (trimmed.includes(wikilink)) {
		return content;
	}

	const relatedHeaderRegex = /(^|\r?\n)(#{1,6}\s+Related[^\r\n]*)(\r?\n[\s\S]*?)?(?=(?:\r?\n#{1,6}\s+|$))/i;
	const match = trimmed.match(relatedHeaderRegex);

	if (match) {
		const fullMatch = match[0];
		const header = match[2];
		const body = match[3] || '';
		
		const cleanBody = body.trim();
		const updatedBody = cleanBody ? `\n\n${cleanBody}\n${linkLine}` : `\n\n${linkLine}`;
		const replacement = `${match[1]}${header}${updatedBody}`;
		return trimmed.replace(fullMatch, () => replacement);
	}

	return trimmed ? `${trimmed}\n\n# Related\n\n${linkLine}\n` : `# Related\n\n${linkLine}\n`;
}

export interface BuildMediaExtendedNoteOptions {
	includeDescription?: boolean;
	/** Adds the cover as an inline image at the top of the body (off unless requested) */
	embedCover?: boolean;
}

/**
 * Builds the complete text for a Media Extended note, combining frontmatter,
 * optional timestamped description, optional timestamped transcript,
 * and the # Related link back to the original summary note.
 * Places clean headings (# Description, # Transcript, # Related) with empty lines
 * before section content begins.
 */
export function buildMediaExtendedNote(
	data: MediaExtendedMetadata,
	transcriptText?: string,
	relatedNoteLink?: string,
	options?: BuildMediaExtendedNoteOptions
): string {
	const fm = buildMediaExtendedFrontmatter(data);
	const sections: string[] = [];

	if (options?.embedCover) {
		sections.push(buildCoverEmbed(getMediaExtendedCoverUrl(data)));
	}

	const includeDescription = options?.includeDescription ?? true;
	if (includeDescription && data.description && data.description.trim()) {
		const formattedDescription = convertDescriptionTimestampsToMediaExtended(
			data.description.trim(),
			data.videoId
		);
		sections.push(`# Description\n\n${formattedDescription}`);
	}

	if (transcriptText && transcriptText.trim()) {
		sections.push(`# Transcript\n\n${transcriptText.trim()}`);
	}

	let body = sections.join('\n\n');
	if (relatedNoteLink) {
		body = addRelatedLink(body, relatedNoteLink);
	}

	return body.trim() ? `${fm}\n\n${body.trim()}\n` : `${fm}\n`;
}

/**
 * Finds a markdown section (`# Heading` at the given level, case-insensitive) outside frontmatter and
 * code fences. Returns the line index of the heading and the line index where the section ends
 * (the next heading of the same or a higher level, or the number of lines).
 */
export function findMarkdownSection(content: string, heading: string, level = 1): { start: number; end: number } | null {
	const lines = content.split('\n');
	let i = 0;
	if (lines[0]?.trim() === '---') {
		const close = lines.findIndex((line, idx) => idx > 0 && line.trim() === '---');
		i = close >= 0 ? close + 1 : 0;
	}

	const target = heading.trim().toLowerCase();
	let inFence = false;
	let start = -1;
	for (; i < lines.length; i++) {
		if (/^\s*(```|~~~)/.test(lines[i])) {
			inFence = !inFence;
			continue;
		}
		if (inFence) continue;
		const match = lines[i].match(/^(#{1,6}) +(.+?)\s*$/);
		if (!match) continue;
		const lineLevel = match[1].length;
		if (start >= 0) {
			if (lineLevel <= level) {
				return { start, end: i };
			}
			continue;
		}
		if (lineLevel === level && match[2].toLowerCase() === target) {
			start = i;
		}
	}
	return start >= 0 ? { start, end: lines.length } : null;
}

/**
 * Checks whether a note has a `# Heading` section at the given level (default level 1).
 */
export function hasMarkdownSection(content: string, heading: string, level = 1): boolean {
	return findMarkdownSection(content, heading, level) !== null;
}

/**
 * Writes a heading (at `level`, default `#`) + body into a note. Replaces the section if it exists;
 * otherwise inserts it before the earliest of the level-1 `insertBefore` headings that exists, or
 * appends it at the end. Sections are separated by a single empty line, with an empty line after each heading.
 */
export function upsertMarkdownSection(
	content: string,
	heading: string,
	body: string,
	insertBefore: string[] = [],
	level = 1
): string {
	const lines = content.replace(/\r\n/g, '\n').split('\n');
	const normalized = lines.join('\n');
	const sectionText = `${'#'.repeat(level)} ${heading}\n\n${body.trim()}`;

	const join = (before: string[], after: string[]): string => {
		const head = before.join('\n').replace(/\s+$/, '');
		const tail = after.join('\n').replace(/^\s+/, '').replace(/\s+$/, '');
		return `${[head, sectionText, tail].filter(Boolean).join('\n\n')}\n`;
	};

	const existing = findMarkdownSection(normalized, heading, level);
	if (existing) {
		return join(lines.slice(0, existing.start), lines.slice(existing.end));
	}

	const anchors = insertBefore
		.map((h) => findMarkdownSection(normalized, h))
		.filter((s): s is { start: number; end: number } => s !== null)
		.sort((a, b) => a.start - b.start);
	if (anchors.length > 0) {
		return join(lines.slice(0, anchors[0].start), lines.slice(anchors[0].start));
	}

	return join(lines, []);
}

/**
 * Classifies a note for metadata refresh: a Media Extended companion note, a video summary note
 * (frontmatter has a `video_url`), or neither.
 */
export function getVideoNoteKind(content: string, filePath: string, mediaFolder: string): 'mediaExtended' | 'summary' | null {
	if (isMediaExtendedCompanionNote(content, filePath, mediaFolder)) {
		return 'mediaExtended';
	}
	const fmMatch = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
	if (fmMatch && /^video_url:\s*["']?https?:\/\//m.test(fmMatch[1])) {
		return 'summary';
	}
	return null;
}

/**
 * Whether a note has nothing after its frontmatter, so the summarizer can write the summary into it. Only the body
 * counts: a new note made from a template can have any properties (`tags`, a placeholder `type`, `status: draft`)
 * and still be waiting for its content.
 * @param content - The note's full text.
 * @returns True when the text after the frontmatter, or the whole text when there's none, is whitespace only.
 */
export function hasEmptyNoteBody(content: string): boolean {
	const fmMatch = content.match(/^---\r?\n(?:([\s\S]*?)\r?\n)?---[ \t]*(?:\r?\n|$)/);
	return content.slice(fmMatch?.[0].length ?? 0).trim() === '';
}

/**
 * Reads a note's `type` from its frontmatter text. The summarizer checks it this way rather than through Obsidian's
 * metadata cache, which can lag behind a note a template has only just written.
 * @param content - The note's full text.
 * @returns A one-line value trimmed and without its YAML quotes; for a block or list value, its lines as written,
 * joined with spaces (so it never matches a plain type name); `''` for an empty value; `undefined` when the note
 * has no `type` or no frontmatter.
 */
export function readFrontmatterType(content: string): string | undefined {
	const yaml = content.match(/^---\r?\n(?:([\s\S]*?)\r?\n)?---[ \t]*(?:\r?\n|$)/)?.[1];
	if (yaml === undefined) {
		return undefined;
	}
	const lines = yaml.split(/\r?\n/);
	const start = lines.findIndex((line) => /^type:/.test(line));
	if (start === -1) {
		return undefined;
	}

	const inline = lines[start].slice('type:'.length).trim();
	// Indented lines and `- ` items right after the key belong to a block or list value
	const continuation: string[] = [];
	for (const line of lines.slice(start + 1)) {
		if (!/^\s/.test(line) && !/^-(\s|$)/.test(line)) {
			break;
		}
		if (line.trim() !== '') {
			continuation.push(line.trim());
		}
	}
	if (continuation.length > 0) {
		return [inline, ...continuation].filter(Boolean).join(' ');
	}
	return unquoteYamlScalar(inline);
}

/**
 * Removes the quotes around a one-line YAML value, undoing the escapes each quote style allows, so `"New"`,
 * `'New'` and `New` compare equal.
 */
function unquoteYamlScalar(value: string): string {
	if (/^".*"$/.test(value)) {
		try {
			return String(JSON.parse(value)).trim();
		} catch {
			return value.slice(1, -1).trim();
		}
	}
	if (/^'.*'$/.test(value)) {
		return value.slice(1, -1).replace(/''/g, "'").trim();
	}
	return value;
}

/**
 * Extracts a note's frontmatter tags, whether written as a list, inline (`[a, b]`), or a single
 * value (`tags: a, b`). Strips quotes and leading `#`.
 */
export function extractFrontmatterTags(content: string): string[] {
	const fmMatch = content.replace(/\r\n/g, '\n').match(/^---\n(?:([\s\S]*?)\n)?---(?:\n|$)/);
	const tagsBlock = splitYamlBlocks(fmMatch?.[1] ?? '').find((block) => block.key === 'tags');
	if (!tagsBlock) {
		return [];
	}

	const raw: string[] = [];
	const inline = tagsBlock.lines[0].replace(/^tags:/, '').trim();
	if (inline.startsWith('[') && inline.endsWith(']')) {
		raw.push(...inline.slice(1, -1).split(','));
	} else if (inline) {
		raw.push(...inline.split(/[,\s]+/));
	}
	for (const line of tagsBlock.lines.slice(1)) {
		const item = line.match(/^\s*-\s+(.*)$/);
		if (item) {
			raw.push(item[1]);
		}
	}
	return raw.map((tag) => tag.trim().replace(/^['"]|['"]$/g, '').replace(/^#/, '')).filter(Boolean);
}

/**
 * Adds tags to a note's frontmatter `tags`, combining them with the existing tags through the same
 * `deduplicateTags()` used when summarizing. Leaves the rest of the frontmatter and the body unchanged,
 * and returns the note untouched when nothing new would be added. Creates frontmatter if there is none.
 */
export function addTagsToNoteContent(content: string, newTags: string[]): { content: string; added: string[] } {
	const existing = extractFrontmatterTags(content);
	const existingDeduplicated = new Set(deduplicateTags(existing));
	const combined = deduplicateTags([...existing, ...newTags]);
	const added = combined.filter((tag) => !existingDeduplicated.has(tag));
	if (added.length === 0) {
		return { content, added };
	}

	const tagsBlock = ['tags:', ...combined.map((tag) => `  - ${tag}`)].join('\n');
	const normalized = content.replace(/\r\n/g, '\n');
	const fmMatch = normalized.match(/^---\n(?:([\s\S]*?)\n)?---(?:\n|$)/);
	if (!fmMatch) {
		const body = normalized.replace(/^\s+/, '');
		return { content: body ? `---\n${tagsBlock}\n---\n\n${body}` : `---\n${tagsBlock}\n---\n`, added };
	}
	const merged = fmMatch[1] ? mergeYamlBlocks(fmMatch[1], tagsBlock) : tagsBlock;
	return { content: `---\n${merged}\n---\n${normalized.slice(fmMatch[0].length)}`, added };
}

/**
 * Splits YAML into top-level blocks: a `key:` line plus its indented/blank continuation lines.
 * Other unindented lines (e.g. comments) become their own key-less blocks.
 */
function splitYamlBlocks(yaml: string): { key: string | null; lines: string[] }[] {
	const blocks: { key: string | null; lines: string[] }[] = [];
	for (const line of yaml.split('\n')) {
		const keyMatch = line.match(/^([A-Za-z0-9_-]+):/);
		if (keyMatch) {
			blocks.push({ key: keyMatch[1], lines: [line] });
		} else if (/^\S/.test(line) || blocks.length === 0) {
			blocks.push({ key: null, lines: [line] });
		} else {
			blocks[blocks.length - 1].lines.push(line);
		}
	}
	return blocks;
}

/**
 * Merges top-level YAML blocks: keys present in `updatesYaml` replace the existing block in place
 * (including multi-line values like `description: |-`), keys not yet present are appended,
 * and every other existing key and comment is kept as-is.
 */
export function mergeYamlBlocks(existingYaml: string, updatesYaml: string): string {
	const updates = splitYamlBlocks(updatesYaml).filter((block) => block.key !== null);
	const updateMap = new Map(updates.map((block) => [block.key as string, block.lines]));
	const used = new Set<string>();

	const merged: string[] = [];
	for (const block of splitYamlBlocks(existingYaml)) {
		if (block.key !== null && updateMap.has(block.key)) {
			if (!used.has(block.key)) {
				merged.push(...(updateMap.get(block.key) as string[]));
				used.add(block.key);
			}
		} else {
			merged.push(...block.lines);
		}
	}
	for (const block of updates) {
		if (!used.has(block.key as string)) {
			merged.push(...block.lines);
		}
	}
	return merged.join('\n');
}

/**
 * Extracts the 11-character YouTube video ID from a watch, youtu.be, shorts, or embed URL.
 */
export function extractVideoIdFromUrl(url: string): string | null {
	return url.match(/(?:[?&]v=|youtu\.be\/|\/shorts\/|\/embed\/)([a-zA-Z0-9_-]{11})/)?.[1] ?? null;
}

/**
 * Checks whether any of the given frontmatter keys holds a YouTube URL for `videoId`
 * (e.g. `video_url` for summary notes, `video` / `media` for Media Extended notes).
 */
export function frontmatterMatchesVideo(
	frontmatter: Record<string, unknown> | undefined | null,
	keys: string[],
	videoId: string
): boolean {
	if (!frontmatter) return false;
	return keys.some((key) => {
		const value = frontmatter[key];
		return typeof value === 'string' && isYouTubeVideoUrl(value) && extractVideoIdFromUrl(value) === videoId;
	});
}

/**
 * Adds a Media Extended note's `type` and OKF `resource` when its frontmatter doesn't have them, and changes
 * nothing else: `type` goes first, and `resource` right after `video`, where new notes have them. `resource`
 * repeats the note's own `video` value, and is only added when that value is a web address, so a note that
 * plays a local file or names its video with `media:` gets none.
 * @param yaml - The frontmatter text between the `---` lines.
 * @param data - The `type` to add and whether to add `resource` (see `MediaExtendedMetadata`).
 */
export function addMissingMediaExtendedKeys(
	yaml: string,
	data: Pick<MediaExtendedMetadata, 'type' | 'resource' | 'okfDescription'>
): string {
	const lines = yaml.split('\n');
	const hasKey = (key: string) => lines.some((line) => line.startsWith(`${key}:`));
	const hasType = hasKey('type');
	const hasDescription = hasKey('description');
	if (data.resource && !hasKey('resource')) {
		const videoIndex = lines.findIndex((line) => line.startsWith('video:'));
		const videoUrl = videoIndex === -1 ? '' : lines[videoIndex].slice('video:'.length).trim().replace(/^["']|["']$/g, '');
		if (/^https?:\/\//i.test(videoUrl)) {
			lines.splice(videoIndex + 1, 0, `resource: ${videoUrl}`);
		}
	}
	const typeLine = buildTypeLine(data);
	if (typeLine && !hasType) {
		lines.unshift(typeLine);
	}
	// The OKF one-line description goes after `type`, as in new notes; a `description` the note has is never replaced
	const descriptionLine = buildDescriptionLine({ description: data.okfDescription });
	if (descriptionLine && !hasDescription && !insertAfterKey(lines, 'type', [descriptionLine])) {
		lines.unshift(descriptionLine);
	}
	return lines.join('\n');
}

/**
 * Renames a Media Extended note's `description` to `video_description`, in place and keeping its value, when it
 * holds the video's own text as plugin versions before 1.26.0 wrote it: a block or empty value, in a note without
 * `video_description` (see `isLegacyDescriptionValue()`). A one-line `description` is a summary, not the video's
 * text, so it's left alone, as is any `description` in a note that already has `video_description`.
 * @param yaml - The frontmatter text between the `---` lines.
 */
export function renameLegacyMediaExtendedDescription(yaml: string): string {
	const lines = yaml.split('\n');
	if (lines.some((line) => line.startsWith('video_description:'))) {
		return yaml;
	}
	const index = lines.findIndex((line) => /^description:/.test(line));
	if (index === -1 || !isLegacyDescriptionValue(lines[index].slice('description:'.length))) {
		return yaml;
	}
	lines[index] = `video_description:${lines[index].slice('description:'.length)}`;
	return lines.join('\n');
}

/**
 * Removes the `type`, `resource` and OKF `description` lines from freshly built Media Extended frontmatter, so
 * merging it into an existing note neither replaces the note's own values nor appends missing ones at the end
 * (see `addMissingMediaExtendedKeys()`, which adds them in place afterwards).
 */
function withoutMediaExtendedKeys(freshYaml: string): string {
	return freshYaml.split('\n').filter((line) => !/^(?:type|resource|description):/.test(line)).join('\n');
}

/**
 * Moves a top-level property's block (its line and any indented lines) to just after another property.
 * Nothing moves when either property is missing.
 */
function moveYamlBlockAfter(yaml: string, key: string, afterKey: string): string {
	const blocks = splitYamlBlocks(yaml);
	const from = blocks.findIndex((block) => block.key === key);
	if (from === -1 || !blocks.some((block) => block.key === afterKey)) {
		return yaml;
	}
	const [moved] = blocks.splice(from, 1);
	blocks.splice(blocks.findIndex((block) => block.key === afterKey) + 1, 0, moved);
	return blocks.flatMap((block) => block.lines).join('\n');
}

/**
 * Merges freshly built Media Extended frontmatter into a note's existing frontmatter:
 * - an old-form `description` is first renamed to `video_description` (see `renameLegacyMediaExtendedDescription()`);
 * - the plugin's other properties replace the note's in place;
 * - `video_description`, when the note had none, goes after `title`, where new notes have it, not at the end;
 * - `type`, `resource` and the OKF `description` are only added when missing (see `addMissingMediaExtendedKeys()`).
 */
function mergeMediaExtendedYaml(
	existingYaml: string,
	freshYaml: string,
	keys: Pick<MediaExtendedMetadata, 'type' | 'resource' | 'okfDescription'>
): string {
	const renamed = renameLegacyMediaExtendedDescription(existingYaml);
	let merged = mergeYamlBlocks(renamed, withoutMediaExtendedKeys(freshYaml));
	if (!/^video_description:/m.test(renamed)) {
		merged = moveYamlBlockAfter(merged, 'video_description', 'title');
	}
	return addMissingMediaExtendedKeys(merged, keys);
}

/**
 * Returns `freshContent` (a regenerated note), but with any frontmatter properties from `existingContent`
 * that the fresh note doesn't set carried over (e.g. user-added keys and tags). Used when rebuilding a note.
 * @param mediaExtendedKeys - For a Media Extended note: its `type`, OKF `resource` and OKF `description` are only
 *   added when missing, in place, and never replaced, and an old-form `description` becomes `video_description`
 *   (see `mergeMediaExtendedYaml()`).
 */
export function keepExtraFrontmatter(
	existingContent: string,
	freshContent: string,
	mediaExtendedKeys?: Pick<MediaExtendedMetadata, 'type' | 'resource' | 'okfDescription'>
): string {
	const pattern = /^---\n(?:([\s\S]*?)\n)?---(?:\n|$)/;
	const existingMatch = existingContent.replace(/\r\n/g, '\n').match(pattern);
	const fresh = freshContent.replace(/\r\n/g, '\n');
	const freshMatch = fresh.match(pattern);
	if (!existingMatch?.[1] || !freshMatch) {
		return freshContent;
	}
	const freshYaml = freshMatch[1] ?? '';
	const merged = mediaExtendedKeys
		? mergeMediaExtendedYaml(existingMatch[1], freshYaml, mediaExtendedKeys)
		: mergeYamlBlocks(existingMatch[1], freshYaml);
	return `---\n${merged}\n---\n${fresh.slice(freshMatch[0].length)}`;
}

/**
 * Refreshes the frontmatter of a Media Extended note from fresh video metadata, keeping the existing
 * `mx-uid`, any other keys, and the note body. Notes that reference the video via `media:` don't get
 * a duplicate `video:` key. The video's text goes in `video_description`, and an old-form `description` is renamed
 * to it. `metadata.type`, `metadata.resource` and `metadata.okfDescription` are only added when the note doesn't
 * have them, in place, and never replace the note's own values (see `mergeMediaExtendedYaml()`).
 */
export function refreshMediaExtendedNoteContent(content: string, metadata: MediaExtendedMetadata): string {
	const normalized = content.replace(/\r\n/g, '\n');
	const fmMatch = normalized.match(/^---\n([\s\S]*?)\n---(?:\n|$)/);
	const existingYaml = fmMatch?.[1] ?? '';
	const existingUid = existingYaml.match(/^mx-uid:\s*([A-Za-z0-9_-]+)/m)?.[1];

	const fresh = buildMediaExtendedFrontmatter({ ...metadata, mxUid: existingUid ?? metadata.mxUid });
	let freshYaml = fresh.replace(/^---\n/, '').replace(/\n---$/, '');
	if (/^media:/m.test(existingYaml) && !/^video:/m.test(existingYaml)) {
		freshYaml = freshYaml.split('\n').filter((line) => !line.startsWith('video:')).join('\n');
	}

	if (!fmMatch) {
		const body = normalized.replace(/^\s+/, '');
		return body ? `${fresh}\n\n${body}` : `${fresh}\n`;
	}
	const body = normalized.slice(fmMatch[0].length);
	const merged = mergeMediaExtendedYaml(existingYaml, freshYaml, metadata);
	return `---\n${merged}\n---\n${body}`;
}

/**
 * Ensures the `# first` section comes before the `# second` section (e.g. Description before Transcript).
 * If both exist and are out of order, moves the first section to directly above the second.
 */
export function ensureSectionOrder(content: string, first: string, second: string): string {
	const normalized = content.replace(/\r\n/g, '\n');
	const firstSection = findMarkdownSection(normalized, first);
	const secondSection = findMarkdownSection(normalized, second);
	if (!firstSection || !secondSection || firstSection.start < secondSection.start) {
		return content;
	}

	const lines = normalized.split('\n');
	const moved = lines.slice(firstSection.start, firstSection.end).join('\n').trim();
	const remaining = [...lines.slice(0, firstSection.start), ...lines.slice(firstSection.end)];
	const head = remaining.slice(0, secondSection.start).join('\n').replace(/\s+$/, '');
	const tail = remaining.slice(secondSection.start).join('\n').replace(/^\s+/, '').replace(/\s+$/, '');
	return `${[head, moved, tail].filter(Boolean).join('\n\n')}\n`;
}

/**
 * Writes the `# Description` or `# Transcript` section of a Media Extended companion note, replacing it when
 * present, and keeps the note's section order: Description, Transcript, then Related. A Description found
 * below the Transcript is moved above it.
 */
export function upsertMediaExtendedSection(content: string, section: 'description' | 'transcript', body: string): string {
	const heading = section === 'description' ? 'Description' : 'Transcript';
	const insertBefore = section === 'description' ? ['Transcript', 'Related'] : ['Related'];
	return ensureSectionOrder(upsertMarkdownSection(content, heading, body, insertBefore), 'Description', 'Transcript');
}

/**
 * Finds the notes in `folderPath` (and its subfolders) whose frontmatter links to `videoId` under one of `keys`
 * (e.g. `video_url` for summary notes, `video` / `media` for Media Extended notes).
 * @param frontmatterOf - Returns a note's parsed frontmatter (from Obsidian's metadata cache).
 */
export function findNotesForVideo<T extends { path: string }>(
	files: T[],
	folderPath: string,
	videoId: string,
	keys: string[],
	frontmatterOf: (file: T) => Record<string, unknown> | undefined | null
): T[] {
	return filterFilesByFolderPaths(files, [folderPath]).filter((file) => frontmatterMatchesVideo(frontmatterOf(file), keys, videoId));
}

/**
 * Filters a list of files by target folder paths (prefix match).
 * If targetFolders is empty, returns all files.
 */
export function filterFilesByFolderPaths<T extends { path: string }>(
	files: T[],
	targetFolders: string[]
): T[] {
	if (!targetFolders || targetFolders.length === 0) {
		return files;
	}
	const normalizedTargets = targetFolders
		.map((f) => f.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, ''))
		.filter((f) => f.length > 0);

	if (normalizedTargets.length === 0) {
		return files;
	}

	return files.filter((file) => {
		const filePath = file.path.replace(/\\/g, '/');
		return normalizedTargets.some(
			(folder) => filePath.startsWith(folder + '/') || filePath === folder
		);
	});
}

/**
 * Filters a list of files by a specific folder (or vault root).
 * If folder is root, returns all files.
 */
export function filterFilesByFolder<T extends { path: string }>(
	files: T[],
	folder: { path: string; isRoot(): boolean }
): T[] {
	if (folder.isRoot()) {
		return files;
	}
	const folderPath = folder.path.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
	return files.filter((file) => {
		const filePath = file.path.replace(/\\/g, '/');
		return filePath.startsWith(folderPath + '/') || filePath === folderPath;
	});
}


