import YouTubeSummarizerPlugin from "src/main";
import { Notice, SecretStorage } from "obsidian";
import { ModelConfig, NoteTypeOverwrite, PluginSettings, ProviderConfig, StoredModel, StoredProvider, StoredSettings } from "src/types";
import {
    DEFAULT_PROVIDERS,
    DEFAULT_SELECTED_MODEL,
    DEFAULT_PROMPT,
    upgradeSavedPrompt,
    DEFAULT_MAX_TOKENS,
    DEFAULT_TEMPERATURE,
    DEFAULT_ADD_TOPICS_AS_TAGS,
    DEFAULT_INFER_TOPICS,
    DEFAULT_DETECT_TAGS_IN_DESCRIPTION_AND_TITLE,
    DEFAULT_ADD_TAGS_TO_FRONTMATTER,
    DEFAULT_ADD_INLINE_TAGS,
    DEFAULT_SET_NOTE_TITLE_FROM_VIDEO,
    DEFAULT_VIDEO_SUMMARY_FOLDER,
    DEFAULT_NOTE_TYPE,
    DEFAULT_NOTE_TYPE_OVERWRITE,
    DEFAULT_PLACEHOLDER_NOTE_TYPE,
    DEFAULT_ADD_OKF_FIELDS,
    DEFAULT_MEDIA_EXTENDED_NOTE_TYPE,
    DEFAULT_DESCRIBE_MEDIA_EXTENDED_NOTES,
    DEFAULT_INCLUDE_TITLE_IN_BODY,
    DEFAULT_LINK_TECHNICAL_TERMS,
    DEFAULT_DUMP_TRANSCRIPT_IN_SUMMARY,
    DEFAULT_EXTRACT_YOUTUBE_DATA_API_TAGS,
    DEFAULT_YOUTUBE_API_KEY,
    DEFAULT_CREATE_MEDIA_EXTENDED_NOTES,
    DEFAULT_MEDIA_EXTENDED_FOLDER,
    DEFAULT_MEDIA_EXTENDED_INCLUDE_DESCRIPTION,
    DEFAULT_MEDIA_EXTENDED_INCLUDE_TRANSCRIPT,
    DEFAULT_MEDIA_EXTENDED_DESCRIPTION_FROM_FRONTMATTER,
    DEFAULT_MEDIA_EXTENDED_EMBED_COVER,
    DEFAULT_ADD_DESCRIPTION_TO_FRONTMATTER,
    DEFAULT_DISCOVER_PLAYLIST,
    DEFAULT_LM_STUDIO_URL,
    RETIRED_GEMINI_MODELS,
    RETIRED_ANTHROPIC_MODELS,
    RETIRED_OPENAI_MODELS,
} from "src/defaults";
import { normalizeOpenAIBaseUrl } from "src/services/lmStudio";
import { NO_KEY_NEEDED, YOUTUBE_API_KEY_SECRET_BASE, isKeyMaterial, secretIdFor, withoutKeys } from "src/services/secrets";


/** Manages plugin settings and provides methods to interact with them */
export class SettingsManager implements PluginSettings {
    private plugin: YouTubeSummarizerPlugin;
    private settings: StoredSettings;

    /** Creates a new instance of SettingsManager */
    public constructor(plugin: YouTubeSummarizerPlugin) {
        this.plugin = plugin;
        // loading default settings
        this.settings = {
            providers: this.cloneProviders(DEFAULT_PROVIDERS),
            selectedModelId: DEFAULT_SELECTED_MODEL,
            customPrompt: DEFAULT_PROMPT,
            maxTokens: DEFAULT_MAX_TOKENS,
            temperature: DEFAULT_TEMPERATURE,
            addTopicsAsTags: DEFAULT_ADD_TOPICS_AS_TAGS,
            inferTopics: DEFAULT_INFER_TOPICS,
            detectTagsInDescriptionAndTitle: DEFAULT_DETECT_TAGS_IN_DESCRIPTION_AND_TITLE,
            addTagsToFrontmatter: DEFAULT_ADD_TAGS_TO_FRONTMATTER,
            addInlineTags: DEFAULT_ADD_INLINE_TAGS,
            setNoteTitleFromVideo: DEFAULT_SET_NOTE_TITLE_FROM_VIDEO,
            videoSummaryFolder: DEFAULT_VIDEO_SUMMARY_FOLDER,
            noteType: DEFAULT_NOTE_TYPE,
            noteTypeOverwrite: DEFAULT_NOTE_TYPE_OVERWRITE,
            placeholderNoteType: DEFAULT_PLACEHOLDER_NOTE_TYPE,
            addOkfFields: DEFAULT_ADD_OKF_FIELDS,
            mediaExtendedNoteType: DEFAULT_MEDIA_EXTENDED_NOTE_TYPE,
            describeMediaExtendedNotes: DEFAULT_DESCRIBE_MEDIA_EXTENDED_NOTES,
            includeTitleInBody: DEFAULT_INCLUDE_TITLE_IN_BODY,
            linkTechnicalTerms: DEFAULT_LINK_TECHNICAL_TERMS,
            dumpTranscriptInSummary: DEFAULT_DUMP_TRANSCRIPT_IN_SUMMARY,
            extractYouTubeDataApiTags: DEFAULT_EXTRACT_YOUTUBE_DATA_API_TAGS,
            youtubeApiKey: DEFAULT_YOUTUBE_API_KEY,
            createMediaExtendedNotes: DEFAULT_CREATE_MEDIA_EXTENDED_NOTES,
            mediaExtendedFolder: DEFAULT_MEDIA_EXTENDED_FOLDER,
            mediaExtendedIncludeDescription: DEFAULT_MEDIA_EXTENDED_INCLUDE_DESCRIPTION,
            mediaExtendedIncludeTranscript: DEFAULT_MEDIA_EXTENDED_INCLUDE_TRANSCRIPT,
            mediaExtendedDescriptionFromFrontmatter: DEFAULT_MEDIA_EXTENDED_DESCRIPTION_FROM_FRONTMATTER,
            mediaExtendedEmbedCover: DEFAULT_MEDIA_EXTENDED_EMBED_COVER,
            addDescriptionToFrontmatter: DEFAULT_ADD_DESCRIPTION_TO_FRONTMATTER,
            discoverPlaylist: DEFAULT_DISCOVER_PLAYLIST,
            lmStudioUrl: DEFAULT_LM_STUDIO_URL,
        };
    }

