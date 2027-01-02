// Code cells. The language is the header argument; settings go in braces, as for every block:
//
//   Code {Wrap: True}: Python               ```Python          ← the Markdown fence is an alias,
//   	print("hello")                        print("hello")        as in Obsidian (``` and ~~~)
//                                           ```
//
// The rendered block shows the language in its corner and a copy button (both can be turned off).

import { type BlockTypeDefinition, type ModuleDefinition, type RenderContext, type ResolvedBlock, escapeHtml, t } from '@octaether/core-sdk';
import { highlight, languageName, resolveLanguage } from './highlight';

export { highlight, languageMap, languageName, languageNameList, languageRule, resolveLanguage } from './highlight';
/** The language file's reader, loaded when asked (a check for the AI): `(await loadLanguageFile()).parseLanguageDocument(text)`. */
export const loadLanguageFile = (): Promise<typeof import('./language-file')> => import('./language-file');

// Module tokens: Light and Dark defaults (theme protocol); any theme file may override them.
// Warm colors that sit with the gold accent: rust keywords, olive strings, amber numbers.
const codeToken = {
	'Code.Background': { Light: '#f7f5f0', Dark: '#1b1a18', title: 'Background' },
	'Code.Keyword': { Light: '#a8412c', Dark: '#ec8e6f', title: 'Keyword' },
	'Code.String': { Light: '#58701c', Dark: '#b8c77c', title: 'Text in quotes' },
	'Code.Comment': { Light: '#8a847a', Dark: '#8f8a80', title: 'Comment' },
	'Code.Number': { Light: '#a0580f', Dark: '#e6a65d', title: 'Number' },
	'Code.Function': { Light: '#7a5a12', Dark: '#e3c06b', title: 'Function' },
	'Code.Type': { Light: '#2f6f6a', Dark: '#7fc4b8', title: 'Type' },
	'Code.Operator': { Light: 'inherit', Dark: 'inherit', title: 'Operator' },
	'Code.Punctuation': { Light: 'inherit', Dark: 'inherit', title: 'Bracket and comma' },
	'Code.Text': { Light: 'inherit', Dark: 'inherit', title: 'Other text' },
	'Code.LineNumber': { Light: 'var(--oi-color-text-muted)', Dark: 'var(--oi-color-text-muted)', title: 'Line number' },
	'Code.Border': { Light: 'var(--oi-color-border)', Dark: 'var(--oi-color-border)', title: 'Border' },
} as const;

/** A few lines of code in the code tokens, for the theme editor. */
function codeTokenSample(): string {
	// a token's variable: Code.LineNumber → --oi-code-line-number
	const variable = (token: keyof typeof codeToken): string => `--oi-code-${token.slice(5).replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase()}`;
	const part = (token: keyof typeof codeToken, text: string): string => `<span data-token="${token}" style="color:var(${variable(token)}, var(--oi-color-text))">${text}</span>`;
	const text = (value: string): string => part('Code.Text', value);
	const lineList = [
		part('Code.Comment', '# Area of a circle'),
		`${part('Code.Keyword', 'def')} ${part('Code.Function', 'area')}${part('Code.Punctuation', '(')}${text('r')}${part('Code.Operator', ':')} ${part('Code.Type', 'Real')}${part('Code.Punctuation', ')')}${part('Code.Operator', ':')}`,
		`    ${part('Code.Keyword', 'return')} ${part('Code.Number', '3.14')} ${part('Code.Operator', '*')} ${text('r')} ${part('Code.Operator', '**')} ${part('Code.Number', '2')}`,
		`${part('Code.Function', 'print')}${part('Code.Punctuation', '(')}${part('Code.String', '&quot;cm²&quot;')}${part('Code.Punctuation', ',')} ${part('Code.Function', 'area')}${part('Code.Punctuation', '(')}${part('Code.Number', '2')}${part('Code.Punctuation', '))')}`,
	];
	return (
		'<div data-token="Code.Border" style="display:flex;border:1px solid var(--oi-code-border, var(--oi-color-border));border-radius:var(--oi-radius-block, 8px);overflow:hidden">' +
		`<div data-token="Code.LineNumber" style="padding:12px 0 12px 12px;text-align:end;color:var(--oi-code-line-number, var(--oi-color-text-muted));opacity:0.6;font:12.5px/1.7 var(--oi-font-code);white-space:pre;background:var(--oi-code-background)">${lineList.map((_, index) => index + 1).join('\n')}</div>` +
		`<div data-token="Code.Background" style="flex:1;padding:12px 14px;background:var(--oi-code-background);color:var(--oi-color-text);font:12.5px/1.7 var(--oi-font-code);white-space:pre;overflow:hidden">${lineList.join('\n')}</div>` +
		'</div>'
	);
}

