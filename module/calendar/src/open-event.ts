// The Event whose details and notes show under its Calendar: picked by a click on it, hidden by its ⌃ (or Esc,
// or a click on it again). View state, not in the file (by the Calendar block's key). Its notes are the Event's
// own blocks, drawn and edited by the page's editor as any others, so they hold anything a note holds (but a
// Calendar). Its head (name, when, repeat, place, color, its menu) is the calendar view's (view.ts).

import type { ResolvedBlock } from '@octaether/core-sdk';

export const openEventMap = new Map<string, string>();

/** The drawn Calendars, by their block's key: told when what is inside them changes (an Event edited in the page,
 * or the whole note read again after another app wrote it, which makes every block anew). */
export const calendarViewMap = new Map<string, { refresh(container: ResolvedBlock): void }>();

/** The Events inside a Calendar: the open one shown as a panel under it, the others hidden. */
export function markOpenEvent(calendarKey: string, childList: readonly { key: string; type: string; element: HTMLElement }[]): void {
	const open = openEventMap.get(calendarKey);
	for (const child of childList) {
		if (child.type !== 'Event') continue;
		const shown = child.key === open;
		child.element.hidden = !shown;
		child.element.classList.toggle('oi-event-open', shown);
		if (!shown) child.element.querySelector(':scope > .oi-event-head')?.remove();
	}
}
