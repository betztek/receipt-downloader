// The toolbar button opens the app in a tab: a popup would close, and stop the work, on any click outside it.
chrome.action.onClicked.addListener(() => {
  chrome.tabs.create({ url: chrome.runtime.getURL("app.html") });
});
