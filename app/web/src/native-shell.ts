// What a web page does through its browser and a native app through the phone (app/native/src-tauri/src/look.rs, share.rs):
// - its light or dark: the clock over the page, the keyboard, and the system's own menus go with the theme shown, not with
//   the phone's own setting; following the system, they are left to it
// - a file to save (a picture, Markdown, a vault's .zip): the phone's share sheet, with Save to Files in it
// - a link out of the app: the phone's browser
// - printing, messages (`alert`), and copying, which a page in an app may not do by itself

interface NativeCall {
	invoke(command: string, argument?: unknown, option?: { headers: Record<string, string> }): Promise<unknown>;
}

const shell = (): NativeCall => (window as unknown as { __TAURI_INTERNALS__: NativeCall }).__TAURI_INTERNALS__;

/** Any place in the app that saves a file clicks a link made for it (`download`): here that opens the share sheet. */
function shareDownload(failed: () => void): void {
	const click = HTMLAnchorElement.prototype.click;
	HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement): void {
		if (!this.download || !/^(blob|data):/.test(this.href)) {
			click.call(this);
			return;
		}
		const name = this.download;
		void fetch(this.href)
			.then((answer) => answer.arrayBuffer())
			.then((data) => shell().invoke('file_share', new Uint8Array(data), { headers: { name: encodeURIComponent(name) } }))
			.catch(failed);
	};
}

const isOutside = (address: string): boolean => /^(https?|mailto):/i.test(address) && !address.startsWith(location.origin);

function openOutside(): void {
	const open = (address: string): void => void shell().invoke('link_open', { address }).catch(() => undefined);
	const own = window.open.bind(window);
	window.open = (address, ...rest) => {
		const text = String(address ?? '');
		if (!isOutside(text)) return own(address, ...rest);
		open(text);
		return null;
	};
	document.addEventListener('click', (event) => {
		const link = (event.target as Element).closest?.<HTMLAnchorElement>('a[href]');
		if (!link || event.defaultPrevented || link.download || !isOutside(link.href)) return;
		event.preventDefault();
		open(link.href);
	});
}

function followLook(themeMode: () => unknown): void {
	const root = document.documentElement;
	let told: string | undefined;
	const tell = (): void => {
		const mode = (themeMode() ?? 'System') === 'System' ? 'System' : (root.dataset.oiMode ?? 'System');
		if (mode === told) return;
		told = mode;
		void shell().invoke('look_set', { mode }).catch(() => undefined);
	};
	new MutationObserver(tell).observe(root, { attributes: true, attributeFilter: ['data-oi-mode', 'style'] });
	tell();
}

function fillIn(say: (text: string) => void): void {
	window.print = () => void shell().invoke('page_print', { name: document.title.replace(/ - Octaether Ink$/, '') }).catch(() => undefined);
	window.alert = (text) => say(String(text ?? ''));
	const copy = async (text: string): Promise<void> => void (await shell().invoke('text_copy', { text }));
	const own = navigator.clipboard as Clipboard | undefined;
	if (!own) {
		Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: copy } });
		return;
	}
	// (Safari refuses a copy that isn't straight from a tap: after a menu, say)
	const write = own.writeText.bind(own);
	own.writeText = (text) => write(text).catch(() => copy(text));
}

export function setupNativeShell(option: { themeMode(): unknown; shareFailed(): void; say(text: string): void }): void {
	followLook(option.themeMode);
	fillIn(option.say);
	shareDownload(option.shareFailed);
	openOutside();
}
