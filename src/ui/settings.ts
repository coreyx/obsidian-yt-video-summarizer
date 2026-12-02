import { App, PluginSettingTab, SecretComponent, Setting } from 'obsidian';
import { ModelConfig, NoteTypeOverwrite, PluginSettings } from '../types';
import { SettingsEventHandlers, UICallbacks } from './handlers/SettingsEventHandlers';

import { SettingsModalsFactory } from './modals/SettingsModalsFactory';
import { SettingsUIComponents } from './components/SettingsUIComponents';
import { ConfirmModal } from './modals/ConfirmModal';
import { YouTubeSummarizerPlugin } from '../main';
import {
    getMediaExtendedPluginStatus,
    shouldPromptToInstallMediaExtended,
    MediaExtendedPluginStatus,
    openMediaExtendedPluginPage,
} from '../utils/mediaExtendedPlugin';

/**
 * Represents the settings tab for the YouTube Summarizer Plugin.
 * This class extends the PluginSettingTab and provides a user interface
 * for configuring the plugin's settings.
 */
export class SettingsTab extends PluginSettingTab {
    private currentTab = 'ai-providers';
    private openedProviderName: string | null = null;
    private uiComponents: SettingsUIComponents;
    private eventHandlers: SettingsEventHandlers;
    private modals: SettingsModalsFactory;

    private get settings(): PluginSettings {
        return this.plugin.settings;
    }

    constructor(app: App, private plugin: YouTubeSummarizerPlugin) {
        super(app, plugin);
        this.uiComponents = new SettingsUIComponents(app);

        // Create callbacks for UI update
        const callbacks: UICallbacks = {
            onModelAdded: (model) => {
                this.reload();
            },
            onModelDeleted: (model) => {
                this.reload();
            },
            onModelUpdated: (model) => {
                this.reload();
            },
            onProviderAdded: (provider) => {
                this.openedProviderName = provider.name;
                this.reload();
            },
            onProviderDeleted: () => {
                this.reload();
            },
            onProviderUpdated: (provider, originalName) => {
                if (this.openedProviderName === originalName) {
                    this.openedProviderName = provider.name;
                }
                const oldAccordion = this.containerEl.querySelector(`[data-provider-name="${originalName}"]`);
                if (oldAccordion) {
                    oldAccordion.setAttribute('data-provider-name', provider.name);
                    if (oldAccordion.hasClass('is-expanded')) {
                        this.openedProviderName = provider.name;
                    }
                }
                this.reload();
            },
            onActiveModelChanged: () => {
                const selectedModel = this.settings.getSelectedModel();
                this.uiComponents.updateModelDropdown(
                    this.containerEl,
                    this.getAvailableModels(),
                    selectedModel ? this.buildModelId(selectedModel) : null
                );
                if (selectedModel?.provider?.name) {
                    this.expandProviderAccordion(selectedModel.provider.name);
                }
            }
        };

        this.modals = new SettingsModalsFactory(app);
        this.eventHandlers = new SettingsEventHandlers(plugin, this.modals, callbacks);
    }

    getAvailableModels(): ModelConfig[] {
        return this.settings.getModels();
    }

    display(): void {
        const { containerEl } = this;
        containerEl.empty();

        const tabs = containerEl.createEl('div', { cls: 'yt-summarizer-settings__tab-group' });
        const tabList = tabs.createEl('nav', { cls: 'yt-summarizer-settings__tab-list' });
        const tabContent = tabs.createEl('div', { cls: 'yt-summarizer-settings__tab-content' });

        // Create tab buttons
        this.createTabButtons(tabList);

        // Render each tab's section, showing only the active one
        for (const tab of this.getTabs()) {
            const content = tabContent.createDiv({ cls: 'yt-summarizer-settings__content' });
            content.style.display = this.currentTab === tab.id ? 'block' : 'none';
            tab.render(content);
        }

        this.displaySponsorSection(containerEl);
    }

