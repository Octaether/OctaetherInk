// Brackets in TeX colored by how deep they are, so a long equation reads as its groups: `{`, `(`, `[` and their
// closers take one of three colors in turn (the theme's `--oi-bracket-1` … `3`); one that closes nothing, or is
// left open, is marked. `\{` and `\}` are characters, not groups.

import type { Range } from '@codemirror/state';
import { Decoration } from '@codemirror/view';

const pairOf: Record<string, string> = { ')': '(', ']': '[', '}': '{' };
const levelList = [1, 2, 3].map((level) => Decoration.mark({ class: `oi-bracket oi-bracket-${level}` }));
const unmatched = Decoration.mark({ class: 'oi-bracket oi-bracket-unmatched' });

/** The bracket colors of `text` (TeX), placed from `offset`. */
export function bracketMarkList(text: string, offset: number): Range<Decoration>[] {
	const out: Range<Decoration>[] = [];
	const stack: { character: string; at: number }[] = [];
	for (let index = 0; index < text.length; index++) {
		const character = text[index]!;
		if (character === '\\') {
			index++;
			continue;
		}
		if (character === '(' || character === '[' || character === '{') {
			stack.push({ character, at: index });
			continue;
		}
		const opener = pairOf[character];
		if (!opener) continue;
		const open = stack.at(-1);
		if (open?.character === opener) {
			stack.pop();
			const look = levelList[stack.length % levelList.length]!;
			out.push(look.range(offset + open.at, offset + open.at + 1), look.range(offset + index, offset + index + 1));
		} else out.push(unmatched.range(offset + index, offset + index + 1));
	}
	// left open: marked too (often just not typed yet)
	for (const open of stack) out.push(unmatched.range(offset + open.at, offset + open.at + 1));
	return out;
}

export const bracketStyle = `
.oi-bracket-1 { color: var(--oi-bracket-1, #c8961a); }
.oi-bracket-2 { color: var(--oi-bracket-2, #b45fc4); }
.oi-bracket-3 { color: var(--oi-bracket-3, #2a8fd4); }
.oi-bracket-unmatched { color: var(--oi-color-danger, #d33); text-decoration: underline wavy color-mix(in srgb, currentColor 60%, transparent); text-decoration-thickness: 1px; }
`;
