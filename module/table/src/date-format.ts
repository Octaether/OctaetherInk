// How a date shows in a table (always written 2026-11-04): a column's own `Format`, else Setting → Table →
// Dates, else the theme's `Date.Format`, else Short. Kept apart so the module's entry can name them cheaply.

export const dateFormatList = ['Short', 'Long', 'DayMonth', 'ISO', 'US', 'DayFirst', 'Chinese'] as const;
export type DateFormat = (typeof dateFormatList)[number];

/** A date's parts in the order a format shows them: y year, m month, d day (a time's hour and minute after). */
export const dateOrderOf: Readonly<Record<DateFormat, string>> = { Short: 'mdy', Long: 'mdy', DayMonth: 'dmy', ISO: 'ymd', US: 'mdy', DayFirst: 'dmy', Chinese: 'ymd' };

export function isDateFormat(value: unknown): value is DateFormat {
	return typeof value === 'string' && (dateFormatList as readonly string[]).includes(value);
}

const shortMonth = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const longMonth = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const pad = (value: number): string => String(value).padStart(2, '0');

/** A day (UTC parts of `date`) as `format` shows it. */
export function formatDay(date: Date, format: DateFormat): string {
	const year = date.getUTCFullYear();
	const month = date.getUTCMonth();
	const day = date.getUTCDate();
	switch (format) {
		case 'Long':
			return `${longMonth[month]} ${day}, ${year}`;
		case 'DayMonth':
			return `${day} ${shortMonth[month]} ${year}`;
		case 'ISO':
			return `${year}-${pad(month + 1)}-${pad(day)}`;
		case 'US':
			return `${pad(month + 1)}/${pad(day)}/${year}`;
		case 'DayFirst':
			return `${pad(day)}/${pad(month + 1)}/${year}`;
		case 'Chinese':
			return `${year}年${month + 1}月${day}日`;
		default:
			return `${shortMonth[month]} ${day}, ${year}`;
	}
}
