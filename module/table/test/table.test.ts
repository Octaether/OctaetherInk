// @vitest-environment happy-dom
import { NoteModel } from '@octaether/core-model';
import { Registry, RenderHost, ThemeRegistry } from '@octaether/core-render';
import { type MenuEntry, type NoteIndex, type NoteSummary, type TableData, colorPickerExtension, menuExtension, noteIndexExtension, tableDataExtension, tagExtension } from '@octaether/core-sdk';
import { textModule } from '@octaether/module-text';
import { afterEach, describe, expect, it } from 'vitest';
import { parseCsv, parsePasted, recordText, tableModule, writeCsv, writeTsv } from '../src';
import { formatValue, guessType, numberOf, readTable, renameTagInTable, setCell, snapshotOf, summarize, tagListOf, tagText, viewOf } from '../src/table';
import { withColumnSetting, writtenOffset } from '../src/view';

const property = (text: string): Map<string, unknown> => NoteModel.fromText(`Table ${text}:\n\ta\n`).document.itemList[0]!.property;

describe('CSV', () => {
	it('reads quotes, commas, line breaks, and spaces around cells', () => {
		const recordList = parseCsv('Name, Note\n"Smith, J", "said ""hi"""\n"two\nlines",x\n\nlast');
		expect(recordList.map((record) => record.cellList)).toEqual([['Name', 'Note'], ['Smith, J', 'said "hi"'], ['two\nlines', 'x'], ['last']]);
	});

	it('writes untouched rows back exactly as they were', () => {
		const body = 'Date ,  Workout\n2026-11-01,  Legs\n2026-11-02,Push';
		const model = readTable(new Map(), body);
		const next = setCell(model, 2, 1, 'Pull, light');
		expect(next).toBe('Date ,  Workout\n2026-11-01,  Legs\n2026-11-02,"Pull, light"');
		expect(writeCsv(parseCsv(body))).toBe(body);
	});

	it('reads what a spreadsheet copies (tab-separated) and writes it back', () => {
		expect(parsePasted('a\tb\n1\t2\n')).toEqual([['a', 'b'], ['1', '2']]);
		expect(parsePasted('a,b\n1,2')).toEqual([['a', 'b'], ['1', '2']]);
		expect(writeTsv([['x', 'y\tz']])).toBe('x\t"y\tz"');
	});
});

describe('columns', () => {
	it('guesses types from the values', () => {
		expect(guessType(['1', '2.5', '$1,200'])).toBe('Number');
		expect(guessType(['2026-11-01', ''])).toBe('Date');
		expect(guessType(['2026-11-01 09:00'])).toBe('DateTime');
		expect(guessType(['True', 'false'])).toBe('Checkbox');
		expect(guessType(['Legs', 'Push', 'Legs', 'Push', 'Legs'])).toBe('Tag');
		expect(guessType(['Hello there', 'Something else'])).toBe('Text');
		expect(numberOf('$1,200.50')).toBe(1200.5);
		expect(numberOf('15%')).toBe(0.15);
		expect(numberOf('72.4 kg')).toBe(72.4);
		expect(numberOf('-3.5')).toBe(-3.5);
		expect(numberOf('€ 5')).toBe(5);
		// a digit among words is text, not a number (a cell with $x^2$ in it stays text)
		expect(numberOf('plain with $x^2$ here')).toBeUndefined();
		expect(numberOf('Room 12 upstairs')).toBeUndefined();
		expect(guessType(['plain with $x^2$ here'])).toBe('Text');
	});

	it('shows units, currency, and dates', () => {
		const model = readTable(property('{Column: {Calorie: {Unit: kcal}, Amount: {Unit: $}}}') as never, 'Date,Calorie,Amount\n2026-11-04,1200,3.5');
		const [date, calorie, amount] = model.columnList;
		const { valueOf, rowList } = viewOf(model);
		const valueList = valueOf(rowList[0]!);
		expect(formatValue(date!, valueList[0])).toBe('Nov 4, 2026');
		expect(formatValue(calorie!, valueList[1])).toBe('1,200 kcal');
		expect(formatValue(amount!, valueList[2])).toBe('$3.50');
	});
});

describe('formulas, filters, sorting, groups, and summaries', () => {
	const body = 'Date,Workout,Calorie,Burned\n2026-11-01,Legs,2100,520\n2026-11-03,Push,1980,410\n2026-11-20,Legs,2200,\n2026-10-30,Pull,1900,300';

	it('works out formula columns, empty numbers counting as 0', () => {
		const model = readTable(property('{Column: {Net: {Formula: "Calorie - Burned"}}}') as never, body);
		expect(model.columnList.map((column) => column.name)).toEqual(['Date', 'Workout', 'Calorie', 'Burned', 'Net']);
		const { rowList, valueOf } = viewOf(model);
		expect(rowList.map((row) => valueOf(row)[4])).toEqual([1580, 1570, 2200, 1600]);
	});

	it('filters and sorts', () => {
		const model = readTable(property('{Filter: "Calorie > 1950 and Workout = Legs", Sort: {Calorie: Down}}') as never, body);
		const { rowList, valueOf } = viewOf(model);
		expect(rowList.map((row) => valueOf(row)[2])).toEqual([2200, 2100]);
	});

	it('groups dates by month, newest last', () => {
		const model = readTable(property('{Group: {Date: Month}}') as never, body);
		const { groupList } = viewOf(model);
		expect(groupList!.map((group) => `${group.label}: ${group.rowList.length}`)).toEqual(['October 2026: 1', 'November 2026: 3']);
	});

	it('summarizes a column', () => {
		const model = readTable(new Map(), body);
		const { rowList, valueOf } = viewOf(model);
		const calorie = rowList.map((row) => valueOf(row)[2]);
		expect(summarize('Sum', calorie)).toBe(8180);
		expect(summarize('Average', calorie)).toBe(2045);
		expect(summarize('Median', calorie)).toBe(2040);
		expect(summarize('Empty', rowList.map((row) => valueOf(row)[3]))).toBe(1);
		expect(summarize('Unique', rowList.map((row) => valueOf(row)[1]))).toBe(3);
	});

	it('gives Plot and Calendar typed columns after the filter', () => {
		const snapshot = snapshotOf(readTable(property('{Filter: "Workout = Legs"}') as never, body));
		expect(snapshot.rowCount).toBe(2);
		expect(snapshot.columnList[0]).toMatchObject({ name: 'Date', type: 'Date' });
		expect(snapshot.columnList[2]!.valueList).toEqual([2100, 2200]);
	});
});

