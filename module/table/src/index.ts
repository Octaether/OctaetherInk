// Table module: data you type into like a spreadsheet, kept as CSV in the note, with column types,
// formulas, Filter, Sort, Group, a summary per column, and Board, Gallery, and List layouts; or the
// notes of a folder or tag as rows (`Source`), so a table works like a database. Plot and Calendar
// read tables through TableData. The view loads the first time a table shows.
//
//   Table {Title: Gym log, Column: {Calorie: {Unit: kcal, Summary: Average}}, Sort: {Date: Down}}:
//   	Date,Workout,Calorie
//   	2026-11-01,Legs,520

import { type BlockTypeDefinition, type ModuleDefinition, type NoteIndex, type TableData, escapeHtml, lazyRenderer, noteIndexExtension, t, tableDataExtension } from '@octaether/core-sdk';
import { findTableNode, parseReference } from './reference';

export { parseCsv, parsePasted, recordText, writeCsv, writeTsv } from './csv';
export { parseReference } from './reference';
export { renameTagInTable } from './table';


/** Reads tables for Plot and Calendar; the reading code loads when it is first asked for. */
const tableData: TableData = {
	read: (context, reference) => import('./data').then((module) => module.readTableData(context, reference)),
	watch(context, reference, listener) {
		const parsed = parseReference(reference);
		const cleanupList: (() => void)[] = [];
		// a table in this note: when it (or the structure around it) changes
		cleanupList.push(
			context.note.subscribe((change) => {
				if (!parsed || parsed.note) return;
				const node = findTableNode(context.note.document.itemList, parsed);
				if (change.structure || (node && change.changedKeySet.has(node.key))) listener();
			}),
		);
		// a table in another note, or a table of notes: whenever the vault changes
		const index = context.extension<NoteIndex>(noteIndexExtension);
		if (index) cleanupList.push(index.subscribe(listener));
		return () => {
			for (const cleanup of cleanupList) cleanup();
		};
	},
};

/** A small table in the table tokens, for the theme editor: its header, its lines, and every other row. */
function tableTokenSample(): string {
	const left = [12, 108, 188, 268];
	const top = [10, 38, 64, 90, 116, 142, 168];
	const widthList = [[58, 40, 24], [44, 46, 30], [66, 38, 20], [50, 44, 34]];
	const line = `${top
		.slice(1, -1)
		.map((y) => `M12 ${y}H268`)
		.join('')}M108 10V168M188 10V168`;
	return (
		'<svg viewBox="0 0 280 178" role="img">' +
		'<rect class="plain" x="12" y="10" width="256" height="158" fill="var(--oi-color-background)"/>' +
		'<rect data-token="Table.HeaderBackground" x="12" y="10" width="256" height="28" fill="var(--oi-table-header-background)"/>' +
		[1, 3].map((row) => `<rect data-token="Table.Stripe" x="12" y="${top[row + 1]}" width="256" height="26" fill="var(--oi-table-stripe)"/>`).join('') +
		// the row under the pointer, a selected cell, and the total row
		`<rect data-token="Table.Hover" x="12" y="${top[3]}" width="256" height="26" fill="var(--oi-table-hover)"/><rect data-token="Table.Hover" x="12" y="${top[3]}" width="256" height="26" fill="transparent"/>` +
		`<rect data-token="Table.Selected" x="188" y="${top[2]}" width="80" height="26" fill="var(--oi-table-selected)"/>` +
		`<rect data-token="Table.Footer" x="12" y="${top[5]}" width="256" height="26" fill="var(--oi-table-footer)"/><rect data-token="Table.Footer" x="12" y="${top[5]}" width="256" height="26" fill="transparent"/>` +
		`<text data-token="Table.Footer" x="258" y="${top[5]! + 17}" text-anchor="end" font-size="10.5" fill="var(--oi-color-text-muted)">${escapeHtml(t('Sum'))} 42</text>` +
		`<g data-token="Table.HeaderText" fill="var(--oi-table-header-text, var(--oi-color-text))" font-size="11" font-weight="600">${['Name', 'Date', 'Number'].map((word, index) => `<text x="${left[index]! + 10}" y="28">${escapeHtml(t(word))}</text>`).join('')}</g>` +
		`<g class="plain" fill="var(--oi-color-text-muted)" opacity="0.5">${widthList.map((row, rowIndex) => row.map((width, column) => `<rect x="${left[column]! + 10}" y="${top[rowIndex + 1]! + 10}" width="${width}" height="6" rx="3"/>`).join('')).join('')}</g>` +
		`<g data-token="Table.Border" fill="none"><rect x="12.5" y="10.5" width="255" height="157" stroke="var(--oi-table-border)"/><path d="${line}" stroke="var(--oi-table-border)"/><path d="${line}" stroke="transparent" stroke-width="8"/></g>` +
		'</svg>'
	);
}

