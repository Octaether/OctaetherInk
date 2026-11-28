// Every note of the Guide vault opens, draws its blocks, and throws nothing: the widest check that
// every module loads and renders (in English and in Chinese).

import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { expect, test } from '@playwright/test';
import { noError, openNote, start } from './helper';

const guide = join(import.meta.dirname, '../../../sample/Guide');

function noteList(folder: string): string[] {
	return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
		const path = join(folder, entry.name);
		if (entry.isDirectory()) return entry.name === 'zh-Hans' ? [] : noteList(path);
		return entry.name.endsWith('.oi') ? [relative(guide, path).replace(/\\/g, '/')] : [];
	});
}

for (const language of ['en', 'zh-Hans']) {
	test(`every Guide note opens and draws (${language})`, async ({ page }) => {
		const errorList = await start(page, { language });
		const problem: string[] = [];
		for (const path of noteList(guide)) {
			await openNote(page, path);
			const shown = await page.evaluate(() => ({
				block: document.querySelectorAll('.view-content .oi-frame').length,
				problem: [...document.querySelectorAll('.view-content .oi-has-problem')].map((element) => element.textContent?.slice(0, 80) ?? ''),
			}));
			if (shown.block === 0) problem.push(`${path}: no block drawn`);
			for (const each of shown.problem) problem.push(`${path}: ${each}`);
		}
		expect(problem, problem.join('\n')).toEqual([]);
		noError(errorList);
	});
}
