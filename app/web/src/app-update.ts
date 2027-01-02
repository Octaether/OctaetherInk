// A new version, fetched by the service worker: shown when that loses nothing, else offered with Reload.

import { t } from '@octaether/core-sdk';
import { platform } from './platform';
import { toast } from './ui';
import type { AppContext } from './app-context';

export function installAppUpdate(app: AppContext) {
	// installable and usable offline (the page, scripts, and styles are cached on first visit); the
	// app opens from that copy at once, and a new version, fetched meanwhile, is offered with Reload
	// (not for the app opened as one file from a folder, where a page has no service worker, nor for a
	// native app, which carries its own files and is updated as an app)
	if (import.meta.env.PROD && platform.kind === 'Web' && 'serviceWorker' in navigator && location.protocol !== 'file:') {
		window.addEventListener('load', () => void navigator.serviceWorker.register('/sw.js').catch(() => undefined));
		// A new version shows by itself when that loses nothing: right away while the page was only
		// opened (nothing clicked or typed yet), otherwise the next time the window is put aside with
		// every note saved and no block being edited. Until then a message offers Reload, and stays.
		let updateReady = false;
		let touched = false;
		let checkedAt = Date.now();
		const script = document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.src;
		const canReload = (): boolean => app.session.editingKey() === undefined && !app.workspace.openNoteList().some((note) => !app.workspace.canAutoSave(note) && app.workspace.isDirty(note));
		const reloadForUpdate = (): void => void app.workspace.saveAll().then(
			() => location.reload(),
			() => undefined,
		);
		for (const type of ['pointerdown', 'keydown'] as const) window.addEventListener(type, () => (touched = true), { capture: true, once: true, passive: true });
		navigator.serviceWorker.addEventListener('message', (event) => {
			if ((event.data as { type?: string } | null)?.type !== 'Updated' || updateReady) return;
			updateReady = true;
			if ((!touched || document.visibilityState === 'hidden') && canReload()) reloadForUpdate();
			else toast(t('A new version of Octaether Ink is ready.'), 86_400_000, { title: t('Reload'), run: reloadForUpdate });
		});
		const askWorker = (type: 'Version' | 'Check'): void => void navigator.serviceWorker.ready.then((registration) => registration.active?.postMessage({ type, script }));
		// the worker may have fetched the new version before this page listened: it is asked once
		askWorker('Version');
		document.addEventListener('visibilitychange', () => {
			if (document.visibilityState === 'hidden') {
				if (updateReady && canReload()) reloadForUpdate();
				return;
			}
			// a window left open for days (an installed app) never loads the page again: coming back to it looks for a new version
			if (updateReady || Date.now() - checkedAt < 15 * 60_000) return;
			checkedAt = Date.now();
			askWorker('Check');
		});
	}
}
