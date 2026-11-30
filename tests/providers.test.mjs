// AI provider helpers: topic tag parsing, OpenAI request settings, and LM Studio.
import assert from 'node:assert';
import { loadSource } from './helpers/loadSource.mjs';
import { loadSettingsManager } from './helpers/settings.mjs';

const { getLMStudioNativeModelsUrl, normalizeOpenAIBaseUrl, parseLMStudioModels } = await loadSource('src/services/lmStudio.ts');
const { buildChatCompletionParams, toLegacyMaxTokensParams } = await loadSource('src/services/providers/openai.ts');
const { parseTopicTags } = await loadSource('src/utils/vaultTags.ts');

// Test 6: Topics parsing from LLM response

console.log('Testing parseTopicTags...');
const llmResponse = 'artificial-intelligence, #Machine Learning, deep learning\nNeural Networks, 123, , AI Ethics';
const parsedTopics = parseTopicTags(llmResponse);
assert.deepStrictEqual(parsedTopics, [
	'artificial-intelligence',
	'machine-learning',
	'deep-learning',
	'neural-networks',
	'ai-ethics'
]);
console.log('✓ parseTopicTags passed');

// Test 14: OpenAI parameter construction (max_completion_tokens & reasoning temperature)
console.log('Testing OpenAI parameter construction...');
// For standard models (gpt-4o, gpt-5.x, etc.)
const standardParams = buildChatCompletionParams('gpt-4o', 'Summarize this', 4000, 0.7);
assert.deepStrictEqual(standardParams.messages, [{ role: 'user', content: 'Summarize this' }]);
assert.strictEqual(standardParams.max_completion_tokens, 4000);
assert.strictEqual(standardParams.max_tokens, undefined);
assert.strictEqual(standardParams.temperature, 0.7);

// For reasoning models (o1, o3-mini, o4-mini)
for (const model of ['o1', 'o3-mini', 'O4-mini']) {
	const reasoningParams = buildChatCompletionParams(model, 'Summarize this', 4000, 0.7);
	assert.strictEqual(reasoningParams.max_completion_tokens, 4000);
	assert.strictEqual(reasoningParams.max_tokens, undefined);
	assert.strictEqual('temperature' in reasoningParams, false, `${model}: temperature must be omitted for reasoning models`);
}

// Fallback to max_tokens when a server rejects max_completion_tokens, for each way servers word it
const legacyParams = { model: 'legacy-model', max_completion_tokens: 1000 };
for (const message of [
	'unrecognized parameter: max_completion_tokens',
	'Extra fields not permitted',
	'Unknown parameter: foo',
	'Unsupported parameter',
]) {
	const fallbackResult = toLegacyMaxTokensParams(legacyParams, { message });
	assert.strictEqual(fallbackResult.max_tokens, 1000, message);
	assert.strictEqual('max_completion_tokens' in fallbackResult, false, message);
}
assert.strictEqual(legacyParams.max_completion_tokens, 1000, 'the original request is left unchanged');
// No retry for unrelated errors, or for a request that never sent max_completion_tokens
assert.strictEqual(toLegacyMaxTokensParams(legacyParams, new Error('401 Unauthorized')), null);
assert.strictEqual(toLegacyMaxTokensParams({ model: 'm', max_tokens: 1000 }, { message: 'unrecognized parameter' }), null);
console.log('✓ OpenAI parameter construction passed');

// Test 25: OpenAI-compatible URL normalization, LM Studio model parsing & provider sync
console.log('Testing OpenAI-compatible URL normalization and LM Studio model parsing...');

// 25.1: URL normalization tests
assert.strictEqual(normalizeOpenAIBaseUrl(''), 'http://localhost:1234/v1');
assert.strictEqual(normalizeOpenAIBaseUrl('localhost:1234'), 'http://localhost:1234/v1');
assert.strictEqual(normalizeOpenAIBaseUrl('http://localhost:1234'), 'http://localhost:1234/v1');
assert.strictEqual(normalizeOpenAIBaseUrl('http://localhost:1234/'), 'http://localhost:1234/v1');
assert.strictEqual(normalizeOpenAIBaseUrl('http://localhost:1234/v1'), 'http://localhost:1234/v1');
assert.strictEqual(normalizeOpenAIBaseUrl('http://localhost:1234/v1/'), 'http://localhost:1234/v1');
assert.strictEqual(normalizeOpenAIBaseUrl('http://127.0.0.1:11434'), 'http://127.0.0.1:11434/v1');
assert.strictEqual(normalizeOpenAIBaseUrl('https://openrouter.ai/api/v1'), 'https://openrouter.ai/api/v1');
assert.strictEqual(normalizeOpenAIBaseUrl('https://api.groq.com/openai/v1/'), 'https://api.groq.com/openai/v1');

