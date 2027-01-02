import { describe, expect, it } from 'vitest';
import { formatAtCaret, wordAt } from '../src/key-row';

/** `|` is the caret, before and after. */
const press = (marked: string, kind: Parameters<typeof formatAtCaret>[2]): string => {
	const at = marked.indexOf('|');
	const { text, start, end } = formatAtCaret(marked.replace('|', ''), at, kind);
	return start === end ? `${text.slice(0, start)}|${text.slice(start)}` : `${text.slice(0, start)}<${text.slice(start, end)}>${text.slice(end)}`;
};

describe('a format pressed with no text selected', () => {
	it('in a word, or at its end: the word gets it, and loses it', () => {
		expect(press('some wo|rds here', 'Bold')).toBe('some **wo|rds** here');
		expect(press('some **wo|rds** here', 'Bold')).toBe('some wo|rds here');
		expect(press('some words|', 'Italic')).toBe('some *words|*');
	});
	it('between words: its marks, the caret in them; pressed again, they go', () => {
		expect(press('some | here', 'Bold')).toBe('some **|** here');
		expect(press('some **|** here', 'Bold')).toBe('some | here');
		expect(press('|', 'Math')).toBe('{Math: |}');
	});
	it('at the end of what was typed in it: the caret goes past its mark', () => {
		expect(press('so **very bold|**', 'Bold')).toBe('so **very bold**|');
		expect(press('so *very|*', 'Italic')).toBe('so *very*|');
		expect(press('so ==marked|== text', 'Highlight')).toBe('so ==marked==| text');
		expect(press('{Math: x^2|}', 'Math')).toBe('{Math: x^2}|');
	});
	it('bold and italic aren’t taken for each other', () => {
		expect(press('**bold|**', 'Italic')).toBe('***bold|***');
		expect(press('***both|***', 'Bold')).toBe('***both**|*');
	});
	it('a link: the word is its text, its address selected to type over', () => {
		expect(press('see here|', 'Link')).toBe('see [here](<https://>)');
	});
	it('Chinese has no spaces: marks at the caret, not around the sentence', () => {
		expect(press('今天|天气', 'Bold')).toBe('今天**|**天气');
		expect(wordAt('今天 sunny', 5)).toEqual({ start: 3, end: 8 });
	});
});
