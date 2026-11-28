// The vault's notes for modules (NoteIndex): a calendar shows notes by their Start or Date, a table
// lists the notes of a folder. A note's properties are its first Property block over any kept in
// its `---` header; an open note is read from its tab, so unsaved edits count. Each note's text is
// parsed once and kept until it changes.

import { type FormatOption, type PropertyMap, type PropertyValue, createBlockNode, getSectionValue, parseNote, sectionToMap, walkNode } from '@octaether/core-format';
import { NoteModel } from '@octaether/core-model';
import { type NoteIndex, type NoteSummary, t, tr } from '@octaether/core-sdk';
import { parentPath, stemOf } from '@octaether/core-vault';
import { entryList, setValue } from '@octaether/module-property';
import { propertyBlockOf, systemKeySet } from './note-head';
import type { Workspace } from './workspace';

interface Parsed {
	text: string;
	property: PropertyMap;
	tagList: string[];
}

/** Your properties in a note's text: the header's own keys, then its first Property block over them. */
export function propertyOfText(text: string, option: FormatOption = {}): { property: PropertyMap; tagList: string[] } {
	const document = parseNote(text, option);
	const property: PropertyMap = new Map();
	if (document.front) for (const [key, value] of sectionToMap(document.front)) if (!systemKeySet.has(key)) property.set(key, value);
	let found = false;
	walkNode(document.itemList, (node) => {
		if (found || node.type !== 'Property') return;
		found = true;
		for (const [key, value] of entryList(node.body)) property.set(key, value);
	});
	const tag = property.get('Tag');
	const tagList = (Array.isArray(tag) ? tag : typeof tag === 'string' ? [tag] : []).map(String);
	return { property, tagList };
}

/** Sets properties in a note: in its header when they are kept there, otherwise in its Property block (made at the top when missing). */
export function applyProperty(model: NoteModel, change: ReadonlyMap<string, PropertyValue | undefined>): void {
	model.transact(() => {
		for (const [key, value] of change) {
			if (model.document.front && getSectionValue(model.document.front, key) !== undefined) {
				model.setNoteProperty(key, value);
				continue;
			}
			const block = propertyBlockOf(model);
			if (block) model.setBody(block.key, setValue(block.body, key, value));
			else if (value !== undefined) model.insert(null, null, createBlockNode('Property', { body: setValue('', key, value) }));
		}
	});
}

/** A file's content for a step of the history: its text, its bytes, or undefined when there is no such file. */
type Content = string | Blob | undefined;

/** The files one action writes (each with what it held before), taken back together by one Ctrl+Z. */
interface Batch {
	beforeMap: Map<string, Promise<Content>>;
	/** Files written as bytes (a table's .xlsx): read back as bytes too. */
	binarySet: Set<string>;
	pending: Promise<unknown>[];
	/** The message with Undo when the action changed notes you can't see (several at once). */
	notice?: string;
	depth: number;
}

export interface NoteIndexOption {
	workspace: Workspace;
	formatOption(): FormatOption;
	newNoteText(): string;
	open(path: string, newTab: boolean): void;
	/** A step of the app's history (Ctrl+Z, in order with note edits and settings). */
	record?(key: string, undo: () => void, redo: () => void): void;
	forgetStep?(key: string): void;
	notify?(message: string, action?: { title: string; run: () => void }): void;
}

async function sameContent(left: Content, right: Content): Promise<boolean> {
	if (left === undefined || right === undefined) return left === right;
	if (typeof left === 'string' && typeof right === 'string') return left === right;
	const leftText = typeof left === 'string' ? left : await left.text();
	const rightText = typeof right === 'string' ? right : await right.text();
	if (typeof left !== 'string' && typeof right !== 'string') {
		if (left.size !== right.size) return false;
		const [a, b] = await Promise.all([left.arrayBuffer(), right.arrayBuffer()]);
		const x = new Uint8Array(a);
		const y = new Uint8Array(b);
		for (let index = 0; index < x.length; index++) if (x[index] !== y[index]) return false;
		return true;
	}
	return leftText === rightText;
}

