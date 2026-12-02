// Settings: model retirement migrations, Media Extended options, and the default prompt upgrade.
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { loadSource } from './helpers/loadSource.mjs';
import { createFakeSecretStorage, loadSettingsManager } from './helpers/settings.mjs';

const {
	DEFAULT_PROMPT,
	DEFAULT_SELECTED_MODEL,
	LEGACY_DEFAULT_PROMPTS,
	RETIRED_ANTHROPIC_MODELS,
	RETIRED_GEMINI_MODELS,
	RETIRED_OPENAI_MODELS,
	upgradeSavedPrompt,
} = await loadSource('src/defaults.ts');
const { defaultMediaExtendedRunOptions, resolveCompanionNoteOptions } = await loadSource('src/utils/mediaExtendedOptions.ts');
const realFrontmatter = await loadSource('src/utils/frontmatter.ts');

// Test 12: Gemini model retirement and migration
console.log('Testing Gemini model retirement and migration...');
const retiredModels = [
	'gemini-2.0-flash',
	'gemini-2.0-flash-lite',
	'gemini-2.0-flash-exp',
	'gemini-2.0-flash-thinking-exp',
	'gemini-1.5-pro',
	'gemini-1.5-pro-latest',
	'gemini-1.5-flash',
	'gemini-1.5-flash-latest',
	'gemini-1.5-flash-8b',
	'gemini-1.0-pro',
	'gemini-pro',
	'gemini-pro-vision'
];

// Every model in the list above is retired by the plugin
for (const model of retiredModels) {
	assert(RETIRED_GEMINI_MODELS.includes(model), `${model} should be retired`);
}
assert.strictEqual(DEFAULT_SELECTED_MODEL, 'Gemini:gemini-3.8-flash');

// Saved settings as an existing install has them: a Gemini provider still listing retired models
const savedWithGemini = (selectedModelId) => ({
	settings: {
		providers: [{
			name: 'Gemini',
			type: 'gemini',
			isBuiltIn: true,
			apiKey: '',
			models: [
				{ name: 'gemini-2.0-flash', displayName: 'Gemini 2.0 Flash Deprecated' },
				{ name: 'gemini-2.0-flash-lite', displayName: 'Gemini 2.0 Flash-Lite Deprecated' },
				{ name: 'gemini-3.8-flash', displayName: 'Gemini 3.8 Flash (Recommended)' },
				{ name: 'gemini-3.5-flash', displayName: 'Gemini 3.5 Flash' },
			],
		}],
		selectedModelId,
	},
});
const modelNamesOf = (settings, providerName) => settings.providers.find((p) => p.name === providerName).models.map((m) => m.name);

// Loading prunes the retired models and moves a retired selection to the default model
const retiredGeminiLoad = await loadSettingsManager(savedWithGemini('Gemini:gemini-2.0-flash'));
const loadedGeminiModels = modelNamesOf(retiredGeminiLoad.lastSaved(), 'Gemini');
assert(!loadedGeminiModels.includes('gemini-2.0-flash'));
assert(!loadedGeminiModels.includes('gemini-2.0-flash-lite'));
assert(loadedGeminiModels.includes('gemini-3.8-flash') && loadedGeminiModels.includes('gemini-3.5-flash'));
assert.strictEqual(retiredGeminiLoad.lastSaved().selectedModelId, DEFAULT_SELECTED_MODEL);

// A current model stays selected; one that no longer exists moves to the default
assert.strictEqual((await loadSettingsManager(savedWithGemini('Gemini:gemini-3.5-flash'))).lastSaved().selectedModelId, 'Gemini:gemini-3.5-flash');
assert.strictEqual((await loadSettingsManager(savedWithGemini('Gemini:non-existent'))).lastSaved().selectedModelId, DEFAULT_SELECTED_MODEL);
console.log('✓ Gemini model retirement and migration passed');

// Test 13: Anthropic and OpenAI model retirement and migration
console.log('Testing Anthropic and OpenAI model retirement and migration...');
const retiredAnthropic = [
	'claude-sonnet-4-20250514',
	'claude-opus-4-20250514',
	'claude-3-5-sonnet-20241022',
	'claude-3-5-sonnet-20240620',
	'claude-3-5-haiku-20241022',
	'claude-3-opus-20240229',
	'claude-3-sonnet-20240229',
	'claude-3-haiku-20240307',
	'claude-2.1',
	'claude-2.0',
	'claude-instant-1.2'
];

const retiredOpenAI = [
	'gpt-4-vision-preview',
	'gpt-4-0314',
	'gpt-4-0613',
	'gpt-4-32k-0314',
	'gpt-4-32k-0613',
	'gpt-3.5-turbo-0301',
	'gpt-3.5-turbo-0613',
	'gpt-3.5-turbo-16k-0613',
	'o1-preview'
];

for (const model of retiredAnthropic) {
	assert(RETIRED_ANTHROPIC_MODELS.includes(model), `${model} should be retired`);
}
for (const model of retiredOpenAI) {
	assert(RETIRED_OPENAI_MODELS.includes(model), `${model} should be retired`);
}

// Saved Anthropic and OpenAI providers that still list retired models
const savedWithAllProviders = (selectedModelId) => ({
	settings: {
		providers: [
			{
				name: 'Anthropic',
				type: 'anthropic',
				isBuiltIn: true,
				apiKey: '',
				models: [
					{ name: 'claude-sonnet-4-20250514', displayName: 'Claude Sonnet 4 Deprecated' },
					{ name: 'claude-sonnet-5-5', displayName: 'Claude Sonnet 5.5 (Recommended)' },
					{ name: 'claude-opus-5-5', displayName: 'Claude Opus 5.5' },
				],
			},
			{
				name: 'OpenAI',
				type: 'openai',
				isBuiltIn: true,
				apiKey: '',
				models: [
					{ name: 'gpt-4-0613', displayName: 'GPT-4 0613' },
					{ name: 'gpt-6', displayName: 'GPT-6 (Astra)' },
					{ name: 'gpt-4o', displayName: 'GPT-4o' },
				],
			},
		],
		selectedModelId,
	},
});

