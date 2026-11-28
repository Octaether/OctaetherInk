// Small own syntax highlighter: comments, strings, numbers, keywords, function names.
// Every emitted piece carries data-oi-s (its source offset), so a click on any character
// opens the editor at exactly that character.

import { escapeHtml } from '@octaether/core-sdk';

export interface LanguageRule {
	keywordSet: ReadonlySet<string>;
	lineCommentList: readonly string[];
	blockComment?: readonly [string, string];
	tripleQuote?: boolean;
	backtick?: boolean;
	/** Names colored as types (beside the ones in PascalCase). */
	typeSet?: ReadonlySet<string>;
	/** Names colored as functions though no ( follows (print, len). */
	builtinSet?: ReadonlySet<string>;
	/** What opens and closes a string (default " and '). */
	quoteList?: readonly string[];
	/** Keywords match in any case (SQL). */
	caseInsensitive?: boolean;
}

const words = (text: string): ReadonlySet<string> => new Set(text.split(/\s+/).filter(Boolean));

const jsKeyword =
	'break case catch class const continue debugger default delete do else export extends finally for function if import in instanceof let new return super switch this throw try typeof var void while with yield async await of null undefined true false static get set from as';

const cLike = { lineCommentList: ['//'], blockComment: ['/*', '*/'] as const };

