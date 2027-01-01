// Reading the open web page. The website version of Sift swaps this file for one without it.
import { scrapeTables } from './scrape.js';

export async function readPage() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  try { return (await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: scrapeTables }))[0].result; }
  catch {
    throw new Error(/^(chrome|edge|about|brave):/.test(tab?.url ?? '') ? 'The browser does not let extensions read this page. Try a normal website.'
      : 'Sift needs your permission for this tab. Click the Sift icon in the toolbar while this page is open. Browser settings and web store pages cannot be read.');
  }
}
export function onScanRequest(scan) {
  chrome.runtime.onMessage.addListener(async (m) => {
    if (m.type === 'scan' && m.windowId === (await chrome.windows.getCurrent()).id) scan();
  });
}