describe('tables of notes', () => {
	it('lists the notes of a folder or tag, with their properties as columns', () => {
		const noteList: NoteSummary[] = [
			{ path: 'Gym/Monday.oi', name: 'Monday', folder: 'Gym', property: new Map<string, never>([['Calorie', 500 as never], ['Tag', ['Gym'] as never]]), tagList: ['Gym'] },
			{ path: 'Gym/Wednesday.oi', name: 'Wednesday', folder: 'Gym', property: new Map([['Calorie', 450 as never]]), tagList: [] },
			{ path: 'Other.oi', name: 'Other', folder: '', property: new Map(), tagList: ['Gym'] },
		];
		const folder = readTable(new Map([['Source', 'Gym/']]), '', noteList);
		expect(folder.kind).toBe('Note');
		expect(folder.columnList.map((column) => `${column.name}:${column.type}`)).toEqual(['Name:Link', 'Calorie:Number', 'Tag:Text']);
		expect(folder.rowList.map((row) => row.path)).toEqual(['Gym/Monday.oi', 'Gym/Wednesday.oi']);
		expect(readTable(new Map([['Source', 'tag:Gym']]), '', noteList).rowList.map((row) => row.path)).toEqual(['Gym/Monday.oi', 'Other.oi']);
	});
});

describe('the Column setting', () => {
	it('changes one setting of one column', () => {
		const map = withColumnSetting(undefined, 'Calorie', 'Unit', 'kcal')!;
		expect(map.get('Calorie')).toEqual(new Map([['Unit', 'kcal']]));
		expect(withColumnSetting(map, 'Calorie', 'Unit', undefined)).toBeUndefined();
	});
});

