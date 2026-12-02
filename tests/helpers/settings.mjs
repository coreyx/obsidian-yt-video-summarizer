/**
 * Runs the plugin's real SettingsManager against a fake plugin, so tests check the settings code
 * (start-up migrations, LM Studio sync, per-setting getters) rather than copies of it.
 */
import { loadSource } from './loadSource.mjs';

const { SettingsManager } = await loadSource('src/services/settingsManager.ts');

/**
 * Creates a SettingsManager whose plugin returns `savedData` from `loadData()` (as Obsidian returns the
 * plugin's data.json), and runs `loadSettings()` as the plugin does on start-up.
 * @param {object | null} savedData - What data.json holds: `{ settings: {...} }`, a flat settings object, or `null`.
 * @param {{ secretStorage?: object }} [options] - `secretStorage` becomes `plugin.app.secretStorage`, such as one
 *   from `createFakeSecretStorage()`. Without it the plugin runs as in an Obsidian that has no secret storage.
 * @returns {Promise<{ manager: object, saves: object[], lastSaved: () => object | undefined }>}
 *   The manager, every object passed to `saveData()` in order, and the settings from the latest save.
 */
export async function loadSettingsManager(savedData, { secretStorage } = {}) {
	const saves = [];
	const plugin = {
		app: secretStorage ? { secretStorage } : {},
		loadData: async () => (savedData == null ? savedData : structuredClone(savedData)),
		saveData: async (data) => {
			saves.push(structuredClone(data));
		},
	};
	const manager = new SettingsManager(plugin);
	await manager.loadSettings();
	return { manager, saves, lastSaved: () => saves.at(-1)?.settings };
}

/**
 * A stand-in for Obsidian's `app.secretStorage`: secrets live in a Map, ids are checked the way Obsidian
 * checks them (lowercase letters, digits and dashes), and every `setSecret()` call is recorded so tests can
 * check what was stored without printing it.
 * @param {Record<string, string>} [initial] - Secrets that already exist, by id.
 * @returns {{ getSecret(id: string): string | null, setSecret(id: string, value: string): void,
 *   listSecrets(): string[], secrets: Map<string, string>, setCalls: Array<[string, string]> }}
 */
export function createFakeSecretStorage(initial = {}) {
	const secrets = new Map(Object.entries(initial));
	const setCalls = [];
	return {
		secrets,
		setCalls,
		getSecret: (id) => secrets.get(id) ?? null,
		setSecret: (id, value) => {
			if (!/^[a-z0-9-]+$/.test(id)) {
				throw new Error('Invalid secret id');
			}
			setCalls.push([id, value]);
			secrets.set(id, value);
		},
		listSecrets: () => [...secrets.keys()],
	};
}