const multiLoad = await loadSettingsManager(savedWithAllProviders('Anthropic:claude-sonnet-4-20250514'));
assert(!modelNamesOf(multiLoad.lastSaved(), 'Anthropic').includes('claude-sonnet-4-20250514'));
assert(modelNamesOf(multiLoad.lastSaved(), 'Anthropic').includes('claude-sonnet-5-5'));
assert(!modelNamesOf(multiLoad.lastSaved(), 'OpenAI').includes('gpt-4-0613'));
assert(modelNamesOf(multiLoad.lastSaved(), 'OpenAI').includes('gpt-6'));
// A model the user added themselves is kept when it isn't retired
assert(modelNamesOf(multiLoad.lastSaved(), 'OpenAI').includes('gpt-4o'));

// Retired selections move to the default; current ones stay
const selectedAfterLoad = async (selectedModelId) => (await loadSettingsManager(savedWithAllProviders(selectedModelId))).lastSaved().selectedModelId;
assert.strictEqual(await selectedAfterLoad('Anthropic:claude-sonnet-4-20250514'), DEFAULT_SELECTED_MODEL);
assert.strictEqual(await selectedAfterLoad('Anthropic:claude-sonnet-5-5'), 'Anthropic:claude-sonnet-5-5');
assert.strictEqual(await selectedAfterLoad('OpenAI:gpt-4-0613'), DEFAULT_SELECTED_MODEL);
assert.strictEqual(await selectedAfterLoad('OpenAI:gpt-6'), 'OpenAI:gpt-6');
console.log('✓ Anthropic and OpenAI model retirement and migration passed');

// Test 24: Summary prompt Media Extended checkbox and per-run override resolution
console.log('Testing summary prompt Media Extended checkbox override resolution...');

const withMediaExtendedSettings = (createNote, includeDescription, includeTranscript) => loadSettingsManager({
	settings: {
		providers: [],
		createMediaExtendedNotes: createNote,
		mediaExtendedIncludeDescription: includeDescription,
		mediaExtendedIncludeTranscript: includeTranscript,
	},
});

// Case 1 & 2: The prompt's checkboxes start from the permanent settings
for (const enabled of [true, false]) {
	const { manager } = await withMediaExtendedSettings(enabled, enabled, !enabled);
	assert.deepStrictEqual(defaultMediaExtendedRunOptions(manager), {
		createNote: enabled,
		includeDescription: enabled,
		includeTranscript: !enabled,
	});
}

// Case 3 & 4: A choice made in the prompt applies to this run only; the permanent settings and the saved data don't change
for (const enabled of [true, false]) {
	const { manager, saves } = await withMediaExtendedSettings(enabled, enabled, enabled);
	const savesBefore = saves.length;
	const runOptions = { ...defaultMediaExtendedRunOptions(manager), createNote: !enabled, includeDescription: !enabled, includeTranscript: !enabled };
	assert.deepStrictEqual(resolveCompanionNoteOptions(runOptions, manager), { includeDescription: !enabled, includeTranscript: !enabled });
	assert.strictEqual(manager.getCreateMediaExtendedNotes(), enabled);
	assert.strictEqual(manager.getMediaExtendedIncludeDescription(), enabled);
	assert.strictEqual(manager.getMediaExtendedIncludeTranscript(), enabled);
	assert.strictEqual(saves.length, savesBefore, 'nothing is saved for a one-run choice');
}

// Without a choice for this run, the companion note follows the permanent settings
const { manager: unchangedManager } = await withMediaExtendedSettings(true, false, true);
assert.deepStrictEqual(resolveCompanionNoteOptions(undefined, unchangedManager), { includeDescription: false, includeTranscript: true });
assert.deepStrictEqual(resolveCompanionNoteOptions({ includeDescription: true }, unchangedManager), { includeDescription: true, includeTranscript: true });

console.log('✓ Summary prompt Media Extended checkbox override resolution passed');

// Test 45: "Actionable insights" section in the default prompt, and upgrading saved default prompts (real defaults.ts)
console.log('Testing Actionable insights prompt section and saved prompt upgrade...');

