// The CSS filter: nothing that loads from outside or runs survives, however it is written; what is
// safe comes back the same.
import { describe, expect, it } from 'vitest';
import { safeCss } from '../src/css-safe';

const keep = (text: string): string => safeCss(text).css;

describe('safeCss', () => {
	it('keeps ordinary rules, nesting, media, and keyframes', () => {
		expect(keep('.oi-tag { color: red; border-radius: 4px }')).toBe('.oi-tag { color: red; border-radius: 4px; }');
		expect(keep('@media (max-width: 700px) { .a { margin: 0 } }')).toBe('@media (max-width: 700px) { .a { margin: 0; } }');
		expect(keep('.a { color: red; &:hover { color: blue } }')).toContain('&:hover { color: blue; }');
		expect(keep('@keyframes spin { from { rotate: 0deg } to { rotate: 360deg } }')).toBe('@keyframes spin { from { rotate: 0deg; } to { rotate: 360deg; } }');
		expect(keep(':root[data-oi-on~="Calendar"] [data-oi-block="Calendar"] { --x: 2 }')).toContain('[data-oi-on~="Calendar"]');
	});

	it('takes out every way of loading from outside', () => {
		const outside = [
			'.a { background: url(https://x.example/a.png) }',
			'.a { background: url("https://x.example/a.png") }',
			'.a { background: URL(https://x.example/a.png) }',
			'.a { background: \\75 rl(https://x.example/a.png) }',
			'.a { background: u\\72 l(https://x.example/a.png) }',
			'.a { background: image-set("a.png" 1x) }',
			'.a { background: -webkit-image-set(url(a.png) 1x) }',
			'.a { mask: src("a.svg") }',
			'.a { background: cross-fade(url(a.png), red) }',
			'.a { width: expression(alert(1)) }',
			'.a { behavior: url(a.htc) }',
			'.a { -moz-binding: url(a.xml#b) }',
		];
		for (const text of outside) {
			const result = safeCss(text);
			expect(result.css, text).not.toMatch(/url\(|image-set|src\(|expression|binding|behavior/i);
			expect(result.removedList.length, text).toBe(1);
		}
	});

	it('doesn’t let a comment split a word into something else', () => {
		// two words to the browser (`u` and `rl(`), and kept two words when written back
		const result = safeCss('.a { background: u/**/rl(https://x.example/a.png) }');
		expect(result.css).not.toMatch(/url\(/i);
	});

	it('takes out @import and a font from outside, keeps one held in the CSS', () => {
		expect(safeCss('@import url(https://x.example/a.css); .a { color: red }')).toEqual({ css: '.a { color: red; }', removedList: ['@import, which loads from outside'] });
		expect(keep('@font-face { font-family: X; src: url(https://x.example/x.woff2) }')).toBe('@font-face { font-family: X; }');
		expect(keep('@font-face { font-family: X; src: url(data:font/woff2;base64,AAAA) }')).toBe('@font-face { font-family: X; src: url("data:font/woff2;base64,AAAA"); }');
		expect(keep('.a { background: url(data:image/png;base64,AAAA) }')).toBe('.a { background: url("data:image/png;base64,AAAA"); }');
		expect(keep('.a { background: url(data:text/html,hi) }')).toBe('.a { }');
	});

	it('writes strings so they can never close the <style> they are in', () => {
		expect(keep('.a::before { content: "</style><script>" }')).not.toContain('</');
		expect(keep('.a::before { content: "a" }')).toBe('.a::before { content: "a"; }');
	});

	it('refuses CSS longer than the limit', () => {
		const result = safeCss(`.a { color: red }`.repeat(20000));
		expect(result.css).toBe('');
		expect(result.removedList[0]).toMatch(/longer than/);
	});
});