    public async loadSettings(): Promise<void> {
        const loaded = await this.plugin.loadData();
        if (!loaded) {
            return;
        }

        // Support both wrapped { settings: { ... } } and direct/flat { ... } format
        const rawSettings = (loaded.settings && typeof loaded.settings === 'object') ? loaded.settings : loaded;

        // Check for any legacy or manually entered top-level API key
        const legacyKey = rawSettings.geminiApiKey || loaded.geminiApiKey || rawSettings.apiKey || loaded.apiKey;
        // Saving drops keys from data.json, so every save during loading waits until the keys are in secret storage
        let needsSave = false;

        if (Array.isArray(rawSettings.providers)) {
            // Settings are in new format with providers array
            this.settings = {
                providers: rawSettings.providers,
                selectedModelId: rawSettings.selectedModelId ?? this.settings.selectedModelId,
                customPrompt: rawSettings.customPrompt ?? this.settings.customPrompt,
                maxTokens: rawSettings.maxTokens ?? this.settings.maxTokens,
                temperature: rawSettings.temperature ?? this.settings.temperature,
                addTopicsAsTags: rawSettings.addTopicsAsTags ?? this.settings.addTopicsAsTags,
                inferTopics: rawSettings.inferTopics ?? this.settings.inferTopics,
                detectTagsInDescriptionAndTitle: rawSettings.detectTagsInDescriptionAndTitle ?? this.settings.detectTagsInDescriptionAndTitle,
                addTagsToFrontmatter: rawSettings.addTagsToFrontmatter ?? this.settings.addTagsToFrontmatter,
                addInlineTags: rawSettings.addInlineTags ?? this.settings.addInlineTags,
                setNoteTitleFromVideo: rawSettings.setNoteTitleFromVideo ?? this.settings.setNoteTitleFromVideo,
                videoSummaryFolder: rawSettings.videoSummaryFolder ?? this.settings.videoSummaryFolder,
                noteType: rawSettings.noteType ?? this.settings.noteType,
                noteTypeOverwrite: rawSettings.noteTypeOverwrite ?? this.settings.noteTypeOverwrite,
                placeholderNoteType: rawSettings.placeholderNoteType ?? this.settings.placeholderNoteType,
                addOkfFields: rawSettings.addOkfFields ?? this.settings.addOkfFields,
                mediaExtendedNoteType: rawSettings.mediaExtendedNoteType ?? this.settings.mediaExtendedNoteType,
                describeMediaExtendedNotes: rawSettings.describeMediaExtendedNotes ?? this.settings.describeMediaExtendedNotes,
                includeTitleInBody: rawSettings.includeTitleInBody ?? this.settings.includeTitleInBody,
                linkTechnicalTerms: rawSettings.linkTechnicalTerms ?? this.settings.linkTechnicalTerms,
                dumpTranscriptInSummary: rawSettings.dumpTranscriptInSummary ?? this.settings.dumpTranscriptInSummary,
                extractYouTubeDataApiTags: rawSettings.extractYouTubeDataApiTags ?? this.settings.extractYouTubeDataApiTags,
                youtubeApiKey: rawSettings.youtubeApiKey ?? this.settings.youtubeApiKey,
                youtubeApiKeySecret: rawSettings.youtubeApiKeySecret ?? this.settings.youtubeApiKeySecret,
                createMediaExtendedNotes: rawSettings.createMediaExtendedNotes ?? this.settings.createMediaExtendedNotes,
                mediaExtendedFolder: rawSettings.mediaExtendedFolder ?? this.settings.mediaExtendedFolder,
                mediaExtendedIncludeDescription: rawSettings.mediaExtendedIncludeDescription ?? this.settings.mediaExtendedIncludeDescription,
                mediaExtendedIncludeTranscript: rawSettings.mediaExtendedIncludeTranscript ?? this.settings.mediaExtendedIncludeTranscript,
                mediaExtendedDescriptionFromFrontmatter: rawSettings.mediaExtendedDescriptionFromFrontmatter ?? this.settings.mediaExtendedDescriptionFromFrontmatter,
                mediaExtendedEmbedCover: rawSettings.mediaExtendedEmbedCover ?? this.settings.mediaExtendedEmbedCover,
                addDescriptionToFrontmatter: rawSettings.addDescriptionToFrontmatter ?? this.settings.addDescriptionToFrontmatter,
                discoverPlaylist: rawSettings.discoverPlaylist ?? this.settings.discoverPlaylist,
                lmStudioUrl: rawSettings.lmStudioUrl ?? this.settings.lmStudioUrl,
            };

            // If a top-level/legacy key was supplied and Gemini provider has no key yet, populate it
            if (legacyKey) {
                const geminiProvider = this.settings.providers.find(p => p.name.toLowerCase() === 'gemini' || p.type === 'gemini');
                if (geminiProvider && !geminiProvider.apiKey) {
                    geminiProvider.apiKey = legacyKey;
                }
            }
        } else {
            // Migrating from old format (e.g. { geminiApiKey: "..." }) or manual config without providers array
            const providers = this.cloneProviders(DEFAULT_PROVIDERS);
            if (legacyKey) {
                const geminiProvider = providers.find(p => p.name === 'Gemini');
                if (geminiProvider) {
                    geminiProvider.apiKey = legacyKey;
                }
            }

            this.settings = {
                providers,
                selectedModelId: rawSettings.selectedModelId ?? rawSettings.selectedModel ?? this.settings.selectedModelId,
                customPrompt: rawSettings.customPrompt ?? this.settings.customPrompt,
                maxTokens: rawSettings.maxTokens ?? this.settings.maxTokens,
                temperature: rawSettings.temperature ?? this.settings.temperature,
                addTopicsAsTags: rawSettings.addTopicsAsTags ?? this.settings.addTopicsAsTags,
                inferTopics: rawSettings.inferTopics ?? this.settings.inferTopics,
                detectTagsInDescriptionAndTitle: rawSettings.detectTagsInDescriptionAndTitle ?? this.settings.detectTagsInDescriptionAndTitle,
                addTagsToFrontmatter: rawSettings.addTagsToFrontmatter ?? this.settings.addTagsToFrontmatter,
                addInlineTags: rawSettings.addInlineTags ?? this.settings.addInlineTags,
                setNoteTitleFromVideo: rawSettings.setNoteTitleFromVideo ?? this.settings.setNoteTitleFromVideo,
                videoSummaryFolder: rawSettings.videoSummaryFolder ?? this.settings.videoSummaryFolder,
                noteType: rawSettings.noteType ?? this.settings.noteType,
                noteTypeOverwrite: rawSettings.noteTypeOverwrite ?? this.settings.noteTypeOverwrite,
                placeholderNoteType: rawSettings.placeholderNoteType ?? this.settings.placeholderNoteType,
                addOkfFields: rawSettings.addOkfFields ?? this.settings.addOkfFields,
                mediaExtendedNoteType: rawSettings.mediaExtendedNoteType ?? this.settings.mediaExtendedNoteType,
                describeMediaExtendedNotes: rawSettings.describeMediaExtendedNotes ?? this.settings.describeMediaExtendedNotes,
                includeTitleInBody: rawSettings.includeTitleInBody ?? this.settings.includeTitleInBody,
                linkTechnicalTerms: rawSettings.linkTechnicalTerms ?? this.settings.linkTechnicalTerms,
                dumpTranscriptInSummary: rawSettings.dumpTranscriptInSummary ?? this.settings.dumpTranscriptInSummary,
                extractYouTubeDataApiTags: rawSettings.extractYouTubeDataApiTags ?? this.settings.extractYouTubeDataApiTags,
                youtubeApiKey: rawSettings.youtubeApiKey ?? this.settings.youtubeApiKey,
                youtubeApiKeySecret: rawSettings.youtubeApiKeySecret ?? this.settings.youtubeApiKeySecret,
                createMediaExtendedNotes: rawSettings.createMediaExtendedNotes ?? this.settings.createMediaExtendedNotes,
                mediaExtendedFolder: rawSettings.mediaExtendedFolder ?? this.settings.mediaExtendedFolder,
                mediaExtendedIncludeDescription: rawSettings.mediaExtendedIncludeDescription ?? this.settings.mediaExtendedIncludeDescription,
                mediaExtendedIncludeTranscript: rawSettings.mediaExtendedIncludeTranscript ?? this.settings.mediaExtendedIncludeTranscript,
                mediaExtendedDescriptionFromFrontmatter: rawSettings.mediaExtendedDescriptionFromFrontmatter ?? this.settings.mediaExtendedDescriptionFromFrontmatter,
                mediaExtendedEmbedCover: rawSettings.mediaExtendedEmbedCover ?? this.settings.mediaExtendedEmbedCover,
                addDescriptionToFrontmatter: rawSettings.addDescriptionToFrontmatter ?? this.settings.addDescriptionToFrontmatter,
                discoverPlaylist: rawSettings.discoverPlaylist ?? this.settings.discoverPlaylist,
                lmStudioUrl: rawSettings.lmStudioUrl ?? this.settings.lmStudioUrl,
            };

            needsSave = true;
        }

        // An unedited copy of an earlier default prompt follows the current default; edited prompts are kept
        const upgradedPrompt = upgradeSavedPrompt(this.settings.customPrompt);
        if (upgradedPrompt !== this.settings.customPrompt) {
            this.settings.customPrompt = upgradedPrompt;
            needsSave = true;
        }

        if (this.syncBuiltInProviders()) {
            needsSave = true;
        }

        // Keys saved by earlier versions, or typed into data.json by hand, move to secret storage and leave data.json now
        const hadKeyMaterial = isKeyMaterial(legacyKey) || isKeyMaterial(this.settings.youtubeApiKey)
            || this.settings.providers.some(p => isKeyMaterial(p.apiKey));
        this.moveKeysToSecretStorage();
        if (this.secretStorage && hadKeyMaterial) {
            needsSave = true;
        }
        this.resolveKeys();

        if (needsSave) {
            await this.saveData();
        }
    }

