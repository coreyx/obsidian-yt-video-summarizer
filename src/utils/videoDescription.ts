/**
 * The OKF `description` property: a one-line summary of what a video covers, from a separate small AI request.
 * The reply is checked strictly and left out when it doesn't pass, because a wrong one-line description is worse
 * than none: it shows wherever the note is listed.
 */
import { sampleTranscriptForTopics } from './videoTopics';

/** The most words a `description` may have */
export const MAX_DESCRIPTION_WORDS = 25;

/**
 * Builds the prompt that asks the AI model for a one-line description of a video, from its title and a sample of
 * its transcript (the same sample topic inference uses, so the request stays small).
 */
export function buildVideoDescriptionPrompt(transcriptText: string, title?: string): string {
	const titleStr = title ? `Video title: ${title}\n\n` : '';
	return `You are writing the one-line description of a YouTube video for a note in Obsidian.

Read the transcript and write ONE plain sentence of at most ${MAX_DESCRIPTION_WORDS} words saying what the video covers.

Rules:
- Start with a verb such as Explains, Shows, Compares, Demonstrates or Reviews.
- Don't start with "This video", "In this video" or similar.
- Don't mention the creator, channel, speaker or host, and don't mention the transcript.
- No quotes, Markdown, hashtags, emoji or line breaks.
- Return ONLY the sentence.

${titleStr}Transcript:
${sampleTranscriptForTopics(transcriptText)}`;
}

/** A leading list marker or a label the model may put before its answer, e.g. `- `, `1. `, `Description:` */
const LEADING_MARKER = /^(?:[-*•]\s+|\d+[.)]\s+|[*_]*(?:one-line\s+)?(?:description|summary)[*_]*\s*:[*_]*\s*)/i;

/** Quotes and emphasis wrapped around the whole answer */
const WRAPPING_QUOTES = /^["'`“”‘’*_]+|["'`“”‘’*_]+$/g;

/** A filler opening such as "This video", "In this tutorial," or "The video", removed from the start */
const FILLER_OPENING = /^(?:in\s+)?(?:this|the)\s+(?:youtube\s+)?(?:video|talk|episode|tutorial|clip|lecture|presentation)\b\s*,?\s*/i;

/** What's left after a filler opening that can't start a description, as in "This video is about ..." */
const LINKING_VERB_START = /^(?:is|are|was|were)\b/i;

/** Wording about who made or presents the video, which a description shouldn't have */
const AUTHORSHIP_WORDING = /\b(?:the|this|our|my)\s+(?:creator|youtuber|vlogger|speaker|host|narrator|author|presenter|channel)\b/i;

/** A reply that says there's nothing to describe, or talks about the request instead of the video */
const PLACEHOLDER_ONLY = /^(?:n\/?a|none|null|unknown|not available|no description(?: available)?)[.!]?$/i;
const PLACEHOLDER_WORDING = /\b(?:I can(?:not|'t|’t)|I'm (?:unable|sorry)|I am (?:unable|sorry)|unable to|as an AI|transcript)\b/i;

/**
 * Turns the model's reply into a `description`, or `undefined` when it doesn't make a good one.
 *
 * The first non-empty line is kept. A leading list marker or `Description:` label, wrapping quotes and a filler
 * opening ("This video ...") are removed, and the first letter is capitalized. The reply is rejected when nothing
 * is left, when it runs over `MAX_DESCRIPTION_WORDS` words, when it talks about the creator or speaker, or when
 * it's a placeholder ("N/A", "I can't ...", a mention of the transcript).
 */
export function parseVideoDescription(text: string): string | undefined {
	const firstLine = (text ?? '').split(/\r?\n/).map((line) => line.trim()).find((line) => line.length > 0);
	if (!firstLine) {
		return undefined;
	}
	let description = firstLine
		.replace(LEADING_MARKER, '')
		.replace(WRAPPING_QUOTES, '')
		// Again, for a label inside the quotes: "Description: ..."
		.replace(LEADING_MARKER, '')
		.replace(/\s+/g, ' ')
		.trim();

	const withoutOpening = description.replace(FILLER_OPENING, '');
	if (withoutOpening !== description) {
		if (LINKING_VERB_START.test(withoutOpening)) {
			return undefined;
		}
		description = withoutOpening;
	}
	description = description.charAt(0).toUpperCase() + description.slice(1);

	if (!description
		|| description.split(' ').length > MAX_DESCRIPTION_WORDS
		|| AUTHORSHIP_WORDING.test(description)
		|| PLACEHOLDER_ONLY.test(description)
		|| PLACEHOLDER_WORDING.test(description)) {
		return undefined;
	}
	return description;
}
