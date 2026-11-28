// Calendar module: a Calendar block shows events in Month, Week, Day, and Agenda views. Its Event
// blocks hold the events (each can hold anything: notes, a checklist), and it can also show notes
// of the vault by their Start (or Date) and rows of a table by their date. Events repeat (every day,
// week on some days, month, year; until a day, or a number of times) and skip days (breaks).
// Making, moving, resizing, and copying events happens on the calendar itself. The view loads the
// first time a calendar shows.
//
//   Calendar {Show: Week, Source: tag:Class, Data: Gym log}:
//   	Event {Start: 2026-09-02 09:00, End: 10:30, Repeat: {Every: Week, On: [Mon, Wed], Until: 2026-12-15}, Skip: [2026-11-23..2026-11-29]}: Linear Algebra
//   		Room 204

import { type BlockTypeDefinition, type ModuleDefinition, escapeHtml, lazyRenderer, smoothRectPath, t } from '@octaether/core-sdk';
import { calendarCommandList } from './command';
import { eventOf } from './event';
import { clockText, dateText, dayOfMoment, minutePerDay, repeatTitle } from './time';

export { blockEventList, eventOf, eventSource, occurrenceList, splitFollowing, splitThis } from './event';
export { durationOf, durationText, momentOf, repeatDayList, repeatOf, skipOf } from './time';

const calendarStyleOwn = `
.oi-event-card { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; padding: 6px 10px; border-radius: var(--oi-radius-inline, 4px); background: color-mix(in srgb, var(--oi-calendar-color, var(--oi-color-accent)) 12%, var(--oi-color-background)); border-left: 3px solid var(--oi-calendar-color, var(--oi-color-accent)); }
.oi-event-card-name { font-weight: 600; }
.oi-event-card-when, .oi-event-card-repeat { color: var(--oi-color-text-muted); font-size: 0.9em; }
@media (max-width: 640px) {
	.oi-calendar-cell { min-height: 64px; }
	.oi-calendar-cell .oi-calendar-time { display: none; }
	.oi-calendar-agenda-day { grid-template-columns: 5em 1fr; }
	.oi-calendar-popover { left: 8px !important; right: 8px; width: auto; top: auto !important; bottom: 8px; }
}
`;

/** An Event outside a Calendar: a card saying when it is. */
function eventCardHtml(block: { property: Map<string, unknown>; body: string }, resolveColor: (value: string) => string | undefined): string {
	const event = eventOf(block.property as never, { id: 'Card', kind: 'Block', title: block.body.trim() });
	const name = `<span class="oi-event-card-name" data-oi-s="0">${escapeHtml(block.body.trim() || t('Untitled'))}</span>`;
	if (!event) return `<div class="oi-event-card">${name}<span class="oi-event-card-when" data-oi-problem>${t('needs a Start (2026-11-04 09:00)')}</span></div>`;
	const day = dayOfMoment(event.start);
	let when = dateText(day, { weekday: 'short', year: true });
	if (!event.allDay) when += ` · ${clockText(event.start - day * minutePerDay)}–${clockText((event.start + event.duration - day * minutePerDay) % minutePerDay)}`;
	else if (event.duration > minutePerDay) {
		when += ` – ${dateText(day + event.duration / minutePerDay - 1)}`;
	}
	const color = event.color ? (resolveColor(event.color) ?? '') : '';
	return (
		`<div class="oi-event-card"${color ? ` style="--oi-calendar-color:${escapeHtml(color)}"` : ''}>${name}<span class="oi-event-card-when">${escapeHtml(when)}</span>` +
		(event.repeat ? `<span class="oi-event-card-repeat">${escapeHtml(repeatTitle(event.repeat, day))}</span>` : '') +
		(event.place ? `<span class="oi-event-card-when">${escapeHtml(event.place)}</span>` : '') +
		`</div>`
	);
}

