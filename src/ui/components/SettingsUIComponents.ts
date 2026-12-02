import { App, SecretComponent, Setting, setIcon } from 'obsidian';
import { ModelConfig, ProviderConfig } from '../../types';
import { needsNoKey } from '../../services/secrets';

import { SettingsEventHandlers } from '../handlers/SettingsEventHandlers';

export class SettingsUIComponents {
    constructor(private app: App) { }

    createProviderAccordion(provider: ProviderConfig): HTMLElement {
        const accordion = document.createElement('div');
        accordion.addClass('yt-summarizer-settings__provider-accordion');
        accordion.setAttribute('data-provider-name', provider.name);

        // Header section
        const header = accordion.createDiv({ cls: 'yt-summarizer-settings__provider-header' });

        // Left side of header
        const headerInfo = header.createDiv();
        headerInfo.addClass('yt-summarizer-settings__provider-info');

        headerInfo.createEl('h3', { text: provider.name });

        // Right side of header - controls
        const headerControls = header.createDiv({ cls: 'yt-summarizer-settings__provider-controls' });

        if (!provider.isBuiltIn) {
            // Edit button
            const editButton = headerControls.createEl('button', {
                cls: 'clickable-icon yt-summarizer-settings__provider-edit',
                attr: { 'aria-label': 'Edit provider' }
            });
            setIcon(editButton, 'pencil');

            // Delete button
            const deleteButton = headerControls.createEl('button', {
                cls: 'clickable-icon yt-summarizer-settings__provider-delete',
                attr: { 'aria-label': 'Delete provider' }
            });
            setIcon(deleteButton, 'trash');
        }

        // Collapse/expand icon
        const iconEl = headerControls.createDiv({ cls: 'yt-summarizer-settings__collapse-icon' });
        setIcon(iconEl, 'chevron-down');

        // Content section
        accordion.createDiv({ cls: 'yt-summarizer-settings__provider-content' });

        return accordion;
    }

    createModelItem(model: ModelConfig): HTMLElement {
        const modelItem = document.createElement('div');
        modelItem.addClass('setting-item');
        modelItem.addClass('setting-model');
        modelItem.setAttribute('data-model-name', model.name);

        // Info container (left side)
        const info = modelItem.createDiv({ cls: 'setting-item-info' });

        // Status indicator and name in the title
        const title = info.createDiv({ cls: 'setting-item-name' });
        title.createSpan({ text: model.displayName || model.name });
        const pricing = this.formatPricing(model.pricing);
        if (pricing) {
            info.createDiv({ cls: 'setting-item-description', text: pricing });
        }

        // Control container (right side)
        const control = modelItem.createDiv({ cls: 'setting-item-control' });

        // Edit button
        const editButton = control.createEl('button', {
            cls: 'clickable-icon',
            attr: { 'aria-label': 'Edit model' }
        });
        setIcon(editButton, 'pencil');

        // Delete button
        const deleteButton = control.createEl('button', {
            cls: 'clickable-icon',
            attr: { 'aria-label': 'Delete model' }
        });
        setIcon(deleteButton, 'trash');

        return modelItem;
    }

    createTabButton(name: string, id: string, isActive: boolean): HTMLElement {
        const tab = document.createElement('div');
        tab.addClass('yt-summarizer-settings__tab');
        tab.textContent = name;

        if (isActive) {
            tab.addClass('is-active');
        }

        return tab;
    }

    /**
     * The provider's API key setting: a picker for the secret in Obsidian's secret storage that holds the key.
     * The key itself is never shown or kept in the plugin's settings, and one secret can serve several plugins.
     * @returns The setting, and the picker so its value can be cleared when the Needs no API key switch drops the secret.
     */
    createApiKeySetting(container: HTMLElement, provider: ProviderConfig, handlers: SettingsEventHandlers): { setting: Setting; picker: SecretComponent } {
        let picker!: SecretComponent;
        const setting = new Setting(container)
            .setName('API key')
            .setDesc(`The secret that holds your ${provider.name} API key. Choose one, or create one.`)
            .addComponent(el => picker = new SecretComponent(this.app, el)
                .setValue(provider.apiKeySecret ?? '')
                .onChange(async (secretId) => {
                    await handlers.handleApiKeySecretChange(provider.name, secretId);
                }));
        return { setting, picker };
    }

