/** The type of AI provider */
export type ProviderType = "openai" | "anthropic" | "gemini";

/**
 * When the plugin replaces a `type` a summary note already has: only for notes in the video summaries folder
 * (or its subfolders), never, or always. Commands also run on notes outside that folder that have a video URL.
 */
export type NoteTypeOverwrite = 'summaryFolder' | 'never' | 'always';

interface BaseProvider {
	name: string;
	type: ProviderType;
	isBuiltIn: boolean;
	/**
	 * The provider's API key, read from Obsidian's secret storage (`apiKeySecret`) whenever settings are read.
	 * Never saved to data.json, except the literal `not-needed` that local servers such as LM Studio use.
	 */
	apiKey: string;
	/** The id of the secret in Obsidian's secret storage that holds this provider's API key */
	apiKeySecret?: string;
	url?: string;
}
/** Configuration for an AI provider */
export interface ProviderConfig extends BaseProvider {
	models?: ModelConfig[];
}

/** Configuration for an AI model */
export interface ModelConfig {
	name: string; // unique
	displayName?: string;
	pricing?: string;
	provider: ProviderConfig;
}

/** Stored model configuration without provider reference */
export interface StoredModel {
	name: string;
	displayName: string;
	pricing?: string;
}

/** Stored provider configuration with associated models */
export interface StoredProvider extends BaseProvider {
	models: StoredModel[];
}

/** Stored settings configuration */
export interface StoredSettings {
	providers: StoredProvider[];
	selectedModelId: string | null; // "Provider:Model"
	customPrompt: string;
	maxTokens: number;
	temperature: number;
	addTopicsAsTags?: boolean;
	inferTopics?: boolean;
	detectTagsInDescriptionAndTitle?: boolean;
	addTagsToFrontmatter?: boolean;
	addInlineTags?: boolean;
	setNoteTitleFromVideo?: boolean;
	videoSummaryFolder?: string;
	/** Value of the `type` property in summary notes; blank leaves the property out */
	noteType?: string;
	noteTypeOverwrite?: NoteTypeOverwrite;
	/** A `type` new notes get from a template before they have a real one; blank means only a missing `type` */
	placeholderNoteType?: string;
	/** Add the OKF `description`, `resource` and `generated` properties to summary notes */
	addOkfFields?: boolean;
	/** Value of the `type` property in Media Extended notes; blank leaves the property out */
	mediaExtendedNoteType?: string;
	/** With OKF fields on, write a missing one-line `description` in Media Extended notes by AI when none can be copied */
	describeMediaExtendedNotes?: boolean;
	includeTitleInBody?: boolean;
	linkTechnicalTerms?: boolean;
	dumpTranscriptInSummary?: boolean;
	extractYouTubeDataApiTags?: boolean;
	/** A YouTube Data API key saved by earlier versions; only read, to move it into secret storage */
	youtubeApiKey?: string;
	/** The id of the secret in Obsidian's secret storage that holds the YouTube Data API key */
	youtubeApiKeySecret?: string;
	createMediaExtendedNotes?: boolean;
	mediaExtendedFolder?: string;
	mediaExtendedIncludeDescription?: boolean;
	mediaExtendedIncludeTranscript?: boolean;
	mediaExtendedDescriptionFromFrontmatter?: boolean;
	mediaExtendedEmbedCover?: boolean;
	addDescriptionToFrontmatter?: boolean;
	discoverPlaylist?: boolean;
	lmStudioUrl?: string;
}

/** Per-run Media Extended companion note options chosen in the URL / prompt modals (do not change permanent settings) */
export interface MediaExtendedRunOptions {
	createNote: boolean;
	includeDescription: boolean;
	includeTranscript: boolean;
}


/** Represents the plugin settings and provides methods to manage them */
export interface PluginSettings {
	/** Loads the settings from the plugin */
	loadSettings(): Promise<void>;
	/** Gets the currently selected model */
	getSelectedModel(): ModelConfig | null;

	/** Gets all available providers */
	getProviders(): ProviderConfig[];

	/** Gets all available models across all providers */
	getModels(): ModelConfig[];

	/** Gets the custom prompt template */
	getCustomPrompt(): string;

	/** Gets the maximum number of tokens for API requests */
	getMaxTokens(): number;

	/** Gets the temperature setting for API requests */
	getTemperature(): number;

