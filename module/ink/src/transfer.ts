// A PDF or slides written out with the ink on them: the file itself with the strokes added (export.ts), downloaded.

import { type AssetResolver, type HostContext, type PageAccess, type PopupMenu, assetExtension, menuExtension, pageExtension, t, tr } from '@octaether/core-sdk';
import { backgroundOf } from '@octaether/module-board';
import { isSlides } from '@octaether/module-board/document';
import { exportName, exportPdf, exportSlides, pageBoardOf } from './export';

const notify = (host: HostContext, message: string): void => host.extension<PopupMenu>(menuExtension)?.notify?.(message);

function download(name: string, bytes: Uint8Array, type: string): void {
	const link = document.createElement('a');
	link.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type }));
	link.download = name;
	link.click();
	setTimeout(() => URL.revokeObjectURL(link.href), 4000);
}

/** Writes the note's PDF (or blank pages) or slides back out with its ink. */
export async function exportDocument(host: HostContext, kind: 'Pdf' | 'Slides'): Promise<void> {
	const shown = host.extension<PageAccess>(pageExtension)?.shown();
	if (!shown) {
		notify(host, t('Open a note with pages first.'));
		return;
	}
	const boardList = pageBoardOf(shown.note);
	const board =
		kind === 'Pdf'
			? boardList.find((node) => {
					const source = backgroundOf(node.property);
					return source === undefined || !isSlides(source);
				})
			: boardList.find((node) => isSlides(backgroundOf(node.property) ?? ''));
	if (!board) {
		notify(host, kind === 'Pdf' ? t('This note has no PDF or pages to export. Import a PDF, or write on a Board in pages.') : t('This note has no slides to export. Import a PowerPoint file first.'));
		return;
	}
	const source = backgroundOf(board.property);
	let bytes: Uint8Array | undefined;
	if (source) {
		const blob = await host.extension<AssetResolver>(assetExtension)?.blob?.(source);
		if (!blob) {
			notify(host, tr`Couldn’t find “${source}” in the vault.`);
			return;
		}
		bytes = new Uint8Array(await blob.arrayBuffer());
	}
	try {
		if (kind === 'Pdf') download(exportName(board, shown.name, 'pdf'), await exportPdf(board, bytes), 'application/pdf');
		else download(exportName(board, shown.name, 'pptx'), await exportSlides(board, bytes!), 'application/vnd.openxmlformats-officedocument.presentationml.presentation');
		// what is on the pages besides ink stays in the note: said, so nobody finds out from the file
		if (board.childList.some((node) => node.type !== 'Ink')) notify(host, t('Exported with its ink. Text, shapes, and other blocks on the pages are in the note only.'));
	} catch (error) {
		notify(host, tr`Couldn’t export: ${error instanceof Error ? error.message : String(error)}`);
	}
}
