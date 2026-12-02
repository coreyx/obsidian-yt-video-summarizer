import { StoredSettings } from "src/types";

/** Every secret this plugin creates starts with this, so its secrets are easy to tell apart in Obsidian's list */
export const SECRET_ID_PREFIX = 'yt-video-summarizer-';

/** The name a moved YouTube Data API key gets, before any `-2`, `-3`… suffix */
export const YOUTUBE_API_KEY_SECRET_BASE = 'youtube-data-api';

/**
 * The placeholder key local OpenAI-compatible servers such as LM Studio are given. It isn't a secret,
 * so it stays in data.json and never gets a secret of its own.
 */
export const NO_KEY_NEEDED = 'not-needed';

/**
 * Whether a saved `apiKey` value is a real key that has to live in secret storage rather than in data.json.
 * @param value - A value read from settings; anything that isn't a string counts as no key.
 * @returns True for a non-blank string other than `not-needed`.
 */
export function isKeyMaterial(value: unknown): value is string {
    if (typeof value !== 'string') return false;
    const trimmed = value.trim();
    return trimmed !== '' && trimmed !== NO_KEY_NEEDED;
}

/**
 * Whether a provider runs without an API key: its *Needs no API key* switch is on. The switch is stored as
 * the `not-needed` placeholder with no secret chosen, the form LM Studio has always been saved in.
 * @param provider - A provider's key settings.
 * @returns True when requests should go out with the placeholder instead of a key.
 */
export function needsNoKey(provider: { apiKey?: string; apiKeySecret?: string }): boolean {
    return !provider.apiKeySecret && provider.apiKey === NO_KEY_NEEDED;
}

/**
 * Picks the id for a new secret that will hold `value`: `yt-video-summarizer-<base>`, made valid for
 * Obsidian's secret storage (lowercase letters, digits and dashes). When that id already holds a different
 * value, perhaps a key another plugin saved, it tries `-2`, `-3`… instead of overwriting it. An id that
 * already holds the same value is reused, so loading the same settings twice doesn't create copies.
 * @param base - What the secret is for, such as a provider's name; any characters are accepted.
 * @param readSecret - Reads a secret by id, returning null when there is none (`app.secretStorage.getSecret`).
 * @param value - The key that will be stored.
 * @returns A free id, or one that already holds `value`.
 */
export function secretIdFor(base: string, readSecret: (id: string) => string | null, value: string): string {
    const slug = base.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'api-key';
    const firstId = `${SECRET_ID_PREFIX}${slug}`;
    for (let n = 1; ; n++) {
        const id = n === 1 ? firstId : `${firstId}-${n}`;
        const existing = readSecret(id);
        if (existing === null || existing === value) {
            return id;
        }
    }
}

/**
 * A copy of the settings that is safe to write to data.json: every provider's real API key and the old
 * plain YouTube Data API key are left out, so only the secrets' ids are saved. Keys stay in memory in the
 * original object, which this doesn't change.
 * @param settings - The settings as held in memory, with keys read from secret storage.
 * @returns A deep copy without key material.
 */
export function withoutKeys(settings: StoredSettings): StoredSettings {
    const copy: StoredSettings = JSON.parse(JSON.stringify(settings));
    for (const provider of copy.providers ?? []) {
        if (provider.apiKey !== NO_KEY_NEEDED) {
            // The type says apiKey is always there in memory; on disk it is left out unless it is `not-needed`
            delete (provider as { apiKey?: string }).apiKey;
        }
    }
    delete copy.youtubeApiKey;
    return copy;
}