describe('the Table block', () => {
	afterEach(() => {
		document.body.innerHTML = '';
	});

	async function mount(text: string) {
		document.body.innerHTML = '<div id="note"></div>';
		const registry = new Registry();
		registry.add(textModule, true);
		registry.add(tableModule, true);
		const menuList: MenuEntry[][] = [];
		registry.registerExtension(menuExtension, { open: ({ itemList }: { itemList: MenuEntry[] }) => menuList.push(itemList), close: () => undefined, prompt: async () => undefined });
		registry.attach({ registerCommand: () => () => undefined, registerTheme: () => () => undefined, setting: () => undefined, theme: () => ({ name: 'Light', mode: 'Light', token: {} }), applyTheme: () => undefined, themeList: () => [] });
		const model = NoteModel.fromText(text, registry.formatOption());
		const host = new RenderHost(document.getElementById('note')!, registry, new ThemeRegistry());
		host.mount(model);
		// the view loads on first use
		for (let tries = 0; tries < 50 && !document.querySelector('.oi-table'); tries++) await new Promise((resolve) => setTimeout(resolve, 10));
		return { model, registry, menuList, root: document.querySelector<HTMLElement>('.oi-table')! };
	}

	const pointer = (element: Element, type: string): void => {
		element.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, buttons: 1, pointerId: 1 }));
	};

	it('draws a grid with typed cells and a summary', async () => {
		const { root } = await mount('Table {Column: {Calorie: {Summary: Sum, Unit: kcal}}}:\n\tDate,Workout,Calorie\n\t2026-11-01,Legs,500\n\t2026-11-02,Push,400\n');
		expect([...root.querySelectorAll('th .oi-table-name')].map((element) => element.textContent)).toEqual(['Date', 'Workout', 'Calorie']);
		expect(root.querySelector('td[data-row="0"][data-column="2"]')!.textContent).toBe('500 kcal');
		expect(root.querySelector('.oi-table-footer')!.textContent).toContain('900 kcal');
	});

	it('writes a typed cell into the CSV, and Enter moves down', async () => {
		const { model, root } = await mount('Table:\n\tName,Number\n\ta,1\n\tb,2\n');
		const cell = root.querySelector('td[data-row="0"][data-column="1"]')!;
		pointer(cell, 'pointerdown');
		pointer(cell, 'pointerup');
		// a click picks the cell; a second one types in it
		pointer(cell, 'pointerdown');
		pointer(cell, 'pointerup');
		const input = root.querySelector<HTMLInputElement>('input[data-field="cell"]')!;
		input.value = '42';
		input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
		expect(model.document.itemList[0]!.body).toBe('Name,Number\na,42\nb,2');
		// the editor moved to the next row
		expect(document.querySelector('td.oi-table-editing')?.getAttribute('data-row')).toBe('1');
	});

	it('adds an empty row with New, and opens its first cell for typing', async () => {
		const { model, root } = await mount('Table:\n\tName,Number\n\ta,1\n');
		(root.querySelector('[data-action="AddRow"]') as HTMLElement).click();
		expect(model.document.itemList[0]!.body).toBe('Name,Number\na,1\n,');
		const after = document.querySelector('.oi-table')!;
		expect(after.querySelectorAll('td[data-column="0"]').length).toBe(2);
		expect(document.querySelector('td.oi-table-editing')?.getAttribute('data-row')).toBe('1');
		// a one-column table keeps its empty row too
		expect(recordText([''])).toBe('""');
		expect(parseCsv('Name\n""').length).toBe(2);
	});

	it('pastes a block from a spreadsheet at the selected cell, growing the table', async () => {
		const { model, root } = await mount('Table:\n\tName,Number\n\ta,1\n');
		const cell = root.querySelector('td[data-row="0"][data-column="0"]')!;
		pointer(cell, 'pointerdown');
		const event = new Event('paste', { bubbles: true }) as ClipboardEvent;
		Object.defineProperty(event, 'clipboardData', { value: { getData: () => 'x\t7\ny\t8\n' } });
		cell.dispatchEvent(event);
		expect(model.document.itemList[0]!.body).toBe('Name,Number\nx,7\ny,8');
	});

	it('opens a column menu that sorts', async () => {
		const { model, root, menuList } = await mount('Table:\n\tName,Number\n\ta,1\n\tb,2\n');
		// a click picks the column, a second one opens its menu
		(root.querySelector('[data-action="Header"][data-column="1"]') as HTMLElement).click();
		expect(menuList).toHaveLength(0);
		(root.querySelector('[data-action="Header"][data-column="1"]') as HTMLElement).click();
		const sort = menuList[0]!.find((item) => item.title === 'Sort descending')!;
		sort.run!();
		expect(model.document.itemList[0]!.property.get('Sort')).toEqual(new Map([['Number', 'Down']]));
		const root2 = document.querySelector('.oi-table')!;
		expect([...root2.querySelectorAll('td[data-column="0"]')].map((element) => element.textContent)).toEqual(['b', 'a']);
	});

	it('duplicates a row with the same name (no "(1)")', async () => {
		const { model, root, menuList } = await mount('Table:\n\tName,Number\n\tRun,1\n');
		(root.querySelector('[data-action="RowHandle"]') as HTMLElement).click();
		(root.querySelector('[data-action="RowHandle"]') as HTMLElement).click();
		menuList[0]!.find((item) => item.title === 'Duplicate the row')!.run!();
		expect(model.document.itemList[0]!.body).toBe('Name,Number\nRun,1\nRun,1');
	});

	it('picks a cell with a click, and a click on it again types there, the caret where it was clicked', async () => {
		const { root } = await mount('Table:\n\tName,Number\n\tapple,1\n');
		const cell = (): HTMLElement => document.querySelector<HTMLElement>('.oi-table td[data-row="0"][data-column="0"]')!;
		pointer(cell(), 'pointerdown');
		pointer(cell(), 'pointerup');
		expect(root.querySelector('input[data-field="cell"]')).toBeNull();
		expect(cell().classList.contains('oi-table-active')).toBe(true);
		// its text lights as it is pointed at (the app's character highlight), and says where a click lands
		expect(cell().hasAttribute('data-oi-text')).toBe(true);
		const text = cell().querySelector('.oi-table-text')!.firstChild!;
		const withRange = document as unknown as { caretRangeFromPoint?: () => { startContainer: Node; startOffset: number } };
		withRange.caretRangeFromPoint = () => ({ startContainer: text, startOffset: 3 });
		try {
			pointer(cell(), 'pointerdown');
			pointer(cell(), 'pointerup');
		} finally {
			delete withRange.caretRangeFromPoint;
		}
		const input = document.querySelector<HTMLInputElement>('.oi-table input[data-field="cell"]')!;
		expect(input.value).toBe('apple');
		expect([input.selectionStart, input.selectionEnd]).toEqual([3, 3]);
	});

	it('picks whole rows by their handles and whole columns by their headers; Delete takes them out, one undo step each', async () => {
		const { model, root } = await mount('Table:\n\tName,Number,Note\n\ta,1,x\n\tb,2,y\n\tc,3,z\n');
		const body = (): string => model.document.itemList[0]!.body;
		const handle = (row: number): HTMLElement => document.querySelector<HTMLElement>(`.oi-table [data-action="RowHandle"][data-row="${row}"]`)!;
		handle(0).click();
		handle(1).dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
		expect([...document.querySelectorAll('.oi-table tbody tr.oi-table-line-selected')].map((row) => row.getAttribute('data-row'))).toEqual(['0', '1']);
		expect(document.querySelector('.oi-table-status')!.textContent).toContain('2 rows');
		root.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
		expect(body()).toBe('Name,Number,Note\nc,3,z');
		model.undo();
		expect(body()).toBe('Name,Number,Note\na,1,x\nb,2,y\nc,3,z');
		const head = (column: number): HTMLElement => document.querySelector<HTMLElement>(`.oi-table [data-action="Header"][data-column="${column}"]`)!;
		head(1).click();
		head(2).dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
		expect([...document.querySelectorAll('.oi-table thead th.oi-table-line-selected')].map((cell) => cell.getAttribute('data-column'))).toEqual(['1', '2']);
		document.querySelector('.oi-table')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true }));
		expect(body()).toBe('Name\na\nb\nc');
		model.undo();
		// a range of cells is emptied, not taken out
		const cell = document.querySelector('.oi-table td[data-row="1"][data-column="1"]')!;
		pointer(cell, 'pointerdown');
		pointer(cell, 'pointerup');
		document.querySelector('.oi-table')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
		expect(body()).toBe('Name,Number,Note\na,1,x\nb,,y\nc,3,z');
	});

	it('opens the menu for what is picked on a right-click: rows to insert, copy, or take out', async () => {
		const { model, menuList } = await mount('Table:\n\tName,Number\n\ta,1\n\tb,2\n\tc,3\n');
		const handle = (row: number): HTMLElement => document.querySelector<HTMLElement>(`.oi-table [data-action="RowHandle"][data-row="${row}"]`)!;
		handle(1).click();
		handle(2).dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
		document.querySelector('.oi-table td[data-row="2"][data-column="0"]')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 5, clientY: 5 }));
		const titleList = menuList.at(-1)!.map((item) => item.title);
		expect(titleList).toEqual(expect.arrayContaining(['Clear 4 cells', 'Insert 2 rows above', 'Insert 2 rows below', 'Duplicate 2 rows', 'Delete 2 rows', 'Delete 2 columns']));
		menuList.at(-1)!.find((item) => item.title === 'Insert 2 rows above')!.run!();
		expect(model.document.itemList[0]!.body).toBe('Name,Number\na,1\n,\n,\nb,2\nc,3');
	});

	it('shows a Board with lanes by a Choice column, and the view choice is saved', async () => {
		const { model, root } = await mount('Table {Column: {Status: {Type: Choice, Choice: [To do, Done]}}}:\n\tTask,Status\n\tWash,To do\n\tCook,Done\n');
		(root.querySelector('[data-show="Board"]') as HTMLElement).click();
		expect(model.document.itemList[0]!.property.get('Show')).toBe('Board');
		const lane = [...document.querySelectorAll<HTMLElement>('.oi-table-lane')].map((element) => `${element.dataset.lane}:${element.querySelectorAll('.oi-table-card').length}`);
		expect(lane).toEqual(['To do:1', 'Done:1']);
	});

	it('reads tables for other blocks by their title', async () => {
		const { registry, model } = await mount('Table {Title: Gym log}:\n\tDate,Weight\n\t2026-11-01,72\n\t2026-11-02,71.5\n');
		const data = registry.extension<TableData>(tableDataExtension)!;
		const context = { note: model, extension: (name: string) => registry.extension(name) } as never;
		const snapshot = await data.read(context, 'gym LOG');
		expect(snapshot?.columnList[1]!.valueList).toEqual([72, 71.5]);
		expect(await data.read(context, 'None')).toBeUndefined();
	});
});

