// Every ribbon place with every sidebar place: where the parts are in the window, and the theme
// card's little picture drawn the same way.

import { expect, test } from '@playwright/test';
import { click, noError, openEditor, start } from './helper';

interface Box {
	left: number;
	right: number;
	top: number;
	bottom: number;
	width: number;
	height: number;
}

test('every ribbon place with every sidebar place: the window and its picture', async ({ page }) => {
	const errorList = await start(page);
	await openEditor(page, 'Layout');
	const bad: string[] = [];
	for (const ribbon of ['Left', 'Right', 'Top', 'Bottom', 'Dock', 'Hidden']) {
		for (const sidebar of ['Left', 'Right', 'Float', 'Overlay']) {
			await click(page, `[data-layout="Ribbon"][data-value="${ribbon}"]`);
			await click(page, `[data-layout="Sidebar"][data-value="${sidebar}"]`);
			await page.waitForTimeout(120);
			const box = await page.evaluate(() => {
				const rect = (selector: string): Box | undefined => {
					const element = document.querySelector(selector);
					if (!element || getComputedStyle(element).display === 'none') return undefined;
					const r = element.getBoundingClientRect();
					return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), width: Math.round(r.width), height: Math.round(r.height) };
				};
				return {
					ribbon: rect('.ribbon'),
					sidebar: rect('.sidebar'),
					workspace: rect('.workspace'),
					width: innerWidth,
					height: innerHeight,
					thumbRibbon: rect('.theme-editor-thumb .tt-ribbon'),
					thumbSide: rect('.theme-editor-thumb .tt-side'),
					thumbMain: rect('.theme-editor-thumb .tt-main'),
				};
			});
			const { ribbon: r, sidebar: s, workspace: k, thumbRibbon: tr, thumbSide: ts, thumbMain: tm } = box;
			const problem: string[] = [];
			if (ribbon === 'Left' && !(r && r.left === 0 && r.height > 600)) problem.push('ribbon not at the left');
			if (ribbon === 'Right' && !(r && r.right >= box.width - 1 && r.height > 600)) problem.push('ribbon not at the right');
			if (ribbon === 'Top' && !(r && r.top === 0 && r.width > 1000)) problem.push('ribbon not across the top');
			if (ribbon === 'Bottom' && !(r && r.bottom >= box.height - 1 && r.width > 1000)) problem.push('ribbon not across the foot');
			if (sidebar === 'Left' && !(s && k && s.right <= k.left + 1)) problem.push('sidebar not left of the page');
			if (sidebar === 'Right' && !(s && k && s.left >= k.right - 1)) problem.push('sidebar not right of the page');
			if (k && k.width < 600) problem.push(`page squeezed (${k.width})`);
			if (!tm || tm.width < 60) problem.push('picture: no page');
			if (ribbon === 'Right' && !(tr && tm && tr.left >= tm.right - 1)) problem.push('picture: ribbon not at the right');
			if (ribbon === 'Bottom' && !(tr && tm && tr.top >= tm.bottom - 1)) problem.push('picture: ribbon not at the foot');
			if (sidebar === 'Right' && !(ts && tm && ts.left >= tm.right - 1)) problem.push('picture: sidebar not right of the page');
			if (problem.length) bad.push(`${ribbon}/${sidebar}: ${problem.join(', ')}`);
		}
	}
	expect(bad, bad.join('\n')).toEqual([]);
	noError(errorList);
});
