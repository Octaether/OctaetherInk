// @vitest-environment happy-dom
// The workspace's file rules, on a vault in memory: new notes, blank notes, saving, renaming,
// deleting (to the trash, or for good) with Undo, switching vaults, and Back / Forward.
import { insertTemplate } from '@octaether/core-edit';
import type { PropertyValue } from '@octaether/core-format';
import { MemoryFileSystem } from '@octaether/core-vault';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type NotifyAction, type VaultSource, Workspace, isBlankNote } from '../src/workspace';

async function open(fileMap: Record<string, string> = {}, settingMap: Record<string, PropertyValue> = {}, answer = true, kind: VaultSource['kind'] = 'Folder') {
	const fs = new MemoryFileSystem('Test', fileMap);
	const messageList: string[] = [];
	const actionList: NotifyAction[] = [];
	const questionList: string[] = [];
	/** The app's own history (Setting's), as main.ts gives it. */
	const stepList: { key: string; undo(): void; redo(): void }[] = [];
	const workspace = new Workspace({
		record: (key, undo, redo) => void stepList.push({ key, undo, redo }),
		forgetStep: (key) => {
			const at = stepList.findIndex((step) => step.key === key);
			if (at >= 0) stepList.splice(at, 1);
		},
		formatOption: () => ({}),
		setting: (id) => settingMap[id],
		confirm: async (message) => {
			questionList.push(message);
			return answer;
		},
		notify: (message, action) => {
			messageList.push(message);
			if (action) actionList.push(action);
		},
	});
	await workspace.openVault(fs, { kind, id: 'test', name: 'Test' });
	return { fs, workspace, vault: workspace.vault!, messageList, actionList, questionList, stepList };
}

/** Lets the promise a toast's button starts (Undo) finish. */
async function settle(): Promise<void> {
	for (let index = 0; index < 6; index++) await new Promise((done) => setTimeout(done, 0));
}

/** Waits for a merge: its code loads the first time it is needed, which takes a slow machine a while. */
const merged = (check: () => void): Promise<void> => vi.waitFor(check, { timeout: 4000, interval: 10 });

afterEach(() => {
	vi.useRealTimers();
	localStorage.clear();
});

