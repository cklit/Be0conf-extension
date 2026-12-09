const HOST = "dk.cklit.zeroconf";
const listEl = document.getElementById("list");
const statusEl = document.getElementById("status");
const emptyEl = document.getElementById("empty");
const filterEl = document.getElementById("filter");
const snEl = document.getElementById("sn");
const countEl = document.getElementById("count");
const goEl = document.getElementById("go");
let services = [];

function setStatus(text, isError = false) {
  statusEl.textContent = text;
  statusEl.classList.toggle("error", isError);
}

function setLoading(on) {
  document.body.classList.toggle("loading", on);
}

// Build the URL structurally so nothing in host/path can change where it points.
function urlFor(s) {
  const url = new URL("http://localhost/");
  url.hostname = s.ip || s.host;
  url.port = String(s.port);
  url.pathname = (s.path || "/").split(/[?#]/)[0];
  if (url.hostname !== (s.ip || s.host).toLowerCase()) return null;
  return url.href;
}

// Stable color per device name.
function hueFor(name) {
  let h = 2166136261;
  for (const c of name) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  const HUES = [4, 28, 45, 95, 145, 175, 200, 220, 340]; // distinct, evenly spread
  return HUES[h % HUES.length];
}

function initialFor(name) {
  const m = name.match(/[A-Za-z0-9]/);
  return m ? m[0].toUpperCase() : "?";
}

// Bang & Olufsen serial number (8 digits), or null for other devices.
// Sources: the jid TXT record ("type.item.SERIAL@products.bang-olufsen.com")
// or the hostname, which B&O devices end with "-SERIAL.local".
function boSerial(s) {
  const jid = (s.txt || {}).jid || "";
  const m = jid.match(/^\d+\.\d+\.(\d{8})@products\.bang-olufsen\.com$/i)
         || s.host.match(/^(?:beo|blc)[a-z0-9-]*-(\d{8})\.local$/i);
  return m ? m[1] : null;
}

// Settings, persisted in chrome.storage.local; all off by default.
let boOnly = false;        // hide everything that isn't a B&O product
let brandSearch = false;   // show the serial-number lookup field and row buttons
let searchUrl = "";        // the address the serial number is appended to

// Lookup address for a serial number, or null while brand-specific search is off
// or its address isn't a valid http(s) URL.
function lookupUrlFor(serial) {
  if (!brandSearch || !validSearchUrl(searchUrl)) return null;
  return new URL(searchUrl.trim() + encodeURIComponent(serial)).href;
}

function validSearchUrl(raw) {
  try {
    const u = new URL(raw.trim());
    return (u.protocol === "https:" || u.protocol === "http:") && !!u.hostname;
  } catch {
    return false;
  }
}

// Native B&O products advertise one of these next to their web interface;
// it also tells the two platforms apart.
const BO_TYPES = ["_bangolufsen._tcp", "_beoremote._tcp"];
const PLATFORM_OF_TYPE = { "_bangolufsen._tcp": "mozart", "_beoremote._tcp": "ase" };
let tagsSupported = false;   // the helper reports "also" tags (older helpers don't)
let boPlatforms = new Map(); // host -> "mozart" | "ase", remembered so a lost reply can't hide a device
let friendlyNames = new Map(); // host -> Mozart friendly name, remembered likewise

// Mozart advertises "Beosound-A5-12345678" on _http._tcp; its friendly name
// ("Living room") is the fn field of its _bangolufsen._tcp TXT record.
function nameOf(s) {
  return friendlyNames.get(s.host.toLowerCase()) || s.name;
}

function platformOf(s) {
  for (const t of s.also || []) if (PLATFORM_OF_TYPE[t]) return PLATFORM_OF_TYPE[t];
  return boPlatforms.get(s.host.toLowerCase()) || null;
}

function isBo(s) {
  if (tagsSupported) return platformOf(s) !== null;
  // Older helper without tags: fall back to guessing from serial/hostname/jid.
  return !!boSerial(s) || /^(beo|blc)/i.test(s.host)
    || /@products\.bang-olufsen\.com$/i.test((s.txt || {}).jid || "");
}

// TV settings page: ASE BeoVision (matched on name or hostname) -> http://<ip>:8081/settings
function settingsUrlFor(s) {
  if (platformOf(s) !== "ase" || !/beovision/i.test(`${s.name} ${s.host}`)) return null;
  const url = new URL("http://localhost:8081/settings");
  url.hostname = s.ip || s.host;
  return url.href;
}

const IS_MAC = /Mac/i.test(navigator.platform);

function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text != null) e.textContent = text;
  return e;
}

