import { App, Modal, SecretComponent, Setting } from 'obsidian';
import { ProviderConfig, ProviderType } from '../../types';
import { NO_KEY_NEEDED } from '../../services/secrets';

import { SettingsEventHandlers } from '../handlers/SettingsEventHandlers';

export class AddProviderModal extends Modal {
    private name = '';
    private type = 'openai';
    /** The id of the secret in Obsidian's secret storage that holds the new provider's API key */
    private apiKeySecret = '';
    /** The Needs no API key switch: the server doesn't check keys, so no secret is needed */
    private needsNoKey = false;
    private url = '';

    constructor(
        app: App,
        private handlers: SettingsEventHandlers
    ) {
        super(app);
    }

    onOpen() {
        const { contentEl } = this;
        contentEl.empty();
        contentEl.addClass('yt-summarizer-settings__modal');

        contentEl.createEl('h2', { text: 'Add Provider' });

        // Provider Name
        new Setting(contentEl)
            .setName('Provider Name')
            .setDesc('Enter provider name')
            .addText(text =>
                text
                    .setPlaceholder('Enter name')
                    .setValue(this.name)
                    .onChange(value => this.name = value)
            );

        // Provider Type
        new Setting(contentEl)
            .setName('Provider Type')
            .setDesc('Select provider type')
            .addDropdown(dropdown => {
                dropdown
                    .addOption('openai', 'OpenAI')
                    .addOption('anthropic', 'Anthropic')
                    .setValue(this.type)
                    .onChange(value => this.type = value);
            });

        // Needs no API key: for local servers that don't check keys; hides the secret picker while on
        new Setting(contentEl)
            .setName('Needs no API key')
            .setDesc('Turn on for a server that doesn\'t check keys, such as a local one.')
            .addToggle(toggle => toggle
                .setValue(this.needsNoKey)
                .onChange(value => {
                    this.needsNoKey = value;
                    apiKeySetting.settingEl.toggle(!value);
                }));

        // API key: a secret in Obsidian's secret storage, so the key never enters the plugin's settings
        const apiKeySetting = new Setting(contentEl)
            .setName('API key')
            .setDesc('The secret that holds the API key. Choose one, or create one.')
            .addComponent(el => new SecretComponent(this.app, el)
                .setValue(this.apiKeySecret)
                .onChange(secretId => this.apiKeySecret = secretId.trim()));

        // URL (Optional)
        new Setting(contentEl)
            .setName('URL (Optional)')
            .setDesc('Enter custom API URL')
            .addText(text =>
                text
                    .setPlaceholder('Enter URL')
                    .setValue(this.url)
                    .onChange(value => this.url = value)
            );

        // Buttons
        new Setting(contentEl)
            .addButton(btn =>
                btn
                    .setButtonText('Save')
                    .setCta()
                    .onClick(async () => {
                        try {
                            const newProvider: ProviderConfig = {
                                name: this.name,
                                type: this.type as ProviderType,
                                isBuiltIn: false,
                                apiKey: this.needsNoKey ? NO_KEY_NEEDED : '',
                                apiKeySecret: this.needsNoKey ? undefined : (this.apiKeySecret || undefined),
                                url: this.url || undefined,
                                models: []
                            };
                            await this.handlers.handleProviderAdd(newProvider);
                            this.close();
                        } catch (error) {
                            console.error('Failed to add provider:', error);
                        }
                    }))
            .addButton(btn =>
                btn
                    .setButtonText('Cancel')
                    .onClick(() => {
                        this.close();
                    }));
    }

    onClose() {
        const { contentEl } = this;
        contentEl.empty();
    }
} 