    /** The settings tabs, in display order */
    private getTabs(): { name: string; id: string; render: (containerEl: HTMLElement) => void }[] {
        return [
            { name: 'AI Providers', id: 'ai-providers', render: (el) => this.displayAIProvidersSection(el) },
            { name: 'Summary', id: 'summary', render: (el) => this.displaySummarySection(el) },
            { name: 'Media Extended', id: 'media-extended', render: (el) => this.displayMediaExtendedSection(el) },
            { name: 'Tags & Metadata', id: 'tags-metadata', render: (el) => this.displayTagsAndMetadataSection(el) },
            { name: 'Maintenance', id: 'maintenance', render: (el) => this.displayMaintenanceSection(el) },
        ];
    }

    private createTabButtons(tabList: HTMLElement): void {
        this.getTabs().forEach(({ name, id }) => {
            const tab = this.uiComponents.createTabButton(name, id, this.currentTab === id);
            tab.addEventListener('click', () => {
                this.currentTab = id;
                this.display();
            });
            tabList.appendChild(tab);
        });
    }

    private buildModelId(model: ModelConfig): string {
        if (!model.provider || !model.name) {
            return '';
        }
        return `${model.provider.name}:${model.name}`;
    }

    private displayAIProvidersSection(containerEl: HTMLElement): void {
        // Active Model Selection
        const availableModels = this.getAvailableModels();
        const selectedModel = this.settings.getSelectedModel();

        new Setting(containerEl)
            .setName('Active Model')
            .setDesc('Select which model to use for generating summaries. Built-in models (Gemini, OpenAI, Anthropic) and OpenAI-compatible local/remote servers (LM Studio, Ollama, OpenRouter, vLLM) appear here.')
            .addExtraButton(button => {
                button
                    .setIcon('help-circle')
                    .setTooltip('To use an OpenAI-compatible server (e.g. LM Studio, Ollama, OpenRouter, vLLM), click "Detect & Connect" under LM Studio below, or click "Add Provider" at the bottom with Provider Type set to OpenAI. Once configured, your models will appear in this dropdown.');
            })
            .addDropdown(dropdown => {
                const options: Record<string, string> = {};
                availableModels.forEach(model => {
                    const displayText = model.displayName || model.name;
                    const modelId = this.buildModelId(model);
                    options[modelId] = `${model.provider.name} / ${displayText}`;
                });

                dropdown
                    .addOptions(options)
                    .setValue(selectedModel ? this.buildModelId(selectedModel) : '')
                    .onChange(async (value) => {
                        await this.eventHandlers.handleModelSelection(value);
                    });

            });

        // LM Studio One-Click Detection Setting
        new Setting(containerEl)
            .setName('LM Studio (Local LLM)')
            .setDesc('Auto-detect and connect to a running local LM Studio server (default: http://localhost:1234/v1). Automatically discovers loaded models and sets active model.')
            .addText(text =>
                text
                    .setPlaceholder('http://localhost:1234/v1')
                    .setValue(this.settings.getLmStudioUrl())
                    .onChange(async (value) => {
                        await this.settings.updateLmStudioUrl(value.trim());
                    })
            )
            .addButton(button =>
                button
                    .setButtonText('Detect & Connect')
                    .setCta()
                    .onClick(async () => {
                        button.setDisabled(true);
                        button.setButtonText('Detecting...');
                        try {
                            const success = await this.plugin.detectAndConnectLMStudio(this.settings.getLmStudioUrl());
                            if (success) {
                                this.openedProviderName = 'LM Studio';
                                this.reload();
                            }
                        } finally {
                            button.setDisabled(false);
                            button.setButtonText('Detect & Connect');
                        }
                    })
            );

        // Provider Accordions Container
        const accordionsContainer = containerEl.createDiv({ cls: 'yt-summarizer-settings__provider-accordions' });

        // Expand the active model's provider by default (or previously opened provider, or first provider)
        const activeProviderName = selectedModel?.provider?.name || availableModels[0]?.provider?.name;
        const providerToExpand = this.openedProviderName || activeProviderName;

        // Create accordions for each provider
        this.settings.getProviders().forEach(provider => {
            const isExpanded = provider.name === providerToExpand;
            this.uiComponents.addProviderAccordion(accordionsContainer, provider, this.eventHandlers, isExpanded);
        });

        // Add Provider button at the bottom
        const addProviderButton = new Setting(containerEl)
            .setName('Add New Provider')
            .setDesc('Add a custom AI provider')
            .addButton(button =>
                button
                    .setButtonText('Add Provider')
                    .setCta()
                    .onClick(() => {
                        const modal = this.modals.createAddProviderModal(this.eventHandlers);
                        modal.open();
                    })
            );
        addProviderButton.settingEl.addClass('yt-summarizer-settings__add-provider-button');
    }

