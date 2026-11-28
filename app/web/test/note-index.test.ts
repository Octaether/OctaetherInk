// @vitest-environment happy-dom
// What blocks write into other notes and files (a table of notes, a calendar of notes, a table of a
// .csv): every action is one step of the app's Ctrl+Z, and undo puts each file back as it was.
import { MemoryFileSystem } from '@octaether/core-vault';
import { describe, expect, it } from 'vitest';
import { createNoteIndex } from '../src/note-index';
import { Workspace } from '../src/workspace';

async function open(fileMap: Record<string, string>) {
	const fs = new MemoryFileSystem('Test', fileMap);
	const stepList: { key: string; undo(): void; redo(): void }[] = [];
	const messageList: { message: string; action?: { title: string; run(): void } }[] = [];
	const workspace = new Workspace({
		formatOption: () => ({}),
		setting: () => undefined,
		confirm: async () => true,
		notify: () => undefined,
	});
	await workspace.openVault(fs, { kind: 'Folder', id: 'test', name: 'Test' });
	const index = createNoteIndex({
		workspace,
		formatOption: () => ({}),
		newNoteText: () => '',
		open: () => undefined,
		record: (key, undo, redo) => void stepList.push({ key, undo, redo }),
		forgetStep: (key) => {
			const at = stepList.findIndex((step) => step.key === key);
			if (at >= 0) stepList.splice(at, 1);
		},
		notify: (message, action) => void messageList.push({ message, action }),
	});
	return { index, vault: workspace.vault!, stepList, messageList };
}

async function settle(): Promise<void> {
	for (let index = 0; index < 8; index++) await new Promise((done) => setTimeout(done, 0));
}

const dune = 'Property:\n\tTag: Book\n\tRating: 5\n';
const emma = 'Property:\n\tTag: Book\n\tRating: 3\n';

describe('NoteIndex: writes as steps of Ctrl+Z', () => {
	it('makes the writes one action starts together one step, and undo puts every note back', async () => {
		const { index, vault, stepList } = await open({ 'Dune.oi': dune, 'Emma.oi': emma });
		void index.setProperty('Dune.oi', new Map([['Rating', undefined]]));
		void index.setProperty('Emma.oi', new Map([['Rating', undefined]]));
		await settle();
		expect(stepList).toHaveLength(1);
		expect(await vault.read('Dune.oi')).not.toContain('Rating');
		stepList[0]!.undo();
		await settle();
		expect(await vault.read('Dune.oi')).toBe(dune);
		expect(await vault.read('Emma.oi')).toBe(emma);
		stepList[0]!.redo();
		await settle();
		expect(await vault.read('Emma.oi')).not.toContain('Rating');
	});

	it('gives a longer action one step and a message with Undo', async () => {
		const { index, vault, stepList, messageList } = await open({ 'Dune.oi': dune, 'Emma.oi': emma });
		await index.change(async () => {
			await index.setProperty('Dune.oi', new Map([['Rating', 4]]));
			await index.setProperty('Emma.oi', new Map([['Rating', 4]]));
		}, 'Changed 2 notes.');
		await settle();
		expect(stepList).toHaveLength(1);
		expect(messageList[0]?.message).toBe('Changed 2 notes.');
		messageList[0]!.action!.run();
		await settle();
		expect(await vault.read('Dune.oi')).toBe(dune);
		// the notice's Undo and Ctrl+Z are the same step
		expect(stepList).toHaveLength(0);
	});

	it('takes a note an action made away again', async () => {
		const { index, vault, stepList } = await open({});
		const path = await index.createNote({ folder: '', name: 'New', property: new Map([['Tag', 'Book']]) });
		await settle();
		expect(path).toBe('New.oi');
		expect(vault.has('New.oi')).toBe(true);
		stepList[0]!.undo();
		await settle();
		expect(vault.has('New.oi')).toBe(false);
	});

	it('puts a data file back, and leaves a file that changed since', async () => {
		const { index, vault, stepList, messageList } = await open({ 'Gym.csv': 'Day,Kg\nMon,40\n' });
		await index.writeFile('Gym.csv', 'Day,Kg\nMon,45\n');
		await settle();
		stepList[0]!.undo();
		await settle();
		expect(await vault.read('Gym.csv')).toBe('Day,Kg\nMon,40\n');
		await index.writeFile('Gym.csv', 'Day,Kg\nMon,50\n');
		await settle();
		await vault.write('Gym.csv', 'Day,Kg\nMon,60\n');
		stepList[1]!.undo();
		await settle();
		expect(await vault.read('Gym.csv')).toBe('Day,Kg\nMon,60\n');
		expect(messageList.at(-1)?.message).toMatch(/changed since/);
	});
});