/** What a language may color its own way (`Code.Python.Keyword`), each falling back to the shared token. */
const lookKindList = ['Keyword', 'String', 'Comment', 'Number', 'Function', 'Type', 'Operator', 'Punctuation', 'Text', 'Background', 'Border', 'Label'] as const;

const codeStyle = `
.oi-code { position: relative; background: var(--oi-code-here-background, var(--oi-code-background)); border: 1px solid var(--oi-code-here-border, var(--oi-code-border, var(--oi-color-border))); border-radius: var(--oi-radius-block, 8px); overflow: hidden; }
.oi-code-corner { position: absolute; top: 4px; inset-inline-end: 6px; display: flex; align-items: center; gap: 4px; font-size: 0.72em; color: var(--oi-color-text-muted); }
.oi-code-label { padding: 1px 4px; user-select: none; color: var(--oi-code-here-label, var(--oi-code-label, inherit)); }
/* the corner's buttons: one size, shown while the pointer is over the block */
.oi-code-copy, .oi-code-line-toggle { display: none; box-sizing: border-box; height: 20px; min-width: 22px; padding: 0 5px; align-items: center; justify-content: center; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-control, 6px); background: var(--oi-color-background); color: var(--oi-color-text-muted); font: 12px/1 var(--oi-font-code); cursor: pointer; }
.oi-code:hover .oi-code-copy, .oi-code:hover .oi-code-line-toggle { display: inline-flex; }
.oi-code-line-toggle:hover, .oi-code-line-toggle[aria-pressed="true"] { color: var(--oi-color-text); }
.oi-code-copy:hover { color: var(--oi-color-text); }
.oi-code-copy svg { display: block; }
.oi-code-body { display: flex; }
.oi-code-gutter { flex: none; padding: 10px 0 10px 10px; text-align: end; color: var(--oi-code-line-number, var(--oi-color-text-muted)); opacity: 0.6; user-select: none; font-family: var(--oi-block-font, var(--oi-code-here-font, var(--oi-font-code))); font-size: 0.88em; line-height: 1.5; white-space: pre; }
.oi-code pre code { font: inherit; color: inherit; background: none; padding: 0; border-radius: 0; }
.oi-code pre { flex: 1; min-width: 0; margin: 0; padding: 10px 12px; overflow-x: auto; font-family: var(--oi-block-font, var(--oi-code-here-font, var(--oi-font-code))); font-size: 0.88em; line-height: 1.5; tab-size: var(--oi-code-tab, 4); }
.oi-code-wrap pre { white-space: pre-wrap; overflow-wrap: anywhere; }
.oi-code-keyword { color: var(--oi-code-here-keyword, var(--oi-code-keyword)); }
.oi-code-string { color: var(--oi-code-here-string, var(--oi-code-string)); }
.oi-code-comment { color: var(--oi-code-here-comment, var(--oi-code-comment)); font-style: italic; }
.oi-code-number { color: var(--oi-code-here-number, var(--oi-code-number)); }
.oi-code-function { color: var(--oi-code-here-function, var(--oi-code-function)); }
.oi-code-type { color: var(--oi-code-here-type, var(--oi-code-type)); }
.oi-code-operator { color: var(--oi-code-here-operator, var(--oi-code-operator, inherit)); }
.oi-code-punctuation { color: var(--oi-code-here-punctuation, var(--oi-code-punctuation, inherit)); }
.oi-code pre { color: var(--oi-code-here-text, var(--oi-code-text, inherit)); }
.oi-code-output { border-top: 1px dashed var(--oi-color-border); color: var(--oi-color-text-muted); }
/* typed in place: the block's own box, font, place, and colors, so nothing moves; long lines as drawn (the box scrolls) */
.oi-source-colored[data-oi-type="Code"] { margin: 0; grid-template-columns: var(--oi-code-column, minmax(100%, max-content)); overflow-x: auto; overflow-y: hidden; background: var(--oi-code-here-background, var(--oi-code-background)); border: 1px solid var(--oi-code-here-border, var(--oi-code-border, var(--oi-color-border))); border-radius: var(--oi-radius-block, 8px); }
.oi-source-colored[data-oi-type="Code"] > .oi-source, .oi-source-colored[data-oi-type="Code"] > .oi-source-color { padding: 10px 12px; font-family: var(--oi-block-font, var(--oi-code-here-font, var(--oi-font-code))); font-size: 0.88em; line-height: 1.5; tab-size: var(--oi-code-tab, 4); white-space: var(--oi-code-white-space, pre); }
.oi-source-corner { position: absolute; font-size: calc(0.72em / 0.88); line-height: 1.3; font-family: var(--oi-font-ui, inherit); white-space: nowrap; }
.oi-source-colored[data-oi-type="Code"] > .oi-source-color { color: var(--oi-code-here-text, var(--oi-code-text, var(--oi-color-text))); }
.oi-code-source-head { color: var(--oi-color-text-muted); }
/* numbered while typed, as drawn: the numbers in a gutter as wide as the drawn one */
.oi-source-colored[data-oi-type="Code"]:has([data-oi-line]) > .oi-source, .oi-source-colored[data-oi-type="Code"]:has([data-oi-line]) > .oi-source-color { padding-inline-start: calc(22px + var(--oi-code-digit, 2) * 1ch); }
.oi-source-line { position: relative; }
.oi-source-line[data-oi-line]::before { content: attr(data-oi-line); position: absolute; inset-inline-start: calc(-12px - var(--oi-code-digit, 2) * 1ch); width: calc(var(--oi-code-digit, 2) * 1ch); text-align: end; font-style: normal; color: var(--oi-code-line-number, var(--oi-color-text-muted)); opacity: 0.6; }
.oi-code-inline { font-family: var(--oi-block-font, var(--oi-font-code)); font-size: 0.88em; background: var(--oi-code-background); padding: 0.1em 0.35em; border-radius: var(--oi-radius-inline, 4px); }
.oi-language-list { display: grid; gap: 6px; width: 100%; }
.oi-language-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; }
.oi-language-name { font-weight: 600; }
.oi-language-where { flex: 1; font-size: 0.85em; color: var(--oi-color-text-muted); }
.oi-language-row button, .oi-language-action button { font: inherit; font-size: 0.9em; padding: 3px 10px; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-control, 6px); background: var(--oi-color-background); color: inherit; cursor: pointer; }
@media (max-width: 640px) { .oi-language-row button, .oi-language-action button { min-height: 34px; } }
.oi-language-text { width: 100%; box-sizing: border-box; min-height: 220px; padding: 10px 12px; font-family: var(--oi-font-code); font-size: 13px; line-height: 1.5; tab-size: 4; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-control, 6px); background: var(--oi-color-surface1); color: inherit; }
.oi-language-problem { margin: 0; padding-inline-start: 1.2em; font-size: 12px; color: var(--oi-color-danger); }
.oi-language-action { display: flex; gap: 6px; }
.oi-language-empty { margin: 0; font-size: 0.9em; color: var(--oi-color-text-muted); }
`;