    public expandProviderAccordion(providerName: string): void {
        const accordions = this.containerEl.querySelectorAll('.yt-summarizer-settings__provider-accordion');
        accordions.forEach(accordion => {
            if (accordion.getAttribute('data-provider-name') === providerName) {
                accordion.addClass('is-expanded');
            } else {
                accordion.removeClass('is-expanded');
            }
        });
        this.openedProviderName = providerName;
    }

    /** Summary tab: the prompt, AI generation options, and how summary notes are created */
    private displaySummarySection(containerEl: HTMLElement): void {
        // Summary Prompt Setting - Heading
        new Setting(containerEl)
            .setName('Summary prompt')
            .setDesc('Customize the prompt for generating summaries')
            .setHeading();

        // Summary Prompt Setting - Textarea
        const textareaSetting = new Setting(containerEl)
            .addTextArea(text =>
                text
                    .setPlaceholder('Enter custom prompt')
                    .setValue(this.settings.getCustomPrompt())
                    .onChange(async (value) => {
                        await this.settings.updateCustomPrompt(value);
                    })
                    .then(textArea => {
                        textArea.inputEl.addClass('yt-summarizer-settings__summary-prompt');
                    })
            );

        textareaSetting.settingEl.addClass('yt-summarizer-settings__setting-item-no-header');

        new Setting(containerEl)
            .setName('Generation')
            .setDesc('How the AI model writes the summary')
            .setHeading();

        // Max Tokens Setting
        new Setting(containerEl)
            .setName('Maximum number of tokens to generate')
            .setDesc('More tokens allow for longer summaries, but may exceed provider limits')
            .addText(text =>
                text
                    .setPlaceholder('Enter max tokens')
                    .setValue(String(this.settings.getMaxTokens()))
                    .onChange(async (value) => {
                        await this.settings.updateMaxTokens(Number(value));
                    })
            );

        // Temperature Setting
        new Setting(containerEl)
            .setName('Temperature')
            .setDesc('Controls randomness in generation (0.0 to 1.0, or up to 2.0 for OpenAI)')
            .addExtraButton(button => {
                button
                    .setIcon('help-circle')
                    .setTooltip('Higher temperature values produce more creative and varied results, while lower values make output more deterministic and focused. For manually added providers, refer to provider documentation for supported ranges.');
            })
            .addText(text =>
                text
                    .setPlaceholder('Enter temperature')
                    .setValue(String(this.settings.getTemperature()))
                    .onChange(async (value) => {
                        await this.settings.updateTemperature(Number(value));
                    })
            );

        // Wikilinks in technical terms
        new Setting(containerEl)
            .setName('Generate wikilinks for technical terms')
            .setDesc('Format extracted technical terms with Obsidian [[wikilinks]] (e.g. **[[Term]]**). When disabled, terms are kept in bold text without wikilinks (**Term**).')
            .addToggle(toggle =>
                toggle
                    .setValue(this.settings.getLinkTechnicalTerms())
                    .onChange(async (value) => {
                        await this.settings.updateLinkTechnicalTerms(value);
                    })
            );

        new Setting(containerEl)
            .setName('Summary notes')
            .setDesc('Where summaries are saved and what goes in the note')
            .setHeading();

        // Default / fallback folder for new video summary notes
        new Setting(containerEl)
            .setName('Video summaries folder')
            .setDesc('Default / fallback folder for new video summary notes (defaults to "Video Summaries" in the vault root). When you summarize from a blank note, the summary is written into that note. When you summarize from a note that already has content or frontmatter, a new note is created in this folder and a link to it is inserted at the cursor.')
            .addText(text =>
                text
                    .setPlaceholder('Video Summaries')
                    .setValue(this.settings.getVideoSummaryFolder())
                    .onChange(async (value) => {
                        await this.settings.updateVideoSummaryFolder(value.trim() || 'Video Summaries');
                    })
            );

        // Value of the `type` property; a blank value is saved as blank so the property is left out
        new Setting(containerEl)
            .setName('Note type')
            .setDesc('Written to the `type` property at the top of new video summary notes (defaults to "Video Summary"). Leave blank to leave the property out.')
            .addText(text =>
                text
                    .setPlaceholder('Video Summary')
                    .setValue(this.settings.getNoteType())
                    .onChange(async (value) => {
                        await this.settings.updateNoteType(value.trim());
                    })
            );

        // The `type` a template gives new notes before they have a real one; a blank value is saved as blank
        new Setting(containerEl)
            .setName('Placeholder note type')
            .setDesc('A `type` that new notes get from a template before they\'re given a real one (defaults to "New"). Summarizing into an empty note with this type replaces it with the note type; an empty note with any other type is left alone. Leave blank if your new notes have no `type`.')
            .addText(text =>
                text
                    .setPlaceholder('New')
                    .setValue(this.settings.getPlaceholderNoteType())
                    .onChange(async (value) => {
                        await this.settings.updatePlaceholderNoteType(value.trim());
                    })
            );

        // When an existing `type` is replaced
        const noteTypeOverwriteOptions: Record<NoteTypeOverwrite, string> = {
            summaryFolder: 'Only in the video summaries folder',
            never: 'Never',
            always: 'Always',
        };
        new Setting(containerEl)
            .setName('Replace existing note type')
            .setDesc('What Refresh video metadata, regenerating a summary and the transcript command do when a note already has a `type`. Notes outside the video summaries folder can have a video URL too.')
            .addDropdown(dropdown =>
                dropdown
                    .addOptions(noteTypeOverwriteOptions)
                    .setValue(this.settings.getNoteTypeOverwrite())
                    .onChange(async (value) => {
                        await this.settings.updateNoteTypeOverwrite(value as NoteTypeOverwrite);
                    })
            );

        // Open Knowledge Format properties
        new Setting(containerEl)
            .setName('Add OKF fields')
            .setDesc('Add the Open Knowledge Format properties `description` (a one-line AI summary), `resource` and `generated` to summary notes. Existing values are never replaced. Makes one extra, small AI request per summary (off by default).')
            .addToggle(toggle =>
                toggle
                    .setValue(this.settings.getAddOkfFields())
                    .onChange(async (value) => {
                        await this.settings.updateAddOkfFields(value);
                    })
            );

        // Set note title from video title
        new Setting(containerEl)
            .setName('Set note title from video')
            .setDesc('Automatically rename the active note to the sanitized YouTube video title when summarizing into a blank note (new notes in the video summaries folder are always named after the video)')
            .addToggle(toggle =>
                toggle
                    .setValue(this.settings.getSetNoteTitleFromVideo())
                    .onChange(async (value) => {
                        await this.settings.updateSetNoteTitleFromVideo(value);
                    })
            );

        // Include title in note body
        new Setting(containerEl)
            .setName('Include title in note body')
            .setDesc('Include the video title as a heading (# Title) in the note body (disabled by default since the title is already in the note filename and frontmatter)')
            .addToggle(toggle =>
                toggle
                    .setValue(this.settings.getIncludeTitleInBody())
                    .onChange(async (value) => {
                        await this.settings.updateIncludeTitleInBody(value);
                    })
            );

        // Include transcript in summary
        new Setting(containerEl)
            .setName('Include transcript in summary note')
            .setDesc('Append the full video transcript under a "## Transcript" section when generating a summary, with each timestamp linked to the video (e.g. [01:05](https://www.youtube.com/watch?v=...&t=65s)) (disabled by default)')
            .addToggle(toggle =>
                toggle
                    .setValue(this.settings.getDumpTranscriptInSummary())
                    .onChange(async (value) => {
                        await this.settings.updateDumpTranscriptInSummary(value);
                    })
            );
    }