    /** Gets the currently selected model */
    getSelectedModel(): ModelConfig | null {
        if (!this.settings.selectedModelId) return null;

        const found = this.findModelAndProvider(this.settings.selectedModelId);
        if (!found) return null;

        return this.convertToModelConfig(found.model, found.provider);
    }

    /** Gets all available providers */
    getProviders(): ProviderConfig[] {
        return this.settings.providers.map(provider => ({
            name: provider.name,
            type: provider.type,
            isBuiltIn: provider.isBuiltIn,
            apiKey: this.keyFor(provider),
            apiKeySecret: provider.apiKeySecret,
            url: provider.url,
            models: provider.models.map(model => this.convertToModelConfig(model, provider))
        }));
    }

    /** Gets all available models across all providers */
    getModels(): ModelConfig[] {
        return this.settings.providers.flatMap(provider =>
            provider.models.map(model => this.convertToModelConfig(model, provider))
        );
    }

    /** Gets the custom prompt template */
    getCustomPrompt(): string {
        return this.settings.customPrompt;
    }

    /** Gets the maximum number of tokens for API requests */
    getMaxTokens(): number {
        return this.settings.maxTokens;
    }

    /** Gets the temperature setting for API requests */
    getTemperature(): number {
        return this.settings.temperature;
    }