// Opens url in a new tab; ⌘/Ctrl-click keeps it in the background.
function openTab(url, e) {
  chrome.tabs.create({ url, active: !(e && (e.metaKey || e.ctrlKey)) });
}

// Small row button that opens a link (serial lookup, TV settings).
// before (optional): called with a callback; the link opens once it has called back.
function linkBtn(className, content, url, what, before) {
  const b = el("button", `copy-btn ${className}`);
  b.append(content);
  b.title = `${what}: ${url} (${IS_MAC ? "⌘" : "Ctrl+"}click: background tab)`;
  b.setAttribute("aria-label", what);
  b.tabIndex = -1;   // keyboard users open the row itself
  b.addEventListener("click", e => {
    if (!before) return openTab(url, e);
    if (b.classList.contains("busy")) return;
    const background = { metaKey: e.metaKey, ctrlKey: e.ctrlKey };
    b.classList.add("busy");
    before(() => { b.classList.remove("busy"); openTab(url, background); });
  });
  return b;
}

const ICONS = {
  check: ["m5 12 5 5 9-10"],
  search: ["M4 11a7 7 0 1 0 14 0a7 7 0 1 0 -14 0", "m20 20-3.5-3.5"],
  gear: ["M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z",
         "M9 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0"],
};

function svgIcon(name, size = 14) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", width: size, height: size, fill: "none",
      stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round" }))
    svg.setAttribute(k, v);
  for (const d of ICONS[name]) {
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  return svg;
}

let statusTimer;
async function copyText(text, button) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    setStatus("Couldn't copy to clipboard", true);
    return;
  }
  if (button) {
    const label = button.dataset.label;
    button.replaceChildren(svgIcon("check", 12), label);
    button.classList.add("done");
    clearTimeout(button._timer);
    button._timer = setTimeout(() => { button.replaceChildren(label); button.classList.remove("done"); }, 1200);
  }
  setStatus(`Copied ${text}`);
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => render(), 1500);
}

function render() {
  const q = filterEl.value.trim().toLowerCase();
  const valid = services.filter(s => urlFor(s) && (!boOnly || isBo(s)));
  const shown = valid.filter(s =>
    !q || [nameOf(s), s.name, s.host, s.ip, boSerial(s)].some(v => v && v.toLowerCase().includes(q)))
    .sort((x, y) => nameOf(x).localeCompare(nameOf(y), undefined, { sensitivity: "base" }));

  listEl.replaceChildren(...shown.map(s => {
    const li = document.createElement("li");
    const a = el("a");
    a.href = urlFor(s);
    // Tooltip: the TXT record, only for non-B&O devices that advertise one
    // (B&O products show their serial next to the name instead).
    const serial = boSerial(s), bo = isBo(s);
    const txt = Object.entries(s.txt || {}).map(([k, v]) => `${k}=${v}`).join("\n");
    if (!bo && txt) a.title = txt;
    a.addEventListener("click", e => { e.preventDefault(); openTab(a.href, e); });

    const avatar = el("div", "avatar", initialFor(nameOf(s)));
    avatar.style.setProperty("--hue", hueFor(nameOf(s)));

    const info = el("div", "info");
    // B&O: "Name (serial)". A too-long name gets "…", never the serial. A name that
    // already contains the serial only gets the brackets when it's cut off (see below).
    const nameEl = el("div", "name");
    nameEl.append(el("span", "label", nameOf(s)));
    if (bo && serial) {
      const serialEl = el("span", "serial", `(${serial})`);
      if (nameOf(s).includes(serial)) serialEl.dataset.ifCut = "";
      nameEl.append(serialEl);
    }
    info.append(nameEl,
                el("div", "addr", s.ip ? `${s.ip} · ${s.host}` : s.host));

    a.append(avatar, info);
    if (s.port !== 80) a.append(el("span", "port", `:${s.port}`));
    // Copy buttons; keyboard users use ⌘C (IP) / ⇧⌘C (hostname) on the focused row.
    const actions = el("div", "actions");
    const copyBtn = (label, value, kind) => {
      const b = el("button", "copy-btn", label);
      b.dataset.label = label;
      b.dataset.kind = kind;
      b.title = `Copy ${value}`;
      b.setAttribute("aria-label", `Copy ${value}`);
      b.tabIndex = -1;
      b.addEventListener("click", () => copyText(value, b));
      return b;
    };
    if (s.ip) actions.append(copyBtn("IP", s.ip, "ip"));
    actions.append(copyBtn("Host", s.host, "host"));
    const lookupUrl = serial && lookupUrlFor(serial);
    if (lookupUrl) actions.append(linkBtn("icon-only lookup-btn", svgIcon("search", 13), lookupUrl, `Look up serial ${serial}`));
    const settingsUrl = settingsUrlFor(s);
    if (settingsUrl) actions.append(linkBtn("icon-only", svgIcon("gear", 13), settingsUrl, "Open TV settings",
                                            done => wakeTv(s, done)));
    a.dataset.ip = s.ip || "";
    a.dataset.host = s.host;
    li.append(a, actions);
    li._service = s;   // for the right-click menu
    li.addEventListener("contextmenu", e => {
      if (!canReboot(s)) return;   // other rows keep the normal menu
      e.preventDefault();
      openMenu(s, e.clientX, e.clientY, a);
    });
    return li;
  }));

  // Brackets for names that contain the serial: only where the name is cut off.
  for (const sEl of listEl.querySelectorAll(".serial[data-if-cut]")) {
    const label = sEl.previousElementSibling;
    sEl.hidden = true;
    sEl.hidden = label.scrollWidth <= label.clientWidth;
  }

  emptyEl.hidden = shown.length > 0 || document.body.classList.contains("loading") && !valid.length;
  emptyEl.textContent = valid.length ? `Nothing matches “${filterEl.value}”`
    : boOnly ? "No B&O devices found" : "No devices found";

  if (valid.length) {
    const scope = boOnly ? " (B&O only)" : "";
    setStatus((q ? `${shown.length} of ${valid.length} devices` : `${valid.length} devices`) + scope);
  }
}

