// @vitest-environment happy-dom
// Your setup in one file: what it carries (never the AI key), how a part is brought in over yours.
import { beforeEach, describe, expect, it } from 'vitest';
import { collectSetup, mergedPart, readSetup, setupPartList } from '../src/setup-file';

describe('a setup file', () => {
	beforeEach(() => localStorage.clear());

	it('carries settings, hotkeys, the language, themes, snippets; never the AI key or a draft', () => {
		localStorage.setItem('OctaetherInk.Setting', JSON.stringify({ 'Math.LimitBlock': 'Side', 'Math.Shortcut': [['pi', 'π', 'Your own', 'Typed']] }));
		localStorage.setItem('OctaetherInk.Language', 'zh-Hans');
		localStorage.setItem('OctaetherInk.Theme', JSON.stringify({ Forest: 'Kind: Theme\nName: Forest' }));
		localStorage.setItem('OctaetherInk.AI', JSON.stringify({ key: 'secret' }));
		localStorage.setItem('OctaetherInk.Draft', 'unsaved');
		const setup = collectSetup('1.3.0');
		expect(setup.Kind).toBe('OctaetherInkSetup');
		expect(Object.keys(setup.Part).sort()).toEqual(['Language', 'Setting', 'Theme']);
		expect(JSON.stringify(setup)).not.toContain('secret');
		expect(JSON.stringify(setup)).not.toContain('unsaved');
		expect(setupPartList.map((part) => part.key as string)).not.toContain('OctaetherInk.AI');
		// and reads back
		expect(readSetup(JSON.stringify(setup))?.Part.Language).toBe('zh-Hans');
		expect(readSetup('{"Kind":"Other"}')).toBeUndefined();
		expect(readSetup('not json')).toBeUndefined();
	});

	it('brings a part in over yours: a map keeps what the file doesn’t say, anything else is the file’s', () => {
		expect(mergedPart({ a: 1, b: 2 }, { b: 3, c: 4 })).toEqual({ a: 1, b: 3, c: 4 });
		expect(mergedPart('en', 'zh-Hans')).toBe('zh-Hans');
		expect(mergedPart(['x'], ['y'])).toEqual(['y']);
		expect(mergedPart(undefined, { a: 1 })).toEqual({ a: 1 });
	});
});
