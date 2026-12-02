import { arrayBufferToBase64, CachedMetadata, Editor, MarkdownView, Notice, Plugin, TFile, TFolder } from 'obsidian';
import { BatchItemResult, BatchOperationReport, MediaExtendedRunOptions, ModelConfig, PluginSettings, TranscriptResponse } from './types';

import { SettingsTab } from './ui/settings';
import { YouTubeService } from './services/youtube';
import { YouTubeURLModal } from './ui/modals/youtube-url';
import { CustomPromptModal } from './ui/modals/CustomPromptModal';
import { FolderSuggestModal } from './ui/modals/FolderSuggestModal';
import { BatchReportModal } from './ui/modals/BatchReportModal';
import { BatchProgressTracker } from './utils/BatchProgressTracker';
import { OperationProgress, shortenTitle } from './utils/OperationProgress';
import { formatLocalDateTime, formatLocalDateTimeWithOffset, noteCreatedMoment } from './utils/dateTime';
import { adaptPromptForWikilinks, PromptService } from './services/prompt';
import { SettingsManager } from './services/settingsManager';
import { ProvidersFactory } from './services/providers/providersFactory';
import { detectLMStudioServer } from './services/lmStudio';
import { AIModelProvider } from './types';
import {
	addRelatedLink,
	addTagsToNoteContent,
	applyFrontmatter,
	buildFrontmatter,
	buildCoverEmbed,
	buildMediaExtendedNote,
	convertDescriptionTimestampsToMediaExtended,
	convertTimestampsToLinks,
	findNotesForVideo,
	extractFrontmatterTags,
	extractVideoIdFromUrl,
	extractTagsFromText,
	extractYouTubeUrlFromNote,
	missingYouTubeVideoMessage,
	otherPlatformVideoHost,
	filterFilesByFolder,
	formatTranscript,
	FrontmatterData,
	getVideoNoteKind,
	hasMarkdownSection,
	hasRelatedMediaExtendedLink,
	isMediaExtendedCompanionNote,
	keepExtraFrontmatter,
	MediaExtendedMetadata,
	needsOkfDescription,
	refreshMediaExtendedNoteContent,
	sanitizeFileName,
	stripWikilinksFromTechnicalTerms,
	updateNoteContentWithFrontmatter,
	upsertMarkdownSection,
	upsertMediaExtendedSection,
	videoStatsFrontmatter,
	videoSourceFrontmatter,
} from './utils/frontmatter';
import { ConfirmModal } from './ui/modals/ConfirmModal';
import { buildVaultTagData, collectVaultTagCounts } from './utils/vaultTags';
import { collectVideoTags } from './utils/youtubeMetadata';
import {
	buildSummaryBody,
	blockedSummaryTargetMessage,
	chooseSummaryTarget,
	confirmSummaryTargetPrompt,
	editNote,
	composeSummaryNoteContent,
	findAvailableNotePath,
	frontmatterDescriptionToUse,
	frontmatterVideoDescription,
	insertLinkAtCursor,
	oneLineDescription,
	regeneratedNoteUrl,
	shouldOverwriteNoteType,
	insertTextAt,
	normalizeFolderSetting,
	replaceInNote,
	summarizingPlaceholder,
	withSummarizingPlaceholder,
	withoutSummarizingPlaceholder,
} from './utils/summaryNote';
import { defaultMediaExtendedRunOptions, resolveCompanionNoteOptions } from './utils/mediaExtendedOptions';
import { VaultTagData } from './types';
import { VIDEO_ID_REGEX } from './constants';
import { isYouTubeVideoUrl } from './utils/videoPlatform';

/** A new summary note created when summarizing from a non-blank note, and the link inserted for it */
interface PendingSummaryNote {
	file: TFile;
	sourceFile: TFile | null;
	link?: string;
	linkPrefix?: string;
}

/**
 * The empty note a summary is being written into, and what's needed to put it back if the run fails.
 * `replaceType` is true when its `type` is missing or the placeholder, so the note type replaces it.
 */
interface FilledSummaryNote {
	file: TFile;
	originalPath: string;
	replaceType: boolean;
}

/**
 * Represents the YouTube Summarizer Plugin.
 * This class extends the Plugin class and provides the main functionality
 * for the YouTube Summarizer Plugin.
 */
export class YouTubeSummarizerPlugin extends Plugin {
	settings: PluginSettings;
	private youtubeService: YouTubeService;
	private promptService: PromptService;
	private provider: AIModelProvider | null = null;
	/** The API key `provider` was built with, kept in memory only, to notice when its secret changes */
	private providerKey: string | null = null;
	private isProcessing = false;
	/** The running operation's live status, used to tell the user what is still in progress */
	private activeStatus: OperationProgress | BatchProgressTracker | null = null;
	private cachedVaultTagData: VaultTagData | null = null;
	private lastBatchReport: BatchOperationReport | null = null;

