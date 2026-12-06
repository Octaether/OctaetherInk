// The note on screen and what is selected in it, for a plugin that writes there later (the AI's answer).

import { serializeNode } from '@octaether/core-format';
import { insertTemplate } from '@octaether/core-edit';
import { RenderHost } from '@octaether/core-render';
import { type NoteEditor, type NoteScope, type NoteTarget, noteEditorExtension } from '@octaether/core-sdk';
import { stemOf } from '@octaether/core-vault';
import { NoteModel } from '@octaether/core-model';
import type { AppContext } from './app-context';

export function installNoteTarget(app: AppContext) {
	const { registry, themeRegistry } = app;
	// ---------------------------------------------------------------- the note on screen, for plugins that write into it (AI)

	/** A block with what it holds, as OI text at level 0. */
	function blockText(note: NoteModel, key: string): string {
		const node = note.get(key)!;
		return serializeNode(node, registry.formatOption())
			.map((line) => line.replace(new RegExp(`^\\t{${node.level}}`), ''))
			.join('\n');
	}

	/** A note's text in two parts: the app's `---` header, and its blocks. */
	function splitHeader(note: NoteModel): { head: string; body: string } {
		const text = note.serialize();
		const match = note.document.front ? /^﻿?---\r?\n(?:[\s\S]*?\r?\n)?---[ \t]*(?:\r?\n|$)/.exec(text) : null;
		return match ? { head: match[0], body: text.slice(match[0].length) } : { head: '', body: text };
	}

	/**
	 * The note on screen and what is selected in it, for a plugin that writes there later (the AI's
	 * answer comes after a while): highlighted characters in the block being edited (or in the Source
	 * view), a selected block, or the whole note. `apply` checks that the place is still what it was.
	 */
	function captureNote(): NoteTarget | undefined {
		const open = app.workspace.note;
		if (!open || app.graphShown()) return undefined;
		const note = open.model;
		const name = stemOf(open.path);
		const alive = (): boolean => app.workspace.note?.model === note;
		const clean = (source: string): string => source.replace(/\r\n/g, '\n').replace(/^(?:[ \t]*\n)+/, '').replace(/\s+$/, '');
		const show = (key: string | undefined): void => {
			if (!key || app.viewMode === 'Source') return;
			app.session.select(key);
			app.host.frameOf(key)?.scrollIntoView({ block: 'nearest' });
		};
		const replaceNote = (text: string): boolean => {
			app.session.close();
			const { head } = splitHeader(note);
			note.setText(`${head}${head ? '\n' : ''}${text}\n`);
			return true;
		};

		// the Source view: the selection is characters of the note's text
		if (app.viewMode === 'Source' && app.sourceEditor) {
			app.sourceEditor.flush();
			const { start, end } = app.sourceEditor.selection();
			const value = app.sourceEditor.text();
			const make = (scope: NoteScope): NoteTarget => ({
				name,
				text: splitHeader(note).body,
				scope,
				selection: scope === 'Text' ? value.slice(start, end) : '',
				apply(source, where) {
					const text = clean(source);
					if (!alive() || text === '') return false;
					if (scope === 'Note') {
						if (where === 'Replace') return replaceNote(text);
						insertTemplate(note, null, note.document.itemList.at(-1)?.key ?? null, text);
						return true;
					}
					const now = note.serialize();
					if (now.slice(start, end) !== value.slice(start, end)) return false;
					if (where === 'Replace') {
						note.setText(now.slice(0, start) + text + now.slice(end));
						return true;
					}
					// under the block the selection ends in: past the indented lines that still belong to it
					const lineList = now.split('\n');
					let at = now.slice(0, end).split('\n').length;
					for (;;) {
						let look = at;
						while (look < lineList.length && lineList[look]!.trim() === '') look++;
						if (look < lineList.length && /^(?:\t| {4})/.test(lineList[look]!)) at = look + 1;
						else break;
					}
					const before = lineList.slice(0, at);
					const after = lineList.slice(at);
					while (before.length > 0 && before.at(-1)!.trim() === '') before.pop();
					while (after.length > 0 && after[0]!.trim() === '') after.shift();
					note.setText([...before, '', ...text.split('\n'), '', ...after].join('\n').replace(/\n*$/, '\n'));
					return true;
				},
				whole: () => make('Note'),
			});
			return make(start !== end ? 'Text' : 'Note');
		}

		const range = app.session.textRange();
		const editingKey = app.session.editingKey();
		const area = app.session.activeField();
		const selectedKey = range?.source === 'View' ? range.key : app.session.selected();
		let scope: NoteScope = 'Note';
		let key = editingKey;
		let selection = '';
		if (area && editingKey && range?.source === 'Editor' && range.start !== range.end) {
			scope = 'Text';
			selection = area.value.slice(range.start, range.end);
		} else if (!editingKey && selectedKey && note.get(selectedKey)) {
			scope = 'Block';
			key = selectedKey;
			selection = blockText(note, selectedKey);
		}
		const start = range?.start ?? 0;
		const end = range?.end ?? 0;
		const type = key ? note.get(key)?.type : undefined;
		/** Under a block; when closing its editor dropped it (an empty line), where it was. */
		const insertUnder = (anchor: string | undefined, text: string): boolean => {
			const node = anchor === undefined ? undefined : note.get(anchor);
			const place = node && note.placeOf(node.key);
			const above = place ? (place.list[place.index - 1]?.key ?? null) : (note.document.itemList.at(-1)?.key ?? null);
			// an empty line being written in: the answer takes its place, with the space above it
			const blank = node?.type === 'Text' && node.implicit && node.body.trim() === '' && node.childList.length === 0 ? node.key : undefined;
			if (!blank) app.session.close();
			let made: string | undefined;
			note.transact(() => {
				made = insertTemplate(note, place?.parentKey ?? null, node && note.get(node.key) ? node.key : above, text)[0];
				if (!blank) return;
				if (made) note.setSpace(made, note.spaceOf(blank));
				note.delete(blank);
			});
			if (blank) app.session.close();
			show(made);
			return true;
		};
		const make = (made: NoteScope): NoteTarget => ({
			name,
			text: splitHeader(note).body,
			scope: made,
			selection: made === 'Note' ? '' : selection,
			...(type && made !== 'Note' ? { type } : {}),
			apply(source, where) {
				const text = clean(source);
				if (!alive() || text === '' || app.viewMode === 'Source') return false;
				if (app.viewMode === 'Read') app.setView('Edit');
				if (made === 'Note') return where === 'Replace' ? replaceNote(text) : insertUnder(key, text);
				if (!key || !note.get(key)) return false;
				if (where === 'After') return insertUnder(key, text);
				if (made === 'Text') {
					// as if typed over the selection in the block's editor, which must still hold it
					if (app.session.editingKey() !== key) app.session.edit(key);
					if (app.session.activeField()?.value.slice(start, end) !== selection) return false;
					app.session.replace(key, (value) => ({ text: value.slice(0, start) + text + value.slice(end), start, end: start + text.length }));
					return true;
				}
				if (blockText(note, key) !== selection) return false;
				app.session.close();
				app.session.select(undefined);
				const { parentKey } = note.placeOf(key);
				const keyList: string[] = [];
				const old = key;
				note.transact(() => {
					let after = old;
					for (const node of note.parseFragment(text)) keyList.push((after = note.insert(parentKey, after, node)));
					note.delete(old);
				});
				show(keyList[0]);
				return true;
			},
			whole: () => make('Note'),
		});
		return make(scope);
	}

	registry.registerExtension(noteEditorExtension, {
		capture: captureNote,
		preview(target) {
			// a note of its own, drawn by the same modules and theme, that nothing can edit
			const previewModel = NoteModel.fromText('', registry.formatOption());
			const previewHost = new RenderHost(target, registry, themeRegistry);
			previewHost.setReadOnly(true);
			previewHost.mount(previewModel);
			return {
				update: (source) => previewModel.setText(source.trim() === '' ? '' : `${source.replace(/\s+$/, '')}\n`),
				destroy: () => previewHost.destroy(),
			};
		},
	} satisfies NoteEditor);
}