/** A token's name in a variable: `Code.Python.Keyword` → `--oi-code-python-keyword` (as the theme writes them). */
const variableOf = (token: string): string => `--oi-${token.split('.').map((part) => part.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase()).join('-')}`;

/**
 * The rule a block's language comes under, by the word it writes (`Code: python`), case-sensitive: the rule
 * whose names list it (`Code.Python.Language: "Python, python, py"`), else one with no list that is named so.
 */
export function codeRuleOf(word: string | undefined, token: Readonly<Record<string, string>>): string | undefined {
	if (!word) return undefined;
	for (const key of Object.keys(token)) {
		const match = /^Code\.([A-Z][A-Za-z0-9]*)\.Language$/.exec(key);
		if (match && token[key]!.split(/[\s,]+/).includes(word)) return match[1];
	}
	if (!/^[A-Z][A-Za-z0-9]*$/.test(word) || token[`Code.${word}.Language`] !== undefined) return undefined;
	return Object.keys(token).some((key) => key.startsWith(`Code.${word}.`)) ? word : undefined;
}

/**
 * The look of the rule a block comes under, as variables on the block: each color the rule gives
 * (`Code.Python.Keyword`), the shared one otherwise (an undefined variable falls back); its fonts, Latin
 * and Chinese each its own or the code font of all.
 */