    /**
     * A provider's key settings: for a provider the user added, a Needs no API key switch, which hides the
     * secret picker while it's on (local servers often don't check keys); then the picker itself. Built-in
     * providers only get the picker, because their servers always need a key.
     */
    createKeySettings(container: HTMLElement, provider: ProviderConfig, handlers: SettingsEventHandlers): void {
        const keyless = needsNoKey(provider);
        let apiKey: { setting: Setting; picker: SecretComponent } | null = null;
        if (!provider.isBuiltIn) {
            new Setting(container)
                .setName('Needs no API key')
                .setDesc('Turn on for a server that doesn\'t check keys, such as a local one.')
                .addToggle(toggle => toggle
                    .setValue(keyless)
                    .onChange(async (value) => {
                        apiKey?.setting.settingEl.toggle(!value);
                        // Turning it on drops the chosen secret, so the picker starts empty when it's turned off again
                        apiKey?.picker.setValue('');
                        await handlers.handleNeedsNoKeyChange(provider.name, value);
                    }));
        }
        apiKey = this.createApiKeySetting(container, provider, handlers);
        apiKey.setting.settingEl.toggle(!keyless);
    }

    // New methods for dynamic UI updates
    addModelToAccordion(model: ModelConfig, handlers: SettingsEventHandlers, container: HTMLElement = document.body): void {
        const accordion = container.querySelector(`[data-provider-name="${model.provider.name}"]`);
        if (!accordion) return;

        const modelsList = accordion.querySelector('.yt-summarizer-settings__models-list');
        if (!modelsList) return;

        const modelItem = this.createModelItem(model);

        // Add event listeners
        const editButton = modelItem.querySelector('[aria-label="Edit model"]');
        const deleteButton = modelItem.querySelector('[aria-label="Delete model"]');

        editButton?.addEventListener('click', () => {
            handlers.handleModelEditClick(model);
        });

        deleteButton?.addEventListener('click', () => {
            handlers.handleModelDeleteClick(model);
        });

        modelsList.appendChild(modelItem);
    }

    removeModelFromAccordion(model: ModelConfig, container: HTMLElement = document.body): void {
        const modelItem = container.querySelector(`[data-model-name="${model.name}"]`);
        modelItem?.remove();
    }

    updateModelInAccordion(model: ModelConfig, container: HTMLElement = document.body): void {
        const modelItem = container.querySelector(`[data-model-name="${model.name}"]`);
        if (!modelItem) return;

        const titleSpan = modelItem.querySelector('.setting-item-name span');
        if (titleSpan) {
            titleSpan.textContent = model.displayName || model.name;
        }

        const pricingEl = modelItem.querySelector('.setting-item-description');
        const pricing = this.formatPricing(model.pricing);
        if (pricingEl && pricing) {
            pricingEl.textContent = pricing;
        } else if (!pricingEl && pricing) {
            const info = modelItem.querySelector('.setting-item-info');
            info?.createDiv({ cls: 'setting-item-description', text: pricing });
        } else if (pricingEl && !pricing) {
            pricingEl.remove();
        }
    }