export function createNoteIndex(option: NoteIndexOption): NoteIndex {
	const { workspace } = option;
	const cache = new Map<string, Parsed>();
	const listenerSet = new Set<() => void>();
	let timer: ReturnType<typeof setTimeout> | undefined;
	const notify = (): void => {
		clearTimeout(timer);
		timer = setTimeout(() => {
			for (const listener of [...listenerSet]) listener();
		}, 60);
	};
	// files changed, or an open note's text did (its Save state moves with every edit)
	workspace.subscribe((event) => {
		if (event === 'Tree' || event === 'Vault' || event === 'Save' || event === 'Rename') notify();
	});

	/** Notes not open in a tab that a block shows (`From`): their model, and the text last written. */
	const detachedMap = new Map<string, { model: NoteModel; written: string; writing: Promise<void> }>();

	const openModel = (path: string): NoteModel | undefined => workspace.openNoteList().find((note) => note.path === path && !note.external)?.model;

	/** A note's current text: its tab's when it is open, otherwise the vault's copy. */
	const textOf = (path: string): string | undefined => {
		const model = openModel(path);
		if (model) return model.serialize();
		return workspace.vault?.cachedText(path);
	};

	// ---------------------------------------------------------------- one Ctrl+Z for what an action writes

	let batch: Batch | undefined;
	let stepCount = 0;

	/** What a file holds now: the open tab's text, else the vault's (text or bytes), else undefined. */
	const contentOf = async (path: string, binary: boolean): Promise<Content> => {
		const model = openModel(path) ?? detachedMap.get(path)?.model;
		if (model) return model.serialize();
		const vault = workspace.vault;
		if (!vault?.has(path)) return undefined;
		return (binary ? vault.readBinary(path) : vault.read(path)).catch(() => undefined);
	};

	/** The batch the writes of this moment join: one action's writes start together and end as one step. */
	const batchNow = (): Batch => {
		if (batch) return batch;
		const made: Batch = { beforeMap: new Map(), binarySet: new Set(), pending: [], depth: 0 };
		batch = made;
		setTimeout(() => {
			if (batch === made && made.depth === 0) void finish(made);
		}, 0);
		return made;
	};

	/** Notes what a file holds before this action first writes it. */
	const remember = (into: Batch, path: string, binary = false, known?: Content): Promise<Content> => {
		if (binary) into.binarySet.add(path);
		let before = into.beforeMap.get(path);
		if (!before) {
			before = known !== undefined || !workspace.vault?.has(path) ? Promise.resolve(known) : contentOf(path, binary);
			into.beforeMap.set(path, before);
		}
		return before;
	};

	/** Puts a file back to `content` when it still holds `expected`; false when it changed since. */
	const restore = async (path: string, content: Content, expected: Content, binary: boolean): Promise<boolean> => {
		const vault = workspace.vault;
		if (!vault) return false;
		if (!(await sameContent(await contentOf(path, binary), expected))) return false;
		if (content === undefined) {
			// a note the action made: it goes (to the trash, as a delete does)
			await workspace.takeBack(path);
			return true;
		}
		const model = openModel(path);
		if (model && typeof content === 'string') {
			model.setText(content);
			return true;
		}
		const detached = detachedMap.get(path);
		if (detached && typeof content === 'string') {
			detached.model.setText(content);
			return true;
		}
		if (typeof content === 'string') await vault.write(path, content);
		else await vault.writeBinary(path, content);
		return true;
	};

	const finish = async (done: Batch): Promise<void> => {
		if (batch === done) batch = undefined;
		await Promise.allSettled(done.pending);
		const changeList: { path: string; before: Content; after: Content; binary: boolean }[] = [];
		for (const [path, beforePromise] of done.beforeMap) {
			const binary = done.binarySet.has(path);
			const before = await beforePromise;
			const after = await contentOf(path, binary);
			if (!(await sameContent(before, after))) changeList.push({ path, before, after, binary });
		}
		if (changeList.length === 0 || !option.record) return;
		const key = `Index:${++stepCount}`;
		const run = async (back: boolean): Promise<void> => {
			let skipped = 0;
			for (const change of back ? [...changeList].reverse() : changeList) {
				const ok = await restore(change.path, back ? change.before : change.after, back ? change.after : change.before, change.binary);
				if (!ok) skipped++;
			}
			notify();
			if (skipped) option.notify?.(tr`${skipped} of the files changed since; those were left as they are.`);
		};
		let undone = false;
		const undo = (): void => {
			if (undone) return;
			undone = true;
			void run(true);
		};
		option.record(key, undo, () => {
			undone = false;
			void run(false);
		});
		if (done.notice) option.notify?.(done.notice, { title: t('Undo'), run: () => (undo(), option.forgetStep?.(key)) });
	};

	/** Runs a write as part of the batch of this moment. */
	const inBatch = <T>(work: (into: Batch) => Promise<T>): Promise<T> => {
		const into = batchNow();
		const job = work(into);
		into.pending.push(job);
		return job;
	};

	/** The text each model a block shows (`From`) held last, so its first change in an action has a before. */
	const lastTextMap = new WeakMap<NoteModel, string>();
	const watchLinked = (path: string, model: NoteModel): void => {
		if (lastTextMap.has(model)) return;
		lastTextMap.set(model, model.serialize());
		model.subscribe((change) => {
			const before = lastTextMap.get(model);
			lastTextMap.set(model, model.serialize());
			// typed in its own tab: that tab's history has it. Changed by a block elsewhere: one step here
			if (change.origin !== 'Local' || workspace.note?.model === model) return;
			remember(batchNow(), path, false, before);
		});
	};

	const parsed = (path: string): Parsed | undefined => {
		const text = textOf(path);
		if (text === undefined) return undefined;
		const known = cache.get(path);
		if (known?.text === text) return known;
		const { property, tagList } = propertyOfText(text, option.formatOption());
		const entry = { text, property, tagList };
		cache.set(path, entry);
		return entry;
	};

	return {
		noteList() {
			const vault = workspace.vault;
			if (!vault) return [];
			const list: NoteSummary[] = [];
			const pathList = vault.noteList();
			for (const path of [...cache.keys()]) if (!pathList.includes(path)) cache.delete(path);
			for (const path of pathList) {
				const entry = parsed(path);
				if (entry) list.push({ path, name: stemOf(path), folder: parentPath(path), property: entry.property, tagList: entry.tagList });
			}
			return list;
		},
		pathOf(note) {
			return workspace.openNoteList().find((entry) => entry.model === note && !entry.external)?.path;
		},
		subscribe(listener) {
			listenerSet.add(listener);
			return () => listenerSet.delete(listener);
		},
		setProperty(path, change) {
			return inBatch(async (into) => {
				const model = openModel(path);
				if (model) {
					await remember(into, path, false, model.serialize());
					applyProperty(model, change);
					return;
				}
				const vault = workspace.vault;
				if (!vault?.has(path)) return;
				const text = await vault.read(path);
				await remember(into, path, false, text);
				const other = NoteModel.fromText(text, option.formatOption());
				applyProperty(other, change);
				await vault.write(path, other.serialize());
			});
		},
		async change(run, notice) {
			const into = batchNow();
			into.depth++;
			try {
				return await run();
			} finally {
				into.depth--;
				if (notice) into.notice = notice;
				if (into.depth === 0 && batch === into) await finish(into);
			}
		},
		createNote({ folder, name, property, body }) {
			return inBatch(async (into) => {
				const vault = workspace.vault;
				if (!vault) return undefined;
				const path = vault.uniquePath(folder, name.replace(/[<>:"/\\|?*]/g, ' ').trim() || 'Untitled');
				// made by this action: Ctrl+Z takes it away again
				into.beforeMap.set(path, Promise.resolve(undefined));
				const model = NoteModel.fromText(option.newNoteText(), option.formatOption());
				model.transact(() => {
					let after: string | null = null;
					if (property.size) {
						let propertyBody = '';
						for (const [key, value] of property) propertyBody = setValue(propertyBody, key, value);
						after = model.insert(null, null, createBlockNode('Property', { body: propertyBody }));
					}
					for (const node of body?.trim() ? model.parseFragment(body) : []) after = model.insert(null, after, node);
				});
				await vault.write(path, model.serialize());
				return path;
			});
		},
		trashNote(path) {
			return workspace.delete(path);
		},
		async modelOf(path) {
			const open = openModel(path);
			if (open) {
				detachedMap.delete(path);
				watchLinked(path, open);
				return open;
			}
			const vault = workspace.vault;
			if (!vault?.has(path)) return undefined;
			const text = await vault.read(path);
			const known = detachedMap.get(path);
			if (known && known.written === text) return known.model;
			// not open: a model of the file, each change written back at once (and one step of Ctrl+Z here)
			const model = NoteModel.fromText(text, option.formatOption());
			watchLinked(path, model);
			const entry = { model, written: text, writing: Promise.resolve() };
			model.subscribe(() => {
				if (detachedMap.get(path) !== entry) return;
				const next = model.serialize();
				if (next === entry.written) return;
				entry.written = next;
				entry.writing = entry.writing.then(() => vault.write(path, next)).catch(() => undefined);
			});
			detachedMap.set(path, entry);
			return model;
		},
		async readNote(path) {
			const text = textOf(path);
			if (text !== undefined) return text;
			const vault = workspace.vault;
			return vault?.has(path) ? vault.read(path) : undefined;
		},
		resolve(target, from) {
			return workspace.vault?.resolve(target, from);
		},
		findFile(source, from) {
			return workspace.vault?.findFile(source, from ?? '');
		},
		async readFile(path) {
			const vault = workspace.vault;
			return vault?.has(path) ? vault.readBinary(path).catch(() => undefined) : undefined;
		},
		writeFile(path, data) {
			return inBatch(async (into) => {
				const vault = workspace.vault;
				if (!vault) return;
				await remember(into, path, typeof data !== 'string');
				if (typeof data === 'string') await vault.write(path, data);
				else await vault.writeBinary(path, data);
			});
		},
		async createFile(folder, name, data) {
			const vault = workspace.vault;
			if (!vault) return undefined;
			return vault.addFile(folder, name, typeof data === 'string' ? new Blob([data], { type: 'text/plain' }) : data);
		},
		open(path, newTab = false) {
			option.open(path, newTab);
		},
	};
}
