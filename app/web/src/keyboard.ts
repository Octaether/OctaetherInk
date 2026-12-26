// Keys: the hotkeys, the keys a module looks up (the drawing tool's), and the buttons that run commands.

import { HotkeyManager, eventChord, parseHotkey } from '@octaether/core-edit';
import { type HotkeyLookup, hotkeyExtension } from '@octaether/core-sdk';
import { currentMenu } from './ui';
import { ownUndoField } from './history';
import { apple } from './command';
import { type AppContext, type ViewMode, element } from './app-context';

/** What this file gives the rest of the app (app-context.ts). */
export interface KeyboardApi {
	readonly hotkeyManager: HotkeyManager;
}

export function installKeyboard(app: AppContext): KeyboardApi {
	const { commandRegistry, registry, setting } = app;
	// keys of your own for contexts a module handles itself (the drawing tool's `Drawing`)
	const hotkeyLookup: HotkeyLookup = {
		commandFor: (event, when) => {
			const chord = eventChord(event, apple);
			if (!chord) return undefined;
			return setting.bindingList().find((binding) => binding.when === when && parseHotkey(binding.key)?.length === 1 && parseHotkey(binding.key)![0] === chord)?.command;
		},
		keyText: (command) => app.hotkeyText(command),
	};
	registry.registerExtension(hotkeyExtension, hotkeyLookup);
	function isTyping(): boolean {
		const active = document.activeElement;
		return active instanceof HTMLTextAreaElement || active instanceof HTMLInputElement || active instanceof HTMLSelectElement || (active instanceof HTMLElement && active.isContentEditable);
	}

	const hotkeyManager = new HotkeyManager(commandRegistry, {
		isActive: (when) => {
			if (when === 'NotTyping') return !isTyping();
			if (when === 'GlobalUndo') return !ownUndoField(document.activeElement);
			// with text highlighted on the page, Delete removes that text, not the selected block
			// …and not while you are inside the block's own controls (a table's buttons): Backspace there is the table's
			if (when === 'BlockSelected') return !isTyping() && app.session.selected() !== undefined && app.session.editingKey() === undefined && app.viewMode === 'Edit' && !app.session.hasViewSelection() && !document.activeElement?.closest('.oi-content');
			return false;
		},
	});
	hotkeyManager.setBindingList(setting.bindingList());
	setting.subscribeHotkey(() => {
		// (a macro taken away or brought back by Ctrl+Z is a command again, or no more)
		app.registerMacro();
		hotkeyManager.setBindingList(setting.bindingList());
		app.applyTip();
	});

	document.addEventListener(
		'keydown',
		(event) => {
			// the "/" menu takes its keys from the block editor
			const menu = currentMenu();
			if (menu?.option.externalQuery && ['ArrowUp', 'ArrowDown', 'Enter', 'Tab', 'Escape', 'PageUp', 'PageDown', 'Home', 'End'].includes(event.key)) {
				if (menu.handleKey(event)) {
					event.preventDefault();
					event.stopPropagation();
				}
			}
		},
		true,
	);

	/** Commands whose keys still work while Setting is open: the theme and its mode, seen at once in Appearance. */
	const settingOpenCommandSet = new Set(['Theme.Cycle', 'Theme.Mode']);

	document.addEventListener('keydown', (event) => {
		if (event.defaultPrevented || (currentMenu() && !currentMenu()!.option.externalQuery)) return;
		if (document.querySelector('.modal-backdrop, .oi-draw-backdrop:not(.oi-draw-over)')) {
			// another dialog keeps every key; Setting lets the theme keys through (not while typing in a field)
			if (document.querySelector('.modal-backdrop .setting-modal') && !document.querySelector('.oi-draw-backdrop:not(.oi-draw-over)') && !isTyping() && hotkeyManager.handle(event, (command) => settingOpenCommandSet.has(command))) document.dispatchEvent(new Event('oi-setting-redraw'));
			return;
		}
		if (event.key === 'Escape' && app.graphShown() && !isTyping()) {
			void app.workspace.hideGraph();
			return;
		}
		// Backspace right after a typed line became a block (`Table {…}:`): the line comes back
		if (event.key === 'Backspace' && !event.ctrlKey && !event.metaKey && !event.altKey && !isTyping() && app.viewMode === 'Edit' && app.session.revertConversion()) {
			event.preventDefault();
			return;
		}
		if (hotkeyManager.handle(event)) return;
		if (!isTyping() && app.viewMode === 'Edit') {
			const used = app.session.handleKey(event);
			// Tab on the page (after Esc, after a click beside the blocks) never goes to the app's first button
			if (!used && event.key === 'Tab' && !event.ctrlKey && !event.metaKey && !event.altKey && onPage()) event.preventDefault();
		}
	});

	/** The focus is on the page itself: nowhere (the body) or in the note, not on a control of a block. */
	function onPage(): boolean {
		const active = document.activeElement;
		if (!active || active === document.body || active === document.documentElement) return true;
		return active.closest('#viewContent') !== null && active.closest('button, a[href], [tabindex]:not([tabindex="-1"])') === null;
	}

	for (const button of document.querySelectorAll<HTMLButtonElement>('[data-command]')) {
		button.addEventListener('click', () => commandRegistry.run(button.dataset.command!));
	}
	for (const button of document.querySelectorAll<HTMLButtonElement>('.view-mode [data-mode]')) button.addEventListener('click', () => app.setView(button.dataset.mode as ViewMode));
	// on a phone the sidebar is a drawer over the note; tapping beside it closes it
	element('sidebarBackdrop').addEventListener('click', () => app.setSidebar(false));
	return { hotkeyManager };
}