/** A small month in the calendar tokens, for the theme editor: the weekday row and today. */
function calendarTokenSample(): string {
	const width = 256 / 7;
	const center = (column: number): string => (12 + width * column + width / 2).toFixed(1);
	let weekday: Intl.DateTimeFormat | undefined;
	try {
		weekday = new Intl.DateTimeFormat(typeof document === 'undefined' ? undefined : document.documentElement.lang || undefined, { weekday: 'narrow' });
	} catch {
		weekday = undefined;
	}
	const head = Array.from({ length: 7 }, (_, column) => `<text x="${center(column)}" y="25">${escapeHtml(weekday?.format(new Date(2024, 0, 1 + column)) ?? 'MTWTFSS'[column]!)}</text>`).join('');
	const today = 17;
	let date = '';
	for (let day = 1; day <= 31; day++) {
		if (day === today) continue;
		date += `<text x="${center((day - 1) % 7)}" y="${54 + Math.floor((day - 1) / 7) * 27}">${day}</text>`;
	}
	// the next month's first days, after the 31st
	const other = [1, 2, 3, 4].map((day, index) => `<text x="${center(index + 3)}" y="162">${day}</text>`).join('');
	// the lines between the weeks
	const grid = [32, 59, 86, 113, 140].map((y) => `M12.5 ${y + 8}H267.5`).join('') + Array.from({ length: 6 }, (_, index) => `M${(12.5 + width * (index + 1)).toFixed(1)} 32V167.5`).join('');
	const x = center((today - 1) % 7);
	const y = 54 + Math.floor((today - 1) / 7) * 27;
	return (
		'<svg viewBox="0 0 280 176" role="img">' +
		`<path class="plain" d="${smoothRectPath(12.5, 8.5, 255, 159, 6)}" fill="var(--oi-color-background)" stroke="var(--oi-color-border)"/>` +
		// Saturday and Sunday (the week starts on Monday here), the next month's days, the grid
		`<g data-token="Calendar.Weekend"><rect x="${(12.5 + width * 5).toFixed(1)}" y="32" width="${(width * 2 - 0.5).toFixed(1)}" height="135" fill="var(--oi-calendar-weekend)"/><rect x="${(12.5 + width * 5).toFixed(1)}" y="32" width="${(width * 2 - 0.5).toFixed(1)}" height="135" fill="transparent"/></g>` +
		`<rect data-token="Calendar.OtherMonth" x="${(12.5 + width * 3).toFixed(1)}" y="148" width="${(width * 4 - 0.5).toFixed(1)}" height="19" fill="color-mix(in srgb, var(--oi-calendar-other-month) 60%, transparent)"/>` +
		`<g data-token="Calendar.OtherMonth" fill="var(--oi-color-text-muted)" font-size="11" text-anchor="middle">${other}</g>` +
		`<g data-token="Calendar.Grid" fill="none"><path d="${grid}" stroke="color-mix(in srgb, var(--oi-calendar-grid) 75%, transparent)"/><path d="${grid}" stroke="transparent" stroke-width="6"/></g>` +
		'<path data-token="Calendar.Head" d="M18.5 8.5H261.5A6 6 0 0 1 267.5 14.5V32H12.5V14.5A6 6 0 0 1 18.5 8.5Z" fill="var(--oi-calendar-head)"/>' +
		'<path class="plain" d="M12.5 32H267.5" stroke="var(--oi-color-border)"/>' +
		`<g class="plain" fill="var(--oi-color-text-muted)" font-size="10" font-weight="600" text-anchor="middle">${head}</g>` +
		`<g class="plain" fill="var(--oi-color-text)" font-size="11" text-anchor="middle">${date}</g>` +
		`<g data-token="Calendar.Today"><circle cx="${x}" cy="${y - 4}" r="11" fill="var(--oi-calendar-today)"/><text x="${x}" y="${y}" fill="var(--oi-color-background)" font-size="11" font-weight="650" text-anchor="middle">${today}</text></g>` +
		// the time now, as a week shows it: a line across the day, a dot at its start
		`<g data-token="Calendar.Now"><path d="M${(12.5 + width * 2).toFixed(1)} ${y + 10}H${(12.5 + width * 3).toFixed(1)}" stroke="var(--oi-calendar-now)" stroke-width="2"/><circle cx="${(12.5 + width * 2).toFixed(1)}" cy="${y + 10}" r="3.5" fill="var(--oi-calendar-now)"/><path d="M${(12.5 + width * 2).toFixed(1)} ${y + 10}H${(12.5 + width * 3).toFixed(1)}" stroke="transparent" stroke-width="8"/></g>` +
		'</svg>'
	);
}

