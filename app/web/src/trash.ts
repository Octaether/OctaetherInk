// The vault's trash: restore, or delete for good (loaded when first opened).

import { t, tr } from '@octaether/core-sdk';
import { stemOf } from '@octaether/core-vault';
import { confirmDialog, escapeHtml, openModal, toast } from './ui';
import type { AppContext } from './app-context';

/** What this file gives the rest of the app (app-context.ts). */
export interface TrashApi {
	/** The vault's trash (command palette: Open the trash): restore, or delete for good. */
	openTrash(): void;
}

export function installTrash(app: AppContext): TrashApi {
	const {  } = app;
	/** The vault's trash (command palette: Open the trash): restore, or delete for good. */
	function openTrash(): void {
		const vault = app.workspace.vault;
		if (!vault) return;
		if (app.workspace.source?.kind === 'Browser') {
			toast(t('Quick notes have no trash: a deleted one comes back only with the Undo button shown for a few seconds right after deleting it.'), 6000);
			return;
		}
		openModal('trash-modal', (modal, close) => {
			const render = (): void => {
				const list = vault.trashList();
				modal.innerHTML =
					'<h2>Trash</h2><p class="setting-explain">A deleted note waits in the vault’s <code>.oi/Trash</code> folder (open the vault’s folder to see it) until you empty it.</p>' +
					(list.length === 0
						? '<p class="empty-trash">The trash is empty.</p>'
						: `<div class="trash-list">${list.map((entry, index) => `<div class="trash-row"><span>${escapeHtml(entry.path.slice('.oi/Trash/'.length))}</span><button type="button" class="setting-button" data-restore="${index}">Restore</button><button type="button" class="setting-button danger" data-remove="${index}">Delete</button></div>`).join('')}</div>`) +
					`<div class="dialog-row">${list.length ? '<button type="button" class="dialog-button danger" data-action="Empty">Empty trash</button><span class="dialog-space"></span>' : ''}<button type="button" class="dialog-button" data-action="Close">Close</button></div>`;
				for (const button of modal.querySelectorAll<HTMLButtonElement>('[data-restore]')) {
					button.addEventListener('click', () => {
						const entry = list[Number(button.dataset.restore)]!;
						void vault.restore(entry.path).then((path) => {
							toast(tr`Restored “${stemOf(path)}”.`);
							render();
						});
					});
				}
				for (const button of modal.querySelectorAll<HTMLButtonElement>('[data-remove]')) {
					button.addEventListener('click', () => {
						const entry = list[Number(button.dataset.remove)]!;
						void confirmDialog(tr`Delete “${stemOf(entry.path)}” for good?`, t('Delete'), true).then((ok) => (ok ? vault.deleteForever(entry.path).then(render) : undefined));
					});
				}
				modal.querySelector('[data-action="Empty"]')?.addEventListener('click', () => {
					void confirmDialog(t('Empty the trash? Everything in it is deleted for good.'), t('Empty trash'), true).then((ok) => (ok ? vault.emptyTrash().then(render) : undefined));
				});
				modal.querySelector('[data-action="Close"]')!.addEventListener('click', close);
			};
			render();
		});
	}
	return { openTrash };
}
