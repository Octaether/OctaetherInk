// Palettes from a file: Adobe's .ase, GIMP's .gpl, and any text with hex codes (Coolors, CSS, JSON).

import { normalizeHex } from '@octaether/core-sdk';

const toHex = (red: number, green: number, blue: number): string =>
	`#${[red, green, blue].map((value) => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0')).join('')}`;

/** The colors of an Adobe swatch exchange file (.ase): RGB, gray, and CMYK entries. */
export function readAse(data: ArrayBuffer): string[] {
	const view = new DataView(data);
	if (view.byteLength < 12 || view.getUint32(0) !== 0x41534546) return [];
	const count = view.getUint32(8);
	const colorList: string[] = [];
	let at = 12;
	for (let index = 0; index < count && at + 6 <= view.byteLength; index++) {
		const type = view.getUint16(at);
		const length = view.getUint32(at + 2);
		const start = at + 6;
		if (type === 0x0001 && start + 2 <= view.byteLength) {
			const nameLength = view.getUint16(start);
			let cursor = start + 2 + nameLength * 2;
			const model = String.fromCharCode(view.getUint8(cursor), view.getUint8(cursor + 1), view.getUint8(cursor + 2), view.getUint8(cursor + 3));
			cursor += 4;
			const value = (offset: number): number => view.getFloat32(cursor + offset * 4);
			if (model === 'RGB ') colorList.push(toHex(value(0) * 255, value(1) * 255, value(2) * 255));
			else if (model === 'Gray') colorList.push(toHex(value(0) * 255, value(0) * 255, value(0) * 255));
			else if (model === 'CMYK') {
				const key = 1 - value(3);
				colorList.push(toHex(255 * (1 - value(0)) * key, 255 * (1 - value(1)) * key, 255 * (1 - value(2)) * key));
			}
		}
		at = start + length;
	}
	return colorList;
}

/** The colors of a text palette: GIMP's `R G B name` lines, and every hex code (Coolors, CSS, JSON…). */
export function readPaletteText(text: string): string[] {
	const colorList: string[] = [];
	if (/^GIMP Palette/.test(text.trimStart())) {
		for (const line of text.split(/\r?\n/)) {
			const match = /^\s*(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})(\s|$)/.exec(line);
			if (match) colorList.push(toHex(Number(match[1]), Number(match[2]), Number(match[3])));
		}
	}
	for (const [, , hash, digit] of text.matchAll(/(^|[^0-9a-z#])(#?)([0-9a-f]{6}|[0-9a-f]{3})(?![0-9a-z])/gi)) {
		// without #, only six hex digits with a letter among them (Coolors' ff5733-c70039): a bare number is no color
		if (!hash && (digit!.length === 3 || /^\d+$/.test(digit!))) continue;
		const hex = normalizeHex(digit!);
		if (hex) colorList.push(hex);
	}
	return [...new Set(colorList)];
}
