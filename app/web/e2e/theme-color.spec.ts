// Every built-in theme's part colors, Light and Dark, against the reference in snapshot/: a change
// to the theme code that moves one color fails here. On purpose? `npm run e2e -- --update-snapshots`.

import { expect, test } from '@playwright/test';
import { click, openNote, start } from './helper';

const themeList = ['Classic', 'Folio', 'Desk', 'Dock', 'Notebook', 'Glass', 'Paper', 'HighContrast'];

for (const name of themeList) {
	test(`the colors of ${name}`, async ({ browser }) => {
		const color: Record<string, Record<string, string>> = {};
		for (const mode of ['Light', 'Dark']) {
			const context = await browser.newContext();
			const page = await context.newPage();
			await start(page, { setting: { 'Theme.Active': name, 'Theme.Mode': mode } });
			// the sidebar shown (an overlay one opens)
			const hidden = await page.evaluate(() => {
				const sidebar = document.querySelector<HTMLElement>('.sidebar');
				return !sidebar || sidebar.hidden || getComputedStyle(sidebar).display === 'none';
			});
			if (hidden) await click(page, '#ribbonSidebar');
			await page.waitForTimeout(300);
			const get = (list: Record<string, string>) =>
				page.evaluate((list) => Object.fromEntries(Object.entries(list).map(([key, selector]) => [key, document.querySelector(selector) ? getComputedStyle(document.querySelector(selector)!).backgroundColor : 'none'])), list);
			const shown = await get({
				ribbon: '.ribbon',
				sidebar: '.sidebar',
				tabBar: '.tab-bar',
				tab: '.tab.active',
				viewHeader: '.view-header',
				viewContent: '.view-content',
				page: '.page',
				status: '.status-bar',
				viewMode: '.view-mode',
				callout: '.oi-frame[data-oi-type="Callout"]',
			});
			await openNote(page, 'Block/Board.oi');
			Object.assign(shown, await get({ masonryCard: '.oi-masonry > .oi-frame' }));
			await openNote(page, 'Example/Planner.oi');
			Object.assign(shown, await get({ tableCard: '.oi-table-card', lane: '.oi-table-lane' }));
			color[mode] = shown;
			await context.close();
		}
		expect(JSON.stringify(color, null, '\t')).toMatchSnapshot(`color-${name}.json`);
	});
}

test('the tab’s icon and the browser’s bar follow the theme and its mode', async ({ page }) => {
	await start(page, { setting: { 'Theme.Active': 'Folio', 'Theme.Mode': 'Light' } });
	const look = (): Promise<{ icon: string; bar: string }> =>
		page.evaluate(() => ({
			icon: decodeURIComponent(document.querySelector<HTMLLinkElement>('link[rel="icon"]')!.href),
			bar: document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content,
		}));
	// Folio's design (the official logo): its red on its paper
	await expect.poll(async () => (await look()).icon, { timeout: 10000 }).toContain('rgb(209, 50, 29)');
	const folio = await look();
	expect(folio.icon).toContain('data:image/svg+xml');
	expect(folio.bar).toBe('rgb(250, 250, 248)');
	await page.evaluate(() => {
		const store = JSON.parse(localStorage.getItem('OctaetherInk.Setting') ?? '{}');
		localStorage.setItem('OctaetherInk.Setting', JSON.stringify({ ...store, 'Theme.Active': 'Classic', 'Theme.Mode': 'Dark' }));
	});
	await page.reload();
	// Classic's own design, by night too: gold on black, as octaether.com
	await expect.poll(async () => (await look()).icon, { timeout: 10000 }).toContain('#c8a032');
	const classic = await look();
	expect(classic.icon).not.toBe(folio.icon);
	expect(classic.bar).not.toBe(folio.bar);
});
