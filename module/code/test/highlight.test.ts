// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { codeRuleOf, colorCodeSource, highlight } from '../src';

describe('highlight', () => {
	it('marks keywords, strings, numbers, comments, and functions with their source offsets', () => {
		const html = highlight('def rate(k):\n\treturn k * 2  # twice "x"', 'Python');
		expect(html).toContain('<span class="oi-code-keyword" data-oi-s="0">def</span><span data-oi-s="3"> </span><span class="oi-code-function" data-oi-s="4">rate</span>');
		expect(html).toContain('<span class="oi-code-number" data-oi-s="25">2</span>');
		expect(html).toContain('<span class="oi-code-comment" data-oi-s="28"># twice &#34;x&#34;</span>');
	});

	it('handles block comments and template strings in JavaScript', () => {
		const html = highlight('/* a */ const s = `x${1}`;', 'JavaScript');
		expect(html).toContain('<span class="oi-code-comment" data-oi-s="0">/* a */</span>');
		expect(html).toContain('<span class="oi-code-string" data-oi-s="18">`x${1}`</span>');
	});

	it('marks types (PascalCase names), operators, and brackets, so a theme can color each', () => {
		const html = highlight('const m = new Map();', 'JavaScript');
		expect(html).toContain('<span class="oi-code-operator" data-oi-s="8">=</span>');
		expect(html).toContain('<span class="oi-code-function" data-oi-s="14">Map</span>');
		expect(highlight('x: List[int] = []', 'Python')).toContain('<span class="oi-code-type" data-oi-s="3">List</span><span class="oi-code-punctuation" data-oi-s="7">[</span>');
	});

	it('keeps unknown languages as escaped plain text, offset into the host', () => {
		expect(highlight('<b>', 'Cobol', 10)).toBe('<span data-oi-s="10">&#60;b&#62;</span>');
	});
});

describe('languages of your own, and the new built-in ones', () => {
	it('reads a language file and writes it back the same', async () => {
		const { parseLanguageDocument, formatLanguageDocument, languageStarter } = await import('../src/language-file');
		const { language, problemList } = parseLanguageDocument(languageStarter);
		expect(problemList).toEqual([]);
		expect(language!.name).toBe('Kotlin');
		expect(parseLanguageDocument(formatLanguageDocument(language!)).language!.keyword).toEqual(language!.keyword);
		expect(parseLanguageDocument('Kind: CodeLanguage\nName: x\n').problemList[0]).toMatch(/PascalCase/);
		expect(parseLanguageDocument('Kind: CodeLanguage\nName: Odd\nBlockComment: ["/*"]\n').problemList[0]).toMatch(/two marks/);
	});

	it('colors code in a language of yours, by its name or an alias', async () => {
		const { setOwnLanguageList } = await import('../src/highlight');
		const { parseLanguageDocument } = await import('../src/language-file');
		const own = parseLanguageDocument('Kind: CodeLanguage\nName: Zeta\nAlias: [zt]\nKeyword: [let]\nType: [Num]\nBuiltin: [show]\nLineComment: [";;"]\n').language!;
		setOwnLanguageList([{ name: own.name, alias: own.alias, rule: own.rule }]);
		const html = highlight('let x Num show ;; note', 'zt');
		expect(html).toContain('<span class="oi-code-keyword" data-oi-s="0">let</span>');
		expect(html).toContain('class="oi-code-type"');
		expect(html).toContain('<span class="oi-code-function" data-oi-s="10">show</span>');
		expect(html).toContain('class="oi-code-comment"');
		setOwnLanguageList([]);
	});

	it('colors the new built-in languages', () => {
		expect(highlight('func main() { return }', 'go')).toContain('<span class="oi-code-keyword" data-oi-s="0">func</span>');
		expect(highlight('val x = listOf(1)', 'kotlin')).toContain('<span class="oi-code-keyword" data-oi-s="0">val</span>');
		expect(highlight('{"a": true}', 'json')).toContain('<span class="oi-code-keyword"');
		expect(highlight('Get-Item # x', 'ps1')).toContain('class="oi-code-comment"');
	});
});