    /** Media Extended tab: everything about the optional Media Extended companion notes */
    private displayMediaExtendedSection(containerEl: HTMLElement): void {
        new Setting(containerEl)
            .setName('Media Extended notes')
            .setDesc('Optional companion notes for the Media Extended plugin, which plays videos inside Obsidian and jumps to timestamps. This plugin works without Media Extended: the notes are regular Markdown, and their timestamp links open in your browser.')
            .setHeading();

        // Media Extended plugin status
        const status = getMediaExtendedPluginStatus(this.app);
        const statusDescriptions: Record<MediaExtendedPluginStatus, string> = {
            'enabled': 'Installed and enabled.',
            'disabled': 'Installed but disabled. Enable it in Community plugins to play videos from these notes.',
            'not-installed': 'Not installed. Install it from Community plugins to play videos from these notes.',
            'unknown': 'Could not check whether it is installed.',
        };
        const statusSetting = new Setting(containerEl)
            .setName('Media Extended plugin')
            .setDesc(statusDescriptions[status]);
        if (status !== 'enabled') {
            statusSetting.addButton(button =>
                button
                    .setButtonText('Open plugin page')
                    .onClick(() => {
                        openMediaExtendedPluginPage();
                    })
            );
        }

        // Create Media Extended notes
        new Setting(containerEl)
            .setName('Create Media Extended notes')
            .setDesc('Automatically create a separate companion note formatted for the Media Extended plugin for each ingested video (disabled by default). You can still choose per video in the summary popup.')
            .addToggle(toggle =>
                toggle
                    .setValue(this.settings.getCreateMediaExtendedNotes())
                    .onChange(async (value) => {
                        await this.settings.updateCreateMediaExtendedNotes(value);
                        const pluginStatus = getMediaExtendedPluginStatus(this.app);
                        if (shouldPromptToInstallMediaExtended(value, pluginStatus)) {
                            await this.promptToInstallMediaExtended(pluginStatus);
                        }
                    })
            );

        // Media Extended notes folder
        new Setting(containerEl)
            .setName('Media Extended notes folder')
            .setDesc('Vault folder where separate Media Extended companion notes will be created (defaults to "Media Library" in the vault root)')
            .addText(text =>
                text
                    .setPlaceholder('Media Library')
                    .setValue(this.settings.getMediaExtendedFolder())
                    .onChange(async (value) => {
                        await this.settings.updateMediaExtendedFolder(value.trim() || 'Media Library');
                    })
            );

        // Value of the `type` property in Media Extended notes
        new Setting(containerEl)
            .setName('Media Extended note type')
            .setDesc('The value written to the `type` property at the top of Media Extended notes (defaults to "Video"). Leave it blank to leave `type` out. A `type` a note already has is never replaced.')
            .addText(text =>
                text
                    .setPlaceholder('Video')
                    .setValue(this.settings.getMediaExtendedNoteType())
                    .onChange(async (value) => {
                        await this.settings.updateMediaExtendedNoteType(value.trim());
                    })
            );

        // Writing a missing one-line description in Media Extended notes
        new Setting(containerEl)
            .setName('Describe Media Extended notes')
            .setDesc('With Add OKF fields on, give new and rebuilt Media Extended notes a one-line `description`. It\'s copied from the video\'s summary note when that has one; otherwise it\'s written by one extra, small AI request (on by default).')
            .addToggle(toggle =>
                toggle
                    .setValue(this.settings.getDescribeMediaExtendedNotes())
                    .onChange(async (value) => {
                        await this.settings.updateDescribeMediaExtendedNotes(value);
                    })
            );

        new Setting(containerEl)
            .setName('Note contents')
            .setDesc('What goes into new Media Extended notes, however they are created')
            .setHeading();

        // Embed the cover image at the top of new Media Extended notes
        new Setting(containerEl)
            .setName('Embed cover in Media Extended notes')
            .setDesc('Add the video cover as an inline image (![Cover](https://i.ytimg.com/...)) at the top of the body of new Media Extended companion notes (enabled by default)')
            .addToggle(toggle =>
                toggle
                    .setValue(this.settings.getMediaExtendedEmbedCover())
                    .onChange(async (value) => {
                        await this.settings.updateMediaExtendedEmbedCover(value);
                    })
            );

        // Include description in Media Extended note
        new Setting(containerEl)
            .setName('Include description in Media Extended note')
            .setDesc('Include the YouTube video description in the Media Extended companion note (enabled by default). Any timestamps in the description are converted into Media Extended playback links.')
            .addToggle(toggle =>
                toggle
                    .setValue(this.settings.getMediaExtendedIncludeDescription())
                    .onChange(async (value) => {
                        await this.settings.updateMediaExtendedIncludeDescription(value);
                    })
            );

        // Include transcript in Media Extended note
        new Setting(containerEl)
            .setName('Include transcript in Media Extended note')
            .setDesc('Include the timestamped transcript in the Media Extended companion note (enabled by default). Timestamps are formatted as Media Extended playback links (e.g. [01:05](https://www.youtube.com/watch?v=...&t=66#t=01:05.61)).')
            .addToggle(toggle =>
                toggle
                    .setValue(this.settings.getMediaExtendedIncludeTranscript())
                    .onChange(async (value) => {
                        await this.settings.updateMediaExtendedIncludeTranscript(value);
                    })
            );

        new Setting(containerEl)
            .setName('Existing notes')
            .setHeading();

        // Create missing Media Extended companion notes
        new Setting(containerEl)
            .setName('Create missing Media Extended notes')
            .setDesc('Scan for video summary notes that do not have a matching Media Extended companion note and generate them')
            .addButton(button =>
                button
                    .setButtonText('Create in Folder...')
                    .onClick(() => {
                        this.plugin.promptCreateMediaExtendedNotes();
                    })
            )
            .addButton(button =>
                button
                    .setButtonText('Create All in Vault')
                    .onClick(async () => {
                        await this.plugin.createMediaExtendedInVault();
                    })
            );
    }