    /** Adds a new provider */
    addProvider(provider: ProviderConfig): void {
        const storedProvider: StoredProvider = {
            ...provider,
            models: []
        };

        if (!this.validateProvider(storedProvider)) {
            throw new Error('Invalid provider configuration');
        }

        this.settings.providers.push(storedProvider);
        this.saveData();
    }

    /** Adds a new model to a provider */
    addModel(model: ModelConfig): void {
        const provider = this.settings.providers.find(p => p.name === model.provider.name);
        if (!provider) {
            throw new Error('Provider not found');
        }

        const storedModel: StoredModel = {
            name: model.name,
            displayName: model.displayName || model.name,
            pricing: model.pricing
        };

        if (!this.validateModel(storedModel, provider)) {
            throw new Error('Invalid model configuration');
        }

        provider.models.push(storedModel);
        this.saveData();
    }

    /** Updates an existing provider */
    updateProvider(provider: ProviderConfig, originalName: string): void {
        const storedProvider = this.settings.providers.find(p => p.name === originalName);
        if (!storedProvider) {
            throw new Error('Provider not found');
        }

        // Key settings change only through the secret picker and the Needs no API key switch. The config given
        // here can be older than those (the Edit provider dialog keeps the one the settings tab was drawn with).
        const updatedProvider: StoredProvider = {
            ...provider,
            apiKey: storedProvider.apiKey,
            apiKeySecret: storedProvider.apiKeySecret,
            models: storedProvider.models
        };

        if (!this.validateProvider(updatedProvider, originalName)) {
            throw new Error('Invalid provider configuration');
        }

        const index = this.settings.providers.indexOf(storedProvider);
        this.settings.providers[index] = updatedProvider;
        this.saveData();
    }

    /** Updates an existing model */
    updateModel(modelName: string, modelDisplayName: string, providerName: string): void {
        const provider = this.settings.providers.find(p => p.name === providerName);
        if (!provider) {
            throw new Error('Provider not found');
        }

        const model = provider.models.find(m => m.name === modelName);
        if (!model) {
            throw new Error('Model not found');
        }

        const storedModel: StoredModel = {
            name: modelName,
            displayName: modelDisplayName,
            pricing: model.pricing
        };

        if (!this.validateModel(storedModel, provider, modelName)) {
            throw new Error('Invalid model configuration');
        }

        // Update the model
        model.displayName = modelDisplayName;
        this.saveData();
    }

    /** Deletes a provider */
    deleteProvider(provider: ProviderConfig): void {
        const storedProvider = this.settings.providers.find(p => p.name === provider.name);
        if (!storedProvider) {
            throw new Error('Provider not found');
        }

        if (storedProvider.models.length > 0) {
            // remove all models associated with this provider
            storedProvider.models.forEach(model => {
                this.deleteModel(storedProvider.name, model.name);
            });
        }

        const index = this.settings.providers.indexOf(storedProvider);
        this.settings.providers.splice(index, 1);
        this.saveData();
    }

    /** Deletes a model */
    deleteModel(providerName: string, modelName: string): void {
        // Найдем провайдера по имени
        const provider = this.settings.providers.find(p => p.name === providerName);

        if (!provider) {
            throw new Error(`Provider not found: ${providerName}`);
        }

        // Найдем модель по имени (которое раньше было id)
        const index = provider.models.findIndex(m => m.name === modelName);

        if (index === -1) {
            throw new Error(`Model not found: ${modelName}`);
        }

        // Если это была активная модель, сбросим выбор
        if (this.settings.selectedModelId === this.makeModelId(providerName, modelName)) {
            this.settings.selectedModelId = null;
        }

        // Удалим модель из списка
        provider.models.splice(index, 1);
        this.saveData();
    }

    /** Updates the custom prompt template */
    updateCustomPrompt(prompt: string): void {
        this.settings.customPrompt = prompt;
        this.saveData();
    }

    /** Updates the maximum number of tokens */
    updateMaxTokens(tokens: number): void {
        this.settings.maxTokens = tokens;
        this.saveData();
    }

    /** Updates the temperature setting */
    updateTemperature(temperature: number): void {
        this.settings.temperature = temperature;
        this.saveData();
    }


    async updateActiveModel(modelId: string): Promise<void> {
        this.settings.selectedModelId = modelId;
        await this.saveData();
    }

    /** Points a provider at the secret that holds its API key, and saves the setting */
    async updateProviderKeySecret(providerName: string, secretId: string): Promise<void> {
        const provider = this.settings.providers.find(p => p.name === providerName);
        if (!provider) {
            throw new Error('Provider not found');
        }

        provider.apiKeySecret = secretId;
        // Hold the chosen secret's key in memory, so clearing the choice can't move an old key into a new secret
        provider.apiKey = secretId ? (this.readSecret(secretId) ?? '') : (provider.apiKey === NO_KEY_NEEDED ? NO_KEY_NEEDED : '');
        await this.saveData();
    }

    getAddTopicsAsTags(): boolean {
        return this.settings.addTopicsAsTags ?? DEFAULT_ADD_TOPICS_AS_TAGS;
    }

    updateAddTopicsAsTags(value: boolean): void {
        this.settings.addTopicsAsTags = value;
        this.saveData();
    }

    getInferTopics(): boolean {
        return this.settings.inferTopics ?? DEFAULT_INFER_TOPICS;
    }