describe('tables in files and in other notes', () => {
	afterEach(() => {
		document.body.innerHTML = '';
	});

	async function mountWith(text: string, fileMap: Record<string, string>, other?: NoteModel) {
		document.body.innerHTML = '<div id="note"></div>';
		const registry = new Registry();
		registry.add(textModule, true);
		registry.add(tableModule, true);
		const menuList: MenuEntry[][] = [];
		registry.registerExtension(menuExtension, { open: ({ itemList }: { itemList: MenuEntry[] }) => menuList.push(itemList), close: () => undefined, prompt: async () => undefined });
		const written: Record<string, string> = {};
		const index: Partial<NoteIndex> = {
			noteList: () => [],
			pathOf: () => 'Log.oi',
			subscribe: () => () => undefined,
			resolve: (target) => (target === 'Gym' ? 'Gym.oi' : undefined),
			modelOf: async (path) => (path === 'Gym.oi' ? other : undefined),
			findFile: (source) => (source in fileMap ? source : undefined),
			readFile: async (path) => new Blob([fileMap[path] ?? '']),
			writeFile: async (path, data) => {
				written[path] = typeof data === 'string' ? data : await data.text();
			},
			createFile: async (folder, name, data) => {
				written[name] = String(data);
				return name;
			},
		};
		registry.registerExtension(noteIndexExtension, index);
		registry.attach({ registerCommand: () => () => undefined, registerTheme: () => () => undefined, setting: () => undefined, theme: () => ({ name: 'Light', mode: 'Light', token: {} }), applyTheme: () => undefined, themeList: () => [] });
		const model = NoteModel.fromText(text, registry.formatOption());
		const host = new RenderHost(document.getElementById('note')!, registry, new ThemeRegistry());
		host.mount(model);
		for (let tries = 0; tries < 80 && !document.querySelector('.oi-table-grid'); tries++) await new Promise((resolve) => setTimeout(resolve, 10));
		return { model, menuList, written, registry, root: document.querySelector<HTMLElement>('.oi-table')! };
	}

	const typeInto = (root: HTMLElement, row: number, column: number, value: string): void => {
		const cell = root.querySelector(`td[data-row="${row}"][data-column="${column}"]`)!;
		cell.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, buttons: 1, pointerId: 1 }));
		cell.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, pointerId: 1 }));
		// a click picks the cell; a second one types in it
		cell.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, buttons: 1, pointerId: 1 }));
		cell.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, pointerId: 1 }));
		const input = root.querySelector<HTMLInputElement>('input[data-field="cell"]')!;
		input.value = value;
		input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
	};

	it('shows a CSV file and writes an edit into it, line endings kept', async () => {
		const { root, written, model } = await mountWith('Table {Column: {Weight: {Unit: kg}}}: Gym.csv\n', { 'Gym.csv': 'Date,Weight\r\n2026-11-01,72\r\n' });
		expect(model.document.itemList[0]!.property.get('File')).toBe('Gym.csv');
		expect(root.querySelector('td[data-row="0"][data-column="1"]')!.textContent).toBe('72 kg');
		typeInto(root, 0, 1, '71.5');
		await new Promise((resolve) => setTimeout(resolve, 20));
		// Enter on the last row: a new row, typed in; left empty, it goes again
		expect(written['Gym.csv']).toBe('Date,Weight\r\n2026-11-01,71.5\r\n,');
		expect(root.querySelector('td[data-row="1"][data-column="1"] input[data-field="cell"]')).not.toBeNull();
		root.querySelector('input[data-field="cell"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(written['Gym.csv']).toBe('Date,Weight\r\n2026-11-01,71.5');
		// the note keeps only the view
		expect(model.document.itemList[0]!.body).toBe('');
	});

	it('moves a table to a CSV file, and the table then shows the file', async () => {
		const { root, written, model, menuList } = await mountWith('Table:\n\tName,Number\n\ta,1\n', {});
		(root.querySelector('[data-action="More"]') as HTMLElement).click();
		menuList[0]!.find((item) => item.title === 'Move to a CSV file')!.run!();
		const input = root.querySelector<HTMLInputElement>('[data-field="ask"]')!;
		input.value = 'Numbers';
		root.querySelector<HTMLElement>('[data-action="AskDone"]')!.click();
		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(written['Numbers.csv']).toBe('Name,Number\na,1\n');
		expect(model.document.itemList[0]!.property.get('File')).toBe('Numbers.csv');
		expect(model.document.itemList[0]!.body).toBe('');
	});

	it('keeps the columns of a table of notes where they are when a box is ticked on a note without that property', async () => {
		document.body.innerHTML = '<div id="note"></div>';
		const registry = new Registry();
		registry.add(textModule, true);
		registry.add(tableModule, true);
		registry.registerExtension(menuExtension, { open: () => undefined, close: () => undefined, prompt: async () => undefined });
		// A has nothing yet; B gives the columns their order (Due, then Done)
		const noteList: NoteSummary[] = [
			{ path: 'Task/A.oi', name: 'A', folder: 'Task', property: new Map(), tagList: [] },
			{ path: 'Task/B.oi', name: 'B', folder: 'Task', property: new Map<string, never>([['Due', '2026-11-05' as never], ['Done', true as never]]), tagList: [] },
		];
		const setList: [string, string][] = [];
		const index: Partial<NoteIndex> = {
			noteList: () => noteList,
			pathOf: () => 'List.oi',
			subscribe: () => () => undefined,
			setProperty: async (path, property) => {
				for (const name of property.keys()) setList.push([path, name]);
			},
		};
		registry.registerExtension(noteIndexExtension, index);
		registry.attach({ registerCommand: () => () => undefined, registerTheme: () => () => undefined, setting: () => undefined, theme: () => ({ name: 'Light', mode: 'Light', token: {} }), applyTheme: () => undefined, themeList: () => [] });
		const model = NoteModel.fromText('Table {Source: "Task/", Column: {Done: {Type: Checkbox}}}:\n', registry.formatOption());
		new RenderHost(document.getElementById('note')!, registry, new ThemeRegistry()).mount(model);
		for (let tries = 0; tries < 80 && !document.querySelector('.oi-table-grid'); tries++) await new Promise((resolve) => setTimeout(resolve, 10));
		expect([...document.querySelectorAll('th .oi-table-name')].map((element) => element.textContent)).toEqual(['Name', 'Due', 'Done']);
		document.querySelector<HTMLInputElement>('td[data-row="0"] .oi-table-check')!.click();
		// A gets Done (its first property, which alone would put Done before Due): the order shown is kept on the table
		expect(setList).toEqual([['Task/A.oi', 'Done']]);
		expect(model.document.itemList[0]!.property.get('ColumnOrder')).toEqual(['Due', 'Done']);
	});

	it('shows the Table of another note (From) and edits it there', async () => {
		const other = NoteModel.fromText('Table:\n\tName,Number\n\ta,1\n');
		const { root, model } = await mountWith('Table {From: "[[Gym]]"}:\n', {}, other);
		expect(root.querySelector('td[data-row="0"][data-column="0"]')!.textContent).toBe('a');
		typeInto(root, 0, 1, '5');
		// Enter on the last row: a new row; Enter on it again, nothing typed, takes it out
		expect(other.document.itemList[0]!.body).toBe('Name,Number\na,5\n,');
		root.querySelector('input[data-field="cell"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
		expect(other.document.itemList[0]!.body).toBe('Name,Number\na,5');
		expect(root.querySelector('input[data-field="cell"]')).toBeNull();
		expect(model.document.itemList[0]!.body).toBe('');
	});

	it('gives a plot the rows of a table that shows a file, or of the file named', async () => {
		const { registry, model } = await mountWith('Table {Title: Spending, Sort: {Amount: Down}}: Expense.csv\n', { 'Expense.csv': 'Date,Amount\r\n2026-11-01,54.2\r\n2026-11-03,4.5\r\n2026-11-05,30\r\n' });
		const data = registry.extension<TableData>(tableDataExtension)!;
		const context = { note: model, extension: (name: string) => registry.extension(name) } as never;
		// the table's own settings (its sort) on the file's rows
		expect((await data.read(context, 'Spending'))?.columnList[1]!.valueList).toEqual([54.2, 30, 4.5]);
		// the file by its name, as it is
		expect((await data.read(context, 'Expense.csv'))?.columnList[1]!.valueList).toEqual([54.2, 4.5, 30]);
		expect(await data.read(context, 'Missing.csv')).toBeUndefined();
	});
});

