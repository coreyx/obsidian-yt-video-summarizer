# Walkthrough: Keep API keys in Obsidian's secret storage, not in data.json

API keys are now kept in Obsidian's secret storage (`app.secretStorage`). The plugin's `data.json` keeps only each secret's id. Keys saved by earlier versions move there the first time the new version loads, and `data.json` is saved without them straight away. The key fields in settings are Obsidian's secret pickers. A provider whose secret isn't on the current device gets a notice naming the secret instead of a request without a key. The plugin now needs Obsidian 1.11.4.

## What Was Implemented

### 1. Minimum version and typings
- **`package.json`, `package-lock.json`, `manifest.json`:** the `obsidian` dev dependency is pinned to `1.11.4`, the version that added secret storage, so the compiler rejects newer APIs. `minAppVersion` is `1.11.4`. `versions.json` gets the new pair when a release runs `version-bump.mjs`.

### 2. Settings types
- **`src/types.ts`:**
  - Every provider config can carry `apiKeySecret`. In memory, `apiKey` is the key read from that secret, and it's never saved except as the literal `not-needed`.
  - The settings get `youtubeApiKeySecret`. `youtubeApiKey` is now read only, to move it.
  - `PluginSettings` gets `updateProviderKeySecret()`, `getYoutubeApiKeySecret()` and `updateYoutubeApiKeySecret()`. `saveProviderKey()` and `updateYoutubeApiKey()` are removed.

### 3. Secret helpers
- **`src/services/secrets.ts` (new):**
  - `isKeyMaterial(value)` is true for a non-blank string other than `not-needed`.
  - `secretIdFor(base, readSecret, value)` returns `yt-video-summarizer-<slug>`, lowercase with dashes. It adds `-2`, `-3`… when the id holds a different value, and reuses an id that already holds the same value.
  - `withoutKeys(settings)` returns a deep copy without any provider `apiKey` (except `not-needed`) and without `youtubeApiKey`.

### 4. Settings storage and migration
- **`src/services/settingsManager.ts`:**
  - **Loading:** `loadSettings()` no longer saves midway, since a save drops keys. After the legacy `geminiApiKey` handling, the prompt upgrade and the built-in provider sync, it moves every plain key into a new secret. If the loaded data held any key, it saves once.
  - **Reading:** `getProviders()`, `getSelectedModel()` and `getYoutubeApiKey()` read each key from its secret every time (`keyFor()`). A secret changed elsewhere is used at once, and a missing one gives `''`.
  - **Saving:** `saveData()` runs `moveKeysToSecretStorage()` and then writes `withoutKeys()`.
  - **Choosing a secret:** `updateProviderKeySecret()` saves the id and refreshes the provider's in-memory key. Clearing the choice can't move an old key into a new secret.
  - **No secret storage:** nothing moves, and the settings are saved as before, keys included.
  - **Logging:** only secret ids are logged, never a key.

### 5. Settings UI
- **`src/ui/components/SettingsUIComponents.ts`:** each provider's *API key* is a `SecretComponent` bound to `apiKeySecret`. The *Show API key* button is gone.
- **`src/ui/handlers/SettingsEventHandlers.ts`:** `handleApiKeySecretChange()` replaces `handleApiKeyChange()`. It saves the chosen id and rebuilds the AI client.
- **`src/ui/modals/AddProviderModal.ts`:** the *API key* field is a secret picker, and the new provider is saved with `apiKeySecret` and no key.
- **`src/ui/settings.ts`:** *YouTube Data API key (optional)* is a secret picker bound to `youtubeApiKeySecret`. Leaving it empty means no key.

### 6. Using the keys
- **`src/main.ts`:**
  - `ensureAIReady()` shows *"<Provider>'s API key isn't set on this device. Create the secret "<id>" or choose another in the plugin settings."* when the provider names a secret that has no value here. With no secret and no key, it keeps the existing *"API key is missing"* message.
  - `syncAIProviderKey()` rebuilds the AI client when the key read now differs from `providerKey`, the key the client was built with. That key is held in memory only.

### 7. Docs
- **`README.md`:** the requirement is now Obsidian 1.11.4. The setup steps and *YouTube Data API key* describe the pickers, and there's a new *Where your API keys are stored* section. Keyless custom servers are covered.
- **`CHANGELOG.md`:** `Changed` and `Security` entries under Unreleased.
- **`DEVELOPMENT.md`:** Q27 covers how keys are stored and moved. The test table has the new rows.

## Verification & Test Results

### Automated Tests
All keys in tests start with `fake-`, so each save can be scanned for key material without printing any. `createFakeSecretStorage()` in `tests/helpers/settings.mjs` stands in for `app.secretStorage`. It records every `setSecret()` call and rejects ids Obsidian would reject.
- **Test 72**, secret ids in settings: **Passed**. Both ids load, change and save, and editing a provider keeps its `apiKeySecret`.
- **Test 73**, secret helpers: **Passed**.
  - Which values count as keys.
  - Valid ids from any provider name.
  - `-2`/`-3` on collisions, and reuse of an id that holds the same value.
  - A saved copy with no keys, while the original object is left unchanged.