// Native LM Studio endpoint derived from the OpenAI-compatible base URL
assert.strictEqual(getLMStudioNativeModelsUrl('http://localhost:1234/v1'), 'http://localhost:1234/api/v0/models');
assert.strictEqual(getLMStudioNativeModelsUrl('http://127.0.0.1:1234/v1'), 'http://127.0.0.1:1234/api/v0/models');

// 25.2: Model parsing tests
const mockLMStudioResp = {
	object: 'list',
	data: [
		{ id: 'mistral-7b-instruct', state: 'unloaded' },
		{ id: 'qwen2.5-coder-7b-instruct', state: 'loaded', type: 'llm' },
		{ id: 'llama-3.2-3b-instruct', state: 'unloaded' }
	]
};
const parsedModels = parseLMStudioModels(mockLMStudioResp);
assert.strictEqual(parsedModels.length, 3);
// Loaded model must be sorted first
assert.strictEqual(parsedModels[0].id, 'qwen2.5-coder-7b-instruct');
assert.strictEqual(parsedModels[0].isLoaded, true);
assert.strictEqual(parsedModels[1].id, 'llama-3.2-3b-instruct');
assert.strictEqual(parsedModels[2].id, 'mistral-7b-instruct');

// Standard OpenAI format without state
const mockOpenAIList = {
	data: [{ id: 'model-b' }, { id: 'model-a' }]
};
const parsedOpenAI = parseLMStudioModels(mockOpenAIList);
assert.strictEqual(parsedOpenAI.length, 2);
assert.strictEqual(parsedOpenAI[0].id, 'model-a'); // sorted alphabetically when neither loaded
assert.strictEqual(parsedOpenAI[1].id, 'model-b');

// LM Studio native /api/v0/models format: loaded model wins over alphabetical order, embeddings dropped
const mockNativeResp = {
	object: 'list',
	data: [
		{ id: 'gemma-4-e4b-it', type: 'vlm', state: 'not-loaded' },
		{ id: 'qwen3-coder-30b-a3b-instruct', type: 'llm', state: 'loaded' },
		{ id: 'text-embedding-nomic-embed-text-v1.5', type: 'embeddings', state: 'not-loaded' }
	]
};
const parsedNative = parseLMStudioModels(mockNativeResp);
assert.strictEqual(parsedNative.length, 2);
assert.strictEqual(parsedNative[0].id, 'qwen3-coder-30b-a3b-instruct');
assert.strictEqual(parsedNative[0].isLoaded, true);
assert.strictEqual(parsedNative[1].id, 'gemma-4-e4b-it');
assert.strictEqual(parsedNative[1].isLoaded, false);

// Empty and invalid handling
assert.deepStrictEqual(parseLMStudioModels(null), []);
assert.deepStrictEqual(parseLMStudioModels({ data: [] }), []);
assert.deepStrictEqual(parseLMStudioModels({ data: [{ id: '' }, null, 123] }), []);

// 25.3: Sync LM Studio provider into settings (the real SettingsManager)
const { manager: lmSettings, lastSaved: lmSaved } = await loadSettingsManager({
	settings: {
		providers: [{ name: 'Gemini', type: 'gemini', isBuiltIn: true, apiKey: '', models: [{ name: 'gemini-3.8-flash', displayName: 'Gemini 3.8 Flash' }] }],
		selectedModelId: 'Gemini:gemini-3.8-flash',
	},
});
const lmStudioProviders = () => lmSaved().providers.filter((p) => p.name === 'LM Studio');

// Initial sync adds "LM Studio" and sets active model to loaded model
const syncResult = await lmSettings.syncLMStudioProvider('http://localhost:1234', parsedModels);
assert.strictEqual(syncResult.modelCount, 3);
assert.strictEqual(syncResult.activeModelId, 'LM Studio:qwen2.5-coder-7b-instruct');
assert.strictEqual(lmSaved().selectedModelId, 'LM Studio:qwen2.5-coder-7b-instruct');
assert.strictEqual(lmStudioProviders().length, 1);
assert.strictEqual(lmStudioProviders()[0].url, 'http://localhost:1234/v1');
assert.strictEqual(lmStudioProviders()[0].apiKey, 'not-needed');
assert.strictEqual(lmStudioProviders()[0].type, 'openai');