describe('titles, choices, and plotting a table', () => {
	afterEach(() => {
		document.body.innerHTML = '';
	});

	async function mountMenu(text: string) {
		document.body.innerHTML = '<div id="note"></div>';
		const registry = new Registry();
		registry.add(textModule, true);
		registry.add(tableModule, true);
		const menuList: MenuEntry[][] = [];
		registry.registerExtension(menuExtension, { open: ({ itemList }: { itemList: MenuEntry[] }) => menuList.push(itemList), close: () => undefined, prompt: async () => undefined });
		registry.attach({ registerCommand: () => () => undefined, registerTheme: () => () => undefined, setting: () => undefined, theme: () => ({ name: 'Light', mode: 'Light', token: {} }), applyTheme: () => undefined, themeList: () => [] });
		const model = NoteModel.fromText(text, registry.formatOption());
		const host = new RenderHost(document.getElementById('note')!, registry, new ThemeRegistry());
		host.mount(model);
		for (let tries = 0; tries < 60 && !document.querySelector('.oi-table-bar'); tries++) await new Promise((resolve) => setTimeout(resolve, 10));
		return { model, menuList, registry, root: document.querySelector<HTMLElement>('.oi-table')! };
	}

	it('finds a table by its title for other blocks', async () => {
		const { model, registry, root } = await mountMenu('Table {Title: Gym log}:\n\tDate,Weight\n\t2026-11-01,72\n');
		expect(root.querySelector('.oi-table-title')!.textContent).toBe('Gym log');
		const context = { note: model, extension: (name: string) => registry.extension(name) } as never;
		const data = registry.extension<TableData>(tableDataExtension)!;
		expect((await data.read(context, 'gym LOG'))?.columnList[1]!.valueList).toEqual([72]);
	});

	it('types tags into a cell: a comma or Enter makes a chip, spaces stay in a tag, a tag with a comma is quoted', async () => {
		// Choice (and List) written before read as Tag
		const { model, menuList } = await mountMenu('Table {Column: {Who: {Type: Choice, Choice: [Lab]}}}:\n\tTask,Who\n\tWash,Lab\n');
		const open = (): HTMLInputElement => {
			const press = (): void => {
				const cell = document.querySelector('.oi-table td[data-row="0"][data-column="1"]')!;
				cell.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, buttons: 1, pointerId: 1 }));
				cell.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, pointerId: 1 }));
			};
			// a click picks the cell (when it isn't yet); a click on the cell picked types in it
			press();
			if (!document.querySelector('.oi-table input[data-tag]')) press();
			return document.querySelector<HTMLInputElement>('.oi-table input[data-tag]')!;
		};
		const key = (input: HTMLInputElement, name: string): void => void input.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
		let input = open();
		expect([...document.querySelectorAll('.oi-table-tag-editor .oi-table-pill')].map((pill) => pill.textContent)).toEqual(['Lab']);
		input.value = 'Ada Lovelace';
		key(input, ',');
		input = document.querySelector<HTMLInputElement>('.oi-table input[data-tag]')!;
		expect([...document.querySelectorAll('.oi-table-tag-editor .oi-table-pill')].map((pill) => pill.textContent)).toEqual(['Lab', 'Ada Lovelace']);
		// a # typed in front out of habit is dropped
		input.value = '#Organic';
		key(input, 'Enter');
		input = document.querySelector<HTMLInputElement>('.oi-table input[data-tag]')!;
		// Backspace in the empty field takes the last one back
		input.value = 'Oops';
		key(input, 'Enter');
		input = document.querySelector<HTMLInputElement>('.oi-table input[data-tag]')!;
		key(input, 'Backspace');
		input = document.querySelector<HTMLInputElement>('.oi-table input[data-tag]')!;
		// inside "quotes" a comma is part of the tag
		input.value = '"Smith';
		key(input, ',');
		expect(document.querySelector('.oi-table input[data-tag]')).toBe(input);
		input.value = '"Smith, J"';
		key(input, 'Enter');
		input = document.querySelector<HTMLInputElement>('.oi-table input[data-tag]')!;
		expect([...document.querySelectorAll('.oi-table-tag-editor .oi-table-pill')].map((pill) => pill.textContent)).toEqual(['Lab', 'Ada Lovelace', 'Organic', 'Smith, J']);
		// Enter with nothing typed writes the cell (and a new row below; Escape there takes it out again)
		key(input, 'Enter');
		key(document.querySelector<HTMLInputElement>('.oi-table [data-field="cell"]')!, 'Escape');
		expect(model.document.itemList[0]!.body).toBe('Task,Who\nWash,"Lab, Ada Lovelace, Organic, ""Smith, J"""');
		expect([...document.querySelectorAll('.oi-table td[data-row="0"][data-column="1"] .oi-table-pill')].map((pill) => pill.textContent)).toEqual(['Lab', 'Ada Lovelace', 'Organic', 'Smith, J']);
		expect(tagListOf('#a, Ada Lovelace, "Smith, J", "say ""hi""", #[Marie Curie], a')).toEqual(['a', 'Ada Lovelace', 'Smith, J', 'say "hi"', 'Marie Curie']);
		expect(tagText(['a', 'Smith, J', 'say "hi"'])).toBe('a, "Smith, J", "say ""hi"""');
		// the menu of every tag still adds and takes away
		input = open();
		document.querySelector<HTMLElement>('.oi-table [data-tag-menu]')!.click();
		const menu = menuList.at(-1)!;
		expect(menu.map((item) => `${item.title}${item.checked ? ' ✓' : ''}`)).toEqual(['Lab ✓', 'Ada Lovelace ✓', 'Organic ✓', 'Smith, J ✓', 'New tag', 'Clear', 'Edit tags']);
		menu.find((item) => item.title === 'Lab')!.run!();
		expect(model.document.itemList[0]!.body).toBe('Task,Who\nWash,"Ada Lovelace, Organic, ""Smith, J"""');
	});

	it('edits a column’s tags in one panel: rename (cells follow), a color for the whole vault, add, delete', async () => {
		const { model, menuList, registry } = await mountMenu('Table {Column: {Who: {Type: Tag, Tag: [Ada, Marie]}}}:\n\tTask,Who\n\tPaper,"Ada, Marie"\n\tTalk,Marie\n');
		const colorMap = new Map<string, string>();
		registry.registerExtension(tagExtension, {
			colorOf: (tag: string) => colorMap.get(tag.toLowerCase()),
			setColor: (tag: string, color: string | undefined) => void (color ? colorMap.set(tag.toLowerCase(), color) : colorMap.delete(tag.toLowerCase())),
			openMenu: () => undefined,
		});
		let pick: ((color: string | undefined) => void) | undefined;
		registry.registerExtension(colorPickerExtension, { open: ({ onPick }: { onPick(color: string | undefined): void }) => void (pick = onPick), close: () => undefined });
		const cell = document.querySelector('.oi-table td[data-row="0"][data-column="1"]')!;
		cell.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, buttons: 1, pointerId: 1 }));
		cell.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, pointerId: 1 }));
		// a click picks the cell; a second one types in it
		cell.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, buttons: 1, pointerId: 1 }));
		cell.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, pointerId: 1 }));
		document.querySelector<HTMLElement>('.oi-table [data-tag-menu]')!.click();
		menuList.at(-1)!.find((item) => item.title === 'Edit tags')!.run!();
		const panel = (): HTMLElement => document.querySelector<HTMLElement>('.oi-table-tag-panel')!;
		const nameList = (): string[] => [...panel().querySelectorAll<HTMLInputElement>('.oi-table-tag-name')].map((input) => input.value);
		const tagSetting = (): unknown => ((model.document.itemList[0]!.property.get('Column') as Map<string, Map<string, unknown>>).get('Who')!.get('Tag'));
		expect(nameList()).toEqual(['Ada', 'Marie']);
		expect([...panel().querySelectorAll('.oi-table-tag-count')].map((item) => item.textContent)).toEqual(['1', '2']);
		// rename: the cells follow
		const marie = panel().querySelector<HTMLInputElement>('[data-tag-panel="name:1"]')!;
		marie.value = 'Marie Curie';
		marie.dispatchEvent(new Event('change', { bubbles: true }));
		await new Promise((done) => setTimeout(done, 20));
		expect(model.document.itemList[0]!.body).toBe('Task,Who\nPaper,"Ada, Marie Curie"\nTalk,Marie Curie');
		expect(nameList()).toEqual(['Ada', 'Marie Curie']);
		// a color is the vault's: the same tag anywhere
		panel().querySelector<HTMLElement>('[data-tag-color="0"]')!.click();
		pick!('Danger');
		expect(colorMap.get('ada')).toBe('Danger');
		// add one, then delete one (it leaves every cell too)
		const add = panel().querySelector<HTMLInputElement>('[data-tag-panel="add"]')!;
		add.value = 'Lab, "Smith, J"';
		add.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
		await new Promise((done) => setTimeout(done, 20));
		expect(tagSetting()).toEqual(['Ada', 'Marie Curie', 'Lab', 'Smith, J']);
		panel().querySelector<HTMLElement>('[data-tag-delete="0"]')!.click();
		await new Promise((done) => setTimeout(done, 20));
		expect(model.document.itemList[0]!.body).toBe('Task,Who\nPaper,Marie Curie\nTalk,Marie Curie');
		expect(tagSetting()).toEqual(['Marie Curie', 'Lab', 'Smith, J']);
		expect(nameList()).toEqual(['Marie Curie', 'Lab', 'Smith, J']);
		// Esc closes it
		panel().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
		expect(document.querySelector('.oi-table-tag-panel')).toBeNull();
	});

	it('renames a tag in a table’s Tag columns: cells, its list, and a color it kept', () => {
		const property = NoteModel.fromText('Table {Column: {Who: {Type: Tag, Tag: [Ada, Lab], TagColor: {Ada: Danger}}}}:\n\tTask,Who\n\tPaper,"Ada, Lab"\n\tTalk,Lab\n').document.itemList[0]!;
		const result = renameTagInTable(property.property, property.body, 'ada', 'Ada Lovelace')!;
		expect(result.body).toBe('Task,Who\nPaper,"Ada Lovelace, Lab"\nTalk,Lab');
		const who = (result.property.get('Column') as Map<string, Map<string, unknown>>).get('Who')!;
		expect(who.get('Tag')).toEqual(['Ada Lovelace', 'Lab']);
		expect([...(who.get('TagColor') as Map<string, unknown>).keys()]).toEqual(['Ada Lovelace']);
		expect(renameTagInTable(property.property, property.body, 'Nobody', 'X')).toBeUndefined();
	});

	it('puts a card in the lane of each of its tags, and a drag moves only that one', async () => {
		const { model } = await mountMenu('Table {Show: Board, Column: {Who: {Type: Tag, Tag: [Ada Lovelace, Marie Curie]}}}:\n\tTask,Who\n\tPaper,"Ada Lovelace, Marie Curie"\n\tTalk,Marie Curie\n');
		const lane = [...document.querySelectorAll<HTMLElement>('.oi-table-lane')].map((element) => `${element.dataset.lane}:${element.querySelectorAll('.oi-table-card').length}`);
		expect(lane).toEqual(['Ada Lovelace:1', 'Marie Curie:2']);
		expect(snapshotOf(readTable(model.document.itemList[0]!.property, model.document.itemList[0]!.body)).columnList[1]!.valueList).toEqual(['Ada Lovelace, Marie Curie', 'Marie Curie']);
	});

	it('adds a column with the type picked beside its name', async () => {
		const { model, root } = await mountMenu('Table:\n\tTask\n\tWash\n');
		(root.querySelector('[data-action="AddColumn"]') as HTMLElement).click();
		document.querySelector<HTMLElement>('.oi-table [data-ask-type="Number"]')!.click();
		const input = document.querySelector<HTMLInputElement>('.oi-table [data-field="ask"]')!;
		input.value = 'Minutes';
		input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
		expect(model.document.itemList[0]!.body).toBe('Task,Minutes\nWash');
		expect(model.document.itemList[0]!.property.get('Column')).toEqual(new Map([['Minutes', new Map([['Type', 'Number']])]]));
	});

	it('plots itself: a Plot below, finding it by its title', async () => {
		const { model, menuList, root } = await mountMenu('Table {Title: Gym log}:\n\tDate,Weight\n\t2026-11-01,72\n');
		(root.querySelector('[data-action="More"]') as HTMLElement).click();
		menuList.at(-1)!.find((item) => item.title === 'Plot this table')!.run!();
		const plot = model.document.itemList[1]!;
		expect(plot.type).toBe('Plot');
		expect(plot.property.get('Data')).toBe('Gym log');
		expect(plot.body).toBe('(Date, Weight) {Kind: Line}');
	});
});