describe('Workspace', () => {
	it('writes a new note only once it has content', async () => {
		const { workspace, vault } = await open();
		const note = (await workspace.newNote())!;
		expect(note.path).toBe('Untitled.oi');
		expect(note.model.serialize()).toMatch(/^---\nCreated: .+\nId: [a-z0-9]+\nFormat: Oi 1\n---\n$/);
		expect(isBlankNote(note.model)).toBe(true);
		insertTemplate(note.model, null, null, '');
		await workspace.save();
		expect(vault.has('Untitled.oi')).toBe(false);
		insertTemplate(note.model, null, null, 'Hello');
		await workspace.save();
		expect(vault.has('Untitled.oi')).toBe(true);
		expect(await vault.read('Untitled.oi')).toContain('Hello');
		// the next new note gets the next free name
		expect((await workspace.newNote())!.path).toBe('Untitled 1.oi');
	});

	it('drops a blank Untitled note for good, even after typing and undoing', async () => {
		const { workspace, vault } = await open();
		// each new note opens in a tab of its own; closing a blank one leaves nothing behind
		await workspace.newNote();
		await workspace.newNote();
		expect(workspace.tabList.map((tab) => tab.note?.path)).toEqual(['Untitled.oi', 'Untitled 1.oi']);
		await workspace.closeNote();
		await workspace.closeNote();
		expect(workspace.tabList).toEqual([]);
		expect(vault.noteList()).toEqual([]);
		const note = (await workspace.newNote())!;
		expect(note.path).toBe('Untitled.oi');
		insertTemplate(note.model, null, null, 'Draft');
		await workspace.save();
		expect(vault.has('Untitled.oi')).toBe(true);
		note.model.undo();
		expect(isBlankNote(note.model)).toBe(true);
		expect(workspace.isDirty()).toBe(true);
		await workspace.closeNote();
		expect(vault.has('Untitled.oi')).toBe(false);
		// removed for good: not in the trash either
		expect(vault.trashList()).toEqual([]);
	});

	it('makes a note as a step of Ctrl+Z: taken back while blank, made again; one left blank leaves no step', async () => {
		const { workspace, vault, stepList } = await open({ 'Lab.oi': 'Titration\n' });
		await workspace.openNote('Lab.oi');
		const note = (await workspace.newNote())!;
		expect(workspace.note).toBe(note);
		expect(stepList.map((step) => step.key)).toEqual(['New:Note:1']);
		// Ctrl+Z: the new note's tab closes, and the note before it is in front again
		stepList[0]!.undo();
		await settle();
		expect(workspace.note?.path).toBe('Lab.oi');
		expect(workspace.tabList.some((tab) => tab.note === note)).toBe(false);
		// Ctrl+Shift+Z: a new note again, and Ctrl+Z takes that one back
		stepList[0]!.redo();
		await settle();
		expect(workspace.note?.path).toBe('Untitled.oi');
		stepList[0]!.undo();
		await settle();
		expect(workspace.note?.path).toBe('Lab.oi');
		// a new note written and then made blank again (named, so it was kept): Ctrl+Z takes its file too
		stepList.length = 0;
		const named = (await workspace.newNote())!;
		await workspace.rename(named.path, 'Plan', { history: false });
		expect(vault.has('Plan.oi')).toBe(true);
		stepList[0]!.undo();
		await settle();
		expect(vault.has('Plan.oi')).toBe(false);
		// one left blank goes by itself, and so does the step that made it
		stepList.length = 0;
		await workspace.newNote();
		expect(stepList).toHaveLength(1);
		await workspace.closeTab();
		expect(stepList).toHaveLength(0);
	});

	it('keeps a new folder once named, as a step of Ctrl+Z; one left as it came goes', async () => {
		const { workspace, vault, stepList } = await open();
		const path = (await workspace.createFolder(''))!;
		expect(path).toBe('Untitled');
		await workspace.settleNewFolder(path, 'Biology');
		expect(vault.kindOf('Biology')).toBe('Folder');
		expect(vault.has('Untitled')).toBe(false);
		expect(stepList).toHaveLength(1);
		stepList[0]!.undo();
		await settle();
		expect(vault.has('Biology')).toBe(false);
		stepList[0]!.redo();
		await settle();
		expect(vault.kindOf('Biology')).toBe('Folder');
		// not empty any more: Ctrl+Z leaves it (and what is in it) alone
		await vault.write('Biology/Cell.oi', 'Cell\n');
		stepList[0]!.undo();
		await settle();
		expect(vault.has('Biology/Cell.oi')).toBe(true);
		// left as it came (Escape, or clicked away from Untitled): it goes, and is no step
		const again = (await workspace.createFolder(''))!;
		await workspace.settleNewFolder(again, undefined);
		expect(vault.has(again)).toBe(false);
		expect(stepList).toHaveLength(1);
	});

	it('renames, moves, and deletes as steps of Ctrl+Z: a folder, a note not in front, and the trash', async () => {
		const { workspace, vault, stepList, actionList } = await open({ 'Lab/Titration.oi': 'pH\n', 'Plan.oi': 'x\n', 'Notes/Keep.oi': 'k\n' });
		await workspace.openNote('Notes/Keep.oi');
		// a folder renamed
		await workspace.rename('Lab', 'Chemistry');
		expect(vault.has('Chemistry/Titration.oi')).toBe(true);
		expect(stepList).toHaveLength(1);
		stepList[0]!.undo();
		await settle();
		expect(vault.has('Lab/Titration.oi')).toBe(true);
		stepList[0]!.redo();
		await settle();
		expect(vault.has('Chemistry/Titration.oi')).toBe(true);
		// a note not in front renamed: the app's step too
		stepList.length = 0;
		await workspace.rename('Plan.oi', 'Schedule');
		stepList[0]!.undo();
		await settle();
		expect(vault.has('Plan.oi')).toBe(true);
		// the note in front: a step of its own history, in order with its edits
		stepList.length = 0;
		await workspace.rename('Notes/Keep.oi', 'Kept');
		expect(stepList).toHaveLength(0);
		expect(workspace.note!.model.undoAction()).toBe('Rename');
		// moved into a folder, and back with Ctrl+Z
		await workspace.move('Plan.oi', 'Chemistry');
		expect(vault.has('Chemistry/Plan.oi')).toBe(true);
		stepList.at(-1)!.undo();
		await settle();
		expect(vault.has('Plan.oi')).toBe(true);
		stepList.at(-1)!.redo();
		await settle();
		expect(vault.has('Chemistry/Plan.oi')).toBe(true);
		// deleted to the trash: Ctrl+Z brings it back, Ctrl+Shift+Z deletes it again without asking
		stepList.length = 0;
		await workspace.delete('Chemistry/Plan.oi');
		expect(stepList).toHaveLength(1);
		stepList[0]!.undo();
		await settle();
		expect(vault.has('Chemistry/Plan.oi')).toBe(true);
		stepList[0]!.redo();
		await settle();
		expect(vault.has('Chemistry/Plan.oi')).toBe(false);
		// the note's own Undo button takes the same step: it leaves the history
		stepList[0]!.undo();
		await settle();
		await workspace.delete('Chemistry/Plan.oi');
		const key = stepList.at(-1)!.key;
		actionList.at(-1)!.run();
		await settle();
		expect(vault.has('Chemistry/Plan.oi')).toBe(true);
		expect(stepList.some((step) => step.key === key)).toBe(false);
	});

	it('saves by itself a moment after a change', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		const { workspace, vault } = await open({ 'Lab.oi': 'pH 7\n' });
		await workspace.openNote('Lab.oi');
		const model = workspace.note!.model;
		model.setBody(model.document.itemList[0]!.key, 'pH 4');
		expect(workspace.saveState).toBe('Unsaved');
		await vi.advanceTimersByTimeAsync(700);
		expect(await vault.read('Lab.oi')).toBe('pH 4\n');
		expect(workspace.saveState).toBe('Saved');
	});

	it('keeps a named note even while it is empty', async () => {
		const { workspace, vault } = await open();
		await workspace.newNote();
		expect(await workspace.rename('Untitled.oi', 'Plan')).toBe('Plan.oi');
		expect(workspace.note!.autoNamed).toBe(false);
		expect(vault.has('Plan.oi')).toBe(true);
		await workspace.closeNote();
		expect(vault.has('Plan.oi')).toBe(true);
	});

	it('renames a note and rewrites the links to it', async () => {
		const { workspace, vault, messageList } = await open({ 'Index.oi': 'See [[Titration]] and [[Titration#Result|the result]].\n', 'Titration.oi': 'pH\n' });
		await workspace.openNote('Titration.oi');
		expect(await workspace.rename('Titration.oi', 'Acid base')).toBe('Acid base.oi');
		expect(workspace.note!.path).toBe('Acid base.oi');
		expect(vault.has('Titration.oi')).toBe(false);
		expect(await vault.read('Index.oi')).toBe('See [[Acid base]] and [[Acid base#Result|the result]].\n');
		expect(messageList.at(-1)).toBe('Updated the links in 1 note.');
		// and Ctrl+Z renames it back
		workspace.note!.model.undo();
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(workspace.note!.path).toBe('Titration.oi');
		// names a disk can't hold are refused
		expect(await workspace.rename('Acid base.oi', 'a/b')).toBeUndefined();
	});

	it('moves a deleted note to the trash after asking, and Undo brings it back into its tab', async () => {
		const { workspace, vault, questionList, messageList, actionList } = await open({ 'Lab/Titration.oi': 'pH\n', 'Keep.oi': 'x\n' });
		await workspace.openNote('Lab/Titration.oi');
		expect(await workspace.delete('Lab/Titration.oi')).toBe(true);
		expect(questionList[0]).toBe('Move “Titration” to the trash? It goes to the vault’s .oi/Trash folder.');
		expect(workspace.note).toBeUndefined();
		expect(vault.has('Lab/Titration.oi')).toBe(false);
		expect(vault.trashList().map((entry) => entry.path)).toEqual(['.oi/Trash/Lab/Titration.oi']);
		expect(messageList.at(-1)).toBe('Moved “Titration” to the trash.');
		expect(actionList.at(-1)!.title).toBe('Undo');
		actionList.at(-1)!.run();
		await settle();
		expect(await vault.read('Lab/Titration.oi')).toBe('pH\n');
		expect(vault.trashList()).toEqual([]);
		expect(workspace.note!.path).toBe('Lab/Titration.oi');
		// a folder goes to the trash under its own name
		expect(await workspace.delete('Lab')).toBe(true);
		expect(questionList.at(-1)).toMatch(/^Move the folder “Lab” and everything in it to the trash\?/);
		expect(vault.has('.oi/Trash/Lab/Titration.oi')).toBe(true);
	});

	it('deletes for good when set to, and does nothing when the question is cancelled', async () => {
		const permanent = await open({ 'Old.oi': 'x\n' }, { 'File.DeleteTo': 'Permanent', 'File.ConfirmDelete': false });
		expect(await permanent.workspace.delete('Old.oi')).toBe(true);
		expect(permanent.vault.has('Old.oi')).toBe(false);
		expect(permanent.vault.trashList()).toEqual([]);
		expect(permanent.questionList).toEqual([]);
		// Undo still works right after: a copy was kept in memory
		permanent.actionList.at(-1)!.run();
		await settle();
		expect(await permanent.vault.read('Old.oi')).toBe('x\n');
		const cancelled = await open({ 'Old.oi': 'x\n' }, {}, false);
		expect(await cancelled.workspace.delete('Old.oi')).toBe(false);
		expect(cancelled.vault.has('Old.oi')).toBe(true);
	});

	it('deletes quick notes for good, always asking first, and Undo puts them back', async () => {
		const { workspace, vault, questionList, messageList, actionList } = await open({ 'Idea.oi': 'Remember this\n', 'Attachment/Sketch.png': 'png' }, { 'File.ConfirmDelete': false }, true, 'Browser');
		expect(workspace.deletesForGood()).toBe(true);
		expect(await workspace.delete('Idea.oi')).toBe(true);
		expect(questionList).toEqual(['Delete “Idea”? Notes kept in this browser have no trash: the Undo button shown for a few seconds right after is the only way to get it back.']);
		expect(vault.has('Idea.oi')).toBe(false);
		expect(vault.trashList()).toEqual([]);
		expect(messageList.at(-1)).toBe('Deleted “Idea”.');
		actionList.at(-1)!.run();
		await settle();
		expect(await vault.read('Idea.oi')).toBe('Remember this\n');
		expect(vault.resolve('Idea')).toBe('Idea.oi');
		// pictures and folders too
		expect(await workspace.delete('Attachment')).toBe(true);
		expect(questionList.at(-1)).toMatch(/^Delete the folder “Attachment” and everything in it\? Notes kept in this browser have no trash:/);
		actionList.at(-1)!.run();
		await settle();
		expect(await (await vault.readBinary('Attachment/Sketch.png')).text()).toBe('png');
	});

	it('switches vaults in one step: no moment without a vault, and the tabs come back with it', async () => {
		const first = await open({ 'A.oi': 'a\n' });
		await first.workspace.openNote('A.oi');
		const second = new MemoryFileSystem('Second', { 'B.oi': 'b\n', 'C.oi': 'c\n' });
		localStorage.setItem('OctaetherInk.Tab.second', JSON.stringify({ pathList: ['B.oi', 'C.oi'], active: 'C.oi' }));
		const seenList: string[] = [];
		first.workspace.subscribe((event) => seenList.push(`${event}:${first.workspace.kind}:${first.workspace.tabList.length}`));
		expect(await first.workspace.openVault(second, { kind: 'Folder', id: 'second', name: 'Second' }, { restore: true })).toBe(true);
		// one round of events, each seeing the new vault with its tabs
		expect(seenList).toEqual(['Vault:Vault:2', 'Tab:Vault:2', 'Note:Vault:2', 'Save:Vault:2', 'Tree:Vault:2']);
		expect(first.workspace.note!.path).toBe('C.oi');
		// a vault that can't be read leaves the open one as it was
		const broken = new MemoryFileSystem('Broken');
		broken.list = () => Promise.reject(new Error('gone'));
		await expect(first.workspace.openVault(broken, { kind: 'Folder', id: 'broken', name: 'Broken' })).rejects.toThrow('gone');
		expect(first.workspace.source!.id).toBe('second');
		expect(first.workspace.tabList).toHaveLength(2);
	});

	it('asks before closing a single file whose changes can’t be saved, then shows the start', async () => {
		const kept = await open({}, {}, false);
		await kept.workspace.closeAll();
		expect(await kept.workspace.openText('Lab notes\n', 'Lab.oi')).toBe(true);
		const model = kept.workspace.note!.model;
		model.setBody(model.document.itemList[0]!.key, 'Lab notes, edited');
		expect(kept.workspace.saveState).toBe('Download');
		// you keep it: nothing closes
		expect(await kept.workspace.closeNote()).toBe(false);
		expect(kept.workspace.note!.path).toBe('Lab.oi');
		expect(kept.questionList[0]).toMatch(/aren’t saved to a file/);
		const dropped = await open();
		await dropped.workspace.closeAll();
		await dropped.workspace.openText('Lab notes\n', 'Lab.oi');
		expect(dropped.workspace.kind).toBe('File');
		expect(await dropped.workspace.closeNote()).toBe(true);
		expect(dropped.workspace.kind).toBe('None');
		expect(dropped.questionList).toEqual([]);
	});

	it('goes back and forward through the notes you visited, in each tab', async () => {
		const { workspace } = await open({ 'A.oi': 'a\n', 'B.oi': 'b\n', 'C.oi': 'c\n' });
		await workspace.openNote('A.oi');
		await workspace.openNote('B.oi');
		await workspace.openNote('C.oi');
		await workspace.goBack();
		await workspace.goBack();
		expect(workspace.note!.path).toBe('A.oi');
		expect(workspace.canGoBack()).toBe(false);
		await workspace.goForward();
		expect(workspace.note!.path).toBe('B.oi');
		// opening another note drops the forward list
		await workspace.openNote('A.oi');
		expect(workspace.canGoForward()).toBe(false);
		// a new tab has a history of its own, and the graph is a place in it
		await workspace.openNote('C.oi', { newTab: true });
		expect(workspace.tabList).toHaveLength(2);
		expect(workspace.canGoBack()).toBe(false);
		await workspace.showGraph();
		expect(workspace.tab!.view).toBe('Graph');
		await workspace.goBack();
		expect(workspace.tab!.view).toBe('Note');
		expect(workspace.note!.path).toBe('C.oi');
		// a note open in a tab is shown there rather than opened twice
		await workspace.openNote('A.oi');
		expect(workspace.tabList).toHaveLength(2);
		expect(workspace.activeTabId).toBe(workspace.tabList[0]!.id);
	});

	it('shows a picture of the vault in the tab, follows its rename, and lets it go when it is deleted', async () => {
		const { workspace, vault } = await open({ 'Lab.oi': 'pH\n', 'Attachment/Cell.png': 'png bytes' });
		await workspace.openNote('Lab.oi');
		expect(workspace.openFile('Attachment/Cell.png')).toBe(true);
		expect(workspace.file).toBe('Attachment/Cell.png');
		expect(workspace.note).toBeUndefined();
		expect(await (await vault.readBinary('Attachment/Cell.png')).text()).toBe('png bytes');
		// Back returns to the note the tab held, Forward to the picture
		await workspace.goBack();
		expect(workspace.note!.path).toBe('Lab.oi');
		await workspace.goForward();
		expect(workspace.file).toBe('Attachment/Cell.png');
		// a file opened twice is shown in its tab
		workspace.openFile('Attachment/Cell.png', { newTab: true });
		expect(workspace.tabList).toHaveLength(1);
		expect(await workspace.rename('Attachment/Cell.png', 'Plant cell')).toBe('Attachment/Plant cell.png');
		expect(workspace.file).toBe('Attachment/Plant cell.png');
		expect(await workspace.delete('Attachment/Plant cell.png')).toBe(true);
		expect(workspace.tab!.view).toBe('Note');
		expect(workspace.note!.path).toBe('Lab.oi');
		// files that can't be shown are refused
		expect(workspace.openFile('Missing.png')).toBe(false);
	});

	it('moves notes between folders and follows the open one', async () => {
		const { workspace, vault } = await open({ 'Lab/Titration.oi': 'pH\n', 'Index.oi': '[[Lab/Titration]]\n' });
		await vault.createFolder('', 'Archive');
		await workspace.openNote('Lab/Titration.oi');
		await workspace.move('Lab', 'Archive');
		expect(workspace.note!.path).toBe('Archive/Lab/Titration.oi');
		expect(vault.has('Archive/Lab/Titration.oi')).toBe(true);
		expect(await vault.read('Index.oi')).toBe('[[Archive/Lab/Titration]]\n');
	});
});

