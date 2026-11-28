// Reading a table for another block (TableData), loaded when a Plot or a Calendar first asks.

import { type BlockNode, type PropertyMap, parseNote } from '@octaether/core-format';
import { type NoteIndex, type RenderContext, type TableSnapshot, linkedBlock, linkedProperty, noteIndexExtension } from '@octaether/core-sdk';
import { isDataFileName, kindOf, readDataFile } from './data-file';
import { findTableNode, parseReference } from './reference';
import { readTable, snapshotOf } from './table';

async function findTable(context: RenderContext, reference: string): Promise<{ node: BlockNode; path: string | undefined } | undefined> {
	const parsed = parseReference(reference);
	if (!parsed) return undefined;
	const index = context.extension<NoteIndex>(noteIndexExtension);
	const here = index?.pathOf(context.note);
	if (!parsed.note) {
		const node = findTableNode(context.note.document.itemList, parsed);
		return node ? { node, path: here } : undefined;
	}
	const path = index?.resolve(parsed.note, here);
	if (!index || !path) return undefined;
	const text = await index.readNote(path);
	if (text === undefined) return undefined;
	const node = findTableNode(parseNote(text).itemList, parsed);
	return node ? { node, path } : undefined;
}

/** A data file's rows (`Table: Expense.csv`, `Data: Expense.csv`), found from the note at `from`. */
async function fileBody(index: NoteIndex | undefined, source: string, from: string | undefined, sheet: unknown): Promise<string | undefined> {
	const path = index?.findFile(source, from);
	if (!index || !path) return undefined;
	const sheetName = typeof sheet === 'string' && sheet.trim() ? sheet.trim() : typeof sheet === 'number' ? String(sheet) : undefined;
	try {
		return (await readDataFile(index, path, kindOf(source), sheetName)).body;
	} catch {
		return undefined;
	}
}

export async function readTableData(context: RenderContext, reference: string): Promise<TableSnapshot | undefined> {
	const index = context.extension<NoteIndex>(noteIndexExtension);
	const noteList = index?.noteList() ?? [];
	const found = await findTable(context, reference);
	if (!found) {
		// no table of that title: a data file of that name (Plot {Data: Expense.csv}), as it is
		if (!isDataFileName(reference)) return undefined;
		const body = await fileBody(index, reference.trim(), index?.pathOf(context.note), undefined);
		return body === undefined ? undefined : snapshotOf(readTable(new Map() as PropertyMap, body, noteList));
	}
	// a Table that shows one of another note (From): that one's rows, its own settings on top
	const from = found.node.property.get('From');
	if (typeof from === 'string' && from.trim()) {
		const linked = await linkedBlock(context, from, 'Table');
		const node = linked?.model.get(linked.key);
		if (!linked || !node) return undefined;
		return snapshotOf(readTable(linkedProperty(found.node.property, node.property), node.body, noteList, linked.path));
	}
	// a Table that shows a data file (Table: Expense.csv): the file's rows, the table's settings on top
	const file = found.node.property.get('File');
	if (typeof file === 'string' && file.trim()) {
		const body = await fileBody(index, file.trim(), found.path, found.node.property.get('Sheet'));
		return body === undefined ? undefined : snapshotOf(readTable(found.node.property, body, noteList, found.path));
	}
	return snapshotOf(readTable(found.node.property, found.node.body, noteList, found.path));
}