export const languageMap: Readonly<Record<string, LanguageRule>> = {
	JavaScript: { keywordSet: new Set(jsKeyword.split(' ')), ...cLike, backtick: true },
	TypeScript: {
		keywordSet: new Set(`${jsKeyword} type interface enum implements private protected public readonly abstract declare namespace keyof infer is satisfies unknown never any`.split(' ')),
		...cLike,
		backtick: true,
	},
	Python: {
		keywordSet: new Set('and as assert async await break class continue def del elif else except False finally for from global if import in is lambda None nonlocal not or pass raise return True try while with yield match case self print'.split(' ')),
		lineCommentList: ['#'],
		tripleQuote: true,
	},
	Rust: { keywordSet: new Set('as break const continue crate else enum extern false fn for if impl in let loop match mod move mut pub ref return self Self static struct super trait true type unsafe use where while async await dyn'.split(' ')), ...cLike },
	C: { keywordSet: new Set('auto break case char const continue default do double else enum extern float for goto if inline int long register return short signed sizeof static struct switch typedef union unsigned void volatile while bool true false NULL include define'.split(' ')), ...cLike },
	Java: { keywordSet: new Set('abstract boolean break byte case catch char class const continue default do double else enum extends final finally float for if implements import instanceof int interface long new null package private protected public return short static super switch this throw throws try void while true false var record'.split(' ')), ...cLike },
	Sql: { keywordSet: new Set('select from where and or not insert into values update set delete create table index join left right inner outer on group by order having limit as distinct null is in like between case when then else end primary key'.split(' ')), lineCommentList: ['--'] },
	Shell: { keywordSet: new Set('if then else elif fi for while do done case esac function in return export local echo'.split(' ')), lineCommentList: ['#'] },
	R: { keywordSet: new Set('if else repeat while function for in next break TRUE FALSE NULL Inf NaN NA library return'.split(' ')), lineCommentList: ['#'] },
	Julia: { keywordSet: new Set('function end if elseif else for while return using import module struct mutable begin let local global true false nothing do try catch'.split(' ')), lineCommentList: ['#'] },
	Latex: { keywordSet: new Set<string>(), lineCommentList: ['%'] },
	Go: { keywordSet: words('break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var true false nil iota'), ...cLike, backtick: true, typeSet: words('bool byte error float32 float64 int int8 int16 int32 int64 rune string uint uint8 uint16 uint32 uint64 any') },
	Kotlin: { keywordSet: words('as break class continue do else false for fun if in interface is null object package return super this throw true try typealias val var when while by catch constructor finally get import init override private protected public set companion data enum sealed open abstract suspend lateinit inline'), ...cLike, tripleQuote: true },
	Swift: { keywordSet: words('associatedtype class deinit enum extension fileprivate func import init inout internal let open operator private protocol public rethrows static struct subscript typealias var break case continue default defer do else fallthrough for guard if in repeat return switch where while as catch false is nil super self Self throw throws true try async await'), ...cLike, tripleQuote: true },
	CSharp: { keywordSet: words('abstract as base bool break byte case catch char checked class const continue decimal default delegate do double else enum event explicit extern false finally fixed float for foreach goto if implicit in int interface internal is lock long namespace new null object operator out override params private protected public readonly ref return sbyte sealed short sizeof stackalloc static string struct switch this throw true try typeof uint ulong unchecked unsafe ushort using var virtual void volatile while async await record'), ...cLike },
	PHP: { keywordSet: words('abstract and array as break callable case catch class clone const continue declare default do echo else elseif empty enddeclare endfor endforeach endif endswitch endwhile extends final finally fn for foreach function global goto if implements include instanceof insteadof interface isset list match namespace new or print private protected public readonly require return static switch throw trait try unset use var while yield true false null'), lineCommentList: ['//', '#'], blockComment: ['/*', '*/'] },
	Ruby: { keywordSet: words('alias and begin break case class def defined do else elsif end ensure false for if in module next nil not or redo rescue retry return self super then true undef unless until when while yield require attr_accessor attr_reader puts'), lineCommentList: ['#'], blockComment: ['=begin', '=end'] },
	Lua: { keywordSet: words('and break do else elseif end false for function goto if in local nil not or repeat return then true until while'), lineCommentList: ['--'], blockComment: ['--[[', ']]'] },
	Haskell: { keywordSet: words('case class data default deriving do else foreign if import in infix infixl infixr instance let module newtype of then type where qualified as hiding'), lineCommentList: ['--'], blockComment: ['{-', '-}'] },
	MATLAB: { keywordSet: words('break case catch classdef continue else elseif end for function global if otherwise parfor persistent return spmd switch try while'), lineCommentList: ['%'], blockComment: ['%{', '%}'], builtinSet: words('disp plot zeros ones size length numel sum mean max min abs sqrt fprintf') },
	Dart: { keywordSet: words('abstract as assert async await break case catch class const continue covariant default deferred do dynamic else enum export extends extension external factory false final finally for get if implements import in interface is late library mixin new null on operator part required rethrow return set show static super switch sync this throw true try typedef var void while with yield'), ...cLike, tripleQuote: true },
	Scala: { keywordSet: words('abstract case catch class def do else extends false final finally for forSome if implicit import lazy match new null object override package private protected return sealed super this throw trait try true type val var while with yield given using enum then'), ...cLike, tripleQuote: true },
	PowerShell: { keywordSet: words('begin break catch class continue data define do dynamicparam else elseif end exit filter finally for foreach from function if in param process return switch throw trap try until using var while'), lineCommentList: ['#'], blockComment: ['<#', '#>'], caseInsensitive: true },
	YAML: { keywordSet: words('true false null yes no on off'), lineCommentList: ['#'] },
	JSON: { keywordSet: words('true false null'), lineCommentList: [] },
	CSS: { keywordSet: words('important inherit initial unset revert none auto'), lineCommentList: [], blockComment: ['/*', '*/'] },
	HTML: { keywordSet: new Set<string>(), lineCommentList: [], blockComment: ['<!--', '-->'] },
	Markdown: { keywordSet: new Set<string>(), lineCommentList: [], quoteList: ['`'] },
};

/** Code languages of your own (`.oi/CodeLanguage/*.oi`, and this browser's): set by the app, read before the built-in ones. */
let ownLanguageMap = new Map<string, LanguageRule>();
let ownAliasMap = new Map<string, string>();

/** Your languages, each under its name and its aliases (lowercase). Code blocks draw again after it. */
export function setOwnLanguageList(list: readonly { name: string; alias: readonly string[]; rule: LanguageRule }[]): void {
	ownLanguageMap = new Map(list.map((item) => [item.name, item.rule]));
	ownAliasMap = new Map();
	for (const item of list) for (const alias of [item.name, ...item.alias]) ownAliasMap.set(alias.toLowerCase(), item.name);
}