function languageLook(word: string | undefined, token: Readonly<Record<string, string>>): string {
	const rule = codeRuleOf(word, token);
	if (!rule) return '';
	const partList = lookKindList.map((kind) => `--oi-code-here-${kind.toLowerCase()}: var(${variableOf(`Code.${rule}.${kind}`)})`);
	const latin = token[`Code.${rule}.Font`] !== undefined;
	const chinese = token[`Code.${rule}.Font.Chinese`] !== undefined;
	if (latin || chinese)
		partList.push(
			`--oi-code-here-font: ${latin ? `var(${variableOf(`Code.${rule}.Font`)})` : 'var(--oi-font-code-latin, var(--oi-font-code))'}, ${chinese ? `var(${variableOf(`Code.${rule}.Font.Chinese`)})` : 'var(--oi-font-chinese-code, sans-serif)'}, monospace`,
		);
	return partList.join('; ');
}

/** The block's own style: its tab size and the look of the rule its language comes under. */
function blockStyle(language: string | undefined, context: RenderContext): string {
	const tabSize = Number(context.setting('Code.TabSize') ?? 4);
	return [Number.isFinite(tabSize) && tabSize > 0 && tabSize <= 16 ? `--oi-code-tab: ${tabSize}` : '', languageLook(language?.trim().split(/\s+/)[0], context.theme.token)].filter(Boolean).join('; ');
}

/**
 * A code block typed where it is drawn: its body in the block's own font and place, colored as drawn, its
 * line numbers and language beside it as drawn (a click on the language opens the header line). With
 * `whole`, the whole source (`Code: Python` and the code one tab deeper, or a ``` fence), the header quiet.
 * Each character stays once and in its place.
 */
export function colorCodeSource(text: string, drawn?: HTMLElement, whole = true): string {
	const lineList = text.split('\n');
	let head: string | undefined;
	let foot: string | undefined;
	let language: string | undefined;
	const prefixList: string[] = [];
	const codeList: string[] = [];
	if (whole) {
		head = lineList[0] ?? '';
		const indent = /^\t*/.exec(head)![0].length;
		const fence = /^\t*(`{3,}|~{3,})(.*)$/.exec(head);
		// the code is one tab deeper than `Code:`, and as deep as a fence
		const depth = indent + (fence ? 0 : 1);
		language = (fence ? fence[2]!.trim().split(/\s+/)[0] : /^\t*[A-Z][A-Za-z0-9]*[^{:]*(?:\{.*\})?:[ \t]*(\S*)/.exec(head)?.[1]) || undefined;
		let end = lineList.length;
		const last = lineList[end - 1] ?? '';
		if (fence && end > 1 && last.trim().startsWith(fence[1]!.slice(0, 3)) && last.trim().replace(/[`~]/g, '') === '') {
			end -= 1;
			foot = last;
		}
		for (const line of lineList.slice(1, end)) {
			const prefix = /^\t*/.exec(line)![0].slice(0, depth);
			prefixList.push(prefix);
			codeList.push(line.slice(prefix.length));
		}
	} else {
		language = drawn?.querySelector<HTMLElement>('[data-oi-language]')?.dataset.oiLanguage;
		for (const line of lineList) {
			prefixList.push('');
			codeList.push(line);
		}
	}
	const quiet = (line: string): string => `<span class="oi-code-source-head">${escapeHtml(line)}</span>`;
	// colored as the block is (Syntax colors off: as it is)
	const plain = drawn?.querySelector('.oi-code[data-oi-plain]') != null;
	const colored = codeList.length ? highlight(codeList.join('\n'), plain ? undefined : language).split('\n') : [];
	const bodyList = colored.map((html, index) => prefixList[index] + html);
	// the language in its corner, as drawn: a click there opens the header line
	const label = !whole ? drawn?.querySelector('.oi-code-label')?.textContent : undefined;
	const corner = label ? `<span class="oi-code-corner oi-source-corner"><span class="oi-code-label" data-oi-edit-header title="${escapeHtml(t('Change the language'))}">${escapeHtml(label)}</span></span>` : '';
	// numbered as the block draws them (LineNumber): each line its own box with its number beside it
	const gutter = drawn?.querySelector('.oi-code-gutter');
	const first = gutter ? Number.parseInt(gutter.textContent ?? '1', 10) : Number.NaN;
	if (!Number.isFinite(first)) return corner + [...(head === undefined ? [] : [quiet(head)]), ...bodyList, ...(foot === undefined ? [] : [quiet(foot)])].join('\n');
	const box = (html: string, number?: number): string => `<div class="oi-source-line"${number === undefined ? '' : ` data-oi-line="${number}"`}>${html || '<br>'}</div>`;
	return corner + (head === undefined ? '' : box(quiet(head))) + closeEachLine(bodyList).map((html, index) => box(html, first + index)).join('') + (foot === undefined ? '' : box(quiet(foot)));
}

