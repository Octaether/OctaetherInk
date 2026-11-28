// @vitest-environment happy-dom
// The AI's chats as files in the vault (.oi/AI/Chat): written, read, renamed, put away, deleted with the
// copies of their files; and attachments: what is read from this computer, kept beside the chat, and
// turned into what the API reads.

import type { VaultChange, VaultFile } from '@octaether/core-sdk';
import { describe, expect, it } from 'vitest';
import type { Block, Turn } from '../src/agent';
import { attachmentBlock, attachmentLabel, attachmentOf, expandTurnList, keepInVault, readFile } from '../src/attach';
import { type Chat, archiveChat, chatList, chatPath, deleteChat, isArchived, readChat, renameChat, writeChat } from '../src/store';

/** A vault in memory, as the app's VaultFile extension gives it. */
function vaultOf(initial: Record<string, string> = {}): VaultFile & { fileMap: Map<string, string> } {
	const fileMap = new Map(Object.entries(initial));
	const change = (path: string): VaultChange => ({ path, undo: async () => undefined });
	const inside = (path: string, folder: string): boolean => path === folder || path.startsWith(`${folder}/`);
	return {
		fileMap,
		name: () => 'Test',
		list: (folder = '') => [...fileMap.keys()].filter((path) => folder === '' || path.startsWith(`${folder}/`)).map((path) => ({ path, kind: 'File' as const })),
		has: (path) => [...fileMap.keys()].some((file) => inside(file, path)),
		read: async (path) => fileMap.get(path),
		write: async (path, text) => {
			fileMap.set(path, text);
			return change(path);
		},
		makeFolder: async (path) => change(path),
		move: async (path, target) => {
			for (const [file, text] of [...fileMap]) {
				if (!inside(file, path)) continue;
				fileMap.delete(file);
				fileMap.set(target + file.slice(path.length), text);
			}
			return change(target);
		},
		remove: async (path) => {
			for (const file of [...fileMap.keys()]) if (inside(file, path)) fileMap.delete(file);
		},
		trash: async (path) => change(path),
		search: () => [],
		open: () => undefined,
		picture: async () => undefined,
		currentPath: () => undefined,
	} as VaultFile & { fileMap: Map<string, string> };
}

function chatOf(id: string, title: string, updated: string): Chat {
	return { id, title, created: updated, updated, provider: 'Anthropic', model: 'claude', mode: 'Manual', turnList: [{ role: 'user', content: [{ type: 'text', text: title }] }] };
}

describe('chats in the vault', () => {
	it('written and read back; a bad id or file is no chat', async () => {
		const vault = vaultOf();
		await writeChat(vault, chatOf('20261126-100000-abcd', 'Titration', '2026-11-26T10:00:00Z'));
		const chat = await readChat(vault, '20261126-100000-abcd');
		expect(chat?.title).toBe('Titration');
		expect(chat?.mode).toBe('Manual');
		expect(await readChat(vault, '../Secret')).toBeUndefined();
		vault.fileMap.set(chatPath('broken'), '{not json');
		expect(await readChat(vault, 'broken')).toBeUndefined();
	});

	it('listed newest first; renamed; put away and back', async () => {
		const vault = vaultOf();
		await writeChat(vault, chatOf('a1', 'Older', '2026-11-20T10:00:00Z'));
		await writeChat(vault, chatOf('b2', 'Newer', '2026-11-26T10:00:00Z'));
		expect((await chatList(vault)).map((chat) => chat.title)).toEqual(['Newer', 'Older']);
		await renameChat(vault, 'a1', '  Lab notes ');
		expect((await readChat(vault, 'a1'))?.title).toBe('Lab notes');
		await renameChat(vault, 'a1', '   ');
		expect((await readChat(vault, 'a1'))?.title).toBe('Lab notes');
		await archiveChat(vault, 'a1');
		expect(isArchived(vault, 'a1')).toBe(true);
		expect((await chatList(vault)).map((chat) => chat.id)).toEqual(['b2']);
		expect((await chatList(vault, { archived: true })).map((chat) => chat.id)).toEqual(['a1']);
		// a chat put away is written where it is
		await renameChat(vault, 'a1', 'Still away');
		expect(isArchived(vault, 'a1')).toBe(true);
		await archiveChat(vault, 'a1', false);
		expect(isArchived(vault, 'a1')).toBe(false);
	});

	it('deleting a chat deletes the copies of its files too', async () => {
		const vault = vaultOf({ '.oi/AI/Attachment/c3/0-photo.png.txt': 'iVBOR' });
		await writeChat(vault, chatOf('c3', 'With a picture', '2026-11-26T10:00:00Z'));
		await deleteChat(vault, 'c3');
		expect([...vault.fileMap.keys()]).toEqual([]);
	});
});