    /**
     * Offers to open the Media Extended plugin's page in Community plugins, when Media Extended note creation
     * was turned on but the plugin isn't installed (or is disabled). The setting stays on either way, since
     * the notes work as regular Markdown.
     */
    private async promptToInstallMediaExtended(status: MediaExtendedPluginStatus): Promise<void> {
        const notInstalled = status === 'not-installed';
        const openPage = await ConfirmModal.confirm(
            this.app,
            notInstalled ? 'Media Extended is not installed' : 'Media Extended is disabled',
            notInstalled
                ? 'Media Extended notes are made for the Media Extended plugin, which plays videos inside Obsidian and jumps to timestamps. It is not installed in this vault. The notes will still be created as regular notes, and their timestamp links will open in your browser. Open its page in Community plugins to install it?'
                : 'Media Extended notes are made for the Media Extended plugin, which plays videos inside Obsidian and jumps to timestamps. It is installed but disabled. The notes will still be created as regular notes, and their timestamp links will open in your browser. Open its page in Community plugins to enable it?',
            'Open plugin page',
            'Not now'
        );
        if (openPage) {
            openMediaExtendedPluginPage();
        }
    }

    /** Tags & Metadata tab: tags, topics, the video description, and YouTube data sources */
    private displayTagsAndMetadataSection(containerEl: HTMLElement): void {
        new Setting(containerEl)
            .setName('Tags')
            .setDesc('Where tags come from and where they are written')
            .setHeading();

        // Semantic Topic tags
        new Setting(containerEl)
            .setName('Generate semantic topic tags')
            .setDesc(
                'Use AI semantic analysis and inference with your configured AI model to infer relevant topic tags and fill in obvious missing tags. Automatically indexes your entire vault\'s existing tag taxonomy into a compressed cache prior to inference to prioritize tag reuse and group under established hierarchies (e.g. ai/machine-learning). Note: This is semantic and inferred, adds your vault\'s tag list to the AI context, and may increase the size of the context window and thus increase token usage.'
            )
            .addToggle(toggle =>
                toggle
                    .setValue(this.settings.getAddTopicsAsTags())
                    .onChange(async (value) => {
                        await this.settings.updateAddTopicsAsTags(value);
                    })
            );

        // Detect tags in title and description
        new Setting(containerEl)
            .setName('Detect tags in video title and description')
            .setDesc('Extract hashtags from the YouTube video title and description and add them to frontmatter tags')
            .addToggle(toggle =>
                toggle
                    .setValue(this.settings.getDetectTagsInDescriptionAndTitle())
                    .onChange(async (value) => {
                        await this.settings.updateDetectTagsInDescriptionAndTitle(value);
                    })
            );

        // Extract tags from YouTube Data API
        new Setting(containerEl)
            .setName('Extract tags from YouTube Data API')
            .setDesc('Extract the complete set of creator video tags/keywords from YouTube metadata and apply them as Obsidian tags (enabled by default)')
            .addToggle(toggle =>
                toggle
                    .setValue(this.settings.getExtractYouTubeDataApiTags())
                    .onChange(async (value) => {
                        await this.settings.updateExtractYouTubeDataApiTags(value);
                    })
            );

        // Tags in frontmatter
        new Setting(containerEl)
            .setName('Add tags to frontmatter')
            .setDesc('Add generated tags to the YAML frontmatter')
            .addToggle(toggle =>
                toggle
                    .setValue(this.settings.getAddTagsToFrontmatter())
                    .onChange(async (value) => {
                        await this.settings.updateAddTagsToFrontmatter(value);
                    })
            );

        // Inline tags
        new Setting(containerEl)
            .setName('Add inline tags')
            .setDesc('Add generated tags inline in the note body (**Tags:** #tag1 #tag2)')
            .addToggle(toggle =>
                toggle
                    .setValue(this.settings.getAddInlineTags())
                    .onChange(async (value) => {
                        await this.settings.updateAddInlineTags(value);
                    })
            );

        new Setting(containerEl)
            .setName('Topics')
            .setHeading();

        // Infer topics into the topic frontmatter property
        new Setting(containerEl)
            .setName('Infer topics')
            .setDesc('Use your configured AI model to infer up to 3 topics from the video transcript and add them to the "topic" frontmatter property (e.g. Machine Learning, Personal Finance). This makes one extra, small AI request per summary (enabled by default).')
            .addToggle(toggle =>
                toggle
                    .setValue(this.settings.getInferTopics())
                    .onChange(async (value) => {
                        await this.settings.updateInferTopics(value);
                    })
            );

        new Setting(containerEl)
            .setName('Video description')
            .setHeading();

        // Add description to frontmatter
        new Setting(containerEl)
            .setName('Add description to frontmatter')
            .setDesc('Include the full YouTube video description in the YAML frontmatter (enabled by default)')
            .addToggle(toggle =>
                toggle
                    .setValue(this.settings.getAddDescriptionToFrontmatter())
                    .onChange(async (value) => {
                        await this.settings.updateAddDescriptionToFrontmatter(value);
                    })
            );

        // Use frontmatter description for the "Add description to ..." commands
        new Setting(containerEl)
            .setName('Use frontmatter description when adding description to body')
            .setDesc('When running "Add description to video summary note" or "Add description to Media Extended note", copy the note\'s frontmatter description into the body instead of fetching it from YouTube. Falls back to fetching when the frontmatter description is missing or empty (enabled by default).')
            .addToggle(toggle =>
                toggle
                    .setValue(this.settings.getMediaExtendedDescriptionFromFrontmatter())
                    .onChange(async (value) => {
                        await this.settings.updateMediaExtendedDescriptionFromFrontmatter(value);
                    })
            );

        new Setting(containerEl)
            .setName('YouTube')
            .setHeading();

        // Discover playlist from creator
        new Setting(containerEl)
            .setName('Discover playlist from creator')
            .setDesc('Detect if the video is part of a playlist from the creator (via YouTube Data API, URL parameters, or video description) and inject playlist metadata into the frontmatter and note body (enabled by default)')
            .addToggle(toggle =>
                toggle
                    .setValue(this.settings.getDiscoverPlaylist())
                    .onChange(async (value) => {
                        await this.settings.updateDiscoverPlaylist(value);
                    })
            );

        // YouTube Data API key (optional): a secret in Obsidian's secret storage, never kept in the plugin's settings
        new Setting(containerEl)
            .setName('YouTube Data API key (optional)')
            .setDesc('The secret that holds a Google Cloud YouTube Data API v3 key. Choose one, or create one. Without one, tags are extracted automatically from YouTube player metadata with no key required.')
            .addComponent(el => new SecretComponent(this.app, el)
                .setValue(this.settings.getYoutubeApiKeySecret())
                .onChange(async (secretId) => {
                    await this.settings.updateYoutubeApiKeySecret(secretId.trim());
                }));
    }

