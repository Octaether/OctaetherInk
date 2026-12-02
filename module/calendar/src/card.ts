// An Event block outside a Calendar: a card saying when it is. Loaded the first time one is drawn, so the
// reading of events and dates stays out of the app's first load.

import { type Renderer, escapeHtml, t } from '@octaether/core-sdk';
import { eventOf } from './event';
import { clockText, dateText, dayOfMoment, minutePerDay, repeatTitle } from './time';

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

export const eventCardRenderer: Renderer = {
	mount(frame, block, context) {
		frame.innerHTML = eventCardHtml(block, context.resolveColor);
		return {
			update(next, nextContext) {
				frame.innerHTML = eventCardHtml(next, nextContext.resolveColor);
				return 'Done';
			},
		};
	},
};
