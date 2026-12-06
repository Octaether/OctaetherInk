// A file of the vault on its own: a picture, a video, a sound, a data file as a table, or a document's pages (a PDF,
// slides, when a module reads them), with Write on it to make a note of its pages for the pen.

import { RenderHost } from '@octaether/core-render';
import { formatInline } from '@octaether/core-format';
import { type PageBackground, type VaultFile, pageBackgroundExtension, t, vaultFileExtension } from '@octaether/core-sdk';
import { baseName, isDataFile, mediaKindOf } from '@octaether/core-vault';
import { NoteModel } from '@octaether/core-model';
import { openPageNote } from '@octaether/module-board';
import { escapeHtml } from './ui';
import { type AppContext, element } from './app-context';

/** What this file gives the rest of the app (app-context.ts). */
export interface FileViewApi {
	/** Shows the picture, video, or sound in front, as Obsidian does; a click on a picture shows it at its real size. */
	renderFileView(): void;
}

export function installFileView(app: AppContext): FileViewApi {
	const { registry, themeRegistry } = app;
	// ---------------------------------------------------------------- a file of the vault on its own

	let fileViewPath: string | undefined;
	/** The table a data file shows in the File view. */
	let dataHost: RenderHost | undefined;

	/** Shows the picture, video, or sound in front, as Obsidian does; a click on a picture shows it at its real size. */
	function renderFileView(): void {
		const view = element('fileView');
		const path = app.workspace.file;
		if (path === fileViewPath) return;
		fileViewPath = path;
		dataHost?.destroy();
		dataHost = undefined;
		if (path === undefined) {
			view.replaceChildren();
			return;
		}
		// a .csv, .tsv, or .xlsx: a table over the whole page, edited in place
		if (isDataFile(path)) {
			view.innerHTML = '<div class="file-view-data"><div class="file-view-data-note"></div></div>';
			dataHost = new RenderHost(view.querySelector<HTMLElement>('.file-view-data-note')!, registry, themeRegistry);
			dataHost.mount(NoteModel.fromText(`Table {File: "${path.replace(/"/g, '')}"}:\n`, registry.formatOption()));
			return;
		}
		// a PDF or slides: its pages, as a Board in pages draws them, and a way to write on them
		if (registry.extension<PageBackground>(pageBackgroundExtension)?.reads(path)) {
			const layout = `Board ${formatInline(new Map([['Paper', 'Page'], ['Background', path]]), true)}`;
			view.innerHTML = `<div class="file-view-data file-view-pages"><div class="file-view-pages-bar"><span class="file-view-name">${escapeHtml(baseName(path))}</span><button type="button" class="file-view-write">${escapeHtml(t('Write on it'))}</button></div><div class="file-view-data-note"></div></div>`;
			dataHost = new RenderHost(view.querySelector<HTMLElement>('.file-view-data-note')!, registry, themeRegistry);
			dataHost.setReadOnly(true);
			dataHost.mount(NoteModel.fromText(`${layout}:\n`, registry.formatOption()));
			view.querySelector('.file-view-write')!.addEventListener('click', () => {
				const vault = registry.extension<VaultFile>(vaultFileExtension);
				if (vault) void openPageNote(vault, path);
			});
			return;
		}
		const kind = mediaKindOf(path);
		view.innerHTML =
			`<div class="file-view-stage"><div class="file-view-message">${t('Loading…')}</div></div>` +
			`<div class="file-view-meta"><span class="file-view-name">${escapeHtml(baseName(path))}</span><span class="file-view-size"></span></div>`;
		const stage = view.querySelector<HTMLElement>('.file-view-stage')!;
		const size = view.querySelector<HTMLElement>('.file-view-size')!;
		void app.assetUrl(path).then((url) => {
			if (fileViewPath !== path) return;
			if (!url || !kind) {
				stage.innerHTML = `<div class="file-view-message">Couldn’t read “${escapeHtml(baseName(path))}”.</div>`;
				return;
			}
			let media: HTMLImageElement | HTMLMediaElement;
			if (kind === 'Image') {
				const image = document.createElement('img');
				image.alt = baseName(path);
				image.title = t('Click for the real size');
				image.addEventListener('load', () => {
					if (image.naturalWidth > 0) size.textContent = `${image.naturalWidth} × ${image.naturalHeight}`;
				});
				image.addEventListener('click', () => stage.classList.toggle('actual'));
				media = image;
			} else {
				media = document.createElement(kind === 'Video' ? 'video' : 'audio');
				media.controls = true;
				media.preload = 'metadata';
				if (media instanceof HTMLVideoElement) {
					media.playsInline = true;
					media.addEventListener('loadedmetadata', () => {
						if (media instanceof HTMLVideoElement && media.videoWidth > 0) size.textContent = `${media.videoWidth} × ${media.videoHeight}`;
					});
				}
				media.addEventListener('error', () => {
					if (fileViewPath === path) stage.innerHTML = `<div class="file-view-message">This browser can’t play “${escapeHtml(baseName(path))}”.</div>`;
				});
			}
			media.className = `file-view-media file-view-${kind.toLowerCase()}`;
			media.src = url;
			stage.replaceChildren(media);
		});
	}
	return { renderFileView };
}