// 45.1: The section sits between Technical terms and Conclusion in the output structure
const outputStructure = DEFAULT_PROMPT.slice(DEFAULT_PROMPT.indexOf('## Output Structure'));
const sectionOrder = [...outputStructure.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
assert.deepStrictEqual(sectionOrder, ['Output Structure', 'Summary', 'Key points', 'Technical terms', 'Actionable insights', 'Conclusion']);
assert(outputStructure.includes('## Actionable insights\n- [Actionable insight 1]\n- [Actionable insight 2]\n- [Additional insights...]\n\n## Conclusion'));

// 45.2: The instructions for it come before the output structure
const insightsGuidance = DEFAULT_PROMPT.slice(DEFAULT_PROMPT.indexOf('## Extracting Actionable Insights'), DEFAULT_PROMPT.indexOf('## Output Structure'));
for (const phrase of [
	'practical advice, workflows, implementation details, best practices, recommendations, lessons learned, warnings, optimization opportunities, and concrete takeaways',
	'Return a markdown bullet list.',
	'could apply in their own work or projects',
	'primarily informational rather than instructional, identify the most useful insights and explain how they might be applied',
]) {
	assert(insightsGuidance.includes(phrase), `guidance should include: ${phrase}`);
}
assert(!/\bpage\b/i.test(DEFAULT_PROMPT), 'the prompt is about a video, not a page');

// 45.3: The earlier default is kept word for word (it is what existing installs have saved)
assert.strictEqual(LEGACY_DEFAULT_PROMPTS.length, 1);
const legacyPrompt = LEGACY_DEFAULT_PROMPTS[0];
assert.strictEqual(legacyPrompt.length, 1167);
assert(!/actionable/i.test(legacyPrompt));
assert(legacyPrompt.includes('## Technical terms') && legacyPrompt.endsWith('omit that section entirely.'));
// Everything outside the new section is unchanged
assert.strictEqual(
	DEFAULT_PROMPT
		.replace(/## Extracting Actionable Insights\n\n[^\n]+\n\n/, '')
		.replace('## Actionable insights\n- [Actionable insight 1]\n- [Actionable insight 2]\n- [Additional insights...]\n\n', ''),
	legacyPrompt
);

// 45.4: An unedited saved copy of the old default is upgraded; anything else is left alone
assert.strictEqual(upgradeSavedPrompt(legacyPrompt), DEFAULT_PROMPT);
assert.strictEqual(upgradeSavedPrompt(`${legacyPrompt.replace(/\n/g, '\r\n')}\r\n  `), DEFAULT_PROMPT);
assert.strictEqual(upgradeSavedPrompt(DEFAULT_PROMPT), DEFAULT_PROMPT);
const editedPrompt = legacyPrompt.replace('[Write a brief conclusion]', '[Write a one-line conclusion]');
assert.strictEqual(upgradeSavedPrompt(editedPrompt), editedPrompt);
assert.strictEqual(upgradeSavedPrompt('Summarize this video in three bullets.'), 'Summarize this video in three bullets.');
assert.strictEqual(upgradeSavedPrompt(''), '');
assert.strictEqual(upgradeSavedPrompt(undefined), undefined);

// 45.5: Settings loading applies the upgrade, and wikilink stripping still stops at the new heading
const settingsManagerSource = readFileSync(new URL('../src/services/settingsManager.ts', import.meta.url), 'utf8');
assert(settingsManagerSource.includes('upgradeSavedPrompt(this.settings.customPrompt)'));
const strippedInsights = realFrontmatter.stripWikilinksFromTechnicalTerms(
	'## Technical terms\n- **[[RAG]]**: retrieval\n\n## Actionable insights\n- Read [[this note]] first\n\n## Conclusion\nDone.'
);
assert(strippedInsights.includes('- **RAG**: retrieval'));
assert(strippedInsights.includes('- Read [[this note]] first'));

console.log('✓ Actionable insights prompt section and saved prompt upgrade passed');

// Test 54: Note type settings: defaults, a saved blank value, and an unknown replacement mode
console.log('Testing note type settings...');
const freshTypeSettings = (await loadSettingsManager(null)).manager;
assert.strictEqual(freshTypeSettings.getNoteType(), 'Video Summary');
assert.strictEqual(freshTypeSettings.getNoteTypeOverwrite(), 'summaryFolder');
const blankTypeSettings = (await loadSettingsManager({ settings: { noteType: '', noteTypeOverwrite: 'sometimes' } })).manager;
assert.strictEqual(blankTypeSettings.getNoteType(), '');
assert.strictEqual(blankTypeSettings.getNoteTypeOverwrite(), 'summaryFolder');
const savedTypeSettings = (await loadSettingsManager({ settings: { noteType: 'Talk', noteTypeOverwrite: 'never' } })).manager;
assert.strictEqual(savedTypeSettings.getNoteType(), 'Talk');
assert.strictEqual(savedTypeSettings.getNoteTypeOverwrite(), 'never');
const updatedTypeSettings = await loadSettingsManager(null);
updatedTypeSettings.manager.updateNoteType('');
updatedTypeSettings.manager.updateNoteTypeOverwrite('always');
assert.strictEqual(updatedTypeSettings.lastSaved().noteType, '');
assert.strictEqual(updatedTypeSettings.lastSaved().noteTypeOverwrite, 'always');

console.log('✓ note type settings passed');

// Test 58: The Add OKF fields setting is off by default, loads a saved value, and saves changes
console.log('Testing the Add OKF fields setting...');
assert.strictEqual((await loadSettingsManager(null)).manager.getAddOkfFields(), false);
assert.strictEqual((await loadSettingsManager({ settings: { addOkfFields: true } })).manager.getAddOkfFields(), true);
const okfSettings = await loadSettingsManager({ settings: { addOkfFields: true } });
okfSettings.manager.updateAddOkfFields(false);
assert.strictEqual(okfSettings.manager.getAddOkfFields(), false);
assert.strictEqual(okfSettings.lastSaved().addOkfFields, false);

console.log('✓ Add OKF fields setting passed');

// Test 62: The Media Extended note type setting defaults to Video, keeps a saved blank value, and saves changes
console.log('Testing the Media Extended note type setting...');
assert.strictEqual((await loadSettingsManager(null)).manager.getMediaExtendedNoteType(), 'Video');
assert.strictEqual((await loadSettingsManager({ settings: { mediaExtendedNoteType: '' } })).manager.getMediaExtendedNoteType(), '');
const mediaTypeSettings = await loadSettingsManager({ settings: { mediaExtendedNoteType: 'Clip' } });
assert.strictEqual(mediaTypeSettings.manager.getMediaExtendedNoteType(), 'Clip');
mediaTypeSettings.manager.updateMediaExtendedNoteType('Talk');
assert.strictEqual(mediaTypeSettings.manager.getMediaExtendedNoteType(), 'Talk');
assert.strictEqual(mediaTypeSettings.lastSaved().mediaExtendedNoteType, 'Talk');

console.log('✓ Media Extended note type setting passed');

// Test 65: The Describe Media Extended notes setting is on by default, loads a saved value, and saves changes
console.log('Testing the Describe Media Extended notes setting...');
assert.strictEqual((await loadSettingsManager(null)).manager.getDescribeMediaExtendedNotes(), true);
const describeSettings = await loadSettingsManager({ settings: { describeMediaExtendedNotes: false } });
assert.strictEqual(describeSettings.manager.getDescribeMediaExtendedNotes(), false);
describeSettings.manager.updateDescribeMediaExtendedNotes(true);
assert.strictEqual(describeSettings.manager.getDescribeMediaExtendedNotes(), true);
assert.strictEqual(describeSettings.lastSaved().describeMediaExtendedNotes, true);

console.log('✓ Describe Media Extended notes setting passed');

// Test 69: The Placeholder note type setting defaults to New, keeps a saved blank value, and saves changes
console.log('Testing the Placeholder note type setting...');
assert.strictEqual((await loadSettingsManager(null)).manager.getPlaceholderNoteType(), 'New');
assert.strictEqual((await loadSettingsManager({ settings: { placeholderNoteType: '' } })).manager.getPlaceholderNoteType(), '');
const placeholderSettings = await loadSettingsManager({ settings: { placeholderNoteType: 'Inbox' } });
assert.strictEqual(placeholderSettings.manager.getPlaceholderNoteType(), 'Inbox');
placeholderSettings.manager.updatePlaceholderNoteType('Untyped');
assert.strictEqual(placeholderSettings.manager.getPlaceholderNoteType(), 'Untyped');
assert.strictEqual(placeholderSettings.lastSaved().placeholderNoteType, 'Untyped');

// 69.2: The settings tab shows it right after Note type, and saves it trimmed
const settingsTabSource = readFileSync(new URL('../src/ui/settings.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const settingNames = [...settingsTabSource.matchAll(/\.setName\('([^']+)'\)/g)].map((m) => m[1]);
assert.strictEqual(settingNames[settingNames.indexOf('Note type') + 1], 'Placeholder note type');
assert.match(settingsTabSource, /setValue\(this\.settings\.getPlaceholderNoteType\(\)\)[\s\S]{0,120}updatePlaceholderNoteType\(value\.trim\(\)\)/);

console.log('✓ Placeholder note type setting passed');

// Test 72: Secret names for API keys: a provider's apiKeySecret and the YouTube key's secret load, change and save
console.log('Testing API key secret name settings...');
assert.strictEqual((await loadSettingsManager(null)).manager.getYoutubeApiKeySecret(), '');
const secretNameSettings = await loadSettingsManager({ settings: { youtubeApiKeySecret: 'shared-youtube-key' } });
assert.strictEqual(secretNameSettings.manager.getYoutubeApiKeySecret(), 'shared-youtube-key');
await secretNameSettings.manager.updateYoutubeApiKeySecret('');
assert.strictEqual(secretNameSettings.manager.getYoutubeApiKeySecret(), '');
assert.strictEqual(secretNameSettings.lastSaved().youtubeApiKeySecret, '');
await secretNameSettings.manager.updateProviderKeySecret('OpenAI', 'my-openai-key');
assert.strictEqual(secretNameSettings.lastSaved().providers.find((p) => p.name === 'OpenAI').apiKeySecret, 'my-openai-key');
assert.strictEqual(secretNameSettings.manager.getProviders().find((p) => p.name === 'OpenAI').apiKeySecret, 'my-openai-key');
await assert.rejects(() => secretNameSettings.manager.updateProviderKeySecret('No such provider', 'x'), /Provider not found/);

console.log('✓ API key secret name settings passed');

// Test 73: Secret helpers: which values are keys, the ids new secrets get, and the copy of settings that is saved
console.log('Testing secret helpers...');
const { isKeyMaterial, secretIdFor, withoutKeys } = await loadSource('src/services/secrets.ts');

// 73.1: Real keys need a secret; blank values and LM Studio's placeholder don't
assert.strictEqual(isKeyMaterial('sk-test-not-a-real-key'), true);
assert.strictEqual(isKeyMaterial('  padded-key  '), true);
for (const notAKey of ['', '   ', 'not-needed', ' not-needed ', undefined, null, 42]) {
	assert.strictEqual(isKeyMaterial(notAKey), false, String(notAKey));
}

// 73.2: Ids are prefixed, lowercase, with dashes only
const noSecrets = () => null;
assert.strictEqual(secretIdFor('OpenAI', noSecrets, 'k'), 'yt-video-summarizer-openai');
assert.strictEqual(secretIdFor('My Local LLM (v2)!', noSecrets, 'k'), 'yt-video-summarizer-my-local-llm-v2');
assert.strictEqual(secretIdFor('Ünïcode ✓', noSecrets, 'k'), 'yt-video-summarizer-n-code');
assert.strictEqual(secretIdFor('***', noSecrets, 'k'), 'yt-video-summarizer-api-key');
for (const id of ['yt-video-summarizer-openai', 'yt-video-summarizer-my-local-llm-v2']) {
	assert.match(id, /^[a-z0-9-]+$/);
}

// 73.3: An id that holds a different value is skipped; one holding the same value is reused
const stored = new Map([
	['yt-video-summarizer-openai', 'other-value'],
	['yt-video-summarizer-openai-2', 'another-value'],
	['yt-video-summarizer-gemini', 'same-value'],
]);
const readStored = (id) => stored.get(id) ?? null;
assert.strictEqual(secretIdFor('OpenAI', readStored, 'new-value'), 'yt-video-summarizer-openai-3');
assert.strictEqual(secretIdFor('OpenAI', readStored, 'another-value'), 'yt-video-summarizer-openai-2');
assert.strictEqual(secretIdFor('Gemini', readStored, 'same-value'), 'yt-video-summarizer-gemini');

// 73.4: The saved copy has no keys, keeps not-needed and the secret ids, and leaves the original alone
const inMemory = {
	providers: [
		{ name: 'OpenAI', type: 'openai', isBuiltIn: true, apiKey: 'fake-openai-key', apiKeySecret: 'yt-video-summarizer-openai', models: [] },
		{ name: 'LM Studio', type: 'openai', isBuiltIn: false, apiKey: 'not-needed', url: 'http://localhost:1234/v1', models: [] },
		{ name: 'Gemini', type: 'gemini', isBuiltIn: true, apiKey: '', models: [] },
	],
	youtubeApiKey: 'fake-youtube-key',
	youtubeApiKeySecret: 'yt-video-summarizer-youtube-data-api',
	customPrompt: 'prompt',
};
const safe = withoutKeys(inMemory);
assert.deepStrictEqual(safe.providers.map((p) => Object.hasOwn(p, 'apiKey')), [false, true, false]);
assert.strictEqual(safe.providers[1].apiKey, 'not-needed');
assert.strictEqual(safe.providers[0].apiKeySecret, 'yt-video-summarizer-openai');
assert.strictEqual(safe.youtubeApiKeySecret, 'yt-video-summarizer-youtube-data-api');
assert.strictEqual(Object.hasOwn(safe, 'youtubeApiKey'), false);
assert.strictEqual(safe.customPrompt, 'prompt');
assert.doesNotMatch(JSON.stringify(safe), /fake-/);
assert.strictEqual(inMemory.providers[0].apiKey, 'fake-openai-key');
assert.strictEqual(inMemory.youtubeApiKey, 'fake-youtube-key');

console.log('✓ Secret helpers passed');

// Test 74: API keys move from data.json into secret storage, are read from it, and are never saved again
console.log('Testing API keys in secret storage...');
// Every key in these tests starts with "fake-", so a save holding any key is easy to find without printing it
const holdsKey = (saved) => JSON.stringify(saved).includes('fake-');
const provider = (name, type, extra = {}) => ({ name, type, isBuiltIn: false, models: [{ name: 'test-model', displayName: 'Test model' }], ...extra });

// 74.1: A plain provider key and the YouTube key move to new secrets, and the saved data has neither
{
	const storage = createFakeSecretStorage();
	const { manager, saves, lastSaved } = await loadSettingsManager({ settings: {
		providers: [
			provider('OpenAI', 'openai', { apiKey: 'fake-openai-key' }),
			provider('LM Studio', 'openai', { apiKey: 'not-needed', url: 'http://localhost:1234/v1' }),
			provider('Anthropic', 'anthropic', { apiKey: '' }),
		],
		selectedModelId: 'OpenAI:test-model',
		youtubeApiKey: 'fake-youtube-key',
	} }, { secretStorage: storage });
	assert.deepStrictEqual(storage.setCalls.map(([id]) => id), ['yt-video-summarizer-openai', 'yt-video-summarizer-youtube-data-api']);
	assert.strictEqual(storage.secrets.get('yt-video-summarizer-openai'), 'fake-openai-key');
	assert.strictEqual(storage.secrets.get('yt-video-summarizer-youtube-data-api'), 'fake-youtube-key');
	assert(saves.length > 0, 'the moved keys are saved straight away');
	assert(!saves.some(holdsKey), 'no save holds a key');
	const saved = lastSaved();
	const savedOpenAI = saved.providers.find((p) => p.name === 'OpenAI');
	assert.strictEqual(savedOpenAI.apiKeySecret, 'yt-video-summarizer-openai');
	assert.strictEqual(Object.hasOwn(savedOpenAI, 'apiKey'), false);
	assert.strictEqual(saved.youtubeApiKeySecret, 'yt-video-summarizer-youtube-data-api');
	assert.strictEqual(Object.hasOwn(saved, 'youtubeApiKey'), false);
	// LM Studio's placeholder and a blank key get no secret; the placeholder is still saved
	const savedLMStudio = saved.providers.find((p) => p.name === 'LM Studio');
	assert.strictEqual(savedLMStudio.apiKey, 'not-needed');
	assert.strictEqual(savedLMStudio.apiKeySecret, undefined);
	assert.strictEqual(saved.providers.find((p) => p.name === 'Anthropic').apiKeySecret, undefined);
	// The keys are still there for use, read from secret storage
	assert.strictEqual(manager.getSelectedModel().provider.apiKey, 'fake-openai-key');
	assert.strictEqual(manager.getProviders().find((p) => p.name === 'LM Studio').apiKey, 'not-needed');
	assert.strictEqual(manager.getYoutubeApiKey(), 'fake-youtube-key');
}

// 74.2: A legacy top-level Gemini key, in the old flat format and beside a providers list, moves too
for (const savedData of [
	{ geminiApiKey: 'fake-legacy-gemini-key' },
	{ geminiApiKey: 'fake-legacy-gemini-key', settings: { providers: [provider('Gemini', 'gemini', { apiKey: '' })] } },
]) {
	const storage = createFakeSecretStorage();
	const { manager, saves } = await loadSettingsManager(savedData, { secretStorage: storage });
	assert.strictEqual(storage.secrets.get('yt-video-summarizer-gemini'), 'fake-legacy-gemini-key');
	assert(saves.length > 0 && !saves.some(holdsKey));
	assert.strictEqual(manager.getProviders().find((p) => p.name === 'Gemini').apiKey, 'fake-legacy-gemini-key');
}

// 74.3: A provider that already names a secret keeps it: nothing is written to secret storage
{
	const storage = createFakeSecretStorage({ 'shared-openai-key': 'fake-shared-key' });
	const { manager, saves } = await loadSettingsManager({ settings: {
		providers: [provider('OpenAI', 'openai', { apiKeySecret: 'shared-openai-key' })],
		selectedModelId: 'OpenAI:test-model',
	} }, { secretStorage: storage });
	assert.strictEqual(storage.setCalls.length, 0);
	assert.strictEqual(manager.getSelectedModel().provider.apiKey, 'fake-shared-key');
	assert.strictEqual(manager.getSelectedModel().provider.apiKeySecret, 'shared-openai-key');
	assert(!saves.some(holdsKey));
	// A key left beside the secret's name in data.json is dropped from it, and the secret is left as it is
	const stale = createFakeSecretStorage({ 'shared-openai-key': 'fake-shared-key' });
	const withStaleKey = await loadSettingsManager({ settings: {
		providers: [provider('OpenAI', 'openai', { apiKeySecret: 'shared-openai-key', apiKey: 'fake-stale-key' })],
	} }, { secretStorage: stale });
	assert.strictEqual(stale.setCalls.length, 0);
	assert.strictEqual(stale.secrets.get('shared-openai-key'), 'fake-shared-key');
	assert(withStaleKey.saves.length > 0 && !withStaleKey.saves.some(holdsKey));
	assert.strictEqual(withStaleKey.manager.getProviders().find((p) => p.name === 'OpenAI').apiKey, 'fake-shared-key');
}

// 74.4: A name taken by a different value gets -2; one that already holds the same key is reused
{
	const taken = createFakeSecretStorage({ 'yt-video-summarizer-openai': 'fake-other-plugins-key' });
	await loadSettingsManager({ settings: { providers: [provider('OpenAI', 'openai', { apiKey: 'fake-openai-key' })] } }, { secretStorage: taken });
	assert.deepStrictEqual(taken.setCalls.map(([id]) => id), ['yt-video-summarizer-openai-2']);
	assert.strictEqual(taken.secrets.get('yt-video-summarizer-openai'), 'fake-other-plugins-key');
	const same = createFakeSecretStorage({ 'yt-video-summarizer-openai': 'fake-openai-key' });
	const reused = await loadSettingsManager({ settings: { providers: [provider('OpenAI', 'openai', { apiKey: 'fake-openai-key' })] } }, { secretStorage: same });
	assert.deepStrictEqual(same.listSecrets(), ['yt-video-summarizer-openai']);
	assert.strictEqual(reused.lastSaved().providers.find((p) => p.name === 'OpenAI').apiKeySecret, 'yt-video-summarizer-openai');
}

// 74.5: A secret that isn't on this device gives an empty key, never a request with an old one
{
	const storage = createFakeSecretStorage();
	const { manager } = await loadSettingsManager({ settings: {
		providers: [provider('OpenAI', 'openai', { apiKeySecret: 'not-on-this-device' })],
		selectedModelId: 'OpenAI:test-model',
		youtubeApiKeySecret: 'youtube-not-on-this-device',
	} }, { secretStorage: storage });
	assert.strictEqual(manager.getSelectedModel().provider.apiKey, '');
	assert.strictEqual(manager.getSelectedModel().provider.apiKeySecret, 'not-on-this-device');
	assert.strictEqual(manager.getYoutubeApiKey(), '');
	// Creating the secret later is picked up at once, without reloading
	storage.secrets.set('not-on-this-device', 'fake-late-key');
	storage.secrets.set('youtube-not-on-this-device', 'fake-late-youtube-key');
	assert.strictEqual(manager.getSelectedModel().provider.apiKey, 'fake-late-key');
	assert.strictEqual(manager.getYoutubeApiKey(), 'fake-late-youtube-key');
}

// 74.6: No save made by any setting change holds a key
{
	const storage = createFakeSecretStorage();
	const { manager, saves } = await loadSettingsManager({ settings: {
		providers: [provider('OpenAI', 'openai', { apiKey: 'fake-openai-key' }), provider('Anthropic', 'anthropic', { apiKey: '' })],
		selectedModelId: 'OpenAI:test-model',
		youtubeApiKey: 'fake-youtube-key',
	} }, { secretStorage: storage });
	await manager.updateActiveModel('Anthropic:test-model');
	manager.updateCustomPrompt('A different prompt');
	manager.updateMaxTokens(1234);
	manager.updateProvider({ ...manager.getProviders().find((p) => p.name === 'OpenAI'), url: 'https://api.example.com/v1' }, 'OpenAI');
	manager.addProvider({ name: 'Proxy', type: 'openai', isBuiltIn: false, apiKey: 'fake-proxy-key', url: 'https://proxy.example.com/v1' });
	await manager.syncLMStudioProvider('http://localhost:1234', [{ id: 'local-model', isLoaded: true }]);
	await manager.updateProviderKeySecret('OpenAI', 'yt-video-summarizer-openai');
	await manager.updateYoutubeApiKeySecret('yt-video-summarizer-youtube-data-api');
	assert(saves.length >= 8);
	assert(!saves.some(holdsKey), 'no save holds a key');
	// Editing a provider keeps its secret, and keys typed through the older paths ended up in secrets
	const providers = manager.getProviders();
	assert.strictEqual(providers.find((p) => p.name === 'OpenAI').apiKey, 'fake-openai-key');
	assert.strictEqual(providers.find((p) => p.name === 'Proxy').apiKey, 'fake-proxy-key');
	assert.strictEqual(providers.find((p) => p.name === 'LM Studio').apiKey, 'not-needed');
	// Clearing a provider's secret leaves it without a key, and doesn't move its old key into a new secret
	const setsBefore = storage.setCalls.length;
	await manager.updateProviderKeySecret('OpenAI', '');
	assert.strictEqual(storage.setCalls.length, setsBefore);
	assert.strictEqual(manager.getProviders().find((p) => p.name === 'OpenAI').apiKey, '');
	await manager.updateYoutubeApiKeySecret('');
	assert.strictEqual(storage.setCalls.length, setsBefore);
	assert.strictEqual(manager.getYoutubeApiKey(), '');
}

// 74.7: Without secret storage, keys stay where they are and nothing is lost
{
	const { manager, saves } = await loadSettingsManager({ settings: {
		providers: [provider('OpenAI', 'openai', { apiKey: 'fake-openai-key' })],
		selectedModelId: 'OpenAI:test-model',
		youtubeApiKey: 'fake-youtube-key',
	} });
	assert.strictEqual(manager.getSelectedModel().provider.apiKey, 'fake-openai-key');
	assert.strictEqual(manager.getYoutubeApiKey(), 'fake-youtube-key');
	manager.updateCustomPrompt('Another prompt');
	const saved = saves.at(-1).settings;
	assert.strictEqual(saved.providers.find((p) => p.name === 'OpenAI').apiKey, 'fake-openai-key');
	assert.strictEqual(saved.youtubeApiKey, 'fake-youtube-key');
}

console.log('✓ API keys in secret storage passed');

// Test 75: The API key fields are secret pickers bound to the secret settings
console.log('Testing the API key secret pickers...');
const uiSource = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

// 75.1: A provider's API key setting picks a secret, shows no key, and has no show-key button
const componentsSource = uiSource('src/ui/components/SettingsUIComponents.ts');
const apiKeySetting = componentsSource.slice(componentsSource.indexOf('createApiKeySetting(container'), componentsSource.indexOf('addModelToAccordion('));
assert.match(apiKeySetting, /addComponent\(el => picker = new SecretComponent\(this\.app, el\)\s*\.setValue\(provider\.apiKeySecret \?\? ''\)\s*\.onChange\(async \(secretId\) => \{\s*await handlers\.handleApiKeySecretChange\(provider\.name, secretId\);/);
assert.doesNotMatch(apiKeySetting, /provider\.apiKey\b|addText|password/);
assert.doesNotMatch(componentsSource, /Show API key|setIcon\('eye'\)|\.setIcon\('eye/);

// The handler saves the chosen secret and rebuilds the AI client, so the next request uses that key
{
	const { SettingsEventHandlers } = await loadSource('src/ui/handlers/SettingsEventHandlers.ts');
	const storage = createFakeSecretStorage({ 'chosen-openai-key': 'fake-chosen-key' });
	const { manager, lastSaved } = await loadSettingsManager({ settings: {
		providers: [{ name: 'OpenAI', type: 'openai', isBuiltIn: true, models: [] }],
	} }, { secretStorage: storage });
	let rebuilds = 0;
	const handlers = new SettingsEventHandlers({ settings: manager, initializeServices: async () => { rebuilds++; } }, {});
	await handlers.handleApiKeySecretChange('OpenAI', ' chosen-openai-key ');
	assert.strictEqual(lastSaved().providers.find((p) => p.name === 'OpenAI').apiKeySecret, 'chosen-openai-key');
	assert.strictEqual(manager.getProviders().find((p) => p.name === 'OpenAI').apiKey, 'fake-chosen-key');
	assert.strictEqual(rebuilds, 1);
	assert.strictEqual(storage.setCalls.length, 0);
}

// 75.2: The Add provider dialog picks a secret too, and the new provider is saved with it and without a key
const addProviderSource = uiSource('src/ui/modals/AddProviderModal.ts');
assert.match(addProviderSource, /addComponent\(el => new SecretComponent\(this\.app, el\)\s*\.setValue\(this\.apiKeySecret\)\s*\.onChange\(secretId => this\.apiKeySecret = secretId\.trim\(\)\)\)/);
assert.match(addProviderSource, /apiKey: this\.needsNoKey \? NO_KEY_NEEDED : '',\s*apiKeySecret: this\.needsNoKey \? undefined : \(this\.apiKeySecret \|\| undefined\),/);
assert.doesNotMatch(addProviderSource, /this\.apiKey\b|Enter API key/);
{
	const storage = createFakeSecretStorage({ 'proxy-key': 'fake-proxy-key' });
	const { manager, lastSaved } = await loadSettingsManager(null, { secretStorage: storage });
	manager.addProvider({ name: 'Proxy', type: 'openai', isBuiltIn: false, apiKey: '', apiKeySecret: 'proxy-key', url: 'https://proxy.example.com/v1', models: [] });
	assert.strictEqual(lastSaved().providers.find((p) => p.name === 'Proxy').apiKeySecret, 'proxy-key');
	assert.strictEqual(manager.getProviders().find((p) => p.name === 'Proxy').apiKey, 'fake-proxy-key');
	assert(!JSON.stringify(lastSaved()).includes('fake-'));
}

// 75.3: The YouTube Data API key setting picks a secret; leaving it empty still means no key
const settingsTabText = uiSource('src/ui/settings.ts');
assert.match(settingsTabText, /\.setName\('YouTube Data API key \(optional\)'\)[\s\S]{0,400}addComponent\(el => new SecretComponent\(this\.app, el\)\s*\.setValue\(this\.settings\.getYoutubeApiKeySecret\(\)\)\s*\.onChange\(async \(secretId\) => \{\s*await this\.settings\.updateYoutubeApiKeySecret\(secretId\.trim\(\)\);/);
assert.doesNotMatch(settingsTabText, /updateYoutubeApiKey\(|AIzaSy/);
assert.strictEqual((await loadSettingsManager(null, { secretStorage: createFakeSecretStorage() })).manager.getYoutubeApiKey(), '');

console.log('✓ API key secret pickers passed');

// Test 76: Before an AI request, a missing secret stops the run with a clear notice, and a changed key rebuilds the client
console.log('Testing the API key check before AI requests...');
{
	const { YouTubeSummarizerPlugin } = await loadSource('src/main.ts');
	const { notices, resetNotices } = await import('./helpers/obsidian-stub.mjs');
	const aiProvider = (name, extra) => ({ name, type: 'anthropic', isBuiltIn: false, models: [{ name: 'test-model', displayName: 'Test model' }], ...extra });
	// A plugin whose AI client is a stand-in that counts requests, built with `builtWith` as its key
	const pluginWith = async (providerSettings, storage, builtWith) => {
		const { manager } = await loadSettingsManager({ settings: { providers: [providerSettings], selectedModelId: `${providerSettings.name}:test-model` } }, { secretStorage: storage });
		const plugin = Object.create(YouTubeSummarizerPlugin.prototype);
		plugin.settings = manager;
		plugin.requests = 0;
		plugin.provider = { summarizeVideo: async () => { plugin.requests++; return ''; } };
		plugin.providerKey = builtWith;
		return plugin;
	};

	// 76.1: A secret that isn't on this device: a notice naming it, and no request
	resetNotices();
	const missing = await pluginWith(aiProvider('Claude', { apiKeySecret: 'not-on-this-device' }), createFakeSecretStorage(), null);
	assert.strictEqual(missing.ensureAIReady(), false);
	assert.deepStrictEqual(notices.map((n) => n.message), [`Claude's API key isn't set on this device. Create the secret "not-on-this-device" or choose another in the plugin settings.`]);
	assert.strictEqual(missing.requests, 0);

	// 76.2: No secret and no key: a built-in provider keeps the existing message; one you added is pointed at the switch too
	resetNotices();
	const none = await pluginWith(aiProvider('Anthropic', { apiKey: '', isBuiltIn: true }), createFakeSecretStorage(), null);
	assert.strictEqual(none.ensureAIReady(), false);
	assert.deepStrictEqual(notices.map((n) => n.message), ['Anthropic API key is missing. Please set it in the plugin settings.']);
	resetNotices();
	const added = await pluginWith(aiProvider('Local server', { apiKey: '', url: 'http://127.0.0.1:11434/v1' }), createFakeSecretStorage(), null);
	assert.strictEqual(added.ensureAIReady(), false);
	assert.deepStrictEqual(notices.map((n) => n.message), ["Local server API key is missing. Choose its secret in the plugin settings, or turn on Needs no API key if the server doesn't check keys."]);
	assert.strictEqual(added.requests, 0);

	// 76.2b: With Needs no API key on, the check passes with no notice and the client keeps the placeholder
	resetNotices();
	const keyless = await pluginWith(aiProvider('Local server', { apiKey: 'not-needed', url: 'http://127.0.0.1:11434/v1' }), createFakeSecretStorage(), 'not-needed');
	const keylessClient = keyless.provider;
	assert.strictEqual(keyless.ensureAIReady(), true);
	assert.strictEqual(keyless.provider, keylessClient);
	assert.strictEqual(notices.length, 0);

	// 76.3: The same key the client was built with: the client is kept
	resetNotices();
	const storage = createFakeSecretStorage({ 'claude-key': 'fake-first-key' });
	const ready = await pluginWith(aiProvider('Claude', { apiKeySecret: 'claude-key' }), storage, 'fake-first-key');
	const firstClient = ready.provider;
	assert.strictEqual(ready.ensureAIReady(), true);
	assert.strictEqual(ready.provider, firstClient);

	// 76.4: The secret changed since the client was built: a new client is built with the new key
	storage.secrets.set('claude-key', 'fake-second-key');
	assert.strictEqual(ready.ensureAIReady(), true);
	assert.notStrictEqual(ready.provider, firstClient);
	assert.strictEqual(ready.providerKey, 'fake-second-key');
	assert.strictEqual(typeof ready.provider.summarizeVideo, 'function');
	assert.strictEqual(notices.length, 0);
	assert(!notices.some((n) => n.message.includes('fake-')), 'no notice shows a key');

	// 76.5: Tagging with AI checks the key the same way; the optional Media Extended description skips without one
	const mainText = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
	const tagging = mainText.slice(mainText.indexOf('private async generateAITagsForNote('));
	assert.match(tagging, /^private async generateAITagsForNote\([^)]*\)[^{]*\{\s*if \(!this\.ensureAIReady\(\)\) \{\s*return null;/);
	assert.match(mainText, /const describingModel = this\.settings\.getSelectedModel\(\);\s*if \(!describingModel\?\.provider\.apiKey\) \{[\s\S]{0,120}return undefined;\s*\}\s*this\.syncAIProviderKey\(describingModel\);/);
	assert.match(mainText, /this\.provider = ProvidersFactory\.createProvider\(selectedModel, .*\);\s*this\.providerKey = selectedModel\.provider\.apiKey;/);
	resetNotices();
}
console.log('✓ API key check before AI requests passed');

// Test 77: The Needs no API key switch for providers you add, and editing a provider keeps its key settings
console.log('Testing the Needs no API key switch...');
{
	const { needsNoKey } = await loadSource('src/services/secrets.ts');
	// 77.1: The switch is the not-needed placeholder with no secret chosen
	assert.strictEqual(needsNoKey({ apiKey: 'not-needed' }), true);
	for (const keySettings of [{ apiKey: 'fake-real-key' }, { apiKey: '' }, {}, { apiKey: 'not-needed', apiKeySecret: 'some-secret' }, { apiKey: ' not-needed ' }]) {
		assert.strictEqual(needsNoKey(keySettings), false, JSON.stringify(keySettings));
	}

	// 77.2: Turning it on saves not-needed and drops the secret; turning it off leaves no key; no save holds a key
	const storage = createFakeSecretStorage({ 'local-server-key': 'fake-local-key' });
	const local = { name: 'Local', type: 'openai', isBuiltIn: false, url: 'http://127.0.0.1:11434/v1', apiKeySecret: 'local-server-key', models: [{ name: 'local-model', displayName: 'Local model' }] };
	const { manager, saves, lastSaved } = await loadSettingsManager({ settings: { providers: [local], selectedModelId: 'Local:local-model' } }, { secretStorage: storage });
	const localNow = () => manager.getProviders().find((p) => p.name === 'Local');
	const localSaved = () => lastSaved().providers.find((p) => p.name === 'Local');
	await manager.updateProviderNeedsNoKey('Local', true);
	assert.strictEqual(localSaved().apiKey, 'not-needed');
	assert.strictEqual(Object.hasOwn(localSaved(), 'apiKeySecret'), false);
	assert.strictEqual(localNow().apiKey, 'not-needed');
	assert.strictEqual(needsNoKey(localNow()), true);
	await manager.updateProviderNeedsNoKey('Local', false);
	assert.strictEqual(Object.hasOwn(localSaved(), 'apiKey'), false);
	assert.strictEqual(localNow().apiKey, '');
	assert.strictEqual(needsNoKey(localNow()), false);
	assert(!saves.some((saved) => JSON.stringify(saved).includes('fake-')));
	assert.strictEqual(storage.setCalls.length, 0, 'the switch never writes a secret');
	await assert.rejects(() => manager.updateProviderNeedsNoKey('No such provider', true), /Provider not found/);

	// 77.3: Editing a provider with a config captured before its secret changed keeps the current secret
	await manager.updateProviderKeySecret('Local', 'local-server-key');
	const staleConfig = { ...localNow(), apiKey: 'not-needed', apiKeySecret: undefined };
	await manager.updateProviderKeySecret('Local', 'local-server-key');
	manager.updateProvider({ ...staleConfig, name: 'Local server', url: 'http://127.0.0.1:8080/v1' }, 'Local');
	const edited = lastSaved().providers.find((p) => p.name === 'Local server');
	assert.strictEqual(edited.url, 'http://127.0.0.1:8080/v1');
	assert.strictEqual(edited.apiKeySecret, 'local-server-key');
	assert.strictEqual(Object.hasOwn(edited, 'apiKey'), false);
	assert.strictEqual(manager.getProviders().find((p) => p.name === 'Local server').apiKey, 'fake-local-key');
	// ... and one captured before the switch was turned on keeps the switch
	await manager.updateProviderNeedsNoKey('Local server', true);
	manager.updateProvider({ ...staleConfig, apiKey: '', apiKeySecret: 'local-server-key', name: 'Local server' }, 'Local server');
	assert.strictEqual(needsNoKey(manager.getProviders().find((p) => p.name === 'Local server')), true);
}

const { needsNoKey: needsNoKeyAgain } = await loadSource('src/services/secrets.ts');
// 77.4: The switch is offered only for providers you added, sits above the picker, and hides it while on
{
	const keySettings = componentsSource.slice(componentsSource.indexOf('createKeySettings(container'), componentsSource.indexOf('addModelToAccordion('));
	assert.match(keySettings, /const keyless = needsNoKey\(provider\);/);
	assert.match(keySettings, /if \(!provider\.isBuiltIn\) \{\s*new Setting\(container\)\s*\.setName\('Needs no API key'\)/);
	assert.match(keySettings, /\.setValue\(keyless\)\s*\.onChange\(async \(value\) => \{\s*apiKey\?\.setting\.settingEl\.toggle\(!value\);\s*\/\/[^\n]*\n\s*apiKey\?\.picker\.setValue\(''\);\s*await handlers\.handleNeedsNoKeyChange\(provider\.name, value\);/);
	assert.match(keySettings, /apiKey = this\.createApiKeySetting\(container, provider, handlers\);\s*apiKey\.setting\.settingEl\.toggle\(!keyless\);/);
	assert.match(componentsSource, /this\.createKeySettings\(content, provider, handlers\);/);
	// The Add provider dialog has the same switch above its picker
	const switchAt = addProviderSource.indexOf(".setName('Needs no API key')");
	assert(switchAt > 0 && switchAt < addProviderSource.indexOf(".setName('API key')"));
	assert.match(addProviderSource, /this\.needsNoKey = value;\s*apiKeySetting\.settingEl\.toggle\(!value\);/);
	// The handler saves the switch and rebuilds the AI client
	const { SettingsEventHandlers } = await loadSource('src/ui/handlers/SettingsEventHandlers.ts');
	const { manager, lastSaved } = await loadSettingsManager({ settings: {
		providers: [{ name: 'Local', type: 'openai', isBuiltIn: false, url: 'http://127.0.0.1:11434/v1', models: [] }],
	} }, { secretStorage: createFakeSecretStorage() });
	let rebuilds = 0;
	const handlers = new SettingsEventHandlers({ settings: manager, initializeServices: async () => { rebuilds++; } }, {});
	await handlers.handleNeedsNoKeyChange('Local', true);
	assert.strictEqual(lastSaved().providers.find((p) => p.name === 'Local').apiKey, 'not-needed');
	assert.strictEqual(rebuilds, 1);
	// A provider added with the switch on is saved as needing no key
	manager.addProvider({ name: 'Other local', type: 'openai', isBuiltIn: false, apiKey: 'not-needed', url: 'http://127.0.0.1:8080/v1', models: [] });
	assert.strictEqual(needsNoKeyAgain(manager.getProviders().find((p) => p.name === 'Other local')), true);
}
console.log('✓ Needs no API key switch passed');
