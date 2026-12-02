---
status: approved
---

# Keep API keys in Obsidian's secret storage, not in data.json

The plugin saves each AI provider's API key, and the optional YouTube Data API key, as plain text in its `data.json`. Anyone who syncs or commits the vault's `.obsidian` folder copies the keys with it. This change moves every key into Obsidian's secret storage (`app.secretStorage`, Obsidian 1.11.4 and later). `data.json` keeps only each secret's name. Keys already saved are moved there the first time the new version loads, and are removed from `data.json` in the same step.

## User Review Required

> [!IMPORTANT]
> **The plugin will need Obsidian 1.11.4 or later.** `minAppVersion` goes from `0.15.0` to `1.11.4`, the first version with `app.secretStorage` and `SecretComponent`. Older Obsidian installs stop getting plugin updates.

> [!IMPORTANT]
> **Secrets are stored on each device, not in the vault.** Obsidian keeps secret storage outside the vault folder, so a key isn't synced or committed with the vault. That's the point, but it also means that on a second device (a phone, another computer) you set each key once, in that device's Obsidian. `data.json` names the secret, so you only need to create a secret with the same name; until then, summarizing there shows *"OpenAI's API key isn't set on this device…"*.

> [!IMPORTANT]
> **The key fields become secret pickers.** Each provider's *API key*, the *Add provider* dialog and *YouTube Data API key* use Obsidian's `SecretComponent`, the control used by other plugins with secret storage. You choose an existing secret or create one, and the same secret can be shared with other plugins that use the same key. The *Show API key* (eye) button goes away, since the component never shows the key.

> [!NOTE]
> **Moving existing keys happens once, on load, and needs nothing from you.**
> - Each provider with a key in `data.json` and no secret name gets a secret named `yt-video-summarizer-<provider>`, such as `yt-video-summarizer-openai`. The name is lowercase, with dashes, and made unique with `-2`, `-3`… if it's already taken by a different value.
> - The YouTube key becomes `yt-video-summarizer-youtube-data-api`.
> - `data.json` is saved straight away, with the secret names and without the keys.
> - A provider that already has a secret name is left alone.
> - `not-needed`, the placeholder local servers such as LM Studio use, isn't a key: it stays as it is and gets no secret.
> - The plugin never prints or logs a key's value.

> [!NOTE]
> **When a key changes in secret storage** (for example in another plugin that shares it), the next summary picks it up. The key is read from secret storage each time it's needed, and the AI client is rebuilt when the key it was built with no longer matches.

## Open Questions

None at this time. If you'd rather keep a plain password field that saves into secret storage behind the scenes (no picker, no sharing between plugins), say so before approving.

## Proposed Changes

### Types and the Obsidian API

