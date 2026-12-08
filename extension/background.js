// Address bar: type "sn", space/tab, then the serial number and Enter.
// Uses the search address from the popup's Settings (brand-specific search);
// does nothing while that is off.
async function lookupBase() {
  const { brandSearch, searchUrl } = await chrome.storage.local.get(["brandSearch", "searchUrl"]);
  if (brandSearch !== true || typeof searchUrl !== "string") return null;
  try {
    const u = new URL(searchUrl.trim());
    return u.protocol === "https:" || u.protocol === "http:" ? searchUrl.trim() : null;
  } catch {
    return null;
  }
}

chrome.omnibox.onInputChanged.addListener(async () => {
  chrome.omnibox.setDefaultSuggestion({ description: await lookupBase()
    ? "Look up serial number"
    : "Turn on brand-specific search in Be0conf's settings first" });
});

chrome.omnibox.onInputEntered.addListener(async (text, disposition) => {
  const sn = text.replace(/\D/g, "");
  const base = await lookupBase();
  if (!base || !/^\d{8}$/.test(sn)) return;
  const url = new URL(base + sn).href;
  if (disposition === "currentTab") chrome.tabs.update({ url });
  else chrome.tabs.create({ url, active: disposition !== "newBackgroundTab" });
});