    /** Maintenance tab: batch tools for existing notes and the last batch report */
    private displayMaintenanceSection(containerEl: HTMLElement): void {
        new Setting(containerEl)
            .setName('Batch tools')
            .setDesc('Update notes you already have. These tools never re-generate summaries. You can also right-click a folder or note in the File Explorer.')
            .setHeading();

        // Refresh video metadata
        new Setting(containerEl)
            .setName('Refresh video metadata')
            .setDesc('Re-fetch video details (title, channel, stats, thumbnail, playlist) for every video summary and Media Extended note in a folder. Note bodies, tags, and thumbnail text are kept.')
            .addButton(button =>
                button
                    .setButtonText('Refresh in Folder...')
                    .onClick(() => {
                        this.plugin.promptRefreshVideoMetadata();
                    })
            );

        new Setting(containerEl)
            .setName('Last batch run')
            .setHeading();

        // Last batch operation status & logs
        const lastReport = this.plugin.getLastBatchReport();
        const durationText = lastReport && lastReport.endTime
            ? `${((lastReport.endTime - lastReport.startTime) / 1000).toFixed(1)}s`
            : '0.0s';
        const reportSetting = new Setting(containerEl)
            .setName('Batch operation status & logs')
            .setDesc(
                lastReport
                    ? `${lastReport.operationName} (${lastReport.scope}) • ${lastReport.succeeded} succeeded, ${lastReport.skipped} skipped, ${lastReport.failed} failed (${durationText})`
                    : 'No batch operation has been executed yet in this session.'
            );

        if (lastReport) {
            reportSetting.addButton(button =>
                button
                    .setButtonText('View Last Report & Logs')
                    .setCta()
                    .onClick(() => {
                        this.plugin.showLastBatchReport();
                    })
            );
        } else {
            reportSetting.addButton(button =>
                button
                    .setButtonText('No Report Available')
                    .setDisabled(true)
            );
        }
    }

    private displaySponsorSection(containerEl: HTMLElement): void {
        containerEl.createEl('hr');
        const desc = document.createDocumentFragment();
        desc.append(
            'This plugin is free and maintained in my spare time. If it helps your workflow, consider supporting development.'
        );
        new Setting(containerEl)
            .setName('Enjoying the plugin?')
            .setDesc(desc)
            .addButton(button =>
                button
                    .setButtonText('Sponsor this plugin')
                    .setCta()
                    .onClick(() => {
                        open('https://github.com/sponsors/mbramani');
                    })
            );
    }

    private reload(): void {
        // Find currently opened accordion within this container
        const openedAccordion = this.containerEl.querySelector('.yt-summarizer-settings__provider-accordion.is-expanded');
        if (openedAccordion) {
            this.openedProviderName = openedAccordion.getAttribute('data-provider-name');
        }

        // Refresh the display
        this.display();
    }
}