    updateInferTopics(value: boolean): void {
        this.settings.inferTopics = value;
        this.saveData();
    }

    getDetectTagsInDescriptionAndTitle(): boolean {
        return this.settings.detectTagsInDescriptionAndTitle ?? DEFAULT_DETECT_TAGS_IN_DESCRIPTION_AND_TITLE;
    }

    updateDetectTagsInDescriptionAndTitle(value: boolean): void {
        this.settings.detectTagsInDescriptionAndTitle = value;
        this.saveData();
    }

    getAddTagsToFrontmatter(): boolean {
        return this.settings.addTagsToFrontmatter ?? DEFAULT_ADD_TAGS_TO_FRONTMATTER;
    }

    updateAddTagsToFrontmatter(value: boolean): void {
        this.settings.addTagsToFrontmatter = value;
        this.saveData();
    }

    getAddInlineTags(): boolean {
        return this.settings.addInlineTags ?? DEFAULT_ADD_INLINE_TAGS;
    }

    updateAddInlineTags(value: boolean): void {
        this.settings.addInlineTags = value;
        this.saveData();
    }

    getSetNoteTitleFromVideo(): boolean {
        return this.settings.setNoteTitleFromVideo ?? DEFAULT_SET_NOTE_TITLE_FROM_VIDEO;
    }

    updateSetNoteTitleFromVideo(value: boolean): void {
        this.settings.setNoteTitleFromVideo = value;
        this.saveData();
    }

    getVideoSummaryFolder(): string {
        return this.settings.videoSummaryFolder ?? DEFAULT_VIDEO_SUMMARY_FOLDER;
    }

    updateVideoSummaryFolder(value: string): void {
        this.settings.videoSummaryFolder = value;
        this.saveData();
    }

    /**
     * The value written to summary notes' `type` property. A saved blank value stays blank (it means "leave the
     * property out"), so the default applies only when nothing was ever saved.
     */
    getNoteType(): string {
        return this.settings.noteType ?? DEFAULT_NOTE_TYPE;
    }

    updateNoteType(value: string): void {
        this.settings.noteType = value;
        this.saveData();
    }

    /**
     * When a `type` a note already has is replaced. An unknown saved value (e.g. from a hand-edited data.json)
     * falls back to the default rather than turning replacement on or off unexpectedly.
     */
    getNoteTypeOverwrite(): NoteTypeOverwrite {
        const value = this.settings.noteTypeOverwrite;
        return value === 'summaryFolder' || value === 'never' || value === 'always' ? value : DEFAULT_NOTE_TYPE_OVERWRITE;
    }

    updateNoteTypeOverwrite(value: NoteTypeOverwrite): void {
        this.settings.noteTypeOverwrite = value;
        this.saveData();
    }

    /**
     * The `type` a template gives new notes before they have a real one (default "New"). Summarizing into an empty
     * note with this type replaces it. A saved blank value stays blank: then only a note without `type` is untyped.
     */
    getPlaceholderNoteType(): string {
        return this.settings.placeholderNoteType ?? DEFAULT_PLACEHOLDER_NOTE_TYPE;
    }

    updatePlaceholderNoteType(value: string): void {
        this.settings.placeholderNoteType = value;
        this.saveData();
    }

    /**
     * Whether summary notes get the OKF `description`, `resource` and `generated` properties. Off unless the user
     * turns it on, so notes are written exactly as before.
     */
    getAddOkfFields(): boolean {
        return this.settings.addOkfFields ?? DEFAULT_ADD_OKF_FIELDS;
    }

    updateAddOkfFields(value: boolean): void {
        this.settings.addOkfFields = value;
        this.saveData();
    }

    /**
     * The value written to Media Extended notes' `type` property. A saved blank value stays blank (it means "leave
     * the property out"), so the default applies only when nothing was ever saved.
     */
    getMediaExtendedNoteType(): string {
        return this.settings.mediaExtendedNoteType ?? DEFAULT_MEDIA_EXTENDED_NOTE_TYPE;
    }

    updateMediaExtendedNoteType(value: string): void {
        this.settings.mediaExtendedNoteType = value;
        this.saveData();
    }

    /**
     * Whether a Media Extended note that gets no one-line `description` copied from its summary note gets one
     * written by an AI request. Only used with *Add OKF fields* on.
     */
    getDescribeMediaExtendedNotes(): boolean {
        return this.settings.describeMediaExtendedNotes ?? DEFAULT_DESCRIBE_MEDIA_EXTENDED_NOTES;
    }

    updateDescribeMediaExtendedNotes(value: boolean): void {
        this.settings.describeMediaExtendedNotes = value;
        this.saveData();
    }

    getIncludeTitleInBody(): boolean {
        return this.settings.includeTitleInBody ?? DEFAULT_INCLUDE_TITLE_IN_BODY;
    }

    updateIncludeTitleInBody(value: boolean): void {
        this.settings.includeTitleInBody = value;
        this.saveData();
    }

    getLinkTechnicalTerms(): boolean {
        return this.settings.linkTechnicalTerms ?? DEFAULT_LINK_TECHNICAL_TERMS;
    }

    updateLinkTechnicalTerms(value: boolean): void {
        this.settings.linkTechnicalTerms = value;
        this.saveData();
    }

    getDumpTranscriptInSummary(): boolean {
        return this.settings.dumpTranscriptInSummary ?? DEFAULT_DUMP_TRANSCRIPT_IN_SUMMARY;
    }

    updateDumpTranscriptInSummary(value: boolean): void {
        this.settings.dumpTranscriptInSummary = value;
        this.saveData();
    }

    getExtractYouTubeDataApiTags(): boolean {
        return this.settings.extractYouTubeDataApiTags ?? DEFAULT_EXTRACT_YOUTUBE_DATA_API_TAGS;
    }