function browse() {
  setLoading(true);
  if (!services.length) setStatus("Searching…");
  chrome.runtime.sendNativeMessage(HOST, { cmd: "browse", type: "_http._tcp", seconds: 3, alsoTypes: BO_TYPES }, resp => {
    setLoading(false);
    if (chrome.runtime.lastError) {
      setStatus(`Helper not reachable — run ${IS_MAC ? "install.sh" : "install.cmd"}`, true);
      emptyEl.hidden = services.length > 0;
      emptyEl.textContent = chrome.runtime.lastError.message;
      return;
    }
    if (!resp || !resp.ok) {
      setStatus(`Search failed: ${resp && resp.error}`, true);
      return;
    }
    services = resp.services;
    tagsSupported = Array.isArray(resp.alsoTypes);
    for (const s of services) {
      const p = (s.also || []).map(t => PLATFORM_OF_TYPE[t]).find(Boolean);
      if (p) boPlatforms.set(s.host.toLowerCase(), p);
      const fn = (((s.alsoTxt || {})["_bangolufsen._tcp"] || {}).fn || "").trim();
      if (fn) friendlyNames.set(s.host.toLowerCase(), fn);
    }
    chrome.storage.local.set({ services, tagsSupported, boPlatforms: Object.fromEntries(boPlatforms),
                               friendlyNames: Object.fromEntries(friendlyNames) });
    render();
  });
}

// ---- Settings panel (gear button), replacing the list while open
const scrollEl = document.getElementById("scroll");
const settingsEl = document.getElementById("settings");
const settingsBtn = document.getElementById("settingsBtn");
const boToggle = document.getElementById("boOnly");
const brandToggle = document.getElementById("brandSearch");
const searchUrlEl = document.getElementById("searchUrl");
const searchUrlHint = document.getElementById("searchUrlHint");
const lookupForm = document.getElementById("lookup");

function toggleSettings(open = settingsEl.hidden) {
  settingsEl.hidden = !open;
  scrollEl.hidden = open;
  settingsBtn.classList.toggle("active", open);
  settingsBtn.setAttribute("aria-expanded", open);
  if (open) boToggle.focus();
  else render();   // the list can only be measured while it's visible
}
settingsBtn.addEventListener("click", () => toggleSettings());
settingsEl.addEventListener("keydown", e => {
  if (e.key === "Escape") { e.preventDefault(); toggleSettings(false); settingsBtn.focus(); }
});

