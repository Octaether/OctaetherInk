// The tab's icon and the browser's bar in the theme: the official mark in the theme's own design (Folio's flat
// one, Classic's gold, Desk's sheet on a desk, …; a theme of yours takes its base's) and its colors, light or
// dark, as the theme changes. The designs load the first time (logo.ts). An installed app's icon is the
// official logo (a manifest can't change), and so is the icon before the app starts.

type Logo = typeof import('./logo');
let logo: Logo | undefined;

/** A theme variable as a color the icon can hold (rgb), or the fallback when it can't be read. */
function colorOf(variable: string, fallback: string): string {
	try {
		const probe = document.createElement('span');
		probe.style.color = `var(${variable}, ${fallback})`;
		probe.style.display = 'none';
		document.body.append(probe);
		const value = getComputedStyle(probe).color;
		probe.remove();
		return value && value !== 'canvastext' ? value : fallback;
	} catch {
		return fallback;
	}
}

/** The tab's icon and the browser's bar, in the theme now on the window (`baseOf`: a theme's base, for yours). */
export function applyTabLook(theme: { name: string; mode: 'Light' | 'Dark' }, baseOf: (name: string) => string | undefined): void {
	const color = { paper: colorOf('--oi-color-page', '#ffffff'), ink: colorOf('--oi-color-text', '#111111'), accent: colorOf('--oi-color-accent', '#d1321d') };
	// the browser's bar (a phone's, an installed app's title bar) in the window's color
	const chrome = colorOf('--oi-color-chrome', color.paper);
	for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) meta.content = chrome;
	const draw = (module: Logo): void => {
		let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
		if (!link) {
			link = document.createElement('link');
			link.rel = 'icon';
			document.head.append(link);
		}
		link.type = 'image/svg+xml';
		link.href = `data:image/svg+xml,${encodeURIComponent(module.logoSvg(module.officialMark, module.logoThemeOf(theme.name, baseOf), theme.mode, color))}`;
	};
	if (logo) draw(logo);
	else
		void import('./logo').then((module) => {
			logo = module;
			draw(module);
		});
}