    updateExtractYouTubeDataApiTags(value: boolean): void {
        this.settings.extractYouTubeDataApiTags = value;
        this.saveData();
    }

    /** The YouTube Data API key, read from secret storage each time so a changed secret is used at once */
    getYoutubeApiKey(): string {
        const secretId = this.settings.youtubeApiKeySecret;
        if (secretId) {
            return this.readSecret(secretId) ?? '';
        }
        return this.settings.youtubeApiKey ?? DEFAULT_YOUTUBE_API_KEY;
    }

    /**
     * Turns a provider's Needs no API key switch on or off, and saves the setting. On, requests go out with
     * the `not-needed` placeholder and any chosen secret is dropped; off, the provider has no key until a
     * secret is chosen.
     */
    async updateProviderNeedsNoKey(providerName: string, needsNoKey: boolean): Promise<void> {
        const provider = this.settings.providers.find(p => p.name === providerName);
        if (!provider) {
            throw new Error('Provider not found');
        }

        delete provider.apiKeySecret;
        provider.apiKey = needsNoKey ? NO_KEY_NEEDED : '';
        await this.saveData();
    }

    /** The id of the secret holding the YouTube Data API key; empty when none is chosen */
    getYoutubeApiKeySecret(): string {
        return this.settings.youtubeApiKeySecret ?? '';
    }

    /** Chooses the secret that holds the YouTube Data API key (empty for none), and saves the setting */
    async updateYoutubeApiKeySecret(secretId: string): Promise<void> {
        this.settings.youtubeApiKeySecret = secretId;
        await this.saveData();
    }

    getCreateMediaExtendedNotes(): boolean {
        return this.settings.createMediaExtendedNotes ?? DEFAULT_CREATE_MEDIA_EXTENDED_NOTES;
    }

    updateCreateMediaExtendedNotes(value: boolean): void {
        this.settings.createMediaExtendedNotes = value;
        this.saveData();
    }

    getMediaExtendedFolder(): string {
        return this.settings.mediaExtendedFolder ?? DEFAULT_MEDIA_EXTENDED_FOLDER;
    }

    updateMediaExtendedFolder(value: string): void {
        this.settings.mediaExtendedFolder = value;
        this.saveData();
    }

    getMediaExtendedIncludeDescription(): boolean {
        return this.settings.mediaExtendedIncludeDescription ?? DEFAULT_MEDIA_EXTENDED_INCLUDE_DESCRIPTION;
    }

    updateMediaExtendedIncludeDescription(value: boolean): void {
        this.settings.mediaExtendedIncludeDescription = value;
        this.saveData();
    }

    getMediaExtendedIncludeTranscript(): boolean {
        return this.settings.mediaExtendedIncludeTranscript ?? DEFAULT_MEDIA_EXTENDED_INCLUDE_TRANSCRIPT;
    }

    updateMediaExtendedIncludeTranscript(value: boolean): void {
        this.settings.mediaExtendedIncludeTranscript = value;
        this.saveData();
    }

    getMediaExtendedDescriptionFromFrontmatter(): boolean {
        return this.settings.mediaExtendedDescriptionFromFrontmatter ?? DEFAULT_MEDIA_EXTENDED_DESCRIPTION_FROM_FRONTMATTER;
    }

    updateMediaExtendedDescriptionFromFrontmatter(value: boolean): void {
        this.settings.mediaExtendedDescriptionFromFrontmatter = value;
        this.saveData();
    }

    getMediaExtendedEmbedCover(): boolean {
        return this.settings.mediaExtendedEmbedCover ?? DEFAULT_MEDIA_EXTENDED_EMBED_COVER;
    }

    updateMediaExtendedEmbedCover(value: boolean): void {
        this.settings.mediaExtendedEmbedCover = value;
        this.saveData();
    }

    getAddDescriptionToFrontmatter(): boolean {
        return this.settings.addDescriptionToFrontmatter ?? DEFAULT_ADD_DESCRIPTION_TO_FRONTMATTER;
    }

    updateAddDescriptionToFrontmatter(value: boolean): void {
        this.settings.addDescriptionToFrontmatter = value;
        this.saveData();
    }

    getDiscoverPlaylist(): boolean {
        return this.settings.discoverPlaylist ?? DEFAULT_DISCOVER_PLAYLIST;
    }

    updateDiscoverPlaylist(value: boolean): void {
        this.settings.discoverPlaylist = value;
        this.saveData();
    }

    getLmStudioUrl(): string {
        return this.settings.lmStudioUrl ?? DEFAULT_LM_STUDIO_URL;
    }

    async updateLmStudioUrl(value: string): Promise<void> {
        this.settings.lmStudioUrl = value;
        await this.saveData();
    }

    async syncLMStudioProvider(url: string, models: Array<{ id: string; displayName?: string; isLoaded?: boolean }>): Promise<{ provider: StoredProvider; modelCount: number; activeModelId: string | null }> {
        const normalizedUrl = normalizeOpenAIBaseUrl(url);
        let provider = this.settings.providers.find(p => p.name.toLowerCase() === 'lm studio');

        const storedModels: StoredModel[] = models.map(m => ({
            name: m.id,
            displayName: m.displayName || m.id,
            pricing: 'Local LLM (LM Studio)'
        }));

        if (!provider) {
            provider = {
                name: 'LM Studio',
                type: 'openai',
                isBuiltIn: false,
                apiKey: 'not-needed',
                url: normalizedUrl,
                models: storedModels
            };
            this.settings.providers.push(provider);
        } else {
            provider.url = normalizedUrl;
            if (!provider.apiKey) {
                provider.apiKey = 'not-needed';
            }
            provider.type = 'openai';
            if (storedModels.length > 0) {
                provider.models = storedModels;
            }
        }

        let newActiveModelId: string | null = null;
        if (models.length > 0) {
            // Prefer a loaded model. Keep the current selection when it is one of several
            // loaded models, or when nothing is loaded but it is still available.
            const providerName = provider.name;
            const isCurrent = (m: { id: string }) => this.makeModelId(providerName, m.id) === this.settings.selectedModelId;
            const loadedModels = models.filter(m => m.isLoaded);
            const preferredModel = loadedModels.find(isCurrent) || loadedModels[0] || models.find(isCurrent) || models[0];
            newActiveModelId = this.makeModelId(provider.name, preferredModel.id);
            this.settings.selectedModelId = newActiveModelId;
        }

        await this.saveData();
        return {
            provider,
            modelCount: storedModels.length,
            activeModelId: newActiveModelId
        };
    }