#### [MODIFY] `package.json`, `package-lock.json`, `manifest.json`
- [x] **TASK-1:** Pin the `obsidian` dev dependency to `1.11.4` (it's `latest`, resolved to an older version in the lock file), so the compiler rejects any API newer than the plugin's minimum. Set `minAppVersion` to `1.11.4` in `manifest.json`. `versions.json` gets the new pair when the release runs `version-bump.mjs`. Fix any type errors the newer typings show.

#### [MODIFY] `src/types.ts`
- [x] **TASK-2:** Settings types:
  - `StoredProvider` gets `apiKeySecret?: string`, the name of the secret holding its key. `apiKey` stays on the in-memory provider objects, documented as resolved from secret storage and never saved, except for the literal `not-needed`.
  - The plugin settings get `youtubeApiKeySecret?: string`. `youtubeApiKey` stays only as a field read from older `data.json` files.
  - `PluginSettings` gets `getYoutubeApiKeySecret()` / `updateYoutubeApiKeySecret(id)` and `updateProviderKeySecret(providerName, id)`, replacing `updateYoutubeApiKey()` and `saveProviderKey()`.

### Settings storage and migration

#### [NEW] `src/services/secrets.ts`
- [x] **TASK-3:** Pure helpers, testable without Obsidian:
  - `secretIdFor(base, taken, holdsSameValue)`: lowercases, turns any other characters into `-`, trims dashes, and prefixes `yt-video-summarizer-`. When the name is taken by a different value, it appends `-2`, `-3`…
  - `isKeyMaterial(value)`: true for a non-blank string other than `not-needed`.
  - `withoutKeys(settings)`: a deep copy for saving, with every provider's `apiKey` removed (except `not-needed`) and `youtubeApiKey` removed.

#### [MODIFY] `src/services/settingsManager.ts`
- [x] **TASK-4:** Read keys from secret storage, and move plain keys there.
  - The manager reads `plugin.app.secretStorage`.
  - **After `loadSettings()` builds the settings:** for each provider with `apiKeySecret`, it reads the secret into `apiKey`, or `''` when it's missing. For each provider without one and with key material, it stores the key under a `secretIdFor()` name, sets `apiKeySecret`, and keeps `apiKey` in memory. The YouTube key gets the same treatment. When anything moved, it saves straight away. The legacy `geminiApiKey` path runs before this, so it's moved too.
  - **Without `app.secretStorage`** (should never happen given `minAppVersion`), it leaves the keys as they are and saves as before, with no data loss.
  - **`saveData()`** writes `withoutKeys(this.settings)`.
  - **`getSelectedModel()`, `getProviders()` and `convertToModelConfig()`** fill `apiKey` from secret storage each time, so a changed secret is used.
  - **New `updateProviderKeySecret(name, id)` and `updateYoutubeApiKeySecret(id)`** save the name and read the key. `getYoutubeApiKey()` reads the secret.
  - **LM Studio sync** keeps `not-needed` as now.

### Settings UI

#### [MODIFY] `src/ui/components/SettingsUIComponents.ts`, `src/ui/handlers/SettingsEventHandlers.ts`
- [x] **TASK-5:** The provider *API key* setting:
  - uses `Setting.addComponent((el) => new SecretComponent(app, el).setValue(provider.apiKeySecret ?? '').onChange(...))`, with the description *"The secret that holds your <provider> API key. Choose one, or create one."*;
  - drops the eye button;
  - `handleApiKeyChange()` becomes `handleApiKeySecretChange(providerName, id)` and calls `updateProviderKeySecret()`, then re-initializes the AI provider as a key change does now.

#### [MODIFY] `src/ui/modals/AddProviderModal.ts`
- [ ] **TASK-6:** The *Add provider* dialog's *API key* field becomes a `SecretComponent`, and the new provider is saved with `apiKeySecret`.

#### [MODIFY] `src/ui/settings.ts`
- [ ] **TASK-7:** *YouTube Data API key (optional)* becomes a `SecretComponent` bound to `youtubeApiKeySecret`. Leaving it empty still means no key.

### Using the keys

#### [MODIFY] `src/main.ts`
- [ ] **TASK-8:** `ensureAIReady()`:
  - when the selected provider has `apiKeySecret` but the secret isn't on this device, it says *"<Provider>'s API key isn't set on this device. Create the secret "<name>" or choose another in the plugin settings."*, instead of making a request with an empty key;
  - with no secret and no key, it keeps the current *"API key is missing"* message;
  - when the resolved key differs from the one the AI client was built with, it rebuilds the client first.

  The key is compared in memory only, and never logged.

### Docs

#### [MODIFY] `README.md`, `CHANGELOG.md`, `DEVELOPMENT.md`
- [ ] **TASK-9:** README:
  - provider setup and the YouTube key explain secrets;
  - a short *Where your API keys are stored* section covers the one-time move and setting a key on each device;
  - the minimum Obsidian version is stated.

  CHANGELOG: `Changed` and `Security` entries under Unreleased. DEVELOPMENT: a Q&A entry on the secret names and migration, and the test-table rows.

## Verification Plan

### Automated Tests
New tests in `tests/settings.test.mjs` (and a `secrets` section), with a fake `app.secretStorage` in `tests/helpers/settings.mjs` that records `setSecret` calls. No test prints a key.
1. **Migration:** a provider with a plain key gets a secret holding that key and `apiKeySecret` set, and the saved `data.json` has no `apiKey` for it. The same holds for the YouTube key and a legacy `geminiApiKey`.
2. **Existing secret name:** it's left alone, no `setSecret` call is made, and the key is read from storage.
3. **`not-needed` and blank keys:** no secret is created, and `not-needed` is still saved.
4. **Name collisions:** a name taken by a different value gets `-2`; one taken by the same value is reused.
5. **Missing secret:** the provider's `apiKey` is `''`, and `ensureAIReady()` shows the *"isn't set on this device"* message without calling the provider (wiring check). A missing YouTube secret means no key.
6. **Every save:** after updates to the selected model, the providers and the prompt, no saved object contains key material (a deep scan of every `saveData()` call).
7. **No secret storage:** keys stay as they were, and nothing is lost.
8. **UI wiring:** each of the three key fields uses `SecretComponent` and its update method.
9. `npm test`, `npm run build` (with the pinned typings) and `node scratch/test_real_source.mjs` pass.

### Manual Verification
Run in a separate test instance of Obsidian with a copy of the plugin's settings (`obsidian-plugin-testing`), without printing any key:
1. Load the plugin with a `data.json` holding plain keys. Check that `data.json` afterwards has `apiKeySecret` and `youtubeApiKeySecret` and contains no key: search it for the first characters of each key.
2. Check that `app.secretStorage.listSecrets()` lists the new names, and that a summary runs.
3. Open the settings tab. Check that each key field shows its secret and that choosing another secret takes effect on the next summary.
4. Point a provider at a secret name that doesn't exist. Check the *"isn't set on this device"* notice, and that no request is made.
