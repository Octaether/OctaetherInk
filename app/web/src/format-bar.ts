// Floating format bar over selected text (in the rendered view or in the block editor).

import { t } from '@octaether/core-sdk';
import type { EditSession, FormatKind } from '@octaether/core-edit';
import type { NoteModel } from '@octaether/core-model';
import { phoneQuery } from './platform';

export interface FormatBarOption {
	session: EditSession;
	model(): NoteModel | undefined;
	format(kind: FormatKind): void;
	color(x: number, y: number): void;
	/** Whether there is a color menu (the Palette plugin is on). */
	hasColor(): boolean;
	hotkey(command: string): string;
}

/** The formats, in the order they show (here, and in a phone's row above the keyboard: key-row.ts). */
export const formatButtonList: readonly { kind: FormatKind | 'Color'; label: string; title: string; command: string }[] = [
	{ kind: 'Bold', label: '<b>B</b>', title: 'Bold', command: 'Format.Bold' },
	{ kind: 'Italic', label: '<i>I</i>', title: 'Italic', command: 'Format.Italic' },
	{ kind: 'Strike', label: '<s>S</s>', title: 'Strikethrough', command: 'Format.Strike' },
	{ kind: 'Highlight', label: '<mark>H</mark>', title: 'Highlight', command: 'Format.Highlight' },
	{ kind: 'Code', label: '<code>&lt;/&gt;</code>', title: 'Inline code', command: 'Format.Code' },
	{ kind: 'Math', label: '∑', title: 'Inline math', command: 'Format.Math' },
	{ kind: 'Link', label: '🔗', title: 'Link', command: 'Format.Link' },
	{ kind: 'Color', label: '<span class="format-color">A</span>', title: 'Color', command: 'Format.Color' },
];

export function setupFormatBar(option: FormatBarOption): () => void {
	const bar = document.createElement('div');
	bar.className = 'format-bar';
	bar.dataset.oiKeepEditor = '';
	bar.hidden = true;
	bar.setAttribute('role', 'toolbar');
	bar.setAttribute('aria-label', 'Format');
	bar.innerHTML = formatButtonList
		.map((button) => `<button type="button" data-kind="${button.kind}" title="${t(button.title)}${option.hotkey(button.command) ? ` (${option.hotkey(button.command)})` : ''}" aria-label="${t(button.title)}">${button.label}</button>`)
		.join('');
	document.getElementById('layer')!.append(bar);
	for (const element of bar.querySelectorAll<HTMLButtonElement>('button')) {
		// keep the selection where it is
		element.addEventListener('pointerdown', (event) => event.preventDefault());
		element.addEventListener('click', () => {
			const kind = element.dataset.kind as FormatKind | 'Color';
			if (kind === 'Color') {
				const rect = element.getBoundingClientRect();
				option.color(rect.left, rect.bottom + 4);
			} else option.format(kind);
			window.requestAnimationFrame(update);
		});
	}

	let frame = 0;
	const update = (): void => {
		frame = 0;
		const range = option.session.textRange();
		const node = range ? option.model()?.get(range.key) : undefined;
		// (a phone has them in the row above its keyboard, key-row.ts)
		const inRow = document.documentElement.hasAttribute('data-oi-keyboard') && window.matchMedia?.(phoneQuery).matches;
		if (!range || range.start === range.end || node?.type !== 'Text' || inRow) {
			bar.hidden = true;
			return;
		}
		bar.querySelector<HTMLElement>('[data-kind="Color"]')!.hidden = !option.hasColor();
		let rect: DOMRect | undefined;
		if (range.source === 'View') {
			const selection = document.getSelection();
			rect = selection && selection.rangeCount > 0 ? selection.getRangeAt(0).getBoundingClientRect() : undefined;
		} else {
			rect = option.session.activeField()?.selectionRect();
		}
		if (!rect) {
			bar.hidden = true;
			return;
		}
		bar.hidden = false;
		const width = bar.offsetWidth;
		const left = Math.min(Math.max(8, rect.left + rect.width / 2 - width / 2), document.documentElement.clientWidth - width - 8);
		// (on a touch screen under it, clear of its handles: the system's own Copy and Paste are over it)
		const touch = window.matchMedia?.('(pointer: coarse)').matches && rect.bottom + bar.offsetHeight + 36 < window.innerHeight;
		const top = touch ? rect.bottom + 28 : rect.top - bar.offsetHeight - 8;
		bar.style.left = `${left}px`;
		bar.style.top = `${top < 8 ? rect.bottom + 8 : top}px`;
	};
	const schedule = (): void => {
		if (frame === 0) frame = window.requestAnimationFrame(update);
	};
	document.addEventListener('selectionchange', schedule);
	document.addEventListener('keyup', schedule);
	document.addEventListener('pointerup', schedule);
	document.getElementById('viewContent')?.addEventListener('scroll', () => {
		bar.hidden = true;
	}, { passive: true });
	return schedule;
}