const tableType: BlockTypeDefinition = {
	name: 'Table',
	// its parts a theme's CSS may name (Hook 1)
	hookList: [
		{ selector: '.oi-table-grid', explain: 'The grid of the Table layout' },
		{ selector: '.oi-table-grid th', explain: 'A column’s header' },
		{ selector: '.oi-table-grid td', explain: 'A cell; [data-type="Number"] for a kind of column' },
		{ selector: '.oi-table-footer', explain: 'The summary row' },
		{ selector: '.oi-table-chip', explain: 'A chip in the bar (Filter, Sort, Group)' },
		{ selector: '.oi-source-chip', explain: 'A folder or tag its notes come from' },
		{ selector: '.oi-table-card', explain: 'A card of the Board and Gallery layouts' },
		{ selector: '.oi-table-lane', explain: 'A lane of the Board layout' },
	],
	content: 'Raw',
	guide: () => import('./guide').then((module) => module.tableGuide),
	render: lazyRenderer(() => import('./view').then((module) => module.tableRenderer)),
	edit: { kind: 'Structured' },
	// Table: Data/Gym.csv shows (and edits) a data file
	argument: 'File',
	// a theme can redraw tables: the header, the lines, every other row
	token: {
		'Table.HeaderBackground': { Light: '#f1efea', Dark: '#2a2927', title: 'Header' },
		'Table.Border': { Light: 'var(--oi-color-border)', Dark: 'var(--oi-color-border)', title: 'Border' },
		'Table.Stripe': { Light: 'transparent', Dark: 'transparent', title: 'Every other row' },
		'Table.HeaderText': { Light: 'inherit', Dark: 'inherit', title: 'Header text' },
		'Table.Hover': { Light: 'transparent', Dark: 'transparent', title: 'Row under the pointer' },
		'Table.Selected': { Light: 'var(--oi-color-accent-soft)', Dark: 'var(--oi-color-accent-soft)', title: 'Selected cell' },
		'Table.Footer': { Light: 'transparent', Dark: 'transparent', title: 'Total row' },
	},
	tokenSample: tableTokenSample,
	frameClassList: () => ['oi-table-frame'],
	fillPage: true,
	templateList: [
		{ title: 'Table', icon: '▦', source: 'Table:\n\tName,Date,Number\n\t,,', keywordList: ['table', 'spreadsheet', 'csv', 'data', 'database', 'grid'], explain: 'Rows and columns you type into, like a spreadsheet' },
		{
			title: 'Gym log',
			icon: '▦',
			source:
				'Table {Title: Gym log, Column: {Calorie: {Unit: kcal, Summary: Average}, Weight: {Unit: kg, Summary: Average}}, Sort: {Date: Down}}:\n\tDate,Workout,Calorie,Weight\n\t2026-11-02,Legs,520,72.4\n\t2026-11-04,Push,410,72.1\n\t2026-11-06,Pull,450,71.9',
			keywordList: ['gym', 'workout', 'fitness', 'calorie', 'weight', 'tracker', 'log'],
			explain: 'Workouts, calories, and weight, with averages',
		},
		{
			title: 'Expense',
			icon: '▦',
			source:
				'Table {Title: Spending, Column: {Amount: {Unit: $, Summary: Sum}}, Group: {Date: Month}}:\n\tDate,Item,Category,Amount\n\t2026-11-01,Groceries,Food,54.20\n\t2026-11-03,Bus pass,Transport,30\n\t2026-11-05,Coffee,Food,4.50',
			keywordList: ['expense', 'money', 'budget', 'finance', 'spending', 'shopping'],
			explain: 'Spending by month, with totals',
		},
		{
			title: 'Reading list',
			icon: '▦',
			source: 'Table {Show: Board, Column: {Status: {Type: Tag, Tag: [To read, Reading, Done]}}}:\n\tTitle,Author,Status\n\tThe Art of Problem Solving,Paul Zeitz,Reading\n\tPrinciples of Chemistry,Mendeleev,To read',
			keywordList: ['reading', 'books', 'kanban', 'board', 'status'],
			explain: 'Cards in lanes by status',
		},
	],
	plainText: (block) => block.body,
};

export const tableModule: ModuleDefinition = {
	kind: 'Module',
	name: 'Table',
	publisher: 'Octaether',
	language: { 'zh-Hans': () => import('./language/zh-Hans').then((module) => module.default) },
	version: '1.4.0',
	title: 'Table',
	explain:
		'Tables you type into like a spreadsheet, kept as CSV in the note: column types, formulas, filters, sorting, groups (by month, by week), a summary per column, Analyze, and Board, Gallery, and List layouts. With Source, the notes of a folder or tag are the rows. Plot and Calendar can show a table.',
	provide: ['TableData'],
	use: ['NoteIndex', 'Menu'],
	settingList: [
		{ id: 'Table.MaxRow', title: 'Rows shown', type: 'Number', default: 100, explain: 'How many rows a table shows before “Show all”.' },
	],
	blockTypeList: [tableType],
	activate(host) {
		return host.registerExtension(tableDataExtension, tableData);
	},
};
