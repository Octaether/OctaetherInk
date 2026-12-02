// A month to pick a day from, under a date cell being typed in: in the theme's colors and corners (the
// browser's own picker always looks its own). The arrows go a month back or on; a day writes the date
// (a time typed in the cell stays); Today, today's. The caret stays in the cell, so typing goes on there.

import { escapeHtml, t } from '@octaether/core-sdk';

const monthName = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const weekdayName = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const arrow = (path: string): string => `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;

export interface DatePopupOption {
	/** What the cell holds now (`2026-11-04`, `2026-11-04 9:30`): its day is marked, its month shown. */
	value: string;
	/** The first day of a week: 0 Monday, 6 Sunday. */
	weekStart: number;
	/** A day picked: the text the cell is to hold. */
	onPick(text: string): void;
}

const pad = (value: number): string => String(value).padStart(2, '0');
const isoOf = (year: number, month: number, day: number): string => `${year}-${pad(month + 1)}-${pad(day)}`;

export class DatePopup {
	readonly element: HTMLElement;
	private year: number;
	private month: number;
	private readonly picked: string | undefined;
	/** A time typed after the day (` 9:30`), kept when another day is picked. */
	private readonly time: string;

	constructor(
		private readonly anchor: HTMLElement,
		private readonly option: DatePopupOption,
	) {
		const match = /^(\d{4})-(\d{1,2})-(\d{1,2})(.*)$/.exec(option.value.trim());
		const today = new Date();
		this.year = match ? Number(match[1]) : today.getFullYear();
		this.month = match ? Math.min(11, Math.max(0, Number(match[2]) - 1)) : today.getMonth();
		this.picked = match ? isoOf(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : undefined;
		this.time = match?.[4]?.trim() ? ` ${match[4].trim()}` : '';
		const element = document.createElement('div');
		this.element = element;
		element.className = 'oi-table-calendar';
		element.dataset.oiKeepEditor = '';
		element.setAttribute('role', 'dialog');
		element.setAttribute('aria-label', t('Pick a date'));
		// a press here keeps the caret in the cell
		element.addEventListener('pointerdown', (event) => event.preventDefault());
		element.addEventListener('click', (event) => this.onClick(event));
		document.body.append(element);
		this.draw();
		this.place();
	}

	close(): void {
		this.element.remove();
	}

	private onClick(event: MouseEvent): void {
		const target = (event.target as Element).closest<HTMLElement>('button');
		if (!target) return;
		if (target.dataset.step) {
			const at = new Date(this.year, this.month + Number(target.dataset.step), 1);
			this.year = at.getFullYear();
			this.month = at.getMonth();
			this.draw();
			return;
		}
		const day = target.dataset.day;
		if (day) this.option.onPick(`${day}${this.time}`);
	}

	private draw(): void {
		const first = new Date(this.year, this.month, 1);
		// the week's first day, back from the 1st (Monday 0 … Sunday 6)
		const lead = (first.getDay() + 6 - this.option.weekStart) % 7;
		const now = new Date();
		const today = isoOf(now.getFullYear(), now.getMonth(), now.getDate());
		const head = [...weekdayName.slice(this.option.weekStart), ...weekdayName.slice(0, this.option.weekStart)].map((name) => `<span class="oi-table-calendar-weekday">${escapeHtml(t(name))}</span>`).join('');
		let days = '';
		for (let index = 0; index < 42; index++) {
			const date = new Date(this.year, this.month, 1 - lead + index);
			const iso = isoOf(date.getFullYear(), date.getMonth(), date.getDate());
			const kind = [date.getMonth() !== this.month ? 'other' : '', iso === today ? 'today' : ''].filter(Boolean).join(' ');
			days += `<button type="button" class="oi-table-calendar-day${kind ? ` ${kind}` : ''}" data-day="${iso}" aria-pressed="${iso === this.picked}" aria-label="${iso}">${date.getDate()}</button>`;
		}
		this.element.innerHTML =
			`<div class="oi-table-calendar-head">` +
			`<button type="button" class="oi-table-icon" data-step="-1" aria-label="${escapeHtml(t('Month before'))}">${arrow('M15 6l-6 6 6 6')}</button>` +
			`<b>${escapeHtml(`${t(monthName[this.month]!)} ${this.year}`)}</b>` +
			`<button type="button" class="oi-table-icon" data-step="1" aria-label="${escapeHtml(t('Month after'))}">${arrow('M9 6l6 6-6 6')}</button>` +
			`</div><div class="oi-table-calendar-grid">${head}${days}</div>` +
			`<div class="oi-table-calendar-foot"><button type="button" class="oi-table-button" data-day="${today}">${escapeHtml(t('Today'))}</button></div>`;
	}

	/** Under the cell (above it when there is no room below), inside the window. */
	private place(): void {
		const rect = this.anchor.getBoundingClientRect();
		const box = this.element.getBoundingClientRect();
		const below = rect.bottom + 4 + box.height <= window.innerHeight - 8;
		this.element.style.top = `${below ? rect.bottom + 4 : Math.max(8, rect.top - 4 - box.height)}px`;
		this.element.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - box.width - 8))}px`;
	}
}