/** Every language a code block can be in: the built-in ones, then yours. */
export function languageNameList(): string[] {
	return [...Object.keys(languageMap), ...[...ownLanguageMap.keys()].filter((name) => !(name in languageMap))];
}

/** Lowercase names and aliases as written after ``` (as in Obsidian and GitHub). */
const aliasMap: Readonly<Record<string, string>> = {
	javascript: 'JavaScript', js: 'JavaScript', jsx: 'JavaScript', mjs: 'JavaScript', cjs: 'JavaScript', json: 'JSON', jsonc: 'JSON',
	typescript: 'TypeScript', ts: 'TypeScript', tsx: 'TypeScript',
	python: 'Python', py: 'Python',
	rust: 'Rust', rs: 'Rust',
	c: 'C', h: 'C', cpp: 'C', 'c++': 'C', cc: 'C', hpp: 'C',
	java: 'Java',
	sql: 'Sql',
	shell: 'Shell', bash: 'Shell', sh: 'Shell', zsh: 'Shell',
	r: 'R',
	julia: 'Julia', jl: 'Julia',
	latex: 'Latex', tex: 'Latex',
	go: 'Go', golang: 'Go',
	kotlin: 'Kotlin', kt: 'Kotlin', kts: 'Kotlin',
	swift: 'Swift',
	csharp: 'CSharp', 'c#': 'CSharp', cs: 'CSharp',
	php: 'PHP',
	ruby: 'Ruby', rb: 'Ruby',
	lua: 'Lua',
	haskell: 'Haskell', hs: 'Haskell',
	matlab: 'MATLAB', m: 'MATLAB',
	dart: 'Dart',
	scala: 'Scala', sc: 'Scala',
	powershell: 'PowerShell', ps1: 'PowerShell', pwsh: 'PowerShell',
	yaml: 'YAML', yml: 'YAML',
	css: 'CSS', scss: 'CSS', less: 'CSS',
	html: 'HTML', xml: 'HTML', svg: 'HTML',
	markdown: 'Markdown', md: 'Markdown',
};

/** Languages as their own communities write them, for the label in a code block's corner. */
const displayNameMap: Readonly<Record<string, string>> = {
	javascript: 'JavaScript', js: 'JavaScript', mjs: 'JavaScript', cjs: 'JavaScript', jsx: 'JSX', json: 'JSON',
	typescript: 'TypeScript', ts: 'TypeScript', tsx: 'TSX',
	python: 'Python', py: 'Python',
	rust: 'Rust', rs: 'Rust',
	c: 'C', h: 'C', cpp: 'C++', 'c++': 'C++', cc: 'C++', hpp: 'C++', csharp: 'C#', 'c#': 'C#', cs: 'C#',
	java: 'Java', kotlin: 'Kotlin', kt: 'Kotlin', swift: 'Swift', go: 'Go', dart: 'Dart', scala: 'Scala',
	sql: 'SQL', shell: 'Shell', bash: 'Bash', sh: 'Shell', zsh: 'Zsh', powershell: 'PowerShell', ps1: 'PowerShell',
	r: 'R', julia: 'Julia', jl: 'Julia', matlab: 'MATLAB', latex: 'LaTeX', tex: 'TeX',
	html: 'HTML', css: 'CSS', xml: 'XML', yaml: 'YAML', yml: 'YAML', toml: 'TOML', markdown: 'Markdown', md: 'Markdown',
	ruby: 'Ruby', rb: 'Ruby', php: 'PHP', lua: 'Lua', perl: 'Perl', haskell: 'Haskell', text: 'Text', plaintext: 'Text', oi: 'OI',
};

/** `python` or `PY` → `Python`, `cpp` → `C++`; a name we don't know is shown as written. */
export function languageName(language: string | undefined): string | undefined {
	const name = language?.trim().split(/\s+/)[0];
	if (!name) return undefined;
	const own = ownAliasMap.get(name.toLowerCase());
	return own ?? displayNameMap[name.toLowerCase()] ?? name;
}

/** `python`, `Python`, `py`, or `python title=x` → `Python`; undefined when we don't highlight it. */
export function resolveLanguage(language: string | undefined): string | undefined {
	const name = language?.trim().split(/\s+/)[0];
	if (!name) return undefined;
	// yours first: a code language of your own may take a name the app has
	const own = ownAliasMap.get(name.toLowerCase());
	if (own) return own;
	if (languageMap[name]) return name;
	return aliasMap[name.toLowerCase()];
}