    /**
     * Writes the settings to data.json. With secret storage, any key not yet in it is moved there first and
     * the saved copy leaves every key out, so data.json never holds one; without it, keys are saved as before.
     */
    private async saveData(): Promise<void> {
        try {
            const keysInStorage = this.moveKeysToSecretStorage() !== null;
            await this.plugin.saveData({
                settings: keysInStorage ? withoutKeys(this.settings) : this.settings
            });
        } catch (error) {
            new Notice('Failed to save settings');
            console.error('Failed to save settings:', error);
        }
    }

    /** Obsidian's secret storage, or undefined in an Obsidian too old to have it */
    private get secretStorage(): SecretStorage | undefined {
        return this.plugin.app?.secretStorage;
    }

    /** Reads a secret by id; null when it doesn't exist on this device or can't be read */
    private readSecret(secretId: string): string | null {
        try {
            return this.secretStorage?.getSecret(secretId) ?? null;
        } catch (error) {
            console.error(`Failed to read the secret "${secretId}":`, error);
            return null;
        }
    }

    /** A provider's API key: its secret's value when it names one, otherwise what settings hold (`not-needed` or none) */
    private keyFor(provider: StoredProvider): string {
        if (provider.apiKeySecret) {
            return this.readSecret(provider.apiKeySecret) ?? '';
        }
        return provider.apiKey ?? '';
    }

    /**
     * Moves every plain key in the settings into secret storage: a provider's `apiKey` when it has no
     * `apiKeySecret` yet, and the old `youtubeApiKey` when no YouTube secret is chosen. Each gets a new
     * secret named by `secretIdFor()`, and the settings then name that secret. A provider or YouTube key
     * that already names a secret keeps it, and its secret isn't changed.
     * @returns Whether anything moved, or null when there is no secret storage and keys must stay in the settings.
     */
    private moveKeysToSecretStorage(): boolean | null {
        const storage = this.secretStorage;
        if (!storage) {
            return null;
        }

        let moved = false;
        const store = (base: string, key: string): string | null => {
            const secretId = secretIdFor(base, id => this.readSecret(id), key);
            try {
                storage.setSecret(secretId, key);
                return secretId;
            } catch (error) {
                // Only the id is logged; the key itself never is
                console.error(`Failed to save the secret "${secretId}":`, error);
                new Notice(`Couldn't save an API key to Obsidian's secret storage. Set it again in the YouTube Video Summarizer settings.`);
                return null;
            }
        };

        for (const provider of this.settings.providers) {
            if (!provider.apiKeySecret && isKeyMaterial(provider.apiKey)) {
                const secretId = store(provider.name, provider.apiKey);
                if (secretId) {
                    provider.apiKeySecret = secretId;
                    moved = true;
                }
            }
        }

        const youtubeKey = this.settings.youtubeApiKey;
        if (!this.settings.youtubeApiKeySecret && isKeyMaterial(youtubeKey)) {
            const secretId = store(YOUTUBE_API_KEY_SECRET_BASE, youtubeKey);
            if (secretId) {
                this.settings.youtubeApiKeySecret = secretId;
                moved = true;
            }
        }
        if (this.settings.youtubeApiKeySecret) {
            // The plain field is only read to move it; once a secret is chosen it must not be moved again
            delete this.settings.youtubeApiKey;
        }

        return moved;
    }

    /** Fills each provider's in-memory `apiKey` from the secret it names, or empty when that secret isn't on this device */
    private resolveKeys(): void {
        for (const provider of this.settings.providers) {
            if (provider.apiKeySecret) {
                provider.apiKey = this.readSecret(provider.apiKeySecret) ?? '';
            }
        }
    }

    private validateProvider(provider: StoredProvider, originalName?: string): boolean {
        if (!provider.name || !provider.type) {
            return false;
        }

        // Check that provider name doesn't contain semicolon
        if (provider.name.includes(':')) {
            new Notice('Provider validation failed: name contains semicolon');
            console.error('Provider validation failed: name contains semicolon', provider.name);
            return false;
        }

        // Check name uniqueness, but allow the provider to keep its own name during updates
        const existingProvider = this.settings.providers.find(p => p.name === provider.name);
        if (existingProvider && (!originalName || provider.name !== originalName)) {
            new Notice('Provider validation failed: name not unique');
            return false;
        }

        return true;
    }

    private validateModel(model: StoredModel, provider: StoredProvider, originalName?: string): boolean {
        // Check that the model has required fields
        if (!model.name || !model.displayName) {
            new Notice('Model validation failed: missing name or display name');
            console.error('Model validation failed: missing name or display name', model);
            return false;
        }

        const existingModel = provider.models.find(m => m.name === model.name);
        if (existingModel && (!originalName || existingModel.name !== originalName)) {
            new Notice('Model validation failed: name must be unique within provider');
            console.error('Model validation failed: name must be unique within provider', model);
            return false;
        }

        return true;
    }

