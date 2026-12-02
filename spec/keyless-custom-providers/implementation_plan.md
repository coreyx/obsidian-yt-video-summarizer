---
status: approved
---

# A "Needs no API key" switch for providers you add

Since the move to secret storage, the *API key* field is a secret picker, and a typed `not-needed` is no longer possible. So a custom OpenAI- or Anthropic-compatible server that doesn't check keys, such as Ollama, LocalAI or vLLM, had no way to run without a key. This change adds a **Needs no API key** switch to each provider you add and to the *Add provider* dialog. With it on, requests go out without a key, as they already do for LM Studio. With it off, a missing key still stops the run with a clear message.

**Related documents**
- [Keep API keys in Obsidian's secret storage](../api-keys-secret-storage/implementation_plan.md)

## User Review Required

> [!IMPORTANT]
> **The switch is stored as the existing `not-needed` placeholder**, not as a new setting. LM Studio is already saved that way, and so is any provider set up with `not-needed` before.
> - Those providers show the switch on, with nothing to migrate.
> - Turning the switch on saves `apiKey: "not-needed"` and clears the provider's secret.
> - Turning it off clears `not-needed`, so you choose a secret.
>
> `not-needed` isn't a key, so it's allowed in `data.json`, as now.

> [!IMPORTANT]
> **Built-in Gemini, OpenAI and Anthropic don't get the switch.** Their servers always need a key.

> [!NOTE]
> **Fix for the unreleased secret-storage change.** The *Edit provider* dialog saves the provider settings it captured when the settings tab was drawn. Choosing a secret (or flipping the new switch) and then editing the provider's name or URL could put the old secret back. Editing a provider will keep its current key settings, which change only through the picker and the switch.

## Open Questions

None at this time.

## Proposed Changes

### Settings

#### [MODIFY] `src/services/secrets.ts`, `src/types.ts`, `src/services/settingsManager.ts`
- [x] **TASK-1:** Store and read the switch:
  - `needsNoKey(provider)` in `secrets.ts`: true when the provider has no `apiKeySecret` and its `apiKey` is `not-needed`.
  - New `updateProviderNeedsNoKey(providerName, needsNoKey)` on `PluginSettings` and `SettingsManager`. On: `apiKey = 'not-needed'` and `apiKeySecret` removed. Off: `apiKey = ''`. Then it saves.
  - `updateProvider()` keeps the stored provider's `apiKey` and `apiKeySecret` instead of taking them from the config it's given (the *Edit provider* fix).

### Settings UI

#### [MODIFY] `src/ui/components/SettingsUIComponents.ts`, `src/ui/handlers/SettingsEventHandlers.ts`, `src/ui/modals/AddProviderModal.ts`
- [x] **TASK-2:** The switch:
  - **Provider accordion**, for providers that aren't built-in: a **Needs no API key** toggle above *API key*, with the description *"Turn on for a server that doesn't check keys, such as a local one."* While it's on, the *API key* picker is hidden.
  - **Handler:** new `handleNeedsNoKeyChange(providerName, value)` calls `updateProviderNeedsNoKey()` and rebuilds the AI client, like `handleApiKeySecretChange()`.
  - **Add provider dialog:** the same toggle above the secret picker, which it hides while on. The new provider is saved with `apiKey: 'not-needed'` and no secret when it's on.

### Using it

#### [MODIFY] `src/main.ts`
- [x] **TASK-3:** Requests need no code change: `not-needed` is already a non-empty key, so `ensureAIReady()` passes. The message for a missing key changes for providers that aren't built-in. It becomes *"<Provider> API key is missing. Choose its secret in the plugin settings, or turn on Needs no API key if the server doesn't check keys."* Built-in providers keep the current message, and the *"isn't set on this device"* notice is unchanged.

### Docs

#### [MODIFY] `README.md`, `CHANGELOG.md`, `DEVELOPMENT.md`
- [ ] **TASK-4:**
  - **README:** describe the switch in *Where your API keys are stored* and in the custom provider steps, replacing the "secret holding any text" advice.
  - **CHANGELOG:** an `Added` entry under Unreleased, and the *Edit provider* fix folded into the secret-storage entries, since that change isn't released yet.
  - **DEVELOPMENT:** a point in Q27 and the test-table row.

## Verification Plan

### Automated Tests
New Test 77 in `tests/settings.test.mjs`:
1. `needsNoKey()` is true for `not-needed` with no secret, and false for a real key, a blank key, or a provider with a secret.
2. `updateProviderNeedsNoKey()`:
   - on: saves `not-needed`, removes the secret, and `getProviders()` gives `not-needed`;
   - off: saves no `apiKey`, and the provider has no key;
   - a save never holds a key either way.
3. **The *Edit provider* fix:** `updateProvider()` with an older config, holding another secret or the old key settings, keeps the stored `apiKeySecret` and `apiKey`, and still changes the name and URL.
4. **`ensureAIReady()` on the real plugin code:**
   - passes for a provider with the switch on;
   - a custom provider with no key gets the new message;
   - a built-in one gets the old message.
5. **UI wiring:** the toggle exists only for providers that aren't built-in, calls `handleNeedsNoKeyChange()`, and hides the picker. The *Add provider* dialog saves `not-needed` and no secret with the switch on.
6. `npm test`, `npm run build` and `node scratch/test_real_source.mjs` pass.

### Manual Verification
In a test instance of Obsidian (`obsidian-plugin-testing`), with a scratch vault and no real keys, and a tiny local stub server that answers OpenAI chat completions:
1. Add a provider with the stub's URL and **Needs no API key** on, add a model, select it, and run an AI request. Check there's no key notice, that the stub received the request with `Authorization: Bearer not-needed`, and that `data.json` has `apiKey: "not-needed"` and no secret.
2. In the provider accordion, check the switch is on and the *API key* picker hidden. Turn the switch off: the picker shows, and the next request stops with the new *"API key is missing… or turn on Needs no API key"* message, with no request to the stub.
3. Choose a secret for the provider, then edit its URL in *Edit provider*: the chosen secret is still saved.
4. Check that built-in providers show no switch.