describe('a table of notes in an order of its own', () => {
	it('lists the notes Order gives first, the rest after in path order', async () => {
		const { orderNoteList } = await import('../src/table');
		const note = (path: string): NoteSummary => ({ path, name: path, folder: '', property: new Map(), tagList: [] });
		const list = [note('Reading/Alpha.oi'), note('Reading/Beta.oi'), note('Reading/Gamma.oi')];
		const ordered = orderNoteList(list, ['[[Reading/Gamma]]', '[[Reading/Alpha]]']);
		expect(ordered.map((item) => item.path)).toEqual(['Reading/Gamma.oi', 'Reading/Alpha.oi', 'Reading/Beta.oi']);
		expect(orderNoteList(list, undefined).map((item) => item.path)).toEqual(list.map((item) => item.path));
	});
});

describe('column types for kinds of content', () => {
	it('starts a data file’s text columns as Plain, a note’s as Text; Width takes steps', () => {
		const fromFile = readTable(property('{File: "Expense.csv"}') as never, 'Item,Cost\n*Lunch*,12\n');
		expect(fromFile.columnList.map((column) => column.type)).toEqual(['Plain', 'Number']);
		const inNote = readTable(property('{Column: {Item: {Width: Wide}, Formula: {Type: Math}}}') as never, 'Item,Formula\n*Lunch*,x^2\n');
		expect(inNote.columnList.map((column) => column.type)).toEqual(['Text', 'Math']);
		expect(inNote.columnList[0]!.width).toBe(280);
	});
});