/** Lines of highlighted code, each whole: a token that runs on (a string over lines) is closed at a line's end and opened again on the next. */
function closeEachLine(lineList: readonly string[]): string[] {
	let carry = '';
	return lineList.map((line) => {
		const html = carry + line;
		// the code's spans are never nested: one opened after the last close runs on
		const lastClose = html.lastIndexOf('</span>');
		const lastOpen = html.lastIndexOf('<span');
		const tag = lastOpen > lastClose ? /^<span[^>]*>/.exec(html.slice(lastOpen))?.[0] : undefined;
		carry = tag ?? '';
		return tag ? `${html}</span>` : html;
	});
}

const copyIcon = '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" aria-hidden="true"><rect x="5.5" y="5.5" width="8" height="8" rx="1.6"/><path d="M10.5 3.5v-.4A1.6 1.6 0 0 0 8.9 1.5H4.1A1.6 1.6 0 0 0 2.5 3.1v4.8a1.6 1.6 0 0 0 1.6 1.6h.4"/></svg>';
const copiedIcon = '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8.5l3.2 3L13 4.5"/></svg>';

function languageOf(block: ResolvedBlock): string | undefined {
	const value = block.property.get('Language');
	return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}

function draw(frame: HTMLElement, block: ResolvedBlock, context: RenderContext): void {
	const language = languageOf(block);
	const showLabel = context.setting('Code.LanguageLabel') !== false;
	const showCopy = context.setting('Code.CopyButton') !== false;
	// `Code {LineNumber: True}: Python` changes one block; the settings hold for the rest
	const own = (name: string, id: string): boolean => {
		const value = block.property.get(name);
		return typeof value === 'boolean' ? value : context.setting(id) === true;
	};
	// LineNumber: True, or the number of its first line (LineNumber: 10)
	const lineValue = block.property.get('LineNumber');
	const firstLine = typeof lineValue === 'number' && Number.isFinite(lineValue) ? Math.round(lineValue) : 1;
	const lineNumber = typeof lineValue === 'number' ? true : own('LineNumber', 'Code.LineNumber');
	const wrap = own('Wrap', 'Code.Wrap') && !lineNumber;
	const color = context.setting('Code.Highlight') !== false;
	const output = block.property.get('Output');
	// the language as its community writes it: python → Python, cpp → C++
	const label = languageName(language) ?? '';
	const code = color ? highlight(block.body, language) : highlight(block.body, undefined);
	const lineCount = block.body.split('\n').length;
	const digit = String(firstLine + lineCount - 1).length;
	frame.innerHTML =
		`<div class="oi-code${wrap ? ' oi-code-wrap' : ''}"${language ? ` data-oi-language="${escapeHtml(resolveLanguage(language) ?? language)}"` : ''}${color ? '' : ' data-oi-plain'} style="${escapeHtml([blockStyle(language, context), lineNumber ? `--oi-code-digit: ${digit}` : '', wrap ? '--oi-code-white-space: pre-wrap; --oi-code-column: minmax(0, 1fr)' : ''].filter(Boolean).join('; '))}">` +
		`<div class="oi-code-corner">${showLabel && label ? `<span class="oi-code-label" title="${resolveLanguage(language) ? t('Highlighted as') : t('Not highlighted')}: ${escapeHtml(label)}">${escapeHtml(label)}</span>` : ''}` +
		`<button type="button" class="oi-code-line-toggle" data-oi-interactive aria-pressed="${lineNumber}" title="${lineNumber ? t('Hide line numbers') : t('Show line numbers')}" aria-label="${t('Line numbers')}">#</button>` +
		`${showCopy ? `<button type="button" class="oi-code-copy" data-oi-interactive title="${t('Copy')}" aria-label="${t('Copy')}">${copyIcon}</button>` : ''}</div>` +
		`<div class="oi-code-body">${lineNumber ? `<div class="oi-code-gutter" aria-hidden="true">${Array.from({ length: lineCount }, (_, index) => firstLine + index).join('\n')}</div>` : ''}` +
		`<pre><code>${code || '<span data-oi-s="0"> </span>'}</code></pre></div>` +
		(typeof output === 'string' ? `<pre class="oi-code-output">${escapeHtml(output)}</pre>` : '') +
		'</div>';
	// line numbers on or off for this block: its own LineNumber, or none when that is what Setting says anyway
	frame.querySelector<HTMLButtonElement>('.oi-code-line-toggle')?.addEventListener('click', (event) => {
		event.stopPropagation();
		const next = !lineNumber;
		context.setProperty('LineNumber', next === (context.setting('Code.LineNumber') === true) ? undefined : next);
	});
	frame.querySelector<HTMLButtonElement>('.oi-code-copy')?.addEventListener('click', (event) => {
		const button = event.currentTarget as HTMLButtonElement;
		void navigator.clipboard?.writeText(block.body).then(
			() => {
				button.innerHTML = copiedIcon;
				button.title = t('Copied');
				setTimeout(() => {
					button.innerHTML = copyIcon;
					button.title = t('Copy');
				}, 1200);
			},
			() => undefined,
		);
	});
}