export function languageRule(language: string | undefined): LanguageRule | undefined {
	const name = resolveLanguage(language);
	return name ? (ownLanguageMap.get(name) ?? languageMap[name]) : undefined;
}

export function highlight(source: string, language: string | undefined, offset = 0): string {
	const rule = languageRule(language);
	const caseless = resolveLanguage(language) === 'Sql' || rule?.caseInsensitive === true;
	let out = '';
	let runStart = -1;
	let runText = '';
	const flush = (): void => {
		if (runText !== '') out += `<span data-oi-s="${offset + runStart}">${escapeHtml(runText)}</span>`;
		runText = '';
		runStart = -1;
	};
	const plain = (text: string, at: number): void => {
		if (runStart < 0) runStart = at;
		runText += text;
	};
	const token = (kind: string, text: string, at: number): void => {
		flush();
		out += `<span class="oi-code-${kind}" data-oi-s="${offset + at}">${escapeHtml(text)}</span>`;
	};
	if (!rule) {
		plain(source, 0);
		flush();
		return out;
	}
	let index = 0;
	while (index < source.length) {
		const rest = source.slice(index);
		const lineComment = rule.lineCommentList.find((marker) => rest.startsWith(marker));
		if (lineComment) {
			const end = source.indexOf('\n', index);
			const stop = end < 0 ? source.length : end;
			token('comment', source.slice(index, stop), index);
			index = stop;
			continue;
		}
		if (rule.blockComment && rest.startsWith(rule.blockComment[0])) {
			const end = source.indexOf(rule.blockComment[1], index + rule.blockComment[0].length);
			const stop = end < 0 ? source.length : end + rule.blockComment[1].length;
			token('comment', source.slice(index, stop), index);
			index = stop;
			continue;
		}
		const quote = rule.tripleQuote && (rest.startsWith('"""') || rest.startsWith("'''")) ? rest.slice(0, 3) : undefined;
		const character = source[index]!;
		const quoteList = rule.quoteList ?? ['"', "'"];
		if (quote || quoteList.includes(character) || (rule.backtick && character === '`')) {
			const marker = quote ?? character;
			let stop = index + marker.length;
			while (stop < source.length && !source.startsWith(marker, stop)) {
				if (source[stop] === '\\') stop++;
				else if (marker.length === 1 && marker !== '`' && source[stop] === '\n') break;
				stop++;
			}
			stop = Math.min(source.length, stop + (source.startsWith(marker, stop) ? marker.length : 0));
			token('string', source.slice(index, stop), index);
			index = stop;
			continue;
		}
		const number = /^(?:0[xX][0-9a-fA-F_]+|\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?)/.exec(rest);
		if (number && !/[\p{L}\p{N}_]/u.test(source[index - 1] ?? '')) {
			token('number', number[0], index);
			index += number[0].length;
			continue;
		}
		const word = /^[\p{L}_$][\p{L}\p{N}_$]*/u.exec(rest);
		if (word) {
			const text = word[0];
			const caseText = caseless ? text.toLowerCase() : text;
			if (rule.keywordSet.has(caseText)) token('keyword', text, index);
			else if (rule.typeSet?.has(text)) token('type', text, index);
			else if (rule.builtinSet?.has(text) || /^\s*\(/.test(source.slice(index + text.length))) token('function', text, index);
			// a name in PascalCase is a type or a class in most languages (String, HashMap)
			else if (/^[A-Z][a-z0-9]/.test(text)) token('type', text, index);
			else plain(text, index);
			index += text.length;
			continue;
		}
		const operator = /^[+\-*/%=<>!&|^~?:]+/.exec(rest);
		if (operator) {
			token('operator', operator[0], index);
			index += operator[0].length;
			continue;
		}
		if ('()[]{},;.'.includes(character)) {
			token('punctuation', character, index);
			index++;
			continue;
		}
		plain(character, index);
		index++;
	}
	flush();
	return out;
}