// Shows or hides the lookup field to match the settings.
function applyBrandSearch() {
  const urlOk = validSearchUrl(searchUrl);
  searchUrlEl.disabled = !brandSearch;
  searchUrlEl.classList.toggle("invalid", brandSearch && !!searchUrl.trim() && !urlOk);
  searchUrlHint.textContent = brandSearch && !urlOk
    ? "Enter an http:// or https:// address to turn the search on."
    : "The serial number is added to the end of this address.";
  lookupForm.hidden = !(brandSearch && urlOk);
}

// Show the last result instantly, then refresh in the background.
chrome.storage.local.get(["services", "boOnly", "brandSearch", "searchUrl", "tagsSupported", "boPlatforms", "friendlyNames"],
    ({ services: cached, boOnly: bo, brandSearch: bs, searchUrl: url, tagsSupported: tags, boPlatforms: known, friendlyNames: names }) => {
  for (const [h, n] of Object.entries(names || {})) if (!friendlyNames.has(h)) friendlyNames.set(h, n);
  if (!services.length) tagsSupported = tags === true;   // a live result already set it
  for (const [h, p] of Object.entries(known || {})) if (!boPlatforms.has(h)) boPlatforms.set(h, p);
  boOnly = bo === true;
  boToggle.checked = boOnly;
  brandSearch = bs === true;
  brandToggle.checked = brandSearch;
  searchUrl = typeof url === "string" ? url : "";
  searchUrlEl.value = searchUrl;
  applyBrandSearch();
  (lookupForm.hidden ? filterEl : snEl).focus();
  if (cached && cached.length && !services.length) services = cached;
  if (services.length) render();
});
chrome.storage.local.remove("devTheatre");   // setting from older versions
boToggle.addEventListener("change", () => {
  boOnly = boToggle.checked;
  chrome.storage.local.set({ boOnly });
  render();
});
brandToggle.addEventListener("change", () => {
  brandSearch = brandToggle.checked;
  chrome.storage.local.set({ brandSearch });
  applyBrandSearch();
  render();
  if (brandSearch && !validSearchUrl(searchUrl)) searchUrlEl.focus();
});
searchUrlEl.addEventListener("input", () => {
  searchUrl = searchUrlEl.value.trim();
  chrome.storage.local.set({ searchUrl });
  applyBrandSearch();
  render();
});

filterEl.addEventListener("input", render);
filterEl.addEventListener("keydown", e => {
  if (e.key === "Enter") listEl.querySelector("a")?.click();
  if (e.key === "ArrowDown") { e.preventDefault(); listEl.querySelector("a")?.focus(); }
  if (e.key === "ArrowUp" && !lookupForm.hidden) { e.preventDefault(); snEl.focus(); }
});
listEl.addEventListener("keydown", e => {
  const a = document.activeElement;
  // Menu key / Shift+F10 opens the right-click menu for the focused row
  if ((e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) && a?.parentElement?._service) {
    const s = a.parentElement._service;
    if (canReboot(s)) {
      e.preventDefault();
      const r = a.getBoundingClientRect();
      openMenu(s, r.left + 40, r.bottom - 6, a);
    }
    return;
  }
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "c" && a?.dataset.host) {
    e.preventDefault();
    const kind = e.shiftKey || !a.dataset.ip ? "host" : "ip";
    copyText(a.dataset[kind], a.parentElement.querySelector(`.copy-btn[data-kind="${kind}"]`));
    return;
  }
  const links = [...listEl.querySelectorAll("a")];
  const i = links.indexOf(document.activeElement);
  if (e.key === "ArrowDown" && i < links.length - 1) { e.preventDefault(); links[i + 1].focus(); }
  if (e.key === "ArrowUp") { e.preventDefault(); (i > 0 ? links[i - 1] : filterEl).focus(); }
});
document.getElementById("refresh").addEventListener("click", browse);

// ---- Right-click menu: Reboot (Mozart / ASE). The helper sends the request:
// it holds the fixed URL and body per platform and only accepts local IPs.
const menuEl = document.getElementById("menu");
let menuReturnFocus = null;

// Never offer Reboot on a BLGW / BLI (BeoLiving Intelligence) home-automation controller.
const NO_REBOOT_RE = /blgw|bli/i;

function canReboot(s) {
  if (NO_REBOOT_RE.test(`${s.name} ${nameOf(s)} ${s.host}`)) return false;
  return !!s.ip && (platformOf(s) === "mozart" || platformOf(s) === "ase");
}