describe('a theme’s Code rules', () => {
	const token = { 'Code.Python.Language': 'Python, python, py', 'Code.Python.Keyword': '#123456', 'Code.Cpp.Language': 'C++, cpp', 'Code.Go.Keyword': '#000' };
	it('finds the rule that lists the language as the block writes it, case-sensitive', () => {
		expect(codeRuleOf('Python', token)).toBe('Python');
		expect(codeRuleOf('python', token)).toBe('Python');
		expect(codeRuleOf('py', token)).toBe('Python');
		expect(codeRuleOf('PYTHON', token)).toBeUndefined();
		expect(codeRuleOf('C++', token)).toBe('Cpp');
	});
	it('lets a rule with no list cover only its own name', () => {
		expect(codeRuleOf('Go', token)).toBe('Go');
		expect(codeRuleOf('go', token)).toBeUndefined();
		expect(codeRuleOf('Rust', token)).toBeUndefined();
		expect(codeRuleOf(undefined, token)).toBeUndefined();
	});
});

describe('typed in place', () => {
	const textOf = (html: string): string => {
		const element = document.createElement('pre');
		element.innerHTML = html;
		element.querySelector('.oi-source-corner')?.remove();
		const lineList = [...element.querySelectorAll('.oi-source-line')];
		return lineList.length ? lineList.map((line) => line.textContent).join('\n') : element.textContent!;
	};
	const drawn = (inner: string): HTMLElement => {
		const element = document.createElement('div');
		element.innerHTML = inner;
		return element;
	};

	it('colors the body as the block draws it, each character once, the language in its corner to open the header', () => {
		const block = drawn('<div class="oi-code" data-oi-language="Python"><div class="oi-code-corner"><span class="oi-code-label">Python</span></div></div>');
		const html = colorCodeSource('def f(x):\n\treturn x', block, false);
		expect(textOf(html)).toBe('def f(x):\n\treturn x');
		expect(html).toContain('<span class="oi-code-keyword" data-oi-s="0">def</span>');
		expect(html).toMatch(/<span class="oi-code-label" data-oi-edit-header[^>]*>Python<\/span>/);
	});

	it('the whole source: the header quiet, the code one tab deeper colored, a fence closed', () => {
		const whole = colorCodeSource('Code {Wrap: True}: Python\n\tdef f():\n\t\treturn 1', undefined, true);
		expect(textOf(whole)).toBe('Code {Wrap: True}: Python\n\tdef f():\n\t\treturn 1');
		expect(whole).toContain('<span class="oi-code-source-head">Code {Wrap: True}: Python</span>');
		expect(whole).toContain('oi-code-keyword');
		const fence = colorCodeSource('```SQL\nSELECT 1\n```', undefined, true);
		expect(fence.endsWith('<span class="oi-code-source-head">```</span>')).toBe(true);
		expect(fence).toContain('oi-code-keyword');
	});

	it('numbers each line as drawn, from the first number, a string over lines colored on each', () => {
		const block = drawn('<div class="oi-code" data-oi-language="Python"><div class="oi-code-gutter">10\n11\n12</div></div>');
		const html = colorCodeSource('x = """a\nb"""\ny', block, false);
		const element = document.createElement('pre');
		element.innerHTML = html;
		const lineList = [...element.querySelectorAll('.oi-source-line')];
		expect(lineList.map((line) => line.getAttribute('data-oi-line'))).toEqual(['10', '11', '12']);
		expect(lineList.map((line) => line.textContent)).toEqual(['x = """a', 'b"""', 'y']);
		// the string's second line is still a string
		expect(lineList[1]!.querySelector('.oi-code-string')?.textContent).toBe('b"""');
	});
});