const codeBlockType: BlockTypeDefinition = {
	name: 'Code',
	textBody: true,
	fontRole: 'Code',
	// its parts a theme's CSS may name (Hook 1)
	hookList: [
		{ selector: '.oi-code', explain: 'The code block; [data-oi-language="Python"] for one language' },
		{ selector: '.oi-code-body pre', explain: 'The code itself' },
		{ selector: '.oi-code-keyword, .oi-code-string, .oi-code-comment, .oi-code-number, .oi-code-function, .oi-code-type, .oi-code-operator, .oi-code-punctuation', explain: 'Each kind of word, colored by the Code tokens' },
		{ selector: '.oi-code-label', explain: 'The language in the corner' },
		{ selector: '.oi-code-copy', explain: 'The Copy button' },
		{ selector: '.oi-code-line-toggle', explain: 'The line numbers button' },
		{ selector: '.oi-code-gutter', explain: 'The line numbers' },
		{ selector: '.oi-code-output', explain: 'What a run printed' },
		{ selector: '.oi-code-inline', explain: 'Inline code in a line of text' },
	],
	content: 'Raw',
	guide: () => import('./guide').then((module) => module.codeGuide),
	argument: 'Language',
	aliasList: [
		{ marker: '```', opening: 'Argument', repeat: true },
		{ marker: '~~~', opening: 'Argument', repeat: true },
	],
	render: {
		mount(frame, block, context) {
			let now = { block, context };
			draw(frame, block, context);
			return {
				update(next, nextContext) {
					now = { block: next, context: nextContext };
					draw(frame, next, nextContext);
					return 'Done';
				},
				// another theme (or a rule added, renamed, taken away): the block takes the look of the rule it now comes under
				theme(theme) {
					now = { ...now, context: { ...now.context, theme } };
					const element = frame.querySelector<HTMLElement>('.oi-code');
					if (element) element.setAttribute('style', blockStyle(languageOf(now.block), now.context));
				},
			};
		},
	},
	// typed where it is, in its colors, as a code editor: no second copy drawn under it
	edit: { kind: 'SourcePreview', colorSource: colorCodeSource },
	inline: {
		render(content, property, _context, offset) {
			const language = property.get('Language');
			return `<code class="oi-code-inline">${highlight(content, typeof language === 'string' ? language : undefined, offset)}</code>`;
		},
	},
	templateList: [
		{ title: 'Code', icon: '</>', source: 'Code:', keywordList: ['program', 'snippet', 'fence'], explain: 'Type the language after "Code:" (Python, JavaScript, Rust…)' },
		{ title: 'Code (Python)', icon: 'Py', source: 'Code: Python', keywordList: ['python', 'py'] },
		{ title: 'Code (JavaScript)', icon: 'JS', source: 'Code: JavaScript', keywordList: ['javascript', 'js'] },
	],
	token: codeToken,
	tokenSample: codeTokenSample,
	style: codeStyle,
	plainText: (block) => block.body,
};