    private findModelAndProvider(modelId: string): { model: StoredModel, provider: StoredProvider } | null {
        if (!modelId) {
            return null;
        }

        const { providerName: providerName, modelName: modelName } = this.parseModelId(modelId);
        const provider = this.settings.providers.find(p => p.name === providerName);
        if (!provider) return null;
        const model = provider.models.find(m => m.name === modelName);
        if (!model) return null;
        return { model, provider };
    }

    private convertToModelConfig(model: StoredModel, provider: StoredProvider): ModelConfig {
        return {
            name: model.name,
            displayName: model.displayName,
            pricing: model.pricing,
            provider: {
                name: provider.name,
                type: provider.type,
                isBuiltIn: provider.isBuiltIn,
                apiKey: this.keyFor(provider),
                apiKeySecret: provider.apiKeySecret,
                url: provider.url,
            }
        };
    }

    public parseModelId(modelId: string): { providerName: string, modelName: string } {
        const [provider, ...modelParts] = modelId.split(':');
        const model = modelParts.join(':');
        return { providerName: provider, modelName: model };
    }

    private makeModelId(provider: string, model: string): string {
        return `${provider}:${model}`;
    }

    private cloneProviders(providers: StoredProvider[]): StoredProvider[] {
        return providers.map(provider => ({
            ...provider,
            models: provider.models.map(model => ({ ...model }))
        }));
    }

    private syncBuiltInProviders(): boolean {
        let changed = false;

        const defaultProviders = this.cloneProviders(DEFAULT_PROVIDERS).filter(provider => provider.isBuiltIn);
        defaultProviders.forEach(defaultProvider => {
            const existingProvider = this.settings.providers.find(
                provider => provider.name.toLowerCase() === defaultProvider.name.toLowerCase() ||
                    (provider.type === defaultProvider.type && (provider.isBuiltIn || provider.name.toLowerCase() === defaultProvider.name.toLowerCase()))
            );

            if (!existingProvider) {
                this.settings.providers.push(defaultProvider);
                changed = true;
                return;
            }

            // Ensure built-in flag, name, and type are standardized
            if (!existingProvider.isBuiltIn) {
                existingProvider.isBuiltIn = true;
                changed = true;
            }
            if (existingProvider.name !== defaultProvider.name) {
                existingProvider.name = defaultProvider.name;
                changed = true;
            }
            if (existingProvider.type !== defaultProvider.type) {
                existingProvider.type = defaultProvider.type;
                changed = true;
            }
            if (!existingProvider.models) {
                existingProvider.models = [];
                changed = true;
            }

            // Prune retired models for built-in providers
            if (existingProvider.type === 'gemini') {
                const initialLen = existingProvider.models.length;
                existingProvider.models = existingProvider.models.filter(
                    model => !RETIRED_GEMINI_MODELS.includes(model.name)
                );
                if (existingProvider.models.length !== initialLen) {
                    changed = true;
                }
            } else if (existingProvider.type === 'anthropic') {
                const initialLen = existingProvider.models.length;
                existingProvider.models = existingProvider.models.filter(
                    model => !RETIRED_ANTHROPIC_MODELS.includes(model.name)
                );
                if (existingProvider.models.length !== initialLen) {
                    changed = true;
                }
            } else if (existingProvider.type === 'openai') {
                const initialLen = existingProvider.models.length;
                existingProvider.models = existingProvider.models.filter(
                    model => !RETIRED_OPENAI_MODELS.includes(model.name)
                );
                if (existingProvider.models.length !== initialLen) {
                    changed = true;
                }
            }

            defaultProvider.models.forEach(defaultModel => {
                const existingModel = existingProvider.models.find(model => model.name === defaultModel.name);
                if (!existingModel) {
                    existingProvider.models.push({ ...defaultModel });
                    changed = true;
                    return;
                }

                if (existingModel.pricing !== defaultModel.pricing) {
                    existingModel.pricing = defaultModel.pricing;
                    changed = true;
                }

                if (!existingModel.displayName || existingModel.displayName !== defaultModel.displayName) {
                    existingModel.displayName = defaultModel.displayName;
                    changed = true;
                }
            });
        });

        // Deduplicate any providers with the same name
        const seenNames = new Set<string>();
        const uniqueProviders: StoredProvider[] = [];
        for (const p of this.settings.providers) {
            const lower = p.name.toLowerCase();
            if (!seenNames.has(lower)) {
                seenNames.add(lower);
                uniqueProviders.push(p);
            } else {
                changed = true;
            }
        }
        this.settings.providers = uniqueProviders;

        // If selectedModelId points to a retired model or is invalid, migrate to DEFAULT_SELECTED_MODEL
        if (this.settings.selectedModelId) {
            const { providerName, modelName } = this.parseModelId(this.settings.selectedModelId);
            const lowerProvider = providerName.toLowerCase();
            const isRetiredGemini = lowerProvider === 'gemini' && RETIRED_GEMINI_MODELS.includes(modelName);
            const isRetiredAnthropic = lowerProvider === 'anthropic' && RETIRED_ANTHROPIC_MODELS.includes(modelName);
            const isRetiredOpenAI = lowerProvider === 'openai' && RETIRED_OPENAI_MODELS.includes(modelName);
            const isInvalid = !this.validateModelId(this.settings.selectedModelId);

            if (isRetiredGemini || isRetiredAnthropic || isRetiredOpenAI || isInvalid) {
                this.settings.selectedModelId = DEFAULT_SELECTED_MODEL;
                changed = true;
            }
        } else {
            this.settings.selectedModelId = DEFAULT_SELECTED_MODEL;
            changed = true;
        }

        return changed;
    }

    public validateModelId(modelId: string): boolean {
        if (!modelId.includes(':')) {
            return false;
        }

        const { providerName, modelName } = this.parseModelId(modelId);
        return this.settings.providers.some(
            p => p.name === providerName && p.models.some(m => m.name === modelName)
        );
    }
}
