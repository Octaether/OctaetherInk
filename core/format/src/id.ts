// IDs are optional. A block gets a persistent `^id` only when something needs to point at
// it (a link, stored ink data). Generated IDs are lowercase so they are safe as file names on
// case-insensitive disks. Note IDs are lowercase ULIDs (time-sortable, 26 chars).

import { type BlockNode, type NoteDocument, markChanged, walkNode } from './document';
import { type PropertySection, getSectionValue, setSectionValue } from './property';

const blockAlphabet = '0123456789abcdefghijklmnopqrstuvwxyz';
const ulidAlphabet = '0123456789abcdefghjkmnpqrstvwxyz';

export const formatName = 'Oi 1';

function randomText(length: number, alphabet: string): string {
	const byteList = new Uint8Array(length);
	globalThis.crypto.getRandomValues(byteList);
	let text = '';
	for (const byte of byteList) text += alphabet[byte % alphabet.length];
	return text;
}

export function createBlockId(taken: ReadonlySet<string> = new Set(), length = 4): string {
	for (let attempt = 0; ; attempt++) {
		const id = randomText(length + Math.floor(attempt / 32), blockAlphabet);
		if (/[a-z]/.test(id) && !taken.has(id)) return id;
	}
}

export function createNoteId(time: number = Date.now()): string {
	let timeText = '';
	let rest = Math.floor(time);
	for (let index = 0; index < 10; index++) {
		timeText = ulidAlphabet[rest % 32] + timeText;
		rest = Math.floor(rest / 32);
	}
	return timeText + randomText(16, ulidAlphabet);
}

export function collectIdSet(document: NoteDocument): Set<string> {
	const taken = new Set<string>();
	walkNode(document.itemList, (node) => {
		if (node.id) taken.add(node.id);
	});
	return taken;
}

/** Gives one block a persistent ID (for a link or stored data) and returns it. */
export function assignBlockId(document: NoteDocument, node: BlockNode): string {
	if (node.id) return node.id;
	node.id = createBlockId(collectIdSet(document));
	markChanged(document, node);
	return node.id;
}

function pad(value: number): string {
	return String(value).padStart(2, '0');
}

/** `2026-09-30 14:05 -04:00` in local time, as note properties write dates. */
export function nowText(date = new Date()): string {
	const offset = -date.getTimezoneOffset();
	const sign = offset >= 0 ? '+' : '-';
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())} ${sign}${pad(Math.floor(Math.abs(offset) / 60))}:${pad(Math.abs(offset) % 60)}`;
}

/** The header of a new note: when it was made, its ID, and the format. */
export function newNoteText(date = new Date()): string {
	return `---\nCreated: ${nowText(date)}\nId: ${createNoteId(date.getTime())}\nFormat: ${formatName}\n---\n`;
}

/**
 * A new note's text with the header every note has: the app's own (`Created`, `Id`, `Format`) added
 * on top when there is none, or the keys it lacks added to the header it has (`Theme:`, `Layout:`
 * and the rest kept as written).
 */
export function withNoteHeader(text: string, date = new Date()): string {
	const match = /^---\r?\n([\s\S]*?)(?:^|\r?\n)---[ \t]*(?:\r?\n|$)/.exec(text);
	if (!match) return `${newNoteText(date)}${text.startsWith('\n') || text === '' ? '' : '\n'}${text}`;
	const lineList = match[1] === '' ? [] : match[1]!.split(/\r?\n/);
	const has = (key: string): boolean => lineList.some((line) => line.startsWith(`${key}:`));
	const head = [...(has('Created') ? [] : [`Created: ${nowText(date)}`]), ...lineList, ...(has('Id') ? [] : [`Id: ${createNoteId(date.getTime())}`]), ...(has('Format') ? [] : [`Format: ${formatName}`])];
	return `---\n${head.join('\n')}\n---\n${text.slice(match[0].length)}`;
}

/** Ensures the note has `Id` and `Format` properties (added at the end, system fields last). */
export function ensureNoteProperty(document: NoteDocument): boolean {
	const section: PropertySection = document.front ?? { level: 0, entryList: [], problemList: [] };
	let changed = false;
	if (getSectionValue(section, 'Id') === undefined) {
		const formatValue = getSectionValue(section, 'Format');
		if (formatValue !== undefined) setSectionValue(section, 'Format', undefined);
		setSectionValue(section, 'Id', createNoteId());
		setSectionValue(section, 'Format', formatValue ?? formatName);
		changed = true;
	} else if (getSectionValue(section, 'Format') === undefined) {
		setSectionValue(section, 'Format', formatName);
		changed = true;
	}
	if (changed && !document.front) {
		document.front = section;
		const first = document.itemList[0];
		if (first && first.gapLineList && first.gapLineList.length === 0) first.gapLineList = [''];
	}
	return changed;
}
