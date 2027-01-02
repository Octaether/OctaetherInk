// On a touch screen there is no Tab key: while the caret is in a list item, a small bar sits just above the
// on-screen keyboard with Outdent and Indent (Shift+Tab and Tab). Its buttons never take the focus, so the
// keyboard stays up. A hardware keyboard (an iPad's) has Tab and goes the same way.

import { t } from '@octaether/core-sdk';
import type { EditSession } from '@octaether/core-edit';
import { icon } from './icon';

export function setupListBar(session: EditSession): void {
	const bar = document.createElement('div');
	bar.className = 'list-bar';
	bar.dataset.oiKeepEditor = '';
	bar.hidden = true;
	bar.setAttribute('role', 'toolbar');
	bar.setAttribute('aria-label', t('List'));
	bar.innerHTML =
		`<button type="button" data-step="-1" aria-label="${t('Outdent')}" title="${t('Outdent')}">${icon.Outdent}</button>` +
		`<button type="button" data-step="1" aria-label="${t('Indent')}" title="${t('Indent')}">${icon.Indent}</button>`;
	document.getElementById('layer')!.append(bar);
	for (const button of bar.querySelectorAll<HTMLButtonElement>('button')) {
		// (the editor keeps the focus: the keyboard stays up)
		button.addEventListener('pointerdown', (event) => event.preventDefault());
		button.addEventListener('click', () => {
			session.nest(Number(button.dataset.step) as 1 | -1);
			update();
		});
	}
	let frame = 0;
	const update = (): void => {
		cancelAnimationFrame(frame);
		frame = requestAnimationFrame(() => {
			const shown = session.editingListItem();
			bar.hidden = !shown;
			if (!shown) return;
			// just above the keyboard: the visual viewport's bottom
			const view = window.visualViewport;
			const bottom = view ? document.documentElement.clientHeight - (view.height + view.offsetTop) : 0;
			bar.style.bottom = `${Math.max(0, bottom) + 8}px`;
		});
	};
	for (const type of ['selectionchange', 'focusin', 'focusout']) document.addEventListener(type, update);
	document.addEventListener('input', update, true);
	window.visualViewport?.addEventListener('resize', update);
	window.visualViewport?.addEventListener('scroll', update);
}