// Re-syncing updates models without duplicating provider
const updatedResp = {
	data: [{ id: 'deepseek-r1-distill-qwen-7b', state: 'loaded' }]
};
const updatedModels = parseLMStudioModels(updatedResp);
const resyncResult = await lmSettings.syncLMStudioProvider('http://127.0.0.1:1234/v1', updatedModels);
assert.strictEqual(lmStudioProviders().length, 1); // still one LM Studio provider
assert.strictEqual(resyncResult.modelCount, 1);
assert.strictEqual(lmStudioProviders()[0].url, 'http://127.0.0.1:1234/v1');
assert.strictEqual(lmSaved().selectedModelId, 'LM Studio:deepseek-r1-distill-qwen-7b');

// Nothing loaded: the current LM Studio selection is kept instead of jumping to the first model
const noneLoaded = parseLMStudioModels({
	data: [
		{ id: 'aaa-model', state: 'not-loaded' },
		{ id: 'deepseek-r1-distill-qwen-7b', state: 'not-loaded' }
	]
});
await lmSettings.syncLMStudioProvider('http://127.0.0.1:1234/v1', noneLoaded);
assert.strictEqual(lmSaved().selectedModelId, 'LM Studio:deepseek-r1-distill-qwen-7b');

// Several loaded: the current selection is kept when it is one of them
const twoLoaded = parseLMStudioModels({
	data: [
		{ id: 'aaa-model', state: 'loaded' },
		{ id: 'deepseek-r1-distill-qwen-7b', state: 'loaded' }
	]
});
await lmSettings.syncLMStudioProvider('http://127.0.0.1:1234/v1', twoLoaded);
assert.strictEqual(lmSaved().selectedModelId, 'LM Studio:deepseek-r1-distill-qwen-7b');

// Current selection not loaded: switch to the loaded model
const otherLoaded = parseLMStudioModels({
	data: [
		{ id: 'aaa-model', state: 'loaded' },
		{ id: 'deepseek-r1-distill-qwen-7b', state: 'not-loaded' }
	]
});
await lmSettings.syncLMStudioProvider('http://127.0.0.1:1234/v1', otherLoaded);
assert.strictEqual(lmSaved().selectedModelId, 'LM Studio:aaa-model');

console.log('✓ OpenAI-compatible URL normalization and LM Studio model parsing passed');

// Test 50: Batched topic prompt and reply parsing (adding topics to many existing notes at once)
console.log('Testing batched topic prompt and parsing...');
const { buildBatchVideoTopicsPrompt, parseBatchVideoTopics, parseVideoTopics } = await loadSource('src/utils/videoTopics.ts');

// 50.1: The prompt lists every video by number with its title and summary, and the topics to reuse, once each
const batchPrompt = buildBatchVideoTopicsPrompt(
	[
		{ id: 1, title: 'Building  a Home Lab', summary: 'Racks, servers\nand networking.' },
		{ id: 2, title: 'Index Funds Explained', summary: 'Why low fees matter.' },
	],
	['Home Automation', ' Personal Finance ', 'Home Automation', '']
);
assert(batchPrompt.includes('[1] Building a Home Lab\nRacks, servers and networking.'));
assert(batchPrompt.includes('[2] Index Funds Explained\nWhy low fees matter.'));
assert(batchPrompt.includes('Home Automation; Personal Finance\n'));
assert.strictEqual(batchPrompt.split('Home Automation').length - 1, 1 + 1); // the example in the rules, and the list
assert(batchPrompt.includes('<number>: Topic; Topic'));
assert(!buildBatchVideoTopicsPrompt([{ id: 1, title: 'T', summary: 'S' }], []).includes('Topics already in use'));

// 50.2: Replies are read per number, in the forms models tend to answer with; only numbers asked for are kept
const batchReply = [
	'1: home automation; Networking, Self-Hosting; Fourth Topic',
	'- [2] Personal Finance',
	'3. Unasked Topic',
	'2: Second Answer Ignored',
	'[4]: Investing',
	'5) The Video Explains How To Set Up A Complete Network Rack From Scratch In Detail',
	'Here are the topics:',
	'',
].join('\n');
const parsedBatch = parseBatchVideoTopics(batchReply, [1, 2, 4, 5], ['Home Automation', 'Personal Finance']);
assert.deepStrictEqual([...parsedBatch.keys()], [1, 2, 4]);
assert.deepStrictEqual(parsedBatch.get(1), ['Home Automation', 'Networking', 'Self-Hosting']);
assert.deepStrictEqual(parsedBatch.get(2), ['Personal Finance']);
assert.deepStrictEqual(parsedBatch.get(4), ['Investing']);
assert.strictEqual(parsedBatch.has(5), false); // a sentence isn't a topic, so 5 is left to ask again
assert.strictEqual(parseBatchVideoTopics('', [1]).size, 0);
assert.deepStrictEqual(parseBatchVideoTopics('1: ai video; AI VIDEO', [1], ['AI Video']).get(1), ['AI Video']);

