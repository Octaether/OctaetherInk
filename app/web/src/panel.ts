// Plugin pages in tabs (the AI's chat): the Panel extension, and each open page's element, kept while its tab is open.

import { type PanelDefinition, type PanelHost, panelExtension, t } from '@octaether/core-sdk';
import { escapeHtml } from './ui';
import { type AppContext, element } from './app-context';

/** What this file gives the rest of the app (app-context.ts). */
export interface PanelApi {
	/** Shows the page of a panel tab (making it the first time), hides the others, and lets go of pages whose tab closed. */
	showPanel(tab: import('./workspace').Tab | undefined): void;
}

export function installPanel(app: AppContext): PanelApi {
	const { registry } = app;
	// plugin pages in tabs: there before plugins start, since they add their pages as they start
	const panelDefinitionMap = new Map<string, PanelDefinition>();
	registry.registerExtension(panelExtension, {
		register(panel) {
			panelDefinitionMap.set(panel.id, panel);
			return () => {
				if (panelDefinitionMap.get(panel.id) !== panel) return;
				panelDefinitionMap.delete(panel.id);
				// its open tabs say it is gone
				for (const [tabId, page] of panelPageMap) {
					if (page.id !== panel.id) continue;
					page.handle?.destroy();
					page.element.remove();
					panelPageMap.delete(tabId);
				}
				app.showTab();
			};
		},
		open(id, state, option = {}) {
			const panel = { id, state, title: option.title ?? panelDefinitionMap.get(id)?.title ?? '' };
			if (app.workspace.kind === 'None' && !option.background) {
				// nothing open: the page needs a tab bar to sit in, so the quick notes open first
				void app.openQuickNote().then(() => app.workspace.openPanel(panel, { background: option.background }));
				return;
			}
			if (option.beside && !option.background) {
				openBeside(panel);
				return;
			}
			app.workspace.openPanel(panel, { background: option.background });
		},
		show(id) {
			const front = app.workspace.paneList.map((pane) => app.workspace.activeTabOf(pane.id)).find((tab) => tab?.view === 'Panel' && tab.panel?.id === id);
			const tab = front ?? app.workspace.tabList.find((item) => item.view === 'Panel' && item.panel?.id === id);
			if (!tab) return false;
			if (tab.pane) app.workspace.focusPane(tab.pane);
			app.workspace.activateTab(tab.id);
			return true;
		},
		current() {
			const tab = app.workspace.tab;
			return tab?.view === 'Panel' && tab.panel ? { id: tab.panel.id, state: tab.panel.state } : undefined;
		},
		subscribe(listener) {
			return app.workspace.subscribe((event) => {
				if (event === 'Tab' || event === 'Note') listener();
			});
		},
	} satisfies PanelHost);

	/** A plugin's page in a pane beside the note: the pane there already, or a new one on the right. */
	function openBeside(panel: { id: string; state: string; title: string }): void {
		const open = app.workspace.tabList.find((tab) => tab.view === 'Panel' && tab.panel?.id === panel.id && tab.panel.state === panel.state);
		if (open) {
			if (open.pane) app.workspace.focusPane(open.pane);
			app.workspace.activateTab(open.id);
			return;
		}
		// a pane that shows a page of this kind takes it; else any other pane; else a new one on the right
		const other = app.workspace.paneList.filter((pane) => pane.id !== app.workspace.paneId);
		const target = other.find((pane) => app.workspace.activeTabOf(pane.id)?.panel?.id === panel.id) ?? other.at(-1);
		if (target) {
			app.workspace.focusPane(target.id);
			app.workspace.openPanel(panel);
			return;
		}
		app.session.close();
		app.sourceEditor?.flush();
		if (!app.workspace.splitPane('Right')) {
			app.workspace.openPanel(panel);
			return;
		}
		// the new pane's copy of the note becomes the page
		app.workspace.openPanel(panel, { newTab: false, history: true });
	}
	// ---------------------------------------------------------------- plugin pages in tabs, the vault's files, the commands (for plugins: the AI)

	/** The page element of each open panel tab: it stays while its tab is open, so a chat keeps streaming behind another tab. */
	const panelPageMap = new Map<string, { element: HTMLElement; id: string; state: string; handle?: { destroy(): void; shown?(): void } }>();

	/** Shows the page of a panel tab (making it the first time), hides the others, and lets go of pages whose tab closed. */
	function showPanel(tab: import('./workspace').Tab | undefined): void {
		const panelHost = element('panelHost');
		for (const [tabId, page] of panelPageMap) {
			const open = app.workspace.tabList.find((item) => item.id === tabId);
			if (!open || open.view !== 'Panel' || open.panel?.id !== page.id) {
				page.handle?.destroy();
				page.element.remove();
				panelPageMap.delete(tabId);
			} else page.element.hidden = open !== tab;
		}
		if (!tab?.panel) return;
		let page = panelPageMap.get(tab.id);
		if (!page) {
			const pageNode = document.createElement('div');
			pageNode.className = 'panel-page';
			panelHost.append(pageNode);
			page = { element: pageNode, id: tab.panel.id, state: tab.panel.state };
			panelPageMap.set(tab.id, page);
			const definition = panelDefinitionMap.get(tab.panel.id);
			if (!definition) {
				pageNode.innerHTML = `<p class="panel-missing">${escapeHtml(t('This page belongs to a plugin that is off.'))}</p>`;
				return;
			}
			const tabId = tab.id;
			const current = page;
			page.handle = definition.mount(pageNode, tab.panel.state, {
				setState: (state) => {
					current.state = state;
					app.workspace.updatePanel(tabId, { state });
				},
				setTitle: (title) => {
					app.workspace.updatePanel(tabId, { title });
					if (app.workspace.activeTabId === tabId) app.updateHeader();
				},
				isShown: () => app.workspace.activeTabId === tabId && app.workspace.tab?.view === 'Panel',
			});
		}
		page.element.hidden = false;
		page.handle?.shown?.();
	}
	return { showPanel };
}
