// A code language of your own, as a file (`.oi/CodeLanguage/Kotlin.oi`, or in this browser):
// lists of words and the marks of comments and strings, nothing more. No patterns, so a language file
// can't slow the highlighter down or run anything.
//
//   Kind: CodeLanguage
//   Name: Kotlin
//   Format: Oi 1
//   Alias: [kt, kts]
//   Keyword: [fun, val, var, when, object]
//   Type: [Int, String, Boolean]
//   Builtin: [println, listOf]
//   LineComment: ["//"]
//   BlockComment: ["/*", "*/"]
//   String: ['"', "'"]
//   TripleQuote: True

import { formatPairLineList, parseDocument, sectionToMap, type PropertyValue } from '@octaether/core-format';
import type { LanguageRule } from './highlight';

export interface OwnLanguage {
	name: string;
	alias: string[];
	rule: LanguageRule;
	/** What the file said, for writing it back as it was. */
	keyword: string[];
	type: string[];
	builtin: string[];
}

const listOf = (value: PropertyValue | undefined): string[] => (Array.isArray(value) ? value.map(String) : value === undefined || value === null || value === '' ? [] : [String(value)]).map((item) => item.trim()).filter(Boolean);

/** A language file read; problems said in words. */
export function parseLanguageDocument(text: string): { language: OwnLanguage | undefined; problemList: string[] } {
	const document = parseDocument(text);
	if (document.kind !== 'Property') return { language: undefined, problemList: ['a code language file starts with "Kind: CodeLanguage"'] };
	const problemList = document.problemList.map((problem) => `line ${problem.line + 1}: ${problem.message}`);
	const map = sectionToMap(document.section);
	if (map.get('Kind') !== 'CodeLanguage') problemList.push('Kind must be CodeLanguage');
	const name = map.get('Name');
	if (typeof name !== 'string' || !/^[A-Z][A-Za-z0-9]*$/.test(name)) problemList.push('Name is the language in PascalCase, e.g. Kotlin');
	const lineComment = listOf(map.get('LineComment'));
	const block = listOf(map.get('BlockComment'));
	if (block.length !== 0 && block.length !== 2) problemList.push('BlockComment is two marks, the opening and the closing: ["/*", "*/"]');
	const quote = listOf(map.get('String'));
	if (quote.some((mark) => mark.length !== 1)) problemList.push('String lists single characters that open and close a string: [\'"\', "\'"]');
	const tooLong = [...lineComment, ...block].find((mark) => mark.length > 6);
	if (tooLong) problemList.push(`"${tooLong}" is too long for a comment mark`);
	if (problemList.length || typeof name !== 'string') return { language: undefined, problemList };
	const keyword = listOf(map.get('Keyword'));
	const type = listOf(map.get('Type'));
	const builtin = listOf(map.get('Builtin'));
	const caseInsensitive = map.get('CaseInsensitive') === true;
	const rule: LanguageRule = {
		keywordSet: new Set(caseInsensitive ? keyword.map((word) => word.toLowerCase()) : keyword),
		lineCommentList: lineComment,
		...(block.length === 2 ? { blockComment: [block[0]!, block[1]!] as const } : {}),
		...(map.get('TripleQuote') === true ? { tripleQuote: true } : {}),
		...(map.get('Backtick') === true ? { backtick: true } : {}),
		...(type.length ? { typeSet: new Set(type) } : {}),
		...(builtin.length ? { builtinSet: new Set(builtin) } : {}),
		...(quote.length ? { quoteList: quote } : {}),
		...(caseInsensitive ? { caseInsensitive: true } : {}),
	};
	return { language: { name, alias: listOf(map.get('Alias')), rule, keyword, type, builtin }, problemList: [] };
}

/** A language as its file's text. */
export function formatLanguageDocument(language: OwnLanguage): string {
	const { rule } = language;
	const lineList = ['Kind: CodeLanguage', `Name: ${language.name}`, 'Format: Oi 1'];
	const pair = (key: string, value: PropertyValue): void => void lineList.push(...formatPairLineList(key, value, 0));
	if (language.alias.length) pair('Alias', language.alias);
	if (language.keyword.length) pair('Keyword', language.keyword);
	if (language.type.length) pair('Type', language.type);
	if (language.builtin.length) pair('Builtin', language.builtin);
	if (rule.lineCommentList.length) pair('LineComment', [...rule.lineCommentList]);
	if (rule.blockComment) pair('BlockComment', [...rule.blockComment]);
	if (rule.quoteList) pair('String', [...rule.quoteList]);
	if (rule.tripleQuote) pair('TripleQuote', true);
	if (rule.backtick) pair('Backtick', true);
	if (rule.caseInsensitive) pair('CaseInsensitive', true);
	return `${lineList.join('\n')}\n`;
}

/** A new language to start from. */
export const languageStarter = `Kind: CodeLanguage
Name: Kotlin
Format: Oi 1
Alias: [kt, kts]
Keyword: [fun, val, var, when, object, class, if, else, return]
Type: [Int, String, Boolean]
Builtin: [println, listOf]
LineComment: ["//"]
BlockComment: ["/*", "*/"]
TripleQuote: True
`;
