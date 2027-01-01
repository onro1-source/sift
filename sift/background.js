// Clicking the icon (or Alt+Shift+S) opens the panel and grants access to this
// one tab. The panel, if already open, is told to read the page again.
chrome.action.onClicked.addListener((tab) => {
  chrome.sidePanel.open({ windowId: tab.windowId });
  chrome.runtime.sendMessage({ type: 'scan', windowId: tab.windowId }).catch(() => {});
});