describe('a click in a value shown its own way', () => {
	it('finds its place in what is written: a number by its digits, a date by its parts', () => {
		// $1,2|00.50 → 12|00.5; after the unit's k: as far past the last digit
		expect(writtenOffset('$1,200.50', '1200.5', 4)).toBe(2);
		expect(writtenOffset('$1,200.50', '1200.5', 0)).toBe(0);
		expect(writtenOffset('$1,200.50', '1200.5', 9)).toBe(6);
		expect(writtenOffset('1,200 kcal', '1200 kcal', 7)).toBe(6);
		// Nov |4, 2026 → 2026-11-0|4 (before the 4 clicked); 2026| → 2026|; in Nov: the nearer end of 11
		expect(writtenOffset('Nov 4, 2026', '2026-11-04', 4, 'mdy')).toBe(9);
		expect(writtenOffset('Nov 4, 2026', '2026-11-04', 11, 'mdy')).toBe(4);
		expect(writtenOffset('Nov 4, 2026', '2026-11-04', 1, 'mdy')).toBe(5);
		expect(writtenOffset('Nov 4, 2026', '2026-11-04', 2, 'mdy')).toBe(7);
		expect(writtenOffset('Nov 4, 2026 09:30', '2026-11-04 9:30', 13, 'mdy')).toBe(11);
		// other formats by their order: 04/11/2026 (day first), 2026年11月4日
		expect(writtenOffset('04/11/2026', '2026-11-04', 1, 'dmy')).toBe(9);
		expect(writtenOffset('04/11/2026', '2026-11-04', 5, 'dmy')).toBe(7);
		expect(writtenOffset('2026年11月4日', '2026-11-04', 8, 'ymd')).toBe(9);
		const column = { ...readTable(new Map() as never, 'Day\n2026-11-04').columnList[0]!, dateFormat: 'Chinese' as const };
		expect(formatValue(column, 20_761)).toBe('2026年11月4日');
		expect(formatValue({ ...column, dateFormat: 'DayFirst' }, 20_761)).toBe('04/11/2026');
		expect(formatValue({ ...column, dateFormat: undefined }, 20_761)).toBe('Nov 4, 2026');
	});
});
