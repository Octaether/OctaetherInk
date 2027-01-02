// Played in the page of a debug build (OI_TEST_SCRIPT; script/page-test.mjs puts `zip` and `step` before it).
// Import: a vault's .zip goes in as a person does it, and its calendar note opens. Again: the app, opened
// anew, must come back to that note by itself, its tabs below the phone's clock and its last row of buttons above the
// home bar; then the phone is told to be dark (the clock in the photograph is white). What it saw is written into a
// vault named Report. Share: a file saved as the app saves one opens the phone's share sheet (in the photograph). Print: the print sheet, and text put on the clipboard.
if (window.top === window && location.protocol !== 'about:') {
	const shell = () => window.__TAURI_INTERNALS__;
	const report = async (name, text) => {
		await shell().invoke('vault_make', { vault: 'Report' }).catch(() => undefined);
		await shell().invoke('file_write', new TextEncoder().encode(text), { headers: { vault: 'Report', path: name } });
	};
	const errorList = [];
	window.addEventListener('error', (event) => errorList.push(String(event.message)));
	window.addEventListener('unhandledrejection', (event) => errorList.push(String(event.reason)));
	document.addEventListener('securitypolicyviolation', (event) => errorList.push(`refused by the CSP: ${event.violatedDirective} ${event.blockedURI}`));
	const until = async (what, find) => {
		for (let count = 0; count < 200; count++) {
			const found = find();
			if (found) return found;
			await new Promise((done) => setTimeout(done, 100));
		}
		throw new Error(`waited for ${what}`);
	};
	let edge = 'not looked at';
	const calendar = () => document.querySelector('.oi-calendar, [data-type="Calendar"]');
	/** What the shell answers to a command of the page's (its own function can't be listened in on; the request it makes can). */
	const answerOf = (command) =>
		new Promise((done, failed) => {
			const own = window.fetch;
			window.fetch = async (address, ...rest) => {
				const response = await own.call(window, address, ...rest);
				if (String(address).endsWith(`/${command}`)) response.headers.get('Tauri-Response') === 'ok' ? done(await response.clone().text()) : failed(new Error(`${command}: ${await response.clone().text()}`));
				return response;
			};
		});
	const play = {
		async Import() {
			const input = await until('the start screen', () => document.querySelector('.start-link') && document.querySelector('#fileInput'));
			const transfer = new DataTransfer();
			transfer.items.add(new File([Uint8Array.from(atob(zip), (c) => c.charCodeAt(0))], 'Study 2026-12-27.zip', { type: 'application/zip' }));
			input.files = transfer.files;
			input.dispatchEvent(new Event('change'));
			(await until('the import dialog', () => document.querySelector('.vault-modal [data-answer="Yes"]'))).click();
			const row = await until('the calendar note in the sidebar', () => document.querySelector('.sidebar [data-path="Calendar.oi"]'));
			row.click();
			await until('the calendar', calendar);
		},
		async Again() {
			await until('the calendar note, open by itself', calendar);
			await until('the page kept from zooming', () => document.querySelector('meta[name="viewport"]').content.includes('user-scalable=no'));
			const style = getComputedStyle(document.querySelector('.app'));
			const top = Number.parseFloat(style.paddingTop);
			const tab = document.querySelector('#tabBar').getBoundingClientRect();
			const button = document.querySelector('.ribbon-button').getBoundingClientRect();
			edge = `clock ${top}, tabs at ${tab.top}, buttons ${button.width} x ${button.height} to ${button.bottom} of ${innerHeight}, anchoring ${CSS.supports('overflow-anchor', 'auto')}, secure ${isSecureContext}, clipboard ${typeof navigator.clipboard?.writeText}, printing ${/page_print/.test(String(window.print))}`;
			if (!(top > 20 && tab.top >= top && button.bottom < innerHeight - 20 && button.height >= 44)) throw new Error(`the page's edges: ${edge}`);
			await shell().invoke('look_set', { mode: 'Dark' });
			await until('dark', () => matchMedia('(prefers-color-scheme: dark)').matches);
		},
		async Share() {
			await until('the calendar note, open by itself', calendar);
			const answer = answerOf('file_share');
			await new Promise((done) => setTimeout(done, 1500));
			const link = document.createElement('a');
			link.href = URL.createObjectURL(new Blob(['Shared from Octaether Ink']));
			link.download = 'Shared note.md';
			link.click();
			edge = await Promise.race([answer, new Promise((_, failed) => setTimeout(() => failed(new Error('nothing was shared')), 40000))]);
			await new Promise((done) => setTimeout(done, 2500));
		},
		async Print() {
			await until('the calendar note, open by itself', calendar);
			await until('printing by the phone', () => /page_print/.test(String(window.print)));
			const copied = answerOf('text_copy');
			void shell().invoke('text_copy', { text: 'Copied' });
			await copied;
			const answer = answerOf('page_print');
			window.print();
			await Promise.race([answer, new Promise((_, failed) => setTimeout(() => failed(new Error('nothing was printed')), 30000))]);
			await new Promise((done) => setTimeout(done, 2500));
		},
	};
	window.addEventListener('load', async () => {
		let result = 'Pass';
		try {
			await play[step]();
			await new Promise((done) => setTimeout(done, 1500));
		} catch (error) {
			result = `Fail: ${error.message}`;
		}
		const view = document.querySelector('#viewHeader')?.textContent?.replace(/\s+/g, ' ').trim();
		await report(`${step}.txt`, [result, `Errors: ${errorList.length ? errorList.join(' | ') : 'none'}`, `Header: ${view}`, `Edge: ${edge}`, `Page: ${document.body.innerText.replace(/\s+/g, ' ').slice(0, 1500)}`].join('\n'));
	});
}