	/**
	 * Called when the plugin is loaded.
	 */
	async onload() {
		try {
			// Initialize services
			await this.initializeServices();

			// Add settings tab
			this.addSettingTab(new SettingsTab(this.app, this));

			// Register commands
			this.registerCommands();

			// Register context menu item for folders in File Explorer
			this.registerEvent(
				this.app.workspace.on('file-menu', (menu, file) => {
					if (file instanceof TFolder) {
						menu.addItem((item) => {
							item
								.setTitle('Create missing Media Extended notes in this folder')
								.setIcon('youtube')
								.onClick(async () => {
									await this.createMediaExtendedInFolder(file);
								});
						});
						menu.addItem((item) => {
							item
								.setTitle('Refresh video metadata in this folder')
								.setIcon('youtube')
								.onClick(async () => {
									await this.refreshVideoMetadataInFolder(file);
								});
						});
					} else if (file instanceof TFile && file.extension === 'md') {
						menu.addItem((item) => {
							item
								.setTitle('Refresh video metadata')
								.setIcon('youtube')
								.onClick(async () => {
									await this.refreshVideoMetadataInNote(file);
								});
						});

						// Offer the companion note in the other direction, based on the note's frontmatter
						const frontmatter = this.app.metadataCache.getFileCache(file)?.frontmatter;
						const mediaFolder = this.settings.getMediaExtendedFolder().trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '') || 'Media Library';
						const isMediaExtended = frontmatter?.['mx-uid'] != null || isMediaExtendedCompanionNote('', file.path, mediaFolder);
						if (!isMediaExtended && typeof frontmatter?.video_url === 'string' && isYouTubeVideoUrl(frontmatter.video_url)) {
							menu.addItem((item) => {
								item
									.setTitle('Create Media Extended note')
									.setIcon('youtube')
									.onClick(async () => {
										await this.createMediaExtendedNoteForSummaryNote(file);
									});
							});
						} else if (isMediaExtended && [frontmatter?.video, frontmatter?.media].some((v) => typeof v === 'string' && extractVideoIdFromUrl(v))) {
							menu.addItem((item) => {
								item
									.setTitle('Create video summary note')
									.setIcon('youtube')
									.onClick(async () => {
										await this.createSummaryNoteForMediaExtendedNote(file);
									});
							});
						}
					}
				})
			);

		} catch (error) {
			new Notice(`Error: ${error.message}`);
		}
	}

	onunload() {
		// A status notice stays up until it is hidden, so don't leave one behind
		if (this.activeStatus instanceof OperationProgress) {
			this.activeStatus.stop();
		}
	}

	public async saveData(data: any): Promise<void> {
		await super.saveData(data);
		await this.initializeServices();
	}

	/**
	 * Initializes the plugin services.
	 * This method creates instances of the required services and loads the plugin settings.
	 * @returns {Promise<void>} A promise that resolves when the services are initialized.
	 * @throws {Error} Throws an error if the services cannot be initialized.
	 */
	public async initializeServices(): Promise<void> {
		// Initialize settings manager if not already created
		if (!this.settings) {
			this.settings = new SettingsManager(this);
			await this.settings.loadSettings();
		}
		// Initialize youtube service
		if (!this.youtubeService) {
			this.youtubeService = new YouTubeService();
		}

		// Initialize prompt service
		this.promptService = new PromptService(this.settings.getCustomPrompt());

		// Initialize AI provider
		const selectedModel = this.settings.getSelectedModel();
		if (selectedModel) {
			this.provider = ProvidersFactory.createProvider(selectedModel, this.settings.getMaxTokens(), this.settings.getTemperature());
			this.providerKey = selectedModel.provider.apiKey;
		} else {
			this.provider = null;
			this.providerKey = null;
		}
	}

	/**
	 * Rebuilds the AI client when the selected provider's key, read from secret storage, is no longer the
	 * one the client was built with: the secret was changed here or in another plugin that shares it.
	 * @param selectedModel - The selected model, with its provider's key as read just now.
	 */
	private syncAIProviderKey(selectedModel: ModelConfig | null = this.settings.getSelectedModel()): void {
		if (selectedModel && this.provider && selectedModel.provider.apiKey !== this.providerKey) {
			this.provider = ProvidersFactory.createProvider(selectedModel, this.settings.getMaxTokens(), this.settings.getTemperature());
			this.providerKey = selectedModel.provider.apiKey;
		}
	}

	/**
	 * Registers the plugin commands.
	 * This method adds the commands to the Obsidian app.
	 * @returns {void}
	 */
	private registerCommands(): void {
		// Register the summarize command
		// Command to summarize a YouTube video from URL
		this.addCommand({
			id: 'summarize-youtube-video',
			name: 'Summarize youtube video',
			editorCallback: async (editor: Editor, view: MarkdownView) => {
				try {
					const selectedText = editor.getSelection().trim();
					if (
						selectedText &&
						YouTubeService.isYouTubeUrl(selectedText)
					) {
						await this.summarizeVideo(selectedText, editor, view);
					} else if (selectedText) {
						new Notice('Selected text is not a valid YouTube URL');
					} else {
						new YouTubeURLModal(
							this.app,
							async (url, mediaExtendedOptions) => {
								await this.summarizeVideo(url, editor, view, undefined, mediaExtendedOptions);
							},
							this.getDefaultMediaExtendedRunOptions(),
							true
						).open();
					}
				} catch (error) {
					new Notice(`Failed to process video: ${error.message}`);
					console.error('Failed to process video:', error);
				}
			},
		});

		// Command to summarize a YouTube video with custom prompt
		this.addCommand({
			id: 'summarize-youtube-video-prompt',
			name: 'Summarize youtube video (with prompt)',
			editorCallback: async (editor: Editor, view: MarkdownView) => {
				try {
					const selectedText = editor.getSelection().trim();
					if (
						selectedText &&
						YouTubeService.isYouTubeUrl(selectedText)
					) {
						new CustomPromptModal(
							this.app,
							async (customPrompt, mediaExtendedOptions) => {
								await this.summarizeVideo(selectedText, editor, view, customPrompt, mediaExtendedOptions);
							},
							this.getDefaultMediaExtendedRunOptions()
						).open();
					} else if (selectedText) {
						new Notice('Selected text is not a valid YouTube URL');
					} else {
						new YouTubeURLModal(
							this.app,
							async (url, urlMediaExtendedOptions) => {
								new CustomPromptModal(
									this.app,
									async (customPrompt, promptMediaExtendedOptions) => {
										await this.summarizeVideo(url, editor, view, customPrompt, promptMediaExtendedOptions);
									},
									urlMediaExtendedOptions
								).open();
							},
							this.getDefaultMediaExtendedRunOptions(),
							true
						).open();
					}
				} catch (error) {
					new Notice(`Failed to process video: ${error.message}`);
					console.error('Failed to process video:', error);
				}
			},
		});

		// Command to retrieve transcript only
		this.addCommand({
			id: 'get-youtube-video-transcript',
			name: 'Get YouTube video transcript',
			editorCallback: async (editor: Editor, view: MarkdownView) => {
				try {
					const selectedText = editor.getSelection().trim();
					if (
						selectedText &&
						YouTubeService.isYouTubeUrl(selectedText)
					) {
						await this.retrieveTranscript(selectedText, editor, view);
					} else if (selectedText) {
						new Notice('Selected text is not a valid YouTube URL');
					} else {
						const noteUrl = extractYouTubeUrlFromNote(editor.getValue());
						if (noteUrl) {
							await this.retrieveTranscript(noteUrl, editor, view);
						} else if (otherPlatformVideoHost(editor.getValue())) {
							// Fetching a YouTube transcript into another site's summary note would mix two videos
							new Notice(missingYouTubeVideoMessage(editor.getValue(), 'this note'));
						} else {
							new YouTubeURLModal(
								this.app,
								async (url, mediaExtendedOptions) => {
									await this.retrieveTranscript(url, editor, view, mediaExtendedOptions);
								},
								this.getDefaultMediaExtendedRunOptions(),
								true
							).open();
						}
					}
				} catch (error) {
					new Notice(`Failed to retrieve transcript: ${error.message}`);
					console.error('Failed to retrieve transcript:', error);
				}
			},
		});

		// Commands to add the video description / transcript to the active Media Extended note
		this.addCommand({
			id: 'add-description-to-media-extended-note',
			name: 'Add description to Media Extended note',
			editorCallback: async (_editor: Editor, view: MarkdownView) => {
				await this.addSectionToMediaExtendedNote(view.file, 'description');
			},
		});

		this.addCommand({
			id: 'add-description-to-video-summary-note',
			name: 'Add description to video summary note',
			editorCallback: async (_editor: Editor, view: MarkdownView) => {
				await this.addDescriptionToVideoSummaryNote(view.file);
			},
		});

		this.addCommand({
			id: 'add-transcript-to-media-extended-note',
			name: 'Add transcript to Media Extended note',
			editorCallback: async (_editor: Editor, view: MarkdownView) => {
				await this.addSectionToMediaExtendedNote(view.file, 'transcript');
			},
		});

		// Commands to create the companion note in the other direction for the current note
		this.addCommand({
			id: 'create-media-extended-note-for-current-note',
			name: 'Create Media Extended note for current note',
			editorCallback: async (_editor: Editor, view: MarkdownView) => {
				await this.createMediaExtendedNoteForSummaryNote(view.file);
			},
		});

		this.addCommand({
			id: 'create-video-summary-note-for-current-note',
			name: 'Create video summary note for current note',
			editorCallback: async (_editor: Editor, view: MarkdownView) => {
				await this.createSummaryNoteForMediaExtendedNote(view.file);
			},
		});

		// Commands to add tags to the current note's frontmatter
		this.addCommand({
			id: 'tag-with-ai',
			name: 'Tag with AI',
			editorCallback: async (_editor: Editor, view: MarkdownView) => {
				await this.tagNote(view.file, 'ai');
			},
		});

		this.addCommand({
			id: 'tag-with-youtube',
			name: 'Tag with YouTube',
			editorCallback: async (_editor: Editor, view: MarkdownView) => {
				await this.tagNote(view.file, 'youtube');
			},
		});

		// Command to insert the video cover as an inline image at the cursor
		this.addCommand({
			id: 'insert-video-cover-at-cursor',
			name: 'Insert video cover at cursor',
			editorCallback: async (editor: Editor, view: MarkdownView) => {
				await this.insertVideoCoverAtCursor(editor, view);
			},
		});

		// Command to create Media Extended notes for video summaries in a specific folder
		this.addCommand({
			id: 'create-missing-media-extended-notes-folder',
			name: 'Create Media Extended notes for video summaries in folder...',
			callback: () => {
				this.promptCreateMediaExtendedNotes();
			},
		});

		// Commands to refresh video metadata (frontmatter) in video summary and Media Extended notes
		this.addCommand({
			id: 'refresh-video-metadata-current-note',
			name: 'Refresh video metadata in current note',
			editorCallback: async (_editor: Editor, view: MarkdownView) => {
				if (view.file) {
					await this.refreshVideoMetadataInNote(view.file);
				}
			},
		});

		this.addCommand({
			id: 'refresh-video-metadata-folder',
			name: 'Refresh video metadata in folder...',
			callback: () => {
				this.promptRefreshVideoMetadata();
			},
		});

		// Command to auto-detect and connect to a running LM Studio instance
		this.addCommand({
			id: 'detect-connect-lm-studio',
			name: 'Detect and connect local LM Studio instance',
			callback: async () => {
				await this.detectAndConnectLMStudio();
			},
		});

		// Command to view the last batch operation report & logs
		this.addCommand({
			id: 'view-last-batch-report',
			name: 'View last batch operation report & logs',
			callback: () => {
				this.showLastBatchReport();
			},
		});
	}

	/**
	 * Retrieves the report of the most recently executed batch operation, if any.
	 */
	public getLastBatchReport(): BatchOperationReport | null {
		return this.lastBatchReport;
	}

	/**
	 * Stores the report of the most recently executed batch operation.
	 */
	public setLastBatchReport(report: BatchOperationReport): void {
		this.lastBatchReport = report;
	}

	/**
	 * Displays the modal containing the complete logs and statistics of the last batch operation.
	 */
	public showLastBatchReport(): void {
		if (!this.lastBatchReport) {
			new Notice('No batch operation report available yet. Run an upgrade command first.');
			return;
		}
		new BatchReportModal(this.app, this.lastBatchReport).open();
	}

	/**
	 * Builds the per-run Media Extended options from the permanent settings.
	 */
	private getDefaultMediaExtendedRunOptions(): MediaExtendedRunOptions {
		return defaultMediaExtendedRunOptions(this.settings);
	}

	/**
	 * Summarizes the YouTube video for the given URL and updates the markdown view with the summary.
	 * @param url - The URL of the YouTube video to summarize.
	 * @param editor - The editor instance where the content will be inserted.
	 * @param view - The active markdown view.
	 * @param customPrompt - Optional custom prompt instructions.
	 * @param mediaExtendedOptions - Optional per-run Media Extended options (defaults to permanent settings).
	 * @returns {Promise<void>} A promise that resolves when the video is summarized.
	 *
	 * When triggered from a note with nothing after its frontmatter, the summary is written into that note (after
	 * asking, unless its name starts with "Untitled"), and nothing is written when the note's `type` is its own (see
	 * `chooseSummaryTarget()`). Otherwise a new note is created in the video summaries folder, linked at the cursor,
	 * and filled in when the summary is done. All writes go through the vault, so the user can switch notes while
	 * the summary is generated.
	 */
	private async summarizeVideo(
		url: string,
		editor: Editor,
		view?: MarkdownView,
		customPrompt?: string,
		mediaExtendedOptions: MediaExtendedRunOptions = this.getDefaultMediaExtendedRunOptions()
	): Promise<void> {

		if (!this.ensureAIReady()) {
			return;
		}
		// Checked before the dialog below, so the user isn't asked about a run that then can't start
		if (this.isProcessing) {
			this.showBusyNotice();
			return;
		}

		// Step 0: Decide where the summary goes, before the run starts, since it may mean asking the user
		const sourceFile = view?.file ?? null;
		const summaryTypes = { noteType: this.settings.getNoteType(), placeholderType: this.settings.getPlaceholderNoteType() };
		const target = chooseSummaryTarget(editor.getValue(), sourceFile?.basename ?? null, summaryTypes);
		if (target.target === 'blocked') {
			new Notice(blockedSummaryTargetMessage(sourceFile?.basename ?? '', target.type, summaryTypes), 10000);
			return;
		}
		if (target.target === 'current-note' && target.confirm && sourceFile) {
			const prompt = confirmSummaryTargetPrompt(sourceFile.basename, this.settings.getSetNoteTitleFromVideo());
			if (!await ConfirmModal.confirm(this.app, prompt.title, prompt.message, 'Use this note')) {
				return;
			}
		}

		const progress = this.beginOperation('Summarizing video');
		if (!progress) {
			return;
		}

		let pendingNote: PendingSummaryNote | null = null;
		let filledNote: FilledSummaryNote | null = null;
		let succeeded = false;

		try {

			// An empty note receives the summary directly; any other note gets a link at the cursor to a new note in
			// the video summaries folder
			let targetFile: TFile;
			if (target.target === 'current-note' && sourceFile) {
				targetFile = sourceFile;
				// The note shows what it's waiting for, as a new note does; a failed run takes this back out
				filledNote = { file: sourceFile, originalPath: sourceFile.path, replaceType: target.replaceType };
				await editNote(this.app, sourceFile, (current) => withSummarizingPlaceholder(current, url));
			} else {
				pendingNote = await this.createPendingSummaryNote(url, editor, sourceFile);
				targetFile = pendingNote.file;
			}

			// Step 1: Fetch the video transcript & metadata
			progress.setStage('Fetching transcript');
			let transcript: TranscriptResponse;
			try {
				transcript = await this.youtubeService.fetchTranscript(
					url,
					'en',
					this.settings.getYoutubeApiKey()
				);
			} catch (error) {
				progress.fail(`Error: ${error.message}`);
				return;
			}
			progress.setLabel(`Summarizing "${shortenTitle(transcript.title)}"`);
			const thumbnailUrl = await YouTubeService.getAvailableThumbnailUrl(transcript.videoId);

			// Step 1.5: New notes are always named after the video as soon as the title is known, and the empty note
			// the user started from is too when Set note title from video is on
			if (pendingNote) {
				await this.renamePendingSummaryNote(pendingNote, transcript.title);
			} else if (this.settings.getSetNoteTitleFromVideo()) {
				await this.setNoteTitle(targetFile, transcript.title);
			}

			// Steps 2–4, 6–7: AI summary, thumbnail text, tags, body, and frontmatter
			const parts = await this.buildSummaryNoteParts(transcript, url, thumbnailUrl, customPrompt, progress);
			let bodyContent = parts.bodyContent;
			const fmData = parts.fmData;

			// Step 7.5: Optionally create Media Extended companion note and link bidirectionally
			if (mediaExtendedOptions.createNote) {
				progress.setStage('Creating Media Extended note');

				try {
					// The summary note isn't written yet, so its new one-line description is passed along for the copy
					const mediaNote = await this.createMediaExtendedCompanionNote(transcript, targetFile, mediaExtendedOptions, undefined, fmData.description);
					if (mediaNote) {
						const mediaFolder = this.settings.getMediaExtendedFolder().trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '') || 'Media Library';
						const mediaLink = mediaFolder ? `${mediaFolder}/${mediaNote.basename}` : mediaNote.basename;
						bodyContent = addRelatedLink(bodyContent, mediaLink);
					}
				} catch (e) {
					console.error('Failed to create Media Extended companion note:', e);
				}
			}

			// Step 8: Write the frontmatter and body to the target note.
			// Written through the vault (not the editor) so it lands in the right note regardless of focus.
			// The empty note the user started from keeps its frontmatter (and anything typed into it meanwhile): the
			// body is appended and the frontmatter merged in, without the Summarizing line. Its placeholder `type` is
			// replaced whatever Replace existing note type says, and a template's `status: draft` goes.
			progress.setStage('Writing note');
			// The note already exists (the empty note, or the placeholder made at the start), so created is its file's creation time
			Object.assign(fmData, this.createdFrontmatter(targetFile.stat.ctime));
			const typeOptions = this.noteTypeOptions(targetFile.path);
			const writeOptions = filledNote
				? { ...typeOptions, overwriteType: typeOptions.overwriteType || filledNote.replaceType, removeDraftStatus: true }
				: typeOptions;
			await this.app.vault.process(targetFile, (current) =>
				composeSummaryNoteContent(current, pendingNote !== null, fmData, bodyContent, writeOptions, filledNote ? url : undefined)
			);
			succeeded = true;

			progress.done(pendingNote
				? `Summary saved to "${targetFile.basename}"`
				: 'Summary generated successfully!');
		} catch (error) {
			progress.fail(`Error: ${error.message}`);
			console.error('Summary generation failed:', error);
		} finally {
			if (pendingNote && !succeeded) {
				await this.discardPendingSummaryNote(pendingNote);
			}
			if (filledNote && !succeeded) {
				await this.restoreFilledSummaryNote(filledNote, url);
			}
			this.endOperation(progress);
		}
	}

	/**
	 * Puts the empty note a failed summary was going into back as it was: the `Summarizing…` line is removed, and the
	 * note gets its old name back when it was renamed and nothing has taken that name since.
	 * @param url - The video URL in the `Summarizing…` line.
	 */
	private async restoreFilledSummaryNote(filled: FilledSummaryNote, url: string): Promise<void> {
		try {
			await editNote(this.app, filled.file, (current) => withoutSummarizingPlaceholder(current, url));
			if (filled.file.path !== filled.originalPath && !this.app.vault.getAbstractFileByPath(filled.originalPath)) {
				await this.app.fileManager.renameFile(filled.file, filled.originalPath);
			}
		} catch (error) {
			console.error('Failed to restore the note after a failed summary:', error);
		}
	}

	/**
	 * Starts a single operation and its live status. Returns null, after telling the user what is
	 * still running, when another operation is in progress. Pair with endOperation() in a finally block.
	 */
	private beginOperation(label: string): OperationProgress | null {
		if (this.isProcessing) {
			this.showBusyNotice();
			return null;
		}
		this.isProcessing = true;
		const progress = new OperationProgress(this, label);
		this.activeStatus = progress;
		return progress;
	}

	/**
	 * Ends the running operation. A status that wasn't finished with done() / fail() is hidden.
	 */
	private endOperation(progress?: OperationProgress): void {
		progress?.stop();
		this.activeStatus = null;
		this.isProcessing = false;
	}

	/**
	 * Tells the user which operation is still running, and for how long.
	 */
	private showBusyNotice(): void {
		new Notice(this.activeStatus
			? `Still busy: ${this.activeStatus.describe()}. Please wait for it to finish.`
			: 'Another operation is still running, please wait...');
	}

	/**
	 * The active AI model's name for status lines.
	 */
	private getActiveModelLabel(): string {
		const model = this.settings.getSelectedModel();
		return model ? (model.displayName || model.name) : 'AI';
	}

	/**
	 * Checks that an AI model is selected, has an API key, and its provider is initialized,
	 * showing a Notice and returning false otherwise.
	 */
	private ensureAIReady(): boolean {
		const selectedModel = this.settings.getSelectedModel();
		if (!selectedModel) {
			new Notice('No AI model selected. Please select a model in the plugin settings.');
			return false;
		}
		if (!selectedModel.provider.apiKey) {
			const secretId = selectedModel.provider.apiKeySecret;
			new Notice(secretId
				? `${selectedModel.provider.name}'s API key isn't set on this device. Create the secret "${secretId}" or choose another in the plugin settings.`
				: selectedModel.provider.isBuiltIn
					? `${selectedModel.provider.name} API key is missing. Please set it in the plugin settings.`
					// A provider the user added may be a local server that checks no keys
					: `${selectedModel.provider.name} API key is missing. Choose its secret in the plugin settings, or turn on Needs no API key if the server doesn't check keys.`);
			return false;
		}
		if (!this.provider) {
			new Notice('AI provider not initialized. Please check your settings.');
			return false;
		}
		this.syncAIProviderKey(selectedModel);
		return true;
	}

	/**
	 * Finds notes for a video in a folder (and its subfolders) by the video URL in their frontmatter
	 * `keys`. Only that folder is searched, never the whole vault.
	 */
	private findVideoNotesInFolder(folderPath: string, videoId: string, keys: string[]): TFile[] {
		return findNotesForVideo(this.app.vault.getMarkdownFiles(), folderPath, videoId, keys, (file) =>
			this.app.metadataCache.getFileCache(file)?.frontmatter
		);
	}

	/**
	 * Creates (or, after confirmation, rebuilds) the Media Extended companion note for a video summary note,
	 * and links the two notes under # Related. Only the Media Extended notes folder is checked for an existing one.
	 */
	public async createMediaExtendedNoteForSummaryNote(file: TFile | null): Promise<void> {
		if (!file) {
			new Notice('Open a video summary note first.');
			return;
		}
		if (this.isProcessing) {
			this.showBusyNotice();
			return;
		}

		const content = await this.app.vault.read(file);
		const mediaFolder = this.settings.getMediaExtendedFolder().trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '') || 'Media Library';
		if (getVideoNoteKind(content, file.path, mediaFolder) !== 'summary') {
			new Notice(`"${file.basename}" isn't a video summary note (expected video_url frontmatter).`);
			return;
		}
		const url = extractYouTubeUrlFromNote(content);
		const videoId = url ? extractVideoIdFromUrl(url) : null;
		if (!url || !videoId) {
			new Notice(missingYouTubeVideoMessage(content, `"${file.basename}"`));
			return;
		}

		const existing = this.findVideoNotesInFolder(mediaFolder, videoId, ['video', 'media'])[0] ?? null;
		if (existing) {
			const rebuild = await ConfirmModal.confirm(
				this.app,
				'Rebuild Media Extended note?',
				`"${existing.basename}" in "${mediaFolder}" is already the Media Extended note for this video. Rebuild it? Its body (cover, description, transcript) is regenerated; frontmatter properties you added are kept.`,
				'Rebuild'
			);
			if (!rebuild) {
				return;
			}
		}

		const progress = this.beginOperation(`${existing ? 'Rebuilding' : 'Creating'} Media Extended note for "${shortenTitle(file.basename)}"`);
		if (!progress) {
			return;
		}

		try {
			progress.setStage('Fetching transcript');
			const transcript = await this.youtubeService.fetchTranscript(url, 'en', this.settings.getYoutubeApiKey());
			progress.setStage('Writing Media Extended note');
			const mediaNote = await this.createMediaExtendedCompanionNote(transcript, file, undefined, existing);
			if (!mediaNote) {
				throw new Error('Could not write the Media Extended note');
			}
			await this.app.vault.process(file, (current) => addRelatedLink(current, mediaNote.path.replace(/\.md$/, '')));
			progress.done(`${existing ? 'Rebuilt' : 'Created'} Media Extended note "${mediaNote.basename}"`);
		} catch (error) {
			progress.fail(`Failed to create Media Extended note: ${error.message}`);
			console.error('Failed to create Media Extended note for summary note:', error);
		} finally {
			this.endOperation(progress);
		}
	}

	/**
	 * Creates (or, after confirmation, regenerates) the AI video summary note for a Media Extended note
	 * whose video is on YouTube, in the video summaries folder, and links the two notes under # Related.
	 * Only the video summaries folder is checked for an existing one.
	 */
	public async createSummaryNoteForMediaExtendedNote(file: TFile | null): Promise<void> {
		if (!file) {
			new Notice('Open a Media Extended note first.');
			return;
		}
		if (this.isProcessing) {
			this.showBusyNotice();
			return;
		}

		const content = await this.app.vault.read(file);
		const mediaFolder = this.settings.getMediaExtendedFolder().trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '') || 'Media Library';
		if (getVideoNoteKind(content, file.path, mediaFolder) !== 'mediaExtended') {
			new Notice(`"${file.basename}" isn't a Media Extended note (expected it in "${mediaFolder}" or with mx-uid frontmatter).`);
			return;
		}

		// Only Media Extended notes whose media is a YouTube video (not local files or other sites)
		const frontmatter = this.app.metadataCache.getFileCache(file)?.frontmatter;
		const url = [frontmatter?.video, frontmatter?.media].find(
			(value): value is string => typeof value === 'string' && extractVideoIdFromUrl(value) !== null
		);
		const videoId = url ? extractVideoIdFromUrl(url) : null;
		if (!url || !videoId) {
			new Notice(`"${file.basename}" isn't for a YouTube video, so it can't be summarized.`);
			return;
		}

		if (!this.ensureAIReady()) {
			return;
		}

		const summaryFolder = this.getVideoSummaryFolderPath();
		const existing = this.findVideoNotesInFolder(summaryFolder, videoId, ['video_url'])[0] ?? null;
		if (existing) {
			const regenerate = await ConfirmModal.confirm(
				this.app,
				'Regenerate video summary?',
				`"${existing.basename}" in "${summaryFolder}" is already the summary note for this video. Regenerate it? Its body is replaced with a new AI summary; frontmatter properties and tags you added are kept.`,
				'Regenerate'
			);
			if (!regenerate) {
				return;
			}
		}

		const progress = this.beginOperation(`${existing ? 'Regenerating' : 'Creating'} summary for "${shortenTitle(file.basename)}"`);
		if (!progress) {
			return;
		}

		try {
			progress.setStage('Fetching transcript');
			const transcript = await this.youtubeService.fetchTranscript(url, 'en', this.settings.getYoutubeApiKey());
			const thumbnailUrl = await YouTubeService.getAvailableThumbnailUrl(transcript.videoId);
			// A one-line `description` the note already has is never replaced, so don't ask the AI model for another
			const describe = existing && this.settings.getAddOkfFields()
				? needsOkfDescription(await this.app.vault.cachedRead(existing))
				: true;
			// A regenerated note keeps its own video_url (e.g. a youtu.be link), so host and resource stay consistent with it
			const noteUrl = existing
				? regeneratedNoteUrl(this.app.metadataCache.getFileCache(existing)?.frontmatter?.video_url, url, videoId)
				: url;
			const { bodyContent, fmData } = await this.buildSummaryNoteParts(transcript, noteUrl, thumbnailUrl, undefined, progress, describe);
			const body = addRelatedLink(bodyContent, file.path.replace(/\.md$/, ''));

			progress.setStage('Writing note');
			let summaryFile: TFile;
			if (existing) {
				// Replace the body, merging the new frontmatter into the existing one (keeps added keys, merges tags).
				// created is only added when the note has none.
				Object.assign(fmData, this.createdFrontmatter(existing.stat.ctime));
				await this.app.vault.process(existing, (current) => {
					const existingFrontmatter = current.replace(/\r\n/g, '\n').match(/^---\n[\s\S]*?\n---/)?.[0];
					return existingFrontmatter
						? updateNoteContentWithFrontmatter(`${existingFrontmatter}\n\n${body}`, fmData, this.noteTypeOptions(existing.path))
						: `${buildFrontmatter(fmData)}\n\n${body}`;
				});
				summaryFile = existing;
			} else {
				await this.ensureFolderExists(summaryFolder);
				const path = this.getAvailableNotePath(summaryFolder, sanitizeFileName(transcript.title));
				// Created empty first so created can be read from the new file's own creation time
				summaryFile = await this.app.vault.create(path, '');
				Object.assign(fmData, this.createdFrontmatter(summaryFile.stat.ctime));
				await this.app.vault.process(summaryFile, () => `${buildFrontmatter(fmData)}\n\n${body}`);
			}

			await this.app.vault.process(file, (current) => addRelatedLink(current, summaryFile.path.replace(/\.md$/, '')));
			progress.done(`${existing ? 'Regenerated' : 'Created'} video summary note "${summaryFile.basename}"`);
		} catch (error) {
			progress.fail(`Failed to create video summary note: ${error.message}`);
			console.error('Failed to create video summary note for Media Extended note:', error);
		} finally {
			this.endOperation(progress);
		}
	}

	/**
	 * Builds a video summary note's body and frontmatter from a fetched transcript: runs the AI summary,
	 * thumbnail text extraction, and topic inference, collects tags (title/description hashtags, YouTube tags,
	 * AI topic tags, deduplicated), and renders the body. Throws if the AI summary fails.
	 * With *Add OKF fields* on, it also sets `resource` and, when `describe` is set, asks for the OKF `description`
	 * alongside the other requests. `created` and `generated` are set by the caller, from the note's file.
	 * @param describe - Whether to ask for a `description` (false when the note being regenerated already has one).
	 */
	private async buildSummaryNoteParts(
		transcript: TranscriptResponse,
		url: string,
		thumbnailUrl: string,
		customPrompt?: string,
		progress?: OperationProgress,
		describe = true
	): Promise<{ bodyContent: string; fmData: FrontmatterData }> {
		if (!this.provider) {
			throw new Error('AI provider not initialized. Please check your settings.');
		}

		// Build the prompt, then run summary generation, thumbnail text recognition, and topic inference concurrently
		const transcriptText = transcript.lines.map((line) => line.text).join(' ');
		const prompt = this.buildPrompt(transcriptText, customPrompt);
		progress?.setStage(`Generating summary with ${this.getActiveModelLabel()}`);
		const summaryPromise = this.provider.summarizeVideo(transcript.videoId, prompt);

		const thumbnailTextPromise = (async (): Promise<string> => {
			try {
				if (this.provider?.extractThumbnailText) {
					const buffer = await YouTubeService.fetchThumbnailBuffer(transcript.videoId);
					if (buffer) {
						const base64 = arrayBufferToBase64(buffer);
						return await this.provider.extractThumbnailText(base64, 'image/jpeg');
					}
				}
			} catch (e) {
				console.warn('Failed to extract thumbnail text:', e);
			}
			return '';
		})();

		const topicsPromise = (async (): Promise<string[]> => {
			try {
				if (this.settings.getInferTopics() && this.provider?.inferVideoTopics) {
					return await this.provider.inferVideoTopics(transcriptText, transcript.title);
				}
			} catch (e) {
				console.warn('Failed to infer video topics:', e);
			}
			return [];
		})();

		const addOkfFields = this.settings.getAddOkfFields();
		const descriptionPromise = (async (): Promise<string> => {
			try {
				if (addOkfFields && describe && this.provider?.describeVideo) {
					return await this.provider.describeVideo(transcriptText, transcript.title);
				}
			} catch (e) {
				console.warn('Failed to write the video description:', e);
			}
			return '';
		})();

		const [rawSummary, thumbnailText, topics, description] = await Promise.all([
			summaryPromise,
			thumbnailTextPromise,
			topicsPromise,
			descriptionPromise,
		]);
		const summary = this.settings.getLinkTechnicalTerms()
			? rawSummary
			: stripWikilinksFromTechnicalTerms(rawSummary);

		// Tags from title & description hashtags and YouTube tags; AI topic tags are added below
		const tagSources = {
			title: transcript.title,
			description: transcript.description,
			youtubeTags: transcript.tags,
			detectHashtags: this.settings.getDetectTagsInDescriptionAndTitle(),
			includeYouTubeTags: this.settings.getExtractYouTubeDataApiTags(),
		};
		const sourceTags = collectVideoTags(tagSources);

		let topicTags: string[] = [];
		if (this.settings.getAddTopicsAsTags() && this.provider?.generateTopics) {
			try {
				progress?.setStage(`Generating tags with ${this.getActiveModelLabel()}`);
				const vaultTagData = await this.rebuildVaultTagCache();
				topicTags = await this.provider.generateTopics(summary, {
					existingTags: sourceTags,
					vaultTags: vaultTagData.tags,
					groupPrefixes: vaultTagData.groupPrefixes,
					compressedContext: vaultTagData.compressedContext,
					title: transcript.title,
				});
			} catch (e) {
				console.warn('Failed to generate topic tags:', e);
			}
		}

		const allTags = collectVideoTags({ ...tagSources, topicTags });
		const inlineTags = this.settings.getAddInlineTags() ? allTags : undefined;
		const frontmatterTags = this.settings.getAddTagsToFrontmatter() ? allTags : undefined;

		const bodyContent = this.generateSummary(
			transcript,
			thumbnailUrl,
			url,
			summary,
			inlineTags,
			this.settings.getIncludeTitleInBody(),
			this.settings.getDumpTranscriptInSummary()
		);

		const playlist = this.settings.getDiscoverPlaylist() ? transcript.playlist : undefined;
		const pTitle = playlist?.title && playlist.title.trim().toLowerCase() !== 'playlist'
			? playlist.title.trim()
			: undefined;
		const fmData: FrontmatterData = {
			type: this.settings.getNoteType().trim() || undefined,
			description: description || undefined,
			title: transcript.title,
			video_url: url,
			...videoSourceFrontmatter(url),
			resource: addOkfFields ? url : undefined,
			channel_name: transcript.author,
			channel_username: transcript.channelUsername || '',
			channel_url: transcript.channelUrl,
			...videoStatsFrontmatter(transcript),
			thumbnail: thumbnailUrl,
			thumbnail_text: thumbnailText,
			video_description: this.settings.getAddDescriptionToFrontmatter() ? transcript.description : undefined,
			topic: topics.length > 0 ? topics : undefined,
			tags: frontmatterTags,
			playlist_title: pTitle,
			playlist_url: playlist?.url,
			playlist_id: playlist?.id,
			playlist_index: playlist?.index,
			playlist_count: playlist?.count,
		};

		return { bodyContent, fmData };
	}

	/**
	 * The `type` (from *Media Extended note type*), whether to write the OKF `resource` (from *Add OKF fields*) and
	 * the OKF one-line `description` for a Media Extended note. Each is only added to a note that doesn't have it
	 * (see `addMissingMediaExtendedKeys()`).
	 * @param okfDescription - The one-line description to add (see `mediaExtendedOkfDescription()`); none on Refresh.
	 */
	private mediaExtendedKeys(okfDescription?: string): Pick<MediaExtendedMetadata, 'type' | 'resource' | 'okfDescription'> {
		return {
			type: this.settings.getMediaExtendedNoteType().trim() || undefined,
			resource: this.settings.getAddOkfFields(),
			okfDescription,
		};
	}

	/**
	 * Chooses the OKF one-line `description` for a new or rebuilt Media Extended note, cheapest first: nothing when
	 * *Add OKF fields* is off or the note already has a one-line `description`; otherwise the description of the
	 * summary written in the same run, then the one-line description of the note the command started from, and only
	 * then, with *Describe Media Extended notes* on, one AI request on the transcript (or the video's own description
	 * when there is no transcript). A failed or rejected request leaves it out.
	 * @param transcript - The video's fetched transcript and metadata.
	 * @param originalFile - The note the command started from (a summary note, or the open note), if any.
	 * @param existingContent - The Media Extended note being rebuilt, if there is one.
	 * @param knownDescription - The description of the summary written in the same run, if any.
	 */
	private async mediaExtendedOkfDescription(
		transcript: TranscriptResponse,
		originalFile: TFile | null | undefined,
		existingContent: string | undefined,
		knownDescription: string | undefined
	): Promise<string | undefined> {
		if (!this.settings.getAddOkfFields()) {
			return undefined;
		}
		if (existingContent !== undefined && !needsOkfDescription(existingContent)) {
			return undefined;
		}
		const known = knownDescription?.trim();
		if (known) {
			return known;
		}
		if (originalFile) {
			const copied = oneLineDescription(this.app.metadataCache.getFileCache(originalFile)?.frontmatter, await this.app.vault.cachedRead(originalFile));
			if (copied) {
				return copied;
			}
		}
		if (!this.settings.getDescribeMediaExtendedNotes() || !this.provider?.describeVideo) {
			return undefined;
		}
		const describingModel = this.settings.getSelectedModel();
		if (!describingModel?.provider.apiKey) {
			// Optional: without a key on this device the description is simply left out
			return undefined;
		}
		this.syncAIProviderKey(describingModel);
		const source = (transcript.lines ?? []).map((line) => line.text).join(' ').trim() || (transcript.description ?? '').trim();
		if (!source) {
			return undefined;
		}
		try {
			return (await this.provider.describeVideo(source, transcript.title)) || undefined;
		} catch (e) {
			console.warn('Failed to write the Media Extended note description:', e);
			return undefined;
		}
	}

	/**
	 * The `created` value for a note, from its file's creation time, and with *Add OKF fields* on the OKF
	 * `generated` mapping for the same moment, with the UTC offset (see `noteCreatedMoment()`).
	 * @param creationTimeMs - The file's creation time (`TFile.stat.ctime`), or `undefined` when there's no file.
	 */
	private createdFrontmatter(creationTimeMs: number | undefined): Pick<FrontmatterData, 'created' | 'generated'> {
		const moment = noteCreatedMoment(creationTimeMs);
		return {
			created: formatLocalDateTime(moment),
			generated: this.settings.getAddOkfFields() ? { at: formatLocalDateTimeWithOffset(moment) } : undefined,
		};
	}

	/**
	 * Merge options that replace a note's existing `type` only when the *Replace existing note type* setting
	 * allows it for this note (see `shouldOverwriteNoteType()`).
	 * @param filePath - The note being written, or `undefined` when there is none.
	 */
	private noteTypeOptions(filePath: string | undefined): { overwriteType: boolean } {
		return {
			overwriteType: shouldOverwriteNoteType(this.settings.getNoteTypeOverwrite(), filePath, this.getVideoSummaryFolderPath()),
		};
	}

	/**
	 * Returns the normalized default / fallback folder for new video summary notes.
	 */
	private getVideoSummaryFolderPath(): string {
		return normalizeFolderSetting(this.settings.getVideoSummaryFolder(), 'Video Summaries');
	}

	/**
	 * Returns a vault path for `baseName` in `folderPath` that doesn't collide with an existing file,
	 * appending " (1)", " (2)", ... as needed. `currentPath` is treated as free (for renames).
	 */
	private getAvailableNotePath(folderPath: string, baseName: string, currentPath?: string, extension = 'md'): string {
		return findAvailableNotePath(folderPath, baseName, (path) => this.app.vault.getAbstractFileByPath(path) !== null, currentPath, extension);
	}

	/**
	 * Creates a placeholder note in the video summaries folder and, when started from a note,
	 * inserts a link to it at the cursor of that note.
	 */
	private async createPendingSummaryNote(url: string, editor: Editor, sourceFile: TFile | null): Promise<PendingSummaryNote> {
		const folderPath = this.getVideoSummaryFolderPath();
		await this.ensureFolderExists(folderPath);

		const videoId = url.match(VIDEO_ID_REGEX)?.[1] ?? 'video';
		const path = this.getAvailableNotePath(folderPath, `YouTube Summary ${videoId}`);
		const file = await this.app.vault.create(path, `${summarizingPlaceholder(url)}\n`);

		const pending: PendingSummaryNote = { file, sourceFile };
		if (sourceFile) {
			const link = this.app.fileManager.generateMarkdownLink(file, sourceFile.path);
			pending.linkPrefix = insertLinkAtCursor(editor, link);
			pending.link = link;
		}
		return pending;
	}

	/**
	 * Renames a pending summary note to the sanitized video title and updates the link in the source note.
	 * The link is updated directly so it doesn't depend on the "Automatically update internal links" preference.
	 */
	private async renamePendingSummaryNote(pending: PendingSummaryNote, title: string): Promise<void> {
		const sanitizedTitle = sanitizeFileName(title);
		const folderPath = pending.file.parent?.path ?? this.getVideoSummaryFolderPath();
		const targetPath = this.getAvailableNotePath(folderPath, sanitizedTitle, pending.file.path);
		if (targetPath === pending.file.path) {
			return;
		}

		try {
			await this.app.fileManager.renameFile(pending.file, targetPath);
		} catch (error) {
			console.error('Failed to rename new summary note:', error);
			return;
		}

		const { sourceFile, link: oldLink } = pending;
		if (sourceFile && oldLink) {
			const newLink = this.app.fileManager.generateMarkdownLink(pending.file, sourceFile.path);
			if (newLink !== oldLink) {
				await replaceInNote(this.app, sourceFile, oldLink, newLink);
			}
			pending.link = newLink;
		}
	}

	/**
	 * Removes a pending summary note (to the trash) and its link in the source note after a failed run.
	 */
	private async discardPendingSummaryNote(pending: PendingSummaryNote): Promise<void> {
		try {
			const { sourceFile, link, linkPrefix = '' } = pending;
			if (sourceFile && link) {
				await replaceInNote(this.app, sourceFile, `${linkPrefix}${link}`, '');
			}
			await this.app.fileManager.trashFile(pending.file);
		} catch (error) {
			console.error('Failed to clean up new summary note after error:', error);
		}
	}

	/**
	 * Rebuilds the compressed cache of all tags across the entire vault.
	 * Only executes if AI topic tagging (addTopicsAsTags) is enabled.
	 */
	public async rebuildVaultTagCache(): Promise<VaultTagData> {
		if (!this.settings.getAddTopicsAsTags()) {
			return { tags: [], groupPrefixes: [], compressedContext: '', totalCount: 0 };
		}

		// Obsidian's tag index; getTags() isn't in Obsidian's published typings, so check it exists first
		let appTags: Record<string, unknown> | null = null;
		try {
			if (typeof (this.app.metadataCache as any)?.getTags === 'function') {
				appTags = (this.app.metadataCache as any).getTags() || {};
			}
		} catch (e) {
			console.warn('Failed to read app.metadataCache.getTags():', e);
		}

		// Every markdown file's cached metadata, so frontmatter and inline tags are counted too
		let fileCaches: Array<CachedMetadata | null> = [];
		try {
			fileCaches = this.app.vault.getMarkdownFiles().map((file) => this.app.metadataCache.getFileCache(file));
		} catch (e) {
			console.warn('Failed to scan file caches for tags:', e);
		}

		const data = buildVaultTagData(collectVaultTagCounts(appTags, fileCaches), 1000);
		this.cachedVaultTagData = data;
		return data;
	}

	/**
	 * Renames the given note file based on the sanitized video title.
	 * Avoids collisions by appending a counter if a file with that name already exists.
	 */
	private async setNoteTitle(file: TFile, title: string): Promise<void> {
		const sanitizedTitle = sanitizeFileName(title);
		if (!sanitizedTitle || file.basename === sanitizedTitle) {
			return;
		}

		const targetPath = this.getAvailableNotePath(file.parent?.path ?? '', sanitizedTitle, file.path, file.extension || 'md');

		if (targetPath !== file.path) {
			try {
				await this.app.fileManager.renameFile(file, targetPath);
			} catch (error) {
				console.error('Failed to rename note:', error);
			}
		}
	}

	/**
	 * Ensures that a directory path exists in the Obsidian vault, creating nested folders if necessary.
	 */
	private async ensureFolderExists(folderPath: string): Promise<void> {
		const normalized = folderPath.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
		if (!normalized) return;
		const parts = normalized.split('/');
		let currentPath = '';
		for (const part of parts) {
			currentPath = currentPath ? `${currentPath}/${part}` : part;
			const fileOrFolder = this.app.vault.getAbstractFileByPath(currentPath);
			if (!fileOrFolder) {
				try {
					await this.app.vault.createFolder(currentPath);
				} catch (e) {
					// Ignore folder creation errors if folder was created concurrently
				}
			}
		}
	}

	/**
	 * Creates or updates a separate Media Extended companion note in the configured folder
	 * and links it back to the original summary/transcript note.
	 * Description/transcript inclusion defaults to the permanent settings unless overridden for this run.
	 * @param knownDescription - The one-line description of a summary written in the same run, copied into the note's
	 *   OKF `description` instead of asking the AI model for one (see `mediaExtendedOkfDescription()`).
	 */
	private async createMediaExtendedCompanionNote(
		transcript: TranscriptResponse,
		originalFile?: TFile | null,
		runOptions?: Pick<MediaExtendedRunOptions, 'includeDescription' | 'includeTranscript'>,
		existingCompanion?: TFile | null,
		knownDescription?: string
	): Promise<TFile | null> {
		const { includeDescription, includeTranscript } = resolveCompanionNoteOptions(runOptions, this.settings);

		const folderPath = this.settings.getMediaExtendedFolder().trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '') || 'Media Library';
		await this.ensureFolderExists(folderPath);

		// Rebuild a known companion in place (even if renamed); otherwise target the title-based path
		const sanitizedTitle = sanitizeFileName(transcript.title);
		const targetPath = existingCompanion?.path ?? `${folderPath}/${sanitizedTitle}.md`;

		if (originalFile && originalFile.path === targetPath) {
			return originalFile;
		}

		let existingMxUid: string | undefined;
		let existingContent: string | undefined;
		const existingAbstract = this.app.vault.getAbstractFileByPath(targetPath);
		let existingFile: TFile | null = null;
		if (existingAbstract instanceof TFile) {
			existingFile = existingAbstract;
			try {
				existingContent = await this.app.vault.read(existingFile);
				const uidMatch = existingContent.match(/^mx-uid:\s*([a-z0-9]+)/m);
				if (uidMatch) {
					existingMxUid = uidMatch[1];
				}
			} catch (e) {
				console.warn('Could not read existing Media Extended file content:', e);
			}
		}

		const okfDescription = await this.mediaExtendedOkfDescription(transcript, originalFile, existingContent, knownDescription);
		const metadata: MediaExtendedMetadata = {
			mxUid: existingMxUid,
			videoId: transcript.videoId,
			title: transcript.title,
			description: transcript.description,
			duration: transcript.duration,
			creator: transcript.author,
			publishedAt: transcript.publishedAt,
			viewCount: transcript.viewCount,
			likeCount: transcript.likeCount,
			aspectRatio: transcript.aspectRatio,
			cover: await YouTubeService.getCoverUrl(transcript.videoId),
			...this.mediaExtendedKeys(okfDescription),
		};

		let formattedTranscript = '';
		if (includeTranscript && transcript.lines && transcript.lines.length > 0) {
			formattedTranscript = formatTranscript(transcript.lines, transcript.videoId, {
				format: 'mediaExtended',
			});
		}

		let originalNoteLink: string | undefined;
		if (originalFile) {
			originalNoteLink = originalFile.parent && originalFile.parent.path !== '/' && originalFile.parent.path !== ''
				? `${originalFile.parent.path}/${originalFile.basename}`
				: originalFile.basename;
		}

		const noteContent = buildMediaExtendedNote(metadata, formattedTranscript, originalNoteLink, {
			includeDescription,
			embedCover: this.settings.getMediaExtendedEmbedCover(),
		});

		try {
			if (existingFile) {
				// Keep frontmatter properties the user added to the existing note
				await this.app.vault.modify(
					existingFile,
					existingContent ? keepExtraFrontmatter(existingContent, noteContent, this.mediaExtendedKeys(okfDescription)) : noteContent
				);
				return existingFile;
			} else {
				return await this.app.vault.create(targetPath, noteContent);
			}
		} catch (e) {
			console.error('Failed to create or update Media Extended companion note:', e);
			return null;
		}
	}

	/**
	 * Adds the video description or transcript to a Media Extended note as a `# Description` /
	 * `# Transcript` section, detecting the video from the note. If the section already exists,
	 * asks before replacing it. Timestamps are formatted as Media Extended playback links.
	 */
	public async addSectionToMediaExtendedNote(file: TFile | null, section: 'description' | 'transcript'): Promise<void> {
		if (!file) {
			new Notice('Open a Media Extended note first.');
			return;
		}

		const heading = section === 'description' ? 'Description' : 'Transcript';
		const content = await this.app.vault.read(file);
		const mediaFolder = this.settings.getMediaExtendedFolder().trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '') || 'Media Library';
		if (!isMediaExtendedCompanionNote(content, file.path, mediaFolder)) {
			new Notice(`"${file.basename}" isn't a Media Extended note (expected it in "${mediaFolder}" or with mx-uid frontmatter).`);
			return;
		}

		const url = extractYouTubeUrlFromNote(content);
		const videoId = url?.match(VIDEO_ID_REGEX)?.[1];
		if (!url || !videoId) {
			new Notice(missingYouTubeVideoMessage(content, `"${file.basename}"`));
			return;
		}

		if (hasMarkdownSection(content, heading)) {
			const replace = await ConfirmModal.confirm(
				this.app,
				`Replace # ${heading}?`,
				`"${file.basename}" already has a "# ${heading}" section. Continue and replace it with the ${section} from YouTube?`,
				'Replace'
			);
			if (!replace) {
				return;
			}
		}

		const progress = this.beginOperation(`Adding ${section} to "${shortenTitle(file.basename)}"`);
		if (!progress) {
			return;
		}

		try {
			let body: string;
			let source = '';
			if (section === 'description') {
				const result = await this.getDescriptionForNote(file, url, videoId, progress);
				if (!result.description.trim()) {
					new Notice('This video has no description.');
					return;
				}
				source = result.source;
				body = convertDescriptionTimestampsToMediaExtended(result.description.replace(/\r\n/g, '\n').trim(), videoId);
			} else {
				progress.setStage('Fetching transcript');
				const transcript = await this.youtubeService.fetchTranscript(url, 'en', this.settings.getYoutubeApiKey());
				if (!transcript.lines || transcript.lines.length === 0) {
					new Notice('No transcript lines found for this video.');
					return;
				}
				body = formatTranscript(transcript.lines, videoId, { format: 'mediaExtended' });
			}

			// Keeps the companion note order: # Description, # Transcript, # Related
			await this.app.vault.process(file, (current) => upsertMediaExtendedSection(current, section, body));
			progress.done(`Added ${section} to "${file.basename}"${source}`);
		} catch (error) {
			progress.fail(`Failed to add ${section}: ${error.message}`);
			console.error(`Failed to add ${section} to Media Extended note:`, error);
		} finally {
			this.endOperation(progress);
		}
	}

	/**
	 * Adds the video description to a video summary note body as a `## Description` section (matching the
	 * note's other `##` sections) with timestamps linked to the video in standard YouTube format, so they're
	 * clickable (they aren't in frontmatter). If the section already exists, asks before replacing it.
	 */
	public async addDescriptionToVideoSummaryNote(file: TFile | null): Promise<void> {
		if (!file) {
			new Notice('Open a video summary note first.');
			return;
		}

		const content = await this.app.vault.read(file);
		const mediaFolder = this.settings.getMediaExtendedFolder().trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '') || 'Media Library';
		if (getVideoNoteKind(content, file.path, mediaFolder) !== 'summary') {
			new Notice(`"${file.basename}" isn't a video summary note (expected video_url frontmatter). For Media Extended notes, use "Add description to Media Extended note".`);
			return;
		}

		const url = extractYouTubeUrlFromNote(content);
		const videoId = url?.match(VIDEO_ID_REGEX)?.[1];
		if (!url || !videoId) {
			new Notice(missingYouTubeVideoMessage(content, `"${file.basename}"`));
			return;
		}

		if (hasMarkdownSection(content, 'Description', 2)) {
			const replace = await ConfirmModal.confirm(
				this.app,
				'Replace ## Description?',
				`"${file.basename}" already has a "## Description" section. Continue and replace it with the description from YouTube?`,
				'Replace'
			);
			if (!replace) {
				return;
			}
		}

		const progress = this.beginOperation(`Adding description to "${shortenTitle(file.basename)}"`);
		if (!progress) {
			return;
		}

		try {
			const result = await this.getDescriptionForNote(file, url, videoId, progress);
			if (!result.description.trim()) {
				new Notice('This video has no description.');
				return;
			}
			const body = convertTimestampsToLinks(result.description.replace(/\r\n/g, '\n').trim(), videoId, 'youtube');
			// Keep # Related (the link to the Media Extended note) at the end
			await this.app.vault.process(file, (current) => upsertMarkdownSection(current, 'Description', body, ['Related'], 2));
			progress.done(`Added description to "${file.basename}"${result.source}`);
		} catch (error) {
			progress.fail(`Failed to add description: ${error.message}`);
			console.error('Failed to add description to video summary note:', error);
		} finally {
			this.endOperation(progress);
		}
	}

	/**
	 * Gets the description to put in a note's body: the note's frontmatter description when
	 * *Use frontmatter description* is on and it's non-empty, otherwise fetched from YouTube.
	 * `source` is a short suffix for the confirmation notice.
	 */
	private async getDescriptionForNote(file: TFile, url: string, videoId: string, progress?: OperationProgress): Promise<{ description: string; source: string }> {
		const frontmatterDescription = frontmatterVideoDescription(this.app.metadataCache.getFileCache(file)?.frontmatter, await this.app.vault.cachedRead(file));
		const descriptionFromFrontmatter = frontmatterDescriptionToUse(this.settings.getMediaExtendedDescriptionFromFrontmatter(), frontmatterDescription);
		if (descriptionFromFrontmatter !== null) {
			return { description: descriptionFromFrontmatter, source: ' (from frontmatter)' };
		}
		progress?.setStage('Fetching description');
		const result = await this.fetchVideoDescription(url, videoId);
		return {
			description: result.description,
			source: result.fromDataApi ? ' (YouTube Data API)' : ' (YouTube player data; set a YouTube Data API key to use the Data API)',
		};
	}

	/**
	 * Adds tags to the current video note's frontmatter, deduplicated with its existing tags the same way
	 * as when summarizing. `ai` generates topic tags from the note's content using the vault tag cache;
	 * `youtube` uses the video's YouTube tags plus creator hashtags from the title and description.
	 */
	public async tagNote(file: TFile | null, source: 'ai' | 'youtube'): Promise<void> {
		if (!file) {
			new Notice('Open a video note first.');
			return;
		}
		if (this.isProcessing) {
			this.showBusyNotice();
			return;
		}

		const content = await this.app.vault.read(file);
		const url = extractYouTubeUrlFromNote(content);
		if (!url || !VIDEO_ID_REGEX.test(url)) {
			new Notice(missingYouTubeVideoMessage(content, `"${file.basename}"`));
			return;
		}

		const progress = this.beginOperation(`Tagging "${shortenTitle(file.basename)}"`);
		if (!progress) {
			return;
		}

		try {
			const newTags = source === 'ai'
				? await this.generateAITagsForNote(file, content, progress)
				: await this.fetchYouTubeTagsForNote(url, progress);
			if (newTags === null) {
				return;
			}

			let added: string[] = [];
			await this.app.vault.process(file, (current) => {
				const result = addTagsToNoteContent(current, newTags);
				added = result.added;
				return result.content;
			});

			const label = source === 'ai' ? 'AI' : 'YouTube';
			progress.done(added.length > 0
				? `Added ${added.length} tag(s) from ${label} to "${file.basename}": ${added.join(', ')}`
				: `No new tags from ${label} for "${file.basename}".`);
		} catch (error) {
			progress.fail(`Failed to tag note: ${error.message}`);
			console.error(`Failed to tag note with ${source}:`, error);
		} finally {
			this.endOperation(progress);
		}
	}

	/**
	 * Generates topic tags for a note with the active AI model, using the same prompt and vault tag cache
	 * as summarizing. Uses the note body (the summary), or the frontmatter description when the body is empty.
	 * Returns null (after a Notice) when no AI model can be used.
	 */
	private async generateAITagsForNote(file: TFile, content: string, progress?: OperationProgress): Promise<string[] | null> {
		if (!this.ensureAIReady()) {
			return null;
		}
		if (!this.provider?.generateTopics) {
			new Notice('AI provider not initialized or does not support tagging. Please check your settings.');
			return null;
		}

		const frontmatter = this.app.metadataCache.getFileCache(file)?.frontmatter;
		const body = content.replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, '').trim();
		const description = frontmatterVideoDescription(frontmatter, content)?.trim() ?? '';
		const noteText = body || description;
		if (!noteText) {
			new Notice(`"${file.basename}" has no summary or description to tag from.`);
			return null;
		}

		progress?.setStage(`Generating tags with ${this.getActiveModelLabel()}`);
		const vaultTagData = await this.rebuildVaultTagCache();
		return await this.provider.generateTopics(noteText, {
			existingTags: extractFrontmatterTags(content),
			vaultTags: vaultTagData.tags,
			groupPrefixes: vaultTagData.groupPrefixes,
			compressedContext: vaultTagData.compressedContext,
			title: typeof frontmatter?.title === 'string' && frontmatter.title.trim() ? frontmatter.title : file.basename,
		});
	}

	/**
	 * Fetches a video's YouTube tags (YouTube Data API when a key is set, player metadata otherwise)
	 * plus creator hashtags from the title and description (when *Detect tags in title and description* is on).
	 */
	private async fetchYouTubeTagsForNote(url: string, progress?: OperationProgress): Promise<string[]> {
		progress?.setStage('Fetching tags from YouTube');
		const metadata = await this.youtubeService.fetchVideoMetadata(url, this.settings.getYoutubeApiKey());
		const hashtags = this.settings.getDetectTagsInDescriptionAndTitle()
			? [...extractTagsFromText(metadata.title), ...extractTagsFromText(metadata.description || '')]
			: [];
		return [...hashtags, ...(metadata.tags ?? [])];
	}

	/**
	 * Inserts the note's video cover as an inline image (`![Cover](url)`) at the cursor. Uses the note's
	 * `cover` frontmatter when it's a URL, otherwise the YouTube thumbnail (with low-resolution fallback).
	 * Doesn't check whether the note already has a cover embed.
	 */
	public async insertVideoCoverAtCursor(editor: Editor, view: MarkdownView): Promise<void> {
		// Capture the insertion point before any network request
		const insertAt = editor.getCursor('to');
		const url = extractYouTubeUrlFromNote(editor.getValue());
		const videoId = url?.match(VIDEO_ID_REGEX)?.[1];
		if (!videoId) {
			new Notice(missingYouTubeVideoMessage(editor.getValue(), 'this note'));
			return;
		}

		const frontmatterCover = view.file ? this.app.metadataCache.getFileCache(view.file)?.frontmatter?.cover : undefined;
		const coverUrl = typeof frontmatterCover === 'string' && /^https?:\/\//i.test(frontmatterCover.trim())
			? frontmatterCover.trim()
			: await YouTubeService.getCoverUrl(videoId);

		insertTextAt(editor, insertAt, buildCoverEmbed(coverUrl));
	}

	/**
	 * Fetches a video's description from the YouTube Data API when an API key is set,
	 * falling back to YouTube player metadata (no key required).
	 */
	private async fetchVideoDescription(url: string, videoId: string): Promise<{ description: string; fromDataApi: boolean }> {
		const apiKey = this.settings.getYoutubeApiKey().trim();
		if (apiKey) {
			const data = await YouTubeService.fetchYouTubeDataApiVideoData(videoId, apiKey);
			if (data.description !== undefined) {
				return { description: data.description, fromDataApi: true };
			}
		}
		const metadata = await this.youtubeService.fetchVideoMetadata(url, apiKey || undefined);
		return { description: metadata.description || '', fromDataApi: false };
	}

	/**
	 * Processes a list of markdown files, creating Media Extended companion notes for any
	 * that lack one, and adds the bidirectional link.
	 * @param files The files to scan.
	 * @param scopeDescription Human-readable label for progress notifications.
	 */
	public async processMediaExtendedNotes(files: TFile[], scopeDescription: string): Promise<void> {
		if (this.isProcessing) {
			this.showBusyNotice();
			return;
		}

		try {
			this.isProcessing = true;
			const mediaFolder = this.settings.getMediaExtendedFolder().trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '') || 'Media Library';
			new Notice(`Scanning ${scopeDescription} for video summary notes without Media Extended companion notes...`);

			const candidates: { file: TFile; url: string; title: string }[] = [];

			for (const file of files) {
				const content = await this.app.vault.read(file);

				// Skip companion notes themselves
				if (isMediaExtendedCompanionNote(content, file.path, mediaFolder)) {
					continue;
				}

				const url = extractYouTubeUrlFromNote(content);
				if (!url) {
					continue;
				}

				// Determine title from frontmatter or filename
				const fmMatch = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
				let title = file.basename;
				if (fmMatch) {
					const titleMatch = fmMatch[1].match(/^title:\s*["']?([^"'\r\n]+)["']?/m);
					if (titleMatch && titleMatch[1].trim()) {
						title = titleMatch[1].trim();
					}
				}

				const expectedBasename = sanitizeFileName(title);
				if (hasRelatedMediaExtendedLink(content, mediaFolder, expectedBasename)) {
					continue;
				}

				candidates.push({ file, url, title });
			}

			if (candidates.length === 0) {
				BatchProgressTracker.finishEmpty(
					this,
					'Create Media Extended companion notes',
					scopeDescription,
					`All video summary notes in ${scopeDescription} already have matching Media Extended companion notes!`
				);
				return;
			}

			const tracker = new BatchProgressTracker(
				this,
				'Create Media Extended companion notes',
				scopeDescription,
				candidates.length
			);
			this.activeStatus = tracker;

			for (let i = 0; i < candidates.length; i++) {
				const { file, url } = candidates[i];
				try {
					const transcript = await this.youtubeService.fetchTranscript(
						url,
						'en',
						this.settings.getYoutubeApiKey()
					);

					const mediaNote = await this.createMediaExtendedCompanionNote(transcript, file);
					if (mediaNote) {
						const mediaLink = mediaFolder ? `${mediaFolder}/${mediaNote.basename}` : mediaNote.basename;
						const currentContent = await this.app.vault.read(file);
						const updatedContent = addRelatedLink(currentContent, mediaLink);
						await this.app.vault.modify(file, updatedContent);

						tracker.recordItem({
							filePath: file.path,
							fileName: file.basename,
							url,
							status: 'success',
							message: `Created companion note "${mediaNote.basename}" with ${transcript.lines.length} transcript line(s)`
						});
					} else {
						tracker.recordItem({
							filePath: file.path,
							fileName: file.basename,
							url,
							status: 'error',
							message: 'Failed to create Media Extended companion note'
						});
					}
				} catch (error) {
					tracker.recordItem({
						filePath: file.path,
						fileName: file.basename,
						url,
						status: 'error',
						message: error.message || String(error)
					});
				}

				if (i < candidates.length - 1) {
					await new Promise((res) => setTimeout(res, 300));
				}
			}

			tracker.finish();
		} catch (error) {
			new Notice(`Failed to process Media Extended notes: ${error.message}`);
			console.error('Failed to create missing Media Extended notes:', error);
		} finally {
			this.endOperation();
		}
	}

	/**
	 * Scans all notes in the vault for video summary notes without companion notes.
	 */
	public async createMediaExtendedInVault(): Promise<void> {
		const files = this.app.vault.getMarkdownFiles();
		await this.processMediaExtendedNotes(files, 'vault');
	}

	/**
	 * Scans notes within a specific folder (and its subfolders) for video summary notes without companion notes.
	 */
	public async createMediaExtendedInFolder(folder: TFolder): Promise<void> {
		const files = filterFilesByFolder(this.app.vault.getMarkdownFiles(), folder);
		const scopeDescription = folder.isRoot() ? 'vault root' : `folder "${folder.path}"`;
		await this.processMediaExtendedNotes(files, scopeDescription);
	}

	/**
	 * Opens a folder selection modal to create companion notes in the chosen folder.
	 */
	public promptCreateMediaExtendedNotes(): void {
		new FolderSuggestModal(this.app, async (folder) => {
			await this.createMediaExtendedInFolder(folder);
		}).open();
	}

	/**
	 * Re-fetches a video's metadata and refreshes the frontmatter of one video summary note or
	 * Media Extended note. Never changes the note body, tags, or AI-extracted thumbnail text.
	 */
	private async refreshNoteVideoMetadata(file: TFile): Promise<{ status: 'success' | 'skipped'; message: string; url?: string }> {
		const content = await this.app.vault.read(file);
		const mediaFolder = this.settings.getMediaExtendedFolder().trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '') || 'Media Library';
		const kind = getVideoNoteKind(content, file.path, mediaFolder);
		if (!kind) {
			return { status: 'skipped', message: 'Not a video summary note or Media Extended note' };
		}

		const url = extractYouTubeUrlFromNote(content);
		if (!url || !VIDEO_ID_REGEX.test(url)) {
			return { status: 'skipped', message: missingYouTubeVideoMessage(content, 'the note') };
		}

		const metadata = await this.youtubeService.fetchVideoMetadata(url, this.settings.getYoutubeApiKey());

		if (kind === 'mediaExtended') {
			const cover = await YouTubeService.getCoverUrl(metadata.videoId);
			await this.app.vault.process(file, (current) =>
				refreshMediaExtendedNoteContent(current, {
					videoId: metadata.videoId,
					title: metadata.title,
					description: metadata.description,
					duration: metadata.duration,
					creator: metadata.author,
					publishedAt: metadata.publishedAt,
					viewCount: metadata.viewCount,
					likeCount: metadata.likeCount,
					cover,
					aspectRatio: metadata.aspectRatio,
					...this.mediaExtendedKeys(),
				})
			);
			return { status: 'success', message: 'Refreshed Media Extended note frontmatter', url };
		}

		const thumbnailUrl = await YouTubeService.getAvailableThumbnailUrl(metadata.videoId);
		const existingThumbnailText = this.app.metadataCache.getFileCache(file)?.frontmatter?.thumbnail_text;
		const playlist = this.settings.getDiscoverPlaylist() ? metadata.playlist : undefined;
		const pTitle = playlist?.title && playlist.title.trim().toLowerCase() !== 'playlist'
			? playlist.title.trim()
			: undefined;
		const fmData: FrontmatterData = {
			type: this.settings.getNoteType().trim() || undefined,
			title: metadata.title,
			// Keep the note's own URL (it may carry playlist parameters)
			video_url: url,
			...videoSourceFrontmatter(url),
			// Refreshing only adds the OKF `resource`; `description` and `generated` come from summarizing
			resource: this.settings.getAddOkfFields() ? url : undefined,
			channel_name: metadata.author,
			channel_username: metadata.channelUsername || '',
			channel_url: metadata.channelUrl,
			...videoStatsFrontmatter(metadata),
			thumbnail: thumbnailUrl,
			thumbnail_text: typeof existingThumbnailText === 'string' ? existingThumbnailText : '',
			video_description: this.settings.getAddDescriptionToFrontmatter() ? metadata.description : undefined,
			playlist_title: pTitle,
			playlist_url: playlist?.url,
			playlist_id: playlist?.id,
			playlist_index: playlist?.index,
			playlist_count: playlist?.count,
		};
		await this.app.vault.process(file, (current) =>
			updateNoteContentWithFrontmatter(current, fmData, { excludeTags: true, ...this.noteTypeOptions(file.path) })
		);
		return { status: 'success', message: 'Refreshed video summary note frontmatter', url };
	}

	/**
	 * Refreshes video metadata in a single video summary or Media Extended note.
	 */
	public async refreshVideoMetadataInNote(file: TFile): Promise<void> {
		const progress = this.beginOperation(`Refreshing "${shortenTitle(file.basename)}"`);
		if (!progress) {
			return;
		}

		try {
			progress.setStage('Fetching video details');
			const result = await this.refreshNoteVideoMetadata(file);
			progress.done(result.status === 'success'
				? `Refreshed video metadata in "${file.basename}"`
				: `Skipped "${file.basename}": ${result.message}`);
		} catch (error) {
			progress.fail(`Failed to refresh video metadata: ${error.message}`);
			console.error('Failed to refresh video metadata:', error);
		} finally {
			this.endOperation(progress);
		}
	}

	/**
	 * Opens a folder selection modal to refresh video metadata in the chosen folder.
	 */
	public promptRefreshVideoMetadata(): void {
		new FolderSuggestModal(this.app, async (folder) => {
			await this.refreshVideoMetadataInFolder(folder);
		}).open();
	}

	/**
	 * Refreshes video metadata in every video summary and Media Extended note in a folder (and its subfolders).
	 */
	public async refreshVideoMetadataInFolder(folder: TFolder): Promise<void> {
		if (this.isProcessing) {
			this.showBusyNotice();
			return;
		}

		const operation = 'Refresh video metadata';
		const scopeDescription = folder.isRoot() ? 'vault root' : `folder "${folder.path}"`;

		try {
			this.isProcessing = true;
			const mediaFolder = this.settings.getMediaExtendedFolder().trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '') || 'Media Library';
			new Notice(`Scanning ${scopeDescription} for video notes...`);

			const candidates: TFile[] = [];
			for (const file of filterFilesByFolder(this.app.vault.getMarkdownFiles(), folder)) {
				const content = await this.app.vault.read(file);
				if (getVideoNoteKind(content, file.path, mediaFolder)) {
					candidates.push(file);
				}
			}

			if (candidates.length === 0) {
				BatchProgressTracker.finishEmpty(this, operation, scopeDescription, `No video summary or Media Extended notes found in ${scopeDescription}.`);
				return;
			}

			const tracker = new BatchProgressTracker(this, operation, scopeDescription, candidates.length);
			this.activeStatus = tracker;
			for (let i = 0; i < candidates.length; i++) {
				const file = candidates[i];
				try {
					const result = await this.refreshNoteVideoMetadata(file);
					tracker.recordItem({
						filePath: file.path,
						fileName: file.basename,
						url: result.url,
						status: result.status,
						message: result.message,
					});
				} catch (error) {
					tracker.recordItem({
						filePath: file.path,
						fileName: file.basename,
						status: 'error',
						message: error.message || String(error),
					});
				}

				if (i < candidates.length - 1) {
					await new Promise((res) => setTimeout(res, 300));
				}
			}

			tracker.finish();
		} catch (error) {
			new Notice(`Failed to refresh video metadata: ${error.message}`);
			console.error('Failed to refresh video metadata:', error);
		} finally {
			this.endOperation();
		}
	}


	private buildPrompt(transcriptText: string, customPrompt?: string): string {
		let basePrompt = customPrompt && customPrompt.trim()
			? `${this.settings.getCustomPrompt()}\n\nAdditional instructions:\n${customPrompt.trim()}`
			: this.settings.getCustomPrompt();

		basePrompt = adaptPromptForWikilinks(basePrompt, this.settings.getLinkTechnicalTerms());

		const promptService = new PromptService(basePrompt);
		return promptService.buildPrompt(transcriptText);
	}

	/**
	 * Retrieves the transcript for a YouTube video without generating an AI summary.
	 * Transcript and description timestamps are linked to the video in standard YouTube format.
	 */
	public async retrieveTranscript(
		url: string,
		editor: Editor,
		view?: MarkdownView,
		mediaExtendedOptions: MediaExtendedRunOptions = this.getDefaultMediaExtendedRunOptions()
	): Promise<void> {

		const progress = this.beginOperation('Getting transcript');
		if (!progress) {
			return;
		}

		try {
			progress.setStage('Fetching transcript');

			let transcript: TranscriptResponse;
			try {
				transcript = await this.youtubeService.fetchTranscript(
					url,
					'en',
					this.settings.getYoutubeApiKey()
				);
			} catch (error) {
				progress.fail(`Error: ${error.message}`);
				return;
			}
			progress.setLabel(`Getting transcript for "${shortenTitle(transcript.title)}"`);

			const thumbnailUrl = await YouTubeService.getAvailableThumbnailUrl(transcript.videoId);

			// Tags from title & description hashtags and YouTube tags, if enabled
			const allTags = collectVideoTags({
				title: transcript.title,
				description: transcript.description,
				youtubeTags: transcript.tags,
				detectHashtags: this.settings.getDetectTagsInDescriptionAndTitle(),
				includeYouTubeTags: this.settings.getExtractYouTubeDataApiTags(),
			});

			// Optionally rename note based on video title
			if (this.settings.getSetNoteTitleFromVideo() && view?.file) {
				await this.setNoteTitle(view.file, transcript.title);
			}

			const addInlineTags = this.settings.getAddInlineTags();
			const addTagsToFrontmatter = this.settings.getAddTagsToFrontmatter();
			const inlineTags = addInlineTags ? allTags : undefined;
			const frontmatterTags = addTagsToFrontmatter ? allTags : undefined;

			let bodyContent = buildSummaryBody({
				transcript,
				thumbnailUrl,
				videoUrl: url,
				inlineTags,
				includeTitle: this.settings.getIncludeTitleInBody(),
				showPlaylist: this.settings.getDiscoverPlaylist(),
			});

			if (mediaExtendedOptions.createNote) {
				progress.setStage('Creating Media Extended note');

				try {
					const mediaNote = await this.createMediaExtendedCompanionNote(transcript, view?.file, mediaExtendedOptions);
					if (mediaNote) {
						const mediaFolder = this.settings.getMediaExtendedFolder().trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '') || 'Media Library';
						const mediaLink = mediaFolder ? `${mediaFolder}/${mediaNote.basename}` : mediaNote.basename;
						bodyContent = addRelatedLink(bodyContent, mediaLink);
					}
				} catch (e) {
					console.error('Failed to create Media Extended companion note:', e);
				}
			}

			const playlist = this.settings.getDiscoverPlaylist() ? transcript.playlist : undefined;
			const fmData: FrontmatterData = {
				type: this.settings.getNoteType().trim() || undefined,
				title: transcript.title,
				video_url: url,
				...videoSourceFrontmatter(url),
				channel_name: transcript.author,
				channel_username: transcript.channelUsername || '',
				channel_url: transcript.channelUrl,
				...videoStatsFrontmatter(transcript),
				thumbnail: thumbnailUrl,
				thumbnail_text: '',
				video_description: this.settings.getAddDescriptionToFrontmatter() ? transcript.description : undefined,
				tags: frontmatterTags,
				playlist_title: playlist?.title,
				playlist_url: playlist?.url,
				playlist_id: playlist?.id,
				playlist_index: playlist?.index,
				playlist_count: playlist?.count,
				resource: this.settings.getAddOkfFields() ? url : undefined,
				// The transcript goes into the open note, so created is that file's creation time
				...this.createdFrontmatter(view?.file?.stat.ctime),
			};

			const isEditorEmpty = editor.getValue().trim() === '';
			if (isEditorEmpty) {
				const frontmatterString = buildFrontmatter(fmData);
				editor.setValue(`${frontmatterString}\n\n${bodyContent}`);
			} else {
				editor.replaceSelection(bodyContent);
				applyFrontmatter(editor, fmData, this.noteTypeOptions(view?.file?.path));
			}

			progress.done('Transcript retrieved successfully!');
		} catch (error) {
			progress.fail(`Failed to retrieve transcript: ${error.message}`);
			console.error('Failed to retrieve transcript:', error);
		} finally {
			this.endOperation(progress);
		}
	}

	/**
	 * Generates a summary string based on the provided transcript, thumbnail URL, video URL, summary,
	 * optional inline tags, optional title heading, and optional transcript dump.
	 * (The description stays in frontmatter; "Add description to video summary note" adds it to the body.)
	 */
	private generateSummary(
		transcript: TranscriptResponse,
		thumbnailUrl: string,
		url: string,
		summaryText: string,
		inlineTags?: string[],
		includeTitle = false,
		dumpTranscript = false
	): string {
		return buildSummaryBody({
			transcript,
			thumbnailUrl,
			videoUrl: url,
			summary: summaryText,
			inlineTags,
			includeTitle,
			includeTranscript: dumpTranscript,
			showPlaylist: this.settings.getDiscoverPlaylist(),
		});
	}

	/**
	 * Automatically detects a running LM Studio instance and connects to it,
	 * discovering loaded models and updating the active model.
	 */
	public async detectAndConnectLMStudio(customUrl?: string, silent = false): Promise<boolean> {
		try {
			const targetUrl = customUrl || this.settings.getLmStudioUrl();
			const result = await detectLMStudioServer(targetUrl);

			if (!result.success) {
				if (!silent) {
					new Notice(`Could not connect to LM Studio at ${result.url}. Ensure LM Studio is open and the local server is started in the Developer tab.`);
				}
				return false;
			}

			// Save detected URL back to settings if different
			if (result.url !== this.settings.getLmStudioUrl()) {
				await this.settings.updateLmStudioUrl(result.url);
			}

			const { modelCount, activeModelId } = await this.settings.syncLMStudioProvider(result.url, result.models);
			await this.initializeServices();

			if (!silent) {
				if (modelCount === 0) {
					new Notice(`Connected to LM Studio at ${result.url}, but no models are loaded. Please load a model in LM Studio and try again.`);
				} else {
					const modelName = activeModelId ? activeModelId.split(':')[1] : (result.models[0]?.id || 'LM Studio');
					new Notice(`Connected to LM Studio at ${result.url}! Discovered ${modelCount} model(s). Active model set to "${modelName}".`);
				}
			}

			return true;
		} catch (error: any) {
			console.error('Failed to detect/connect LM Studio:', error);
			if (!silent) {
				new Notice(`Error connecting to LM Studio: ${error?.message || error}`);
			}
			return false;
		}
	}
}

export default YouTubeSummarizerPlugin;