const calendarType: BlockTypeDefinition = {
	name: 'Calendar',
	// its parts a theme's CSS may name (Hook 1)
	hookList: [
		{ selector: '.oi-calendar-bar', explain: 'The bar: Today, the arrows, the title, the views' },
		{ selector: '.oi-calendar-event', explain: 'An event in the Week and Day views' },
		{ selector: '.oi-calendar-chip', explain: 'An event in the Month view' },
		{ selector: '.oi-calendar-cell', explain: 'A day of the Month view' },
		{ selector: '.oi-calendar-agenda', explain: 'The Agenda view' },
		{ selector: '.oi-source-chip', explain: 'A folder or tag its notes come from' },
	],
	content: 'Item',
	// a theme can redraw calendars: today, and the grid's head
	token: {
		'Calendar.Today': { Light: 'var(--oi-color-accent)', Dark: 'var(--oi-color-accent)', title: 'Today' },
		'Calendar.Head': { Light: 'var(--oi-color-surface1)', Dark: 'var(--oi-color-surface1)', title: 'Weekday row' },
		'Calendar.Grid': { Light: 'var(--oi-color-border)', Dark: 'var(--oi-color-border)', title: 'Grid lines' },
		'Calendar.Weekend': { Light: 'transparent', Dark: 'transparent', title: 'Weekend' },
		'Calendar.OtherMonth': { Light: 'var(--oi-color-surface1)', Dark: 'var(--oi-color-surface1)', title: 'Days of another month' },
		'Calendar.Now': { Light: 'var(--oi-color-danger)', Dark: 'var(--oi-color-danger)', title: 'The time now' },
	},
	tokenSample: calendarTokenSample,
	guide: () => import('./guide').then((module) => module.calendarGuide),
	render: lazyRenderer(() => import('./view').then((module) => module.calendarRenderer)),
	edit: { kind: 'Structured' },
	fillPage: true,
	// its Event blocks are drawn by the calendar; anything else inside shows below it
	layout: {
		coordinate: 'Flow',
		childPropertyList: [],
		arrange(_area, _container, childList) {
			for (const child of childList) child.element.hidden = child.type === 'Event';
		},
	},
	style: calendarStyleOwn,
	templateList: [
		{ title: 'Calendar', icon: '▦', source: 'Calendar:', keywordList: ['calendar', 'month', 'schedule', 'event', 'date', 'planner'], explain: 'Events by month, week, or day' },
		{
			title: 'Class schedule',
			icon: '▦',
			source:
				'Calendar {Show: Week}:\n\tEvent {Start: 2026-09-02 09:00, End: 10:30, Repeat: {Every: Week, On: [Mon, Wed], Until: 2026-12-15}, Skip: [2026-11-23..2026-11-29]}: Linear Algebra\n\t\tRoom 204\n\tEvent {Start: 2026-09-03 13:00, Duration: 2h, Repeat: {Every: Week, Until: 2026-12-15}, Skip: [2026-11-23..2026-11-29]}: Chemistry lab',
			keywordList: ['class', 'school', 'timetable', 'schedule', 'course', 'semester', 'repeat'],
			explain: 'Classes that repeat every week, with a break',
		},
		{ title: 'Week planner', icon: '▦', source: 'Calendar {Show: Week}:', keywordList: ['week', 'planner', 'time', 'schedule'], explain: 'A week by the hour' },
		{ title: 'Event', icon: '◷', source: 'Event {Start: 2026-11-04 09:00, End: 10:00}:', keywordList: ['event', 'meeting', 'appointment'], explain: 'One event, on its own' },
	],
	plainText: (block) => block.body,
};

const eventType: BlockTypeDefinition = {
	name: 'Event',
	content: 'Item',
	guide: () => import('./guide').then((module) => module.eventGuide),
	render: {
		mount(frame, block, context) {
			frame.innerHTML = eventCardHtml(block, context.resolveColor);
			return {
				update(next, nextContext) {
					frame.innerHTML = eventCardHtml(next, nextContext.resolveColor);
					return 'Done';
				},
			};
		},
	},
	plainText: (block) => block.body,
};

export const calendarModule: ModuleDefinition = {
	kind: 'Module',
	name: 'Calendar',
	publisher: 'Octaether',
	language: { 'zh-Hans': () => import('./language/zh-Hans').then((module) => module.default) },
	version: '1.0.0',
	title: 'Calendar',
	explain:
		'Calendars with Month, Week, Day, and Agenda views. Click or drag to make an event, drag to move, its edge to resize, Alt + drag to copy. Events repeat (on some weekdays, until a day) and skip days for breaks; one can move by itself or with the ones after it. Events live in the calendar, or as notes of their own (Start in their properties), and tables with dates show too.',
	use: ['NoteIndex', 'TableData', 'Menu', 'Hotkey'],
	settingList: [
		{ id: 'Calendar.WeekStart', title: 'Week starts on', type: 'Choice', choiceList: ['Monday', 'Sunday'], default: 'Monday', explain: 'The first day of each week in the Week and Month views.' },
		{ id: 'Calendar.Snap', title: 'Snap to', type: 'Choice', choiceList: ['5m', '10m', '15m', '30m', '1h'], default: '15m', explain: 'Dragging an event moves it by this much.' },
		{ id: 'Calendar.Duration', title: 'New event length', type: 'Choice', choiceList: ['15m', '30m', '45m', '1h', '1h30m', '2h'], default: '1h', explain: 'How long an event made with a click is.' },
	],
	blockTypeList: [calendarType, eventType],
	activate(host) {
		const cleanupList = calendarCommandList.map((command) =>
			host.registerCommand({
				id: `Calendar.${command.action}`,
				title: `Calendar: ${command.title}`,
				key: command.key,
				when: 'Calendar',
				run: () => void import('./view').then((module) => module.runCalendarCommand(command.action)),
			}),
		);
		return () => {
			for (const cleanup of cleanupList) cleanup();
		};
	},
};