    updateModelDropdown(container: HTMLElement, models: ModelConfig[], selectedModel: string | null): void {
        const dropdown = container.querySelector('.setting-item select') as HTMLSelectElement;
        if (!dropdown) return;

        // Save current scroll position
        const scrollPos = dropdown.scrollTop;

        // Clear existing options
        dropdown.innerHTML = '';

        // Add new options
        models.forEach(model => {
            const option = document.createElement('option');
            option.value = `${model.provider.name}:${model.name}`;
            const modelLabel = model.displayName || model.name;
            const pricing = this.formatPricing(model.pricing);
            option.text = pricing
                ? `${model.provider.name} / ${modelLabel} (${pricing})`
                : `${model.provider.name} / ${modelLabel}`;
            dropdown.appendChild(option);
        });

        // Restore selection and scroll position
        if (selectedModel) {
            dropdown.value = selectedModel;
        }
        dropdown.scrollTop = scrollPos;
    }

    addProviderAccordion(
        container: HTMLElement,
        provider: ProviderConfig,
        handlers: SettingsEventHandlers,
        isExpanded: boolean = false
    ): HTMLElement {
        const accordion = this.createProviderAccordion(provider);
        if (isExpanded) {
            accordion.addClass('is-expanded');
        }
        const content = accordion.querySelector('.yt-summarizer-settings__provider-content') as HTMLElement;

        // Add click handler for accordion toggle
        const header = accordion.querySelector('.yt-summarizer-settings__provider-header');
        const editButton = accordion.querySelector('.yt-summarizer-settings__provider-edit');
        const deleteButton = accordion.querySelector('.yt-summarizer-settings__provider-delete');

        // Handle header click for collapse/expand
        header?.addEventListener('click', (e) => {
            // Only toggle if the click wasn't on the edit or delete buttons
            if (!editButton?.contains(e.target as Node) && !deleteButton?.contains(e.target as Node)) {
                handlers.handleAccordionToggle(accordion);
            }
        });

        // Handle edit button click
        editButton?.addEventListener('click', () => {
            handlers.handleProviderEditClick(provider);
        });

        // Handle delete button click
        deleteButton?.addEventListener('click', () => {
            handlers.handleProviderDeleteClick(provider);
        });

        // Add the key settings: the Needs no API key switch (added providers only) and the secret picker
        this.createKeySettings(content, provider, handlers);

        // Add Models section
        const modelsSection = content.createDiv();
        modelsSection.createEl('h4', {
            text: 'Models',
            cls: 'yt-summarizer-settings__models-header'
        });

        // Models list
        const modelsList = modelsSection.createDiv({ cls: 'yt-summarizer-settings__models-list' });

        // Add models
        provider.models?.forEach(model => {
            const modelItem = this.createModelItem(model);

            // Add event listeners
            const editButton = modelItem.querySelector('[aria-label="Edit model"]');
            const deleteButton = modelItem.querySelector('[aria-label="Delete model"]');

            editButton?.addEventListener('click', () => {
                handlers.handleModelEditClick(model);
            });

            deleteButton?.addEventListener('click', () => {
                handlers.handleModelDeleteClick(model);
            });

            modelsList.appendChild(modelItem);
        });

        // Add Model / Refresh buttons
        const isLMStudio = provider.name.toLowerCase() === 'lm studio';
        const modelActions = new Setting(modelsSection);

        if (isLMStudio) {
            modelActions.addButton(button =>
                button
                    .setButtonText('Refresh from LM Studio')
                    .setTooltip('Re-query local LM Studio server to discover newly loaded models')
                    .onClick(async () => {
                        button.setDisabled(true);
                        button.setButtonText('Refreshing...');
                        try {
                            await handlers.handleDetectLMStudio(provider.url);
                        } finally {
                            button.setDisabled(false);
                            button.setButtonText('Refresh from LM Studio');
                        }
                    })
            );
        }

        modelActions.addButton(button =>
            button
                .setButtonText('Add Model')
                .setCta()
                .onClick(() => {
                    handlers.handleAddModelClick(provider);
                })
        );
        modelActions.settingEl.addClass('yt-summarizer-settings__add-button');

        container.appendChild(accordion);
        return accordion;
    }

    private formatPricing(pricing?: string): string {
        return pricing?.trim() ?? '';
    }
} 
