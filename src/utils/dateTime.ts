/**
 * Date and time values for note frontmatter, in the forms Obsidian's "Date" and "Date & time" property types read.
 */

/** Pads a number to two digits. */
function pad2(value: number): string {
	return String(value).padStart(2, '0');
}

/**
 * Formats a moment as a local date (`YYYY-MM-DD`) in the computer's time zone.
 */
export function formatLocalDate(date: Date): string {
	return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/**
 * Formats a moment as a local date and time without a UTC offset (`YYYY-MM-DDTHH:mm:ss`), in the computer's
 * time zone. Obsidian's "Date & time" property type stores values in this form, so an offset (`Z`, `-07:00`)
 * would stop Obsidian from showing the value as a date and time.
 */
export function formatLocalDateTime(date: Date): string {
	return `${formatLocalDate(date)}T${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
}

/**
 * Formats a moment as a local date and time with the computer's UTC offset for that moment
 * (`YYYY-MM-DDTHH:mm:ss±HH:MM`), as the OKF `generated.at` value needs. The offset is worked out for the moment
 * itself, so a summer and a winter date in the same time zone get their own offsets. UTC is written `+00:00`, not `Z`.
 */
export function formatLocalDateTimeWithOffset(date: Date): string {
	// getTimezoneOffset() is minutes *behind* UTC (480 for UTC-08:00), so its sign is the reverse of the written one
	const offsetMinutes = -date.getTimezoneOffset();
	const sign = offsetMinutes < 0 ? '-' : '+';
	const absolute = Math.abs(offsetMinutes);
	return `${formatLocalDateTime(date)}${sign}${pad2(Math.floor(absolute / 60))}:${pad2(absolute % 60)}`;
}

/**
 * The moment behind a note's `created` value: when its file was created, or `now` when the file system reports
 * no creation time (some file systems report 0). `created` and the OKF `generated.at` are both written from it,
 * so the two always name the same moment.
 *
 * @param creationTimeMs - The file's creation time in milliseconds since the epoch (Obsidian's `TFile.stat.ctime`)
 * @param now - The moment to use instead when there is no creation time
 */
export function noteCreatedMoment(creationTimeMs: number | undefined, now: Date = new Date()): Date {
	return creationTimeMs && creationTimeMs > 0 ? new Date(creationTimeMs) : now;
}

/**
 * The `created` value for a note: when its file was created, as a local date and time, so the property agrees
 * with the file's creation time that Obsidian and the file system show. Falls back to `now` when the file system
 * reports no creation time (some file systems report 0).
 *
 * @param creationTimeMs - The file's creation time in milliseconds since the epoch (Obsidian's `TFile.stat.ctime`)
 * @param now - The moment to use instead when there is no creation time
 */
export function noteCreatedDateTime(creationTimeMs: number | undefined, now: Date = new Date()): string {
	return formatLocalDateTime(noteCreatedMoment(creationTimeMs, now));
}

/**
 * Reads a local date and time (`YYYY-MM-DDTHH:mm` or `YYYY-MM-DDTHH:mm:ss`, the form `created` is written in) as
 * a moment in the computer's time zone. Used to give an existing note's `created` an offset for `generated.at`.
 *
 * @returns The moment, or `undefined` for a bare date, any other form, or an impossible date such as month 13.
 */
export function parseLocalDateTime(value: string): Date | undefined {
	const match = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/);
	if (!match) {
		return undefined;
	}
	const [year, month, day, hours, minutes, seconds] = match.slice(1).map((part) => Number(part ?? 0));
	const date = new Date(year, month - 1, day, hours, minutes, seconds);
	// The Date constructor rolls invalid parts over (month 13 becomes January), so a value that doesn't read back the same is rejected
	const roundTrips = date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
		&& date.getHours() === hours && date.getMinutes() === minutes && date.getSeconds() === seconds;
	return roundTrips ? date : undefined;
}

/**
 * Whether a frontmatter date value carries a time of day (`YYYY-MM-DDTHH:mm...`) rather than a bare date.
 */
export function hasTimeOfDay(value: string): boolean {
	return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value);
}

/**
 * Whether a string is a frontmatter date (`YYYY-MM-DD`) or local date and time (`YYYY-MM-DDTHH:mm` or
 * `YYYY-MM-DDTHH:mm:ss`), the forms this plugin writes.
 */
export function isFrontmatterDateValue(value: string): boolean {
	return /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2})?)?$/.test(value);
}