	/** Adds a new provider */
	addProvider(provider: ProviderConfig): void;

	/** Adds a new model to a provider */
	addModel(model: ModelConfig): void;

	/** Updates an existing provider */
	updateProvider(provider: ProviderConfig, originalName: string): void;

	/** Updates an existing model */
	updateModel(modelName: string, modelDisplayName: string, providerName: string): void;

	/** Deletes a provider if it has no associated models */
	deleteProvider(provider: ProviderConfig): void;

	/** Deletes a model */
	deleteModel(providerName: string, modelName: string): void;

	/** Updates the selected model */
	updateActiveModel(modelId: string): Promise<void>;

	/** Updates the custom prompt template */
	updateCustomPrompt(prompt: string): void;

	/** Updates the maximum number of tokens */
	updateMaxTokens(tokens: number): void;

	/** Updates the temperature setting */
	updateTemperature(temperature: number): void;

	/** Points a provider at the secret that holds its API key, and saves the setting */
	updateProviderKeySecret(providerName: string, secretId: string): Promise<void>;

	/** Turns a provider's Needs no API key switch on (no key, no secret) or off (choose a secret), and saves the setting */
	updateProviderNeedsNoKey(providerName: string, needsNoKey: boolean): Promise<void>;

	getAddTopicsAsTags(): boolean;
	updateAddTopicsAsTags(value: boolean): void;

	getInferTopics(): boolean;
	updateInferTopics(value: boolean): void;

	getDetectTagsInDescriptionAndTitle(): boolean;
	updateDetectTagsInDescriptionAndTitle(value: boolean): void;

	getAddTagsToFrontmatter(): boolean;
	updateAddTagsToFrontmatter(value: boolean): void;

	getAddInlineTags(): boolean;
	updateAddInlineTags(value: boolean): void;

	getSetNoteTitleFromVideo(): boolean;
	updateSetNoteTitleFromVideo(value: boolean): void;

	getVideoSummaryFolder(): string;
	updateVideoSummaryFolder(value: string): void;

	getNoteType(): string;
	updateNoteType(value: string): void;

	getNoteTypeOverwrite(): NoteTypeOverwrite;
	updateNoteTypeOverwrite(value: NoteTypeOverwrite): void;

	getPlaceholderNoteType(): string;
	updatePlaceholderNoteType(value: string): void;

	getAddOkfFields(): boolean;
	updateAddOkfFields(value: boolean): void;

	getMediaExtendedNoteType(): string;
	updateMediaExtendedNoteType(value: string): void;

	getDescribeMediaExtendedNotes(): boolean;
	updateDescribeMediaExtendedNotes(value: boolean): void;

	getIncludeTitleInBody(): boolean;
	updateIncludeTitleInBody(value: boolean): void;

	getLinkTechnicalTerms(): boolean;
	updateLinkTechnicalTerms(value: boolean): void;

	getDumpTranscriptInSummary(): boolean;
	updateDumpTranscriptInSummary(value: boolean): void;

	getExtractYouTubeDataApiTags(): boolean;
	updateExtractYouTubeDataApiTags(value: boolean): void;

	/** The YouTube Data API key, read from the chosen secret; empty when there is none */
	getYoutubeApiKey(): string;

	/** The id of the secret holding the YouTube Data API key; empty when none is chosen */
	getYoutubeApiKeySecret(): string;
	/** Chooses the secret that holds the YouTube Data API key (empty for none), and saves the setting */
	updateYoutubeApiKeySecret(secretId: string): Promise<void>;

	getCreateMediaExtendedNotes(): boolean;
	updateCreateMediaExtendedNotes(value: boolean): void;

	getMediaExtendedFolder(): string;
	updateMediaExtendedFolder(value: string): void;

	getMediaExtendedIncludeDescription(): boolean;
	updateMediaExtendedIncludeDescription(value: boolean): void;

	getMediaExtendedIncludeTranscript(): boolean;
	updateMediaExtendedIncludeTranscript(value: boolean): void;

	getMediaExtendedDescriptionFromFrontmatter(): boolean;
	updateMediaExtendedDescriptionFromFrontmatter(value: boolean): void;

	getMediaExtendedEmbedCover(): boolean;
	updateMediaExtendedEmbedCover(value: boolean): void;