// 50.3: Single-video parsing is unchanged by the shared clean-up
assert.deepStrictEqual(parseVideoTopics('1. machine learning\n- "AI"\n#AI\n[[Data Science]]'), ['Machine Learning', 'AI', 'Data Science']);

console.log('✓ batched topic prompt and parsing passed');

// Test 57: The OKF description request: its prompt, the reply check, and a provider's request
console.log('Testing the video description request...');
const { buildVideoDescriptionPrompt, parseVideoDescription, MAX_DESCRIPTION_WORDS } = await loadSource('src/utils/videoDescription.ts');

// 57.1: The prompt holds the title, the word limit and the transcript sample
const descriptionPrompt = buildVideoDescriptionPrompt('first words of the talk', 'Sample Video');
assert(descriptionPrompt.includes('Video title: Sample Video'));
assert(descriptionPrompt.includes(`at most ${MAX_DESCRIPTION_WORDS} words`) && MAX_DESCRIPTION_WORDS === 25);
assert(descriptionPrompt.endsWith('Transcript:\nfirst words of the talk'));
assert(!buildVideoDescriptionPrompt('words').includes('Video title'));

// 57.2: A clean reply is kept; markers, labels, quotes and filler openings are removed
const twentyFive = Array.from({ length: 25 }, () => 'word').join(' ');
for (const [reply, expected] of [
	['Explains how sourdough starters work.', 'Explains how sourdough starters work.'],
	['"Shows how to grow a melody: arranging, mixing #music"', 'Shows how to grow a melody: arranging, mixing #music'],
	['Description: Compares three budget tents.\nA second line', 'Compares three budget tents.'],
	['**Description:** Compares three tents', 'Compares three tents'],
	['"Description: Compares tents"', 'Compares tents'],
	['- Reviews a camera', 'Reviews a camera'],
	['\n\n  This video explains caching in HTTP', 'Explains caching in HTTP'],
	['In this tutorial, demonstrates a lathe setup', 'Demonstrates a lathe setup'],
	['“Covers knot tying”', 'Covers knot tying'],
	[twentyFive, `W${twentyFive.slice(1)}`],
]) {
	assert.strictEqual(parseVideoDescription(reply), expected, JSON.stringify(reply));
}

// 57.3: Empty, too long, about the author or a placeholder: left out
for (const reply of [
	'',
	'  \n ',
	`${twentyFive} more`,
	'This video is about bread',
	'The creator explains tents',
	'Shows how the host builds a shed',
	'N/A',
	'No description available.',
	"I can't describe this video without more context",
	'Summarizes the transcript of a cooking show',
]) {
	assert.strictEqual(parseVideoDescription(reply), undefined, JSON.stringify(reply));
}

// 57.4: A provider sends the prompt, checks the reply, and returns '' for a rejected reply or a failed request
const { setRequestUrlHandler } = await import('./helpers/obsidian-stub.mjs');
const { OpenAIProvider } = await loadSource('src/services/providers/openai.ts');
const describer = new OpenAIProvider('test-key', 'test-model', 1000, 0.5, 'http://localhost:1234/v1');
let describeRequest;
const chatReply = (content, status = 200) => (params) => {
	describeRequest = JSON.parse(params.body);
	const body = status === 200
		? JSON.stringify({ id: 'r', object: 'chat.completion', created: 0, model: 'test-model', choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content } }] })
		: JSON.stringify({ error: { message: 'failed' } });
	return { status, headers: { 'content-type': 'application/json' }, arrayBuffer: new TextEncoder().encode(body).buffer };
};
const quietWarn = console.warn;
console.warn = () => {};
try {
	setRequestUrlHandler(chatReply('"This video explains caching in HTTP"'));
	assert.strictEqual(await describer.describeVideo('a transcript', 'Sample Video'), 'Explains caching in HTTP');
	assert(describeRequest.messages[0].content.includes('Video title: Sample Video'));
	assert.strictEqual(describeRequest.max_completion_tokens, 100);
	setRequestUrlHandler(chatReply('N/A'));
	assert.strictEqual(await describer.describeVideo('a transcript'), '');
	setRequestUrlHandler(chatReply('', 400));
	assert.strictEqual(await describer.describeVideo('a transcript'), '');
} finally {
	setRequestUrlHandler(null);
	console.warn = quietWarn;
}

console.log('✓ video description request passed');