function menuButton(label, className, onClick) {
  const b = el("button", className, label);
  b.setAttribute("role", "menuitem");
  b.addEventListener("click", onClick);
  return b;
}

function placeMenu(x, y) {
  menuEl.style.left = "0px"; menuEl.style.top = "0px";
  const { width, height } = menuEl.getBoundingClientRect();
  const maxX = Math.min(innerWidth, document.body.offsetWidth);   // stay inside the popup body
  menuEl.style.left = `${Math.max(6, Math.min(x, maxX - width - 6))}px`;
  menuEl.style.top = `${Math.max(6, Math.min(y, innerHeight - height - 6))}px`;
}

function openMenu(s, x, y, returnFocus) {
  menuReturnFocus = returnFocus;
  menuEl.replaceChildren(
    el("div", "menu-title", nameOf(s)),
    menuButton("Reboot…", "menu-item", () => confirmReboot(s)));
  menuEl.hidden = false;
  placeMenu(x, y);
  menuEl.querySelector("button").focus();
}

function confirmReboot(s) {
  const { left, top } = menuEl.getBoundingClientRect();
  const row = el("div", "menu-actions");
  row.append(menuButton("Cancel", "menu-btn", closeMenu),
             menuButton("Reboot", "menu-btn danger", () => { closeMenu(); reboot(s); }));
  menuEl.replaceChildren(el("div", "menu-title", `Reboot ${nameOf(s)}?`), row);
  placeMenu(left, top);
  row.firstChild.focus();   // Cancel is the default: Enter twice must not reboot
}

function closeMenu() {
  if (menuEl.hidden) return;
  menuEl.hidden = true;
  menuReturnFocus?.focus();
  menuReturnFocus = null;
}

// ASE TV settings page (:8081) is blank while the TV is off: the helper checks the
// power state and turns the TV on first when needed. The page opens either way.
function wakeTv(s, done) {
  if (!s.ip) return done();
  setStatus(`Checking ${nameOf(s)}…`);
  chrome.runtime.sendNativeMessage(HOST, { cmd: "tvmenu", ip: s.ip }, resp => {
    if (chrome.runtime.lastError || !resp || !resp.ok)
      setStatus(`Couldn't turn on ${nameOf(s)}: ${chrome.runtime.lastError?.message || resp?.error}`, true);
    else if (resp.sent) setStatus(`Turned on ${nameOf(s)}`);
    else render();
    done();
  });
}

function reboot(s) {
  setStatus(`Rebooting ${nameOf(s)}…`);
  chrome.runtime.sendNativeMessage(HOST, { cmd: "reboot", ip: s.ip, platform: platformOf(s) }, resp => {
    if (chrome.runtime.lastError) setStatus(`Reboot failed: ${chrome.runtime.lastError.message}`, true);
    else if (!resp || !resp.ok) setStatus(`Reboot failed: ${resp && resp.error}`, true);
    else setStatus(`Reboot sent to ${nameOf(s)}`);
  });
}

menuEl.addEventListener("keydown", e => {
  const items = [...menuEl.querySelectorAll("button")];
  const i = items.indexOf(document.activeElement);
  if (e.key === "Escape") { e.preventDefault(); closeMenu(); }
  if (e.key === "ArrowDown" || e.key === "ArrowRight") { e.preventDefault(); items[(i + 1) % items.length].focus(); }
  if (e.key === "ArrowUp" || e.key === "ArrowLeft") { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
});
document.addEventListener("mousedown", e => { if (!menuEl.contains(e.target)) closeMenu(); });
document.addEventListener("contextmenu", e => { if (!e.target.closest("li")) closeMenu(); });
scrollEl.addEventListener("scroll", closeMenu);
addEventListener("blur", closeMenu);

// ---- Serial-number lookup field (top of the popup; brand-specific search)

snEl.addEventListener("input", () => {
  // Keep digits only, so pasted "3555 4320" or "SN: 35554320" works.
  snEl.value = snEl.value.replace(/\D/g, "").slice(0, 8);
  countEl.textContent = `${snEl.value.length}/8`;
  goEl.disabled = snEl.value.length !== 8;
});
lookupForm.addEventListener("submit", e => {
  e.preventDefault();
  const url = /^\d{8}$/.test(snEl.value) && lookupUrlFor(snEl.value);
  if (!url) return;
  openTab(url);
  window.close();
});
snEl.addEventListener("keydown", e => {
  if (e.key === "ArrowDown") { e.preventDefault(); filterEl.focus(); }
});
browse();
