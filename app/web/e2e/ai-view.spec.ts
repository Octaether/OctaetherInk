// The AI's picture of the window (view_app): off unless you turn it on; when on, in Manual mode the
// picture is shown and waits for Allow before it goes to the provider (a faked one here).

import { expect, test, type Page } from '@playwright/test';
import { click, noError, start } from './helper';

/** Claude's answer as server-sent events. */
function stream(eventList: unknown[]): string {
	return eventList.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('');
}
const askForPicture = stream([
	{ type: 'message_start' },
	{ type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 'toolu_1', name: 'view_app', input: {} } },
	{ type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: '{}' } },
	{ type: 'content_block_stop', index: 0 },
	{ type: 'message_delta', delta: { stop_reason: 'tool_use' } },
	{ type: 'message_stop' },
]);
const answer = stream([
	{ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
	{ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'It looks fine.' } },
	{ type: 'content_block_stop', index: 0 },
	{ type: 'message_delta', delta: { stop_reason: 'end_turn' } },
	{ type: 'message_stop' },
]);

async function chatWith(page: Page, viewApp: boolean): Promise<{ bodyList: string[] }> {
	await page.addInitScript(() => {
		if (sessionStorage.getItem('OctaetherInk.AISet')) return;
		sessionStorage.setItem('OctaetherInk.AISet', '1');
		localStorage.setItem('OctaetherInk.AI', JSON.stringify({ current: 'Anthropic', list: [{ provider: 'Anthropic', model: 'claude-opus-5-5' }] }));
		localStorage.setItem('OctaetherInk.Secret.AI.Key.Anthropic', 'test-key');
	});
	const bodyList: string[] = [];
	await page.route('https://api.anthropic.com/**', async (route) => {
		const body = route.request().postData() ?? '';
		bodyList.push(body);
		await route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream', 'access-control-allow-origin': '*' }, body: bodyList.length === 1 ? askForPicture : answer });
	});
	return { bodyList };
}

test('the app’s picture: off by default, the AI told where to turn it on', async ({ page }) => {
	const { bodyList } = await chatWith(page, false);
	const errorList = await start(page, { enabled: { AI: true } });
	await click(page, '#ribbonAI');
	const ask = page.locator('.oi-composer textarea');
	await ask.waitFor();
	await ask.fill('How does my theme look?');
	await click(page, '.oi-composer-send');
	await expect(page.locator('.oi-chat')).toContainText('It looks fine.', { timeout: 15000 });
	expect(bodyList).toHaveLength(2);
	expect(bodyList[1]).toContain('Let the AI see the app');
	expect(bodyList[1]).not.toContain('"type":"image"');
	noError(errorList);
});

test('the app’s picture, turned on: shown in Manual mode, sent only after Allow', async ({ page }) => {
	const { bodyList } = await chatWith(page, true);
	const errorList = await start(page, { enabled: { AI: true }, setting: { 'AI.ViewApp': true } });
	await click(page, '#ribbonAI');
	const ask = page.locator('.oi-composer textarea');
	await ask.waitFor();
	await ask.fill('How does my theme look?');
	await click(page, '.oi-composer-send');
	const shot = page.locator('.oi-chat-approve img.oi-chat-shot');
	await shot.waitFor({ timeout: 15000 });
	// a real picture of the window, not an empty one
	expect(await shot.evaluate((image) => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(400);
	expect(bodyList).toHaveLength(1);
	await click(page, '[data-approve="Allow"]');
	await expect(page.locator('.oi-chat')).toContainText('It looks fine.', { timeout: 15000 });
	expect(bodyList[1]).toContain('"type":"image"');
	// what the AI saw stays in the chat, under the step that took it
	await expect(page.locator('.oi-chat-tool img.oi-chat-shot')).toHaveCount(1);
	noError(errorList);
});

test('a note’s picture: one block of it, the plot alone, shown in the chat as the AI saw it', async ({ page }) => {
	await page.addInitScript(() => {
		if (sessionStorage.getItem('OctaetherInk.AISet')) return;
		sessionStorage.setItem('OctaetherInk.AISet', '1');
		localStorage.setItem('OctaetherInk.AI', JSON.stringify({ current: 'Anthropic', list: [{ provider: 'Anthropic', model: 'claude-opus-5-5' }] }));
		localStorage.setItem('OctaetherInk.Secret.AI.Key.Anthropic', 'test-key');
	});
	const lookAtPlot = stream([
		{ type: 'message_start' },
		{ type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 'toolu_1', name: 'view_note', input: {} } },
		{ type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: '{"path":"Block/Plot.oi","block":"Plot 2"}' } },
		{ type: 'content_block_stop', index: 0 },
		{ type: 'message_delta', delta: { stop_reason: 'tool_use' } },
		{ type: 'message_stop' },
	]);
	const bodyList: string[] = [];
	await page.route('https://api.anthropic.com/**', async (route) => {
		bodyList.push(route.request().postData() ?? '');
		await route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream', 'access-control-allow-origin': '*' }, body: bodyList.length === 1 ? lookAtPlot : answer });
	});
	const errorList = await start(page, { enabled: { AI: true } });
	await click(page, '#ribbonAI');
	const ask = page.locator('.oi-composer textarea');
	await ask.waitFor();
	await ask.fill('Does the second plot look right?');
	await click(page, '.oi-composer-send');
	await expect(page.locator('.oi-chat')).toContainText('It looks fine.', { timeout: 20000 });
	expect(bodyList[1]).toContain('Plot 2 in Block/Plot.oi, as drawn:');
	expect(bodyList[1]).toContain('"type":"image"');
	// the plot alone: about as wide as the page's column, far shorter than the whole note
	const shot = page.locator('.oi-chat-tool img.oi-chat-shot');
	await expect(shot).toHaveCount(1);
	const size = await shot.evaluate((image) => ({ width: (image as HTMLImageElement).naturalWidth, height: (image as HTMLImageElement).naturalHeight }));
	expect(size.width).toBeGreaterThan(300);
	expect(size.height).toBeLessThan(900);
	noError(errorList);
});