describe('attachments', () => {
	it('a file from this computer: text, a picture, a PDF; too big or unknown says why', async () => {
		const text = await readFile(new File(['x = 1'], 'run.py', { type: '' }));
		expect(text).toMatchObject({ kind: 'Text', name: 'run.py', data: 'x = 1' });
		const picture = await readFile(new File([new Uint8Array([137, 80, 78, 71])], 'cell.png', { type: 'image/png' }));
		expect(picture).toMatchObject({ kind: 'Image', mediaType: 'image/png', data: 'iVBORw==' });
		const pdf = await readFile(new File(['%PDF'], 'paper.pdf', { type: '' }));
		expect(pdf).toMatchObject({ kind: 'PDF', mediaType: 'application/pdf' });
		expect(await readFile(new File([new Uint8Array(10)], 'tool.exe', { type: 'application/octet-stream' }))).toHaveProperty('problem');
		expect(await readFile(new File(['x'.repeat(200_001)], 'big.txt', { type: 'text/plain' }))).toHaveProperty('problem');
	});

	it('a picture is kept beside the chat, and the attachment names the copy', async () => {
		const vault = vaultOf();
		const kept = await keepInVault(vault, 'c3', { kind: 'Image', name: 'cell photo!.png', mediaType: 'image/png', data: 'iVBOR' }, 0);
		expect(kept.data).toBeUndefined();
		expect(kept.path).toBe('.oi/AI/Attachment/c3/0-cell-photo-.png.txt');
		expect(vault.fileMap.get(kept.path!)).toBe('iVBOR');
		// text stays in the message
		const note = { kind: 'Text' as const, name: 'a.txt', data: 'hi' };
		expect(await keepInVault(vault, 'c3', note, 1)).toBe(note);
	});

	it('turned into what the API reads: a note as it is now, a picture from its copy, a note gone says so', async () => {
		const vault = vaultOf({ 'Lab.oi': 'Titration\n', '.oi/AI/Attachment/c3/0-p.png.txt': 'iVBOR' });
		const block = attachmentBlock({ kind: 'Note', name: 'Lab.oi', path: 'Lab.oi' });
		expect(attachmentOf(block)?.path).toBe('Lab.oi');
		expect(attachmentOf({ type: 'text', text: 'x' })).toBeUndefined();
		const turnList: Turn[] = [
			{
				role: 'user',
				content: [{ type: 'text', text: 'Look' }, block, attachmentBlock({ kind: 'Image', name: 'p.png', mediaType: 'image/png', path: '.oi/AI/Attachment/c3/0-p.png.txt' }), attachmentBlock({ kind: 'Note', name: 'Gone.oi', path: 'Gone.oi' })],
			},
			{ role: 'assistant', content: [{ type: 'text', text: 'Seen' }] },
		];
		const cache = new WeakMap<Block, Block[]>();
		const [user, assistant] = await expandTurnList(turnList, vault, cache);
		expect(user!.content[1]).toMatchObject({ type: 'text', text: expect.stringContaining('Titration') });
		expect(user!.content[2]).toMatchObject({ type: 'image', source: { data: 'iVBOR', media_type: 'image/png' } });
		expect(user!.content[3]).toMatchObject({ type: 'text', text: expect.stringContaining('no longer in the vault') });
		expect(assistant).toBe(turnList[1]);
		// read once: a change to the note after it was sent is not read again
		vault.fileMap.set('Lab.oi', 'Changed\n');
		const [again] = await expandTurnList(turnList, vault, cache);
		expect(again!.content[1]).toMatchObject({ text: expect.stringContaining('Titration') });
	});

	it('a chip’s label: a note by its name; a file with its size', () => {
		expect(attachmentLabel({ kind: 'Note', name: 'Lecture 05.oi' })).toBe('Lecture 05');
		expect(attachmentLabel({ kind: 'Image', name: 'p.png', size: 1_234_567 })).toBe('p.png · 1.2 MB');
		expect(attachmentLabel({ kind: 'Text', name: 'a.txt', size: 10 })).toBe('a.txt · 1 KB');
	});
});
