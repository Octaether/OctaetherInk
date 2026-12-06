// A PDF or slides brought in to write on: the file is kept in the vault, next to the note on screen, and a note beside it
// has the file's pages as its own; the note holds the link and what you put on them, as text.

import { type HostContext, type PageAccess, type PopupMenu, type VaultFile, lastingVault, menuExtension, pageExtension, t, tr, vaultFileExtension } from '@octaether/core-sdk';
import { isPdf, isSlides } from './document';
import { openPageNote } from './paper';

const notify = (host: HostContext, message: string): void => host.extension<PopupMenu>(menuExtension)?.notify?.(message);

/** Asks for a file (a PDF or a .pptx); undefined when none is chosen. */
function pickFile(): Promise<File | undefined> {
	return new Promise((resolve) => {
		const input = document.createElement('input');
		input.type = 'file';
		input.accept = '.pdf,.pptx,application/pdf,application/vnd.openxmlformats-officedocument.presentationml.presentation';
		input.addEventListener('change', () => resolve(input.files?.[0]));
		input.addEventListener('cancel', () => resolve(undefined));
		input.click();
	});
}

/** Brings a PDF or slides into the vault and opens a note to write on them. */
export async function importDocument(host: HostContext, given?: File): Promise<void> {
	const vault = lastingVault(host.extension<VaultFile>(vaultFileExtension));
	if (!vault?.addFile) {
		notify(host, t('Open a vault first: the PDF is kept as a file next to your notes.'));
		return;
	}
	const file = given ?? (await pickFile());
	if (!file) return;
	if (!isPdf(file.name) && !isSlides(file.name)) {
		notify(host, t('Choose a PDF or a PowerPoint file (.pptx).'));
		return;
	}
	// next to the note on screen, or at the vault's top
	const current = host.extension<PageAccess>(pageExtension)?.shown()?.path ?? vault.currentPath();
	const folder = current?.includes('/') ? current.slice(0, current.lastIndexOf('/')) : '';
	let path: string;
	try {
		path = await vault.addFile(folder, file.name, file);
	} catch (error) {
		notify(host, tr`Couldn’t save “${file.name}”: ${error instanceof Error ? error.message : String(error)}`);
		return;
	}
	await openPageNote(vault, path);
}