describe('a file changed by another app', () => {
	it('an open note without changes shows the file as it is now; Ctrl+Z goes back to what it showed', async () => {
		const { fs, workspace, vault } = await open({ 'Lab.oi': 'First\n', 'Other.oi': 'See [[Lab]]\n' });
		await workspace.openNote('Lab.oi');
		fs.changeOutside('Lab.oi', 'Changed elsewhere, see [[Other]]\n');
		await settle();
		expect(workspace.note!.model.serialize()).toBe('Changed elsewhere, see [[Other]]\n');
		expect(workspace.isDirty()).toBe(false);
		// links follow it
		expect(vault.backlinkList('Other.oi')).toContain('Lab.oi');
		workspace.note!.model.undo();
		expect(workspace.note!.model.serialize()).toBe('First\n');
	});

	it('one with your changes on other lines takes theirs beside yours, with no message', async () => {
		const { fs, workspace, messageList } = await open({ 'Lab.oi': 'First\n\nSecond\n\nThird\n' });
		await workspace.openNote('Lab.oi');
		workspace.note!.model.setText('First, typed here\n\nSecond\n\nThird\n');
		fs.changeOutside('Lab.oi', 'First\n\nSecond\n\nThird, from Claude Code\n');
		await merged(() => expect(workspace.note!.model.serialize()).toBe('First, typed here\n\nSecond\n\nThird, from Claude Code\n'));
		expect(messageList).toEqual([]);
		// the merged note is saved
		await workspace.save();
		expect(await fs.read('Lab.oi')).toBe('First, typed here\n\nSecond\n\nThird, from Claude Code\n');
	});

	it('the same lines changed on both sides keep yours, with one message that offers the file’s', async () => {
		const { fs, workspace, messageList, actionList } = await open({ 'Lab.oi': 'First\n' });
		await workspace.openNote('Lab.oi');
		workspace.note!.model.setText('Mine\n');
		fs.changeOutside('Lab.oi', 'Theirs\n');
		await merged(() => expect(messageList).toHaveLength(1));
		expect(workspace.note!.model.serialize()).toBe('Mine\n');
		expect(messageList[0]).toMatch(/You and another app changed the same lines/);
		expect(actionList[0]!.key).toBe('Outside:Lab.oi');
		actionList.at(-1)!.run();
		expect(workspace.note!.model.serialize()).toBe('Theirs\n');
		expect(workspace.isDirty()).toBe(false);
	});

	it('a save never writes over a file another app changed before it was told', async () => {
		const { fs, workspace, messageList } = await open({ 'Lab.oi': 'First\n\nSecond\n' });
		await workspace.openNote('Lab.oi');
		workspace.note!.model.setText('First, mine\n\nSecond\n');
		// written, but not told yet (the watcher is late)
		await fs.write('Lab.oi', 'First\n\nSecond, theirs\n');
		await workspace.save();
		expect(await fs.read('Lab.oi')).toBe('First, mine\n\nSecond, theirs\n');
		expect(workspace.note!.model.serialize()).toBe('First, mine\n\nSecond, theirs\n');
		expect(messageList).toEqual([]);
	});

	it('the app’s own earlier save, told late while you go on typing, is no change', async () => {
		const { fs, workspace, messageList } = await open({ 'Lab.oi': 'First\n' });
		await workspace.openNote('Lab.oi');
		workspace.note!.model.setText('Typed a little\n');
		await workspace.save();
		workspace.note!.model.setText('Typed a little more\n');
		const saving = workspace.save();
		// the watcher tells of the first save while the second is under way, and the file still holds the first
		fs.changeOutside('Lab.oi', 'Typed a little\n');
		await saving;
		await settle();
		expect(workspace.note!.model.serialize()).toBe('Typed a little more\n');
		expect(messageList).toEqual([]);
	});

	it('what the app just wrote is no change; a file added elsewhere shows in the tree', async () => {
		const { fs, workspace, vault } = await open({ 'Lab.oi': 'First\n' });
		await workspace.openNote('Lab.oi');
		workspace.note!.model.setText('Saved\n');
		await workspace.save(true);
		fs.changeOutside('Lab.oi', 'Saved\n');
		fs.changeOutside('New.oi', 'From the phone\n');
		await settle();
		expect(workspace.note!.model.serialize()).toBe('Saved\n');
		expect(vault.has('New.oi')).toBe(true);
	});
});
