// A table's data file (Table: Data/Gym.csv): its rows read as the CSV a table in the note keeps. Used
// by the table that shows it, and by a Plot or a Calendar that reads that table (or names the file).

import type { NoteIndex } from '@octaether/core-sdk';
import { parseCsv, recordText } from './csv';
import { type SheetGrid, type Workbook, readWorkbook, sheetGrid } from './xlsx';

export type DataKind = 'Csv' | 'Tsv' | 'Xlsx';

export const kindOf = (source: string): DataKind => (/\.xlsx$/i.test(source) ? 'Xlsx' : /\.tsv$/i.test(source) ? 'Tsv' : 'Csv');

/** A name that is a data file's (`Expense.csv`, `Money.xlsx`), not a table's title. */
export const isDataFileName = (text: string): boolean => /\.(?:csv|tsv|xlsx)$/i.test(text.trim());

/** A data file's rows as CSV text (a sheet of a workbook: the one named, or the first). */
export async function readDataFile(index: NoteIndex, path: string, kind: DataKind, sheet: string | undefined): Promise<{ body: string; crlf: boolean; book?: Workbook; grid?: SheetGrid }> {
	const blob = await index.readFile(path);
	if (!blob) throw new Error('the file can’t be read');
	if (kind === 'Xlsx') {
		const book = await readWorkbook(new Uint8Array(await blob.arrayBuffer()));
		const grid = await sheetGrid(book, sheet);
		if (!grid) throw new Error('the workbook has no sheet');
		// an empty row stays a row (a blank line would be skipped, and the rows below would move up)
		return { body: grid.rowList.map((row) => recordText(row) || ',').join('\n'), crlf: false, book, grid };
	}
	const text = (await blob.text()).replace(/^﻿/, '');
	const crlf = text.includes('\r\n');
	const clean = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '');
	if (kind === 'Tsv') return { body: parseCsv(clean, '\t').map((record) => recordText(record.cellList) || ',').join('\n'), crlf };
	return { body: clean, crlf };
}