- **Test 74**, keys in secret storage: **Passed**.
  1. A plain provider key and the YouTube key move to new secrets, and no save holds either. `not-needed` and a blank key get no secret.
  2. A legacy `geminiApiKey` moves, in the old flat format and beside a providers list.
  3. A provider that already names a secret keeps it, with no `setSecret()` call. A stale key left beside it in `data.json` is dropped.
  4. Name collisions: an id taken by a different value gets `-2`, and one holding the same value is reused.
  5. A missing secret gives an empty key, and creating the secret later takes effect without a reload.
  6. No save from any setting change holds a key. Clearing a secret doesn't move the old key into a new secret.
  7. Without secret storage, keys stay and nothing is lost.
- **Test 75**, the secret pickers: **Passed**.
  - All three fields are wired to `SecretComponent` and their update methods, with no key or show-key button left in the source.
  - The handler saves the id and rebuilds the client.
  - A provider added with a secret is saved without a key.
- **Test 76**, the check before AI requests: **Passed**.
  - Runs the real `ensureAIReady()`. A missing secret gives the notice and no request, and no secret and no key gives the old message.
  - An unchanged key keeps the client, and a changed key rebuilds it.
  - Wiring for *Tag with AI* and the Media Extended description.
- `npm test` (9 files): **Passed**
- `npm run build` (with the 1.11.4 typings): **Passed**
- `node scratch/test_real_source.mjs`: **Passed**. Breaking any of 137 functions fails the suite, including every new function and method.

### Regression Testing
Every existing test passes unchanged. The tests that load settings without secret storage still see keys in memory and in saves, as before.

### Changes from the plan
- **Keys are also moved on every save**, not only on load. `saveData()` stores any plain key that isn't in secret storage yet, before writing a copy without keys. A provider added or edited through any path can't lose its key.
- **`apiKeySecret` is on the shared provider type**, not only on the stored one. The *Edit provider* dialog passes the provider config back, and the id has to survive that.
- **`secretIdFor()` takes `(base, readSecret, value)`.** One reader covers both "taken" and "holds the same value".
- **TASK-2 added the new getters and setters to `SettingsManager`** along with the types, so that commit builds. TASK-4 added reading and moving keys.
- **Tag with AI now runs `ensureAIReady()`.** Before, it made a request with no key. The optional Media Extended description is skipped when there's no key, and it also rebuilds the client when the key changed.

### Checks in Obsidian
The plan's four steps ran in a separate test instance of Obsidian (1.13.7) with a scratch vault and a copy of a settings file holding plain provider keys. No key was printed: each check reported booleans and secret ids only. All **Passed**:
1. **Migration.**
   - After the plugin loaded, `data.json` named a secret for each provider that had a key, and had no `apiKey` for them.
   - A search of `data.json` for the first 8 characters of each original key, and for each whole key, found nothing. This held again after all the checks.
2. **Secrets and a request.**
   - `listSecrets()` listed the new ids.
   - The selected model's key was the secret's value, and the AI client was built with it.
   - A short real AI request succeeded.
3. **Settings tab.**
   - Each provider's *API key*, and *YouTube Data API key*, is a secret picker. A linked secret shows as dots with **Change**, and an empty one shows **Link...**. There's no show-key button.
   - Choosing a different secret through the picker's handler saved the new id. The next request used that secret's key, which the provider rejected as invalid, as intended.
   - Choosing the original secret again made the next request work.
4. **Missing secret.**
   - With the selected provider pointed at a secret that doesn't exist, `ensureAIReady()` showed *"OpenAI's API key isn't set on this device. Create the secret "secret-that-does-not-exist" or choose another in the plugin settings."*.
   - The summarize command stopped with the same notice, made no AI request, and left the note empty.
   - **Extra:** a synthetic `youtubeApiKey` written into `data.json` moved to `yt-video-summarizer-youtube-data-api` when the plugin reloaded, and was gone from `data.json`.

The test instance was closed afterwards, and the scratch vault, the copied settings and the test instance's secrets were deleted.

## Manual Verification
On each device you use:
1. Update the plugin and open Obsidian once. Open `.obsidian/plugins/yt-video-summarizer/data.json` and check that providers have `apiKeySecret` and no `apiKey` (except LM Studio's `not-needed`).
2. On a device whose keys weren't moved (for example, a second device after `data.json` synced), run a summary. If the notice says the key isn't set on this device, open **Settings → YouTube Video Summarizer → AI Providers** and use **Link...** on that provider's *API key* to create the secret it names.

## Follow-ups
- **Keyless custom servers:** a custom OpenAI-compatible server without authentication now needs a secret holding any text, such as `not-needed`, because the picker can't take a typed value. LM Studio and providers already saved with `not-needed` are unaffected. A later change could treat a provider with a custom URL and no secret as keyless.
- **Release version:** the TASK-1 commit is marked `build!` with a `BREAKING CHANGE:` footer for the new minimum Obsidian version. By the Conventional Commits rules that makes the next release a major one (2.0.0), unless it's released as a minor version on purpose.
- **Release check:** after releasing, confirm the moved `data.json` holds no key before tracking `.obsidian` in git. Other plugins' `data.json` files may hold keys of their own.