export const codeModule: ModuleDefinition = {
	kind: 'Module',
	name: 'Code',
	publisher: 'Octaether',
	language: { 'zh-Hans': () => import('./language/zh-Hans').then((module) => module.default) },
	version: '1.2.0',
	title: 'Code',
	explain:
		'Code blocks: "Code: Python" with the code on the indented lines below, or a Markdown fence (```Python … ```) as in Obsidian. Highlighting for JavaScript, TypeScript, Python, Rust, C/C++, C#, Java, Kotlin, Swift, Go, Dart, Scala, PHP, Ruby, Lua, Haskell, MATLAB, SQL, Shell, PowerShell, R, Julia, LaTeX, HTML, CSS, JSON, YAML, and Markdown, and any language of your own; inline code is `code` or {Code: …}. Running code comes later.',
	settingList: [
		{ id: 'Code.LanguageLabel', title: 'Show the language', type: 'Toggle', default: true, explain: 'The language (after "Code:" or ```) appears in the corner of the block.' },
		{ id: 'Code.CopyButton', title: 'Copy button', type: 'Toggle', default: true, explain: 'A Copy button appears when the pointer is over a code block.' },
		{ id: 'Code.LineNumber', title: 'Line numbers', type: 'Toggle', default: false, explain: 'Numbers every line. Long lines then scroll sideways instead of wrapping.' },
		{ id: 'Code.Wrap', title: 'Wrap long lines', type: 'Toggle', default: false, explain: 'Long lines continue on the next line instead of scrolling sideways.' },
		{ id: 'Code.Highlight', title: 'Syntax colors', type: 'Toggle', default: true, explain: 'Colors keywords, strings, numbers, comments, and function names.' },
		{ id: 'Code.TabSize', title: 'Tab width', type: 'Choice', choiceList: ['2', '4', '8'], default: '4', explain: 'How many spaces a tab takes in code blocks.' },
		{
			id: 'Code.CodeLanguage',
			title: 'Code languages of your own',
			type: 'Custom',
			default: null,
			explain: 'For code in a language the app doesn’t color: its keywords, types, comments, and strings, as a small file. A new one goes into the open vault (.oi/CodeLanguage/, so it travels with it); with no vault open, into this browser, for every vault opened here.',
			// loaded only when Setting shows it
			mount: (element) => {
				let stop: (() => void) | undefined;
				let gone = false;
				void import('./own-language').then((module) => {
					if (!gone) stop = module.mountLanguageList(element);
				});
				return () => {
					gone = true;
					stop?.();
				};
			},
		},
	],
	blockTypeList: [codeBlockType],
	// your languages, read now and whenever the vault's files change
	activate: (context) => {
		// in a chunk of its own: most vaults have no language of their own
		let stop: (() => void) | undefined;
		let gone = false;
		void import('./own-language').then((module) => {
			if (!gone) stop = module.startOwnLanguage(context);
		});
		return () => {
			gone = true;
			stop?.();
		};
	},
};