	getAddDescriptionToFrontmatter(): boolean;
	updateAddDescriptionToFrontmatter(value: boolean): void;

	getDiscoverPlaylist(): boolean;
	updateDiscoverPlaylist(value: boolean): void;


	getLmStudioUrl(): string;
	updateLmStudioUrl(value: string): Promise<void>;
	syncLMStudioProvider(url: string, models: Array<{ id: string; displayName?: string; isLoaded?: boolean }>): Promise<{ provider: StoredProvider; modelCount: number; activeModelId: string | null }>;

	/**
	 * Validates a model ID.
	 * Correct format is "ProviderName:ModelName". Check that provider and model exist.
	 * 
	 * @param modelId - The model ID to validate.
	 * @returns True if the model ID is valid, false otherwise.
	 */
	validateModelId(modelId: string): boolean;
}

/** Playlist metadata */
export interface PlaylistInfo {
	id: string;
	title?: string;
	url: string;
	index?: number;
	count?: number;
}

/** Video metadata without captions or transcripts */
export interface VideoMetadata {
	url: string;
	videoId: string;
	channelId?: string;
	title: string;
	author: string;
	channelUrl: string;
	channelUsername?: string;
	description?: string;
	tags?: string[];
	duration?: number;
	publishedAt?: string;
	viewCount?: number;
	likeCount?: number;
	aspectRatio?: string;
	playlist?: PlaylistInfo;
}

/** Represents a single line of video transcript with timing information */
export interface TranscriptLine {
	text: string;
	duration: number;
	offset: number;
}

/** Response structure for video transcript and metadata */
export interface TranscriptResponse {
	url: string;
	videoId: string;
	channelId?: string;
	title: string;
	author: string;
	channelUrl: string;
	channelUsername?: string;
	description?: string;
	tags?: string[];
	duration?: number;
	publishedAt?: string;
	viewCount?: number;
	likeCount?: number;
	aspectRatio?: string;
	lines: TranscriptLine[];
	playlist?: PlaylistInfo;
}

/** Available thumbnail quality options with dimensions */
export interface ThumbnailQuality {
	default: string; // 120x90
	medium: string; // 320x180
	high: string; // 480x360
	standard: string; // 640x480
	maxres: string; // 1280x720
}

/** Options passed to AI topic generation */
export interface GenerateTopicsOptions {
	existingTags?: string[];
	vaultTags?: string[];
	groupPrefixes?: string[];
	compressedContext?: string;
	title?: string;
}

/** Vault tag cache structure */
export interface VaultTagData {
	tags: string[];
	groupPrefixes: string[];
	compressedContext: string;
	totalCount: number;
}

export interface AIModelProvider {
	testConnection(): Promise<boolean>;
	summarizeVideo(videoId: string, prompt: string): Promise<string>;
	extractThumbnailText?(imageBase64: string, mimeType?: string): Promise<string>;
	generateTopics?(summaryText: string, options?: GenerateTopicsOptions): Promise<string[]>;
	/** Infers up to three Title Case topics for the `topic` frontmatter property from a video's transcript */
	inferVideoTopics?(transcriptText: string, title?: string): Promise<string[]>;
	/**
	 * Writes the OKF `description` property, a one-line summary of what a video covers (at most 25 words), from its
	 * title and a sample of its transcript. The reply is checked with `parseVideoDescription()`.
	 * @returns The description, or `''` when the request fails or the reply doesn't pass the checks.
	 */
	describeVideo?(transcriptText: string, title?: string): Promise<string>;
}

/** Transcript configuration options */
export interface TranscriptConfig {
	lang?: string;
	country?: string;
}

/** Transcript request structure */
export interface TranscriptRequest {
	url: string;
	headers: Record<string, string>;
	body: string;
}

/** Video data structure with transcript requests */
export interface VideoData {
	title: string;
	transcriptRequests: TranscriptRequest[];
}

/** Result of an individual note processed in a batch operation */
export interface BatchItemResult {
	filePath: string;
	fileName: string;
	url?: string;
	status: 'success' | 'skipped' | 'error';
	message: string;
	timestamp?: number;
}

/** Complete report of a batch operation execution */
export interface BatchOperationReport {
	operationName: string;
	scope: string;
	startTime: number;
	endTime?: number;
	total: number;
	succeeded: number;
	skipped: number;
	failed: number;
	items: BatchItemResult[];
}
