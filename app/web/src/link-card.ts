// The link card: in the Edit view a click on a link puts the cursor in it (to edit it, exactly where you clicked),
// and this small card stands over the link, saying where it goes and offering to open it. The same on a phone,
// where there is no Ctrl: tap the link, then Open. Ctrl+click still opens at once, and with the cursor in a link,
// Alt+Enter opens it from the keyboard (both keys of the link commands, set in Setting → Hotkey).
//
//   [[Kinetics]]  →  ┌ Kinetics   Open  [tab behind] [copy] [unlink] ┐   (Open: Ctrl+click's way; the next: Ctrl+Shift+click's)
//   #exam         →  ┌ #exam   Search ┐

import { escapeHtml, t, tr } from '@octaether/core-sdk';
import { linkList } from '@octaether/core-vault';
import type { AppContext } from './app-context';
import { icon } from './icon';
import type { LinkOpen } from './note-open';
import { toast } from './ui';

/** A link at a place in a block's text: a note's (`[[…]]`), the web's (`[text](url)`, a bare address), or a tag. */
export type LinkAt =
	| { kind: 'Note'; target: string; start: number; end: number; keep: string }
	| { kind: 'Web'; url: string; start: number; end: number; keep: string | undefined }
	| { kind: 'Tag'; tag: string; start: number; end: number };

