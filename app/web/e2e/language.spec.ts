// Another language without a restart: Setting stays where it was, every word changes, and Ctrl+Z goes
// back through the language and the changes before it, in order.

import { expect, test } from '@playwright/test';
import { click, noError, openEditor, slide, start, undo } from './helper';

const han = /[一-鿿]/;

test('the language, live, in the one history', async ({ page }) => {
	const errorList = await start(page, { setting: { 'Theme.Active': 'Glass' } });
	await openEditor(page, 'Surface');
	await page.evaluate(() => ((window as unknown as { stay: string }).stay = 'same page'));
	await slide(page, '[data-glass="Glass.Frame"]', 12);
	await page.waitForTimeout(1000);
	await click(page, '.theme-editor-nav [data-part="Type"]');
	await page.waitForTimeout(200);
	await page.selectOption('.theme-language [data-language]', 'zh-Hans');
	await page.waitForTimeout(1000);
	const zh = await page.evaluate(() => ({
		stay: (window as unknown as { stay?: string }).stay,
		lang: document.documentElement.lang,
		part: document.querySelector<HTMLElement>('.theme-editor-nav [aria-pressed="true"]')?.dataset.part,
		nav: [...document.querySelectorAll('.setting-nav [data-section]')].map((item) => item.textContent).join(','),
		tip: document.getElementById('ribbonSetting')?.title ?? '',
	}));
	expect(zh.stay).toBe('same page');
	expect(zh.lang).toBe('zh-Hans');
	expect(zh.part).toBe('Type');
	expect(zh.nav).toMatch(/外观/);
	expect(zh.tip).toMatch(han);
	await undo(page);
	const back = await page.evaluate(() => ({ lang: document.documentElement.lang, nav: [...document.querySelectorAll('.setting-nav [data-section]')].map((item) => item.textContent).join(',') }));
	expect(back.lang).toBe('en');
	expect(back.nav).toMatch(/Appearance/);
	expect(back.nav).not.toMatch(han);
	await click(page, '.theme-editor-nav [data-part="Surface"]');
	await page.waitForTimeout(200);
	await undo(page);
	expect(await page.locator('[data-glass="Glass.Frame"]').inputValue()).toBe('66');
	noError(errorList);
});

/** The app's own words left in Chinese (not a note's, a file's, or a tab's name): every text and tooltip on screen. */
async function chineseLeft(page: import('@playwright/test').Page): Promise<string[]> {
	return page.evaluate(() => {
		const own = '.oi-note, .tree-name, .vault-name, .search-result, .tab-title, .view-title, .start-recent, .note-head, .file-view, [data-oi-literal], textarea, code, [data-language] option';
		const han = /[一-鿿]/;
		const left: string[] = [];
		const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
		for (let node = walker.nextNode(); node; node = walker.nextNode()) {
			const element = node instanceof Element ? node : node.parentElement;
			if (!element || element.closest(own) || element.closest('[hidden]')) continue;
			if (node.nodeType === Node.TEXT_NODE && han.test(node.nodeValue ?? '')) left.push(node.nodeValue!.trim());
			if (node instanceof Element) for (const name of ['title', 'aria-label', 'placeholder']) if (han.test(node.getAttribute(name) ?? '')) left.push(`${name}: ${node.getAttribute(name)}`);
		}
		return [...new Set(left)];
	});
}

test('Chinese and back: not one word of the app left in Chinese (the window, Setting, the theme editor)', async ({ page }) => {
	const errorList = await start(page);
	await openEditor(page, 'Type');
	await page.selectOption('.theme-language [data-language]', 'zh-Hans');
	await page.waitForTimeout(800);
	// every part of the theme editor drawn in Chinese once
	for (const part of ['Layout', 'Surface', 'Color', 'Shape', 'Block', 'Type']) {
		await click(page, `.theme-editor-nav [data-part="${part}"]`);
		await page.waitForTimeout(100);
	}
	await page.selectOption('.theme-language [data-language]', 'en');
	await page.waitForTimeout(800);
	expect(await chineseLeft(page)).toEqual([]);
	for (const part of ['Layout', 'Surface', 'Color', 'Shape', 'Block']) {
		await click(page, `.theme-editor-nav [data-part="${part}"]`);
		await page.waitForTimeout(100);
		expect(await chineseLeft(page), part).toEqual([]);
	}
	await page.keyboard.press('Escape');
	await page.waitForTimeout(300);
	expect(await chineseLeft(page)).toEqual([]);
	noError(errorList);
});

test('Chinese: the quick notes’ notice and the graph’s tools', async ({ page }) => {
	await start(page, { language: 'zh-Hans', guide: false });
	await click(page, '[data-action="QuickNote"]');
	await page.waitForTimeout(1000);
	const text = await page.evaluate(() => document.querySelector<HTMLElement>('.sidebar')?.innerText ?? '');
	const left = text.split('\n').filter((line) => /[A-Za-z]{4,}/.test(line) && !/\.zip|Alt\+N/.test(line));
	expect(left).toEqual([]);
});

test('Chinese: the graph’s tools', async ({ page }) => {
	await start(page, { language: 'zh-Hans' });
	await click(page, '#ribbonGraph');
	await page.locator('.graph-tool').waitFor();
	const graph = await page.locator('.graph-tool').innerText();
	expect(graph).toMatch(/未解析|未链接/);
	expect(graph).not.toMatch(/Unresolved|Unlinked/);
});