const markdownLinkPattern = /(!?)\[([^\]\n]*)\]\(([^)\s]+)\)/g;
const addressPattern = /\bhttps?:\/\/[^\s<>()[\]{}"'`]+/g;
const tagPattern = /(^|[^\p{L}\p{N}_&[])#(?:\[([^\]\n]+)\]|([\p{L}\p{N}_\-/]+))/gu;

/**
 * The link the cursor is inside at `at` (strictly: a cursor just before or after a link is typing beside it).
 * `keep` is what stays when the link is taken off: its label, or its target.
 */
export function linkAt(text: string, at: number): LinkAt | undefined {
	const inside = (start: number, end: number): boolean => start < at && at < end;
	for (const link of linkList(text)) if (inside(link.start, link.end)) return { kind: 'Note', target: link.heading ? `${link.target}#${link.heading}` : link.target, start: link.start, end: link.end, keep: link.label ?? link.target };
	const markdownList: [number, number][] = [];
	for (const match of text.matchAll(markdownLinkPattern)) {
		const start = match.index;
		const end = start + match[0].length;
		markdownList.push([start, end]);
		// ![picture](a.png) is a picture, not a link
		if (match[1] === '' && inside(start, end)) return { kind: 'Web', url: match[3]!, start, end, keep: match[2]! };
	}
	for (const match of text.matchAll(addressPattern)) {
		const url = match[0].replace(/[.,;:!?]+$/, '');
		const start = match.index;
		const end = start + url.length;
		if (inside(start, end) && !markdownList.some(([from, to]) => from <= start && end <= to)) return { kind: 'Web', url, start, end, keep: undefined };
	}
	for (const match of text.matchAll(tagPattern)) {
		// #123 is a number, not a tag
		if (match[3] && !/[^\p{N}]/u.test(match[3])) continue;
		const start = match.index + match[1]!.length;
		const end = match.index + match[0].length;
		if (inside(start, end)) return { kind: 'Tag', tag: match[2] ?? match[3]!, start, end };
	}
	return undefined;
}

/** What this file gives the rest of the app (app-context.ts). */
export interface LinkCardApi {
	/** Opens the link the cursor is in, there (the link commands from the keyboard: Alt+Enter); false: none there. */
	openLinkAtCursor(how: LinkOpen): boolean;
}

const tabWord: Record<LinkOpen, string> = { ThisTab: 'Open here', NewTab: 'Open in a new tab', TabBehind: 'Open in a tab behind' };

export function installLinkCard(app: AppContext): LinkCardApi {
	const card = document.createElement('div');
	card.className = 'link-card';
	card.setAttribute('role', 'toolbar');
	// a press on it leaves the link's editor open (as the format bar does)
	card.dataset.oiKeepEditor = '';
	card.hidden = true;
	document.getElementById('layer')!.append(card);
	let shown: { link: LinkAt; key: string } | undefined;
	let frame = 0;

	/** Opens a link: a note there (made first when it doesn't exist yet), a web page in the browser, a tag's search. */
	const open = (link: LinkAt, how: LinkOpen): void => {
		if (link.kind === 'Web') {
			window.open(link.url, '_blank', 'noopener,noreferrer');
			return;
		}
		// the link's editor closes first (what was typed is written), as a click elsewhere would close it
		app.session.close();
		if (link.kind === 'Tag') app.openVaultSearch(`tag:${link.tag}`);
		else void app.followLink(link.target, how, app.linkDestination(link.target).kind === 'Missing');
	};

	const hide = (): void => {
		card.hidden = true;
		shown = undefined;
	};

	const button = (action: string, label: string, title: string, className?: string): string =>
		`<button type="button"${className ? ` class="${className}"` : ''} data-action="${action}" title="${title}" aria-label="${title}">${label}</button>`;

	const draw = (link: LinkAt): void => {
		let where: string;
		let openLabel = t('Open');
		let openTitle = t(tabWord[app.linkOpenOf(false)]);
		if (link.kind === 'Note') {
			const destination = app.linkDestination(link.target);
			const heading = link.target.includes('#') ? ` › ${link.target.slice(link.target.indexOf('#') + 1)}` : '';
			where = destination.kind === 'Missing' ? tr`No note “${destination.name}” yet` : destination.kind === 'NoVault' ? t('Links work inside a vault') : `${destination.name}${heading}`;
			if (destination.kind === 'Missing') {
				openLabel = t('Create');
				openTitle = tr`Make the note “${destination.name}”`;
			}
		} else if (link.kind === 'Web') {
			where = link.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
			openTitle = t('Open in the browser');
		} else {
			where = `#${link.tag}`;
			openLabel = t('Search');
			openTitle = tr`Notes with #${link.tag}`;
		}
		const other = link.kind === 'Note' && app.linkOpenOf(true) !== app.linkOpenOf(false);
		card.setAttribute('aria-label', t('Link'));
		card.innerHTML =
			`<span class="link-card-where" title="${escapeHtml(where)}">${escapeHtml(where)}</span>` +
			button('Open', escapeHtml(openLabel), escapeHtml(openTitle), 'link-card-open') +
			(other ? button('Other', icon[app.linkOpenOf(true)], escapeHtml(t(tabWord[app.linkOpenOf(true)]))) : '') +
			(link.kind !== 'Tag' ? button('Copy', icon.Copy, escapeHtml(t('Copy the link'))) : '') +
			(link.kind === 'Note' || (link.kind === 'Web' && link.keep !== undefined) ? button('Remove', icon.Unlink, escapeHtml(t('Remove the link, keep its text'))) : '');
	};

	/** The card where the cursor is: over the start of the link it is in, or below when there is no room above. */
	const update = (): void => {
		frame = 0;
		const field = app.session.activeField();
		const key = app.session.editingKey();
		if (!field || !key || app.viewMode !== 'Edit' || !field.hasFocus() || field.selectionStart !== field.selectionEnd) {
			hide();
			return;
		}
		const link = linkAt(field.value, field.selectionStart);
		const place = link ? field.caretRect(link.start) : undefined;
		if (!link || !place) {
			hide();
			return;
		}
		if (!shown || shown.key !== key || shown.link.start !== link.start || shown.link.end !== link.end || card.hidden) draw(link);
		shown = { link, key };
		card.hidden = false;
		const view = field.element.closest('.view-content')?.getBoundingClientRect();
		const height = card.offsetHeight;
		const width = card.offsetWidth;
		const above = place.top - height - 6;
		const top = above < (view?.top ?? 0) + 4 ? place.bottom + 6 : above;
		card.style.top = `${top}px`;
		card.style.left = `${Math.max(8, Math.min(place.left - 8, innerWidth - width - 8))}px`;
	};
	const schedule = (): void => {
		if (!frame) frame = requestAnimationFrame(update);
	};

	// the cursor moves (a click, the keys, the editor opening at a link), the page scrolls or changes size
	for (const type of ['selectionchange', 'keyup', 'pointerup', 'input', 'focusin', 'focusout']) document.addEventListener(type, schedule, true);
	document.addEventListener('scroll', schedule, true);
	window.addEventListener('resize', schedule);
	// a press on the card keeps the cursor in the link (the editor stays open)
	card.addEventListener('pointerdown', (event) => event.preventDefault());
	// (and the focus with it: a press moves the focus on mousedown, which pointerdown doesn't stop)
	card.addEventListener('mousedown', (event) => event.preventDefault());
	card.addEventListener('click', (event) => {
		const action = (event.target as Element).closest<HTMLElement>('[data-action]')?.dataset.action;
		const field = app.session.activeField();
		if (!action || !shown || !field) return;
		const { link } = shown;
		if (action === 'Open' || action === 'Other') {
			hide();
			open(link, app.linkOpenOf(action === 'Other'));
		} else if (action === 'Copy') {
			const text = link.kind === 'Web' ? link.url : field.value.slice(link.start, link.end);
			void navigator.clipboard?.writeText(text).then(
				() => toast(t('Link copied')),
				() => undefined,
			);
		} else if (action === 'Remove' && link.kind !== 'Tag' && link.keep !== undefined) {
			field.setRangeText(link.keep, link.start, link.end, 'end');
			field.changed();
			hide();
		}
	});

	return {
		openLinkAtCursor(how) {
			const field = app.session.activeField();
			if (!field || app.viewMode !== 'Edit') return false;
			const link = linkAt(field.value, field.selectionStart);
			if (!link) return false;
			hide();
			open(link, how);
			return true;
		},
	};
}
