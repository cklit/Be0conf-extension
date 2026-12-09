# Be0conf <img src="extension/icons/icon128.png" width="36" align="right" alt="">

<img src="docs/screenshot.png" width="260" align="right" alt="Be0conf popup listing devices on the local network">

A browser extension for Chromium-based browsers like Edge, Chrome and Vivaldi, on macOS,
Windows and Linux.

A toolbar popup that lists every device on the local network that advertises a
web interface via Bonjour/mDNS (`_http._tcp`), and opens it on click.

**Contents**

- **[Install on macOS](#install-macos)**
  - [Troubleshooting](#troubleshooting)
- **[Install on Windows](#install-windows)**
  - [Troubleshooting](#troubleshooting-windows)
- **[Install on Linux](#install-linux)**
  - [Troubleshooting](#troubleshooting-linux)
- **[Other Chromium browsers](#other-chromium-browsers)**
- **[Updating](#updating)**
- **[Usage](#usage)**
  - [Devices on the network](#devices-on-the-network)
  - [Settings](#settings)
- **[Notes](#notes)**

<br><br>

Browser extensions can't send mDNS multicast themselves, so a small native
messaging host does the browsing and returns JSON to
the extension. On macOS it uses the built-in `dns-sd` tool and on Linux it sends the
mDNS queries itself (both `host/zeroconf_host.py`); on Windows, a built-in PowerShell
script does the same (`host/zeroconf_host.ps1`). None of them needs anything extra installed.

## Install (macOS)

### 1. Download and install the helper (once)

Open the browser you want to use at least once first; the installer only sets up
browsers it finds. Then open **Terminal** and paste:

```sh
cd ~ && curl -fLO https://github.com/cklit/Be0conf-extension/releases/latest/download/Be0conf.zip && unzip -oq Be0conf.zip && rm Be0conf.zip && cd Be0conf && bash install.sh
```

This puts the `Be0conf` folder in your home folder and registers the helper. Expected
output: one `Installed for …` line per browser found (Chrome, Edge, Vivaldi, Brave,
Chromium, Arc, Opera). Another Chromium browser? See
[Other Chromium browsers](#other-chromium-browsers).

<details>
<summary>Without the Terminal command</summary>

1. Download **[Be0conf.zip](https://github.com/cklit/Be0conf-extension/releases/latest/download/Be0conf.zip)** and double-click it in Downloads. You get a folder
   called `Be0conf`.
2. Move that folder to your home folder: in Finder, choose **Go → Home** (⇧⌘H) and drag it
   there. **Not** Downloads, Desktop or Documents: macOS doesn't let the browser start the
   helper from those, and the popup then says *Helper not reachable*.
3. In Terminal: `cd ~/Be0conf && bash install.sh`

With git: `git clone https://github.com/cklit/Be0conf-extension.git ~/Be0conf && cd ~/Be0conf && bash install.sh`
</details>

Leave the folder where it is afterwards: moving it breaks the registration (re-run
`bash install.sh` if you do).

### 2. Load the extension into your browser

Works in Chromium-based browsers like Edge, Chrome and Vivaldi.

1. Type `edge://extensions`, `chrome://extensions` or `vivaldi://extensions` in the address bar and press Enter.
2. Turn on **Developer mode** (a switch in the top-right corner; in Edge it's in the left sidebar).
3. Click **Load unpacked**.
4. Select `Be0conf/extension` in your home folder (press ⇧⌘H in the file picker to jump
   there), then click **Select**.
5. The card "Be0conf" appears. Its ID should be
   `nkneakelhbclnhofolmpciandgmadeki`.

### 3. Use it

1. The extension's button appears in the toolbar, or under the puzzle-piece (Extensions) icon,
   where you can pin it.
2. Click it. After about 3 seconds the list of devices appears.
3. If macOS asks whether your browser may find devices on your local network,
   click **Allow**.

### Troubleshooting

| Message / symptom | Fix |
|---|---|
| "Specified native messaging host not found" | Step 1 wasn't run, or the folder was moved. Re-run `bash install.sh`, then restart the browser. |
| *Helper not reachable*, although `install.sh` worked | The folder is in Downloads, Desktop or Documents. Move it to your home folder, re-run `bash install.sh`, remove the extension and load `extension` again from the new place, then quit the browser (⌘Q) and reopen it. |
| "Access to the specified native messaging host is forbidden" | The extension ID differs from the one above. Make sure you loaded the `extension` folder itself. |
| Empty list | Check **System Settings → Privacy & Security → Local Network** and enable your browser. |
| Check the helper on its own | `./host/zeroconf_host.py --test` should print a list of devices. |

After editing the extension's files, click the ↻ (reload) icon on its card on the browser's extensions page.

## Install (Windows)

Nothing to install beyond the extension itself: the helper is a PowerShell
script that ships with the download (Windows 10 or 11).

1. **Download** **[Be0conf.zip](https://github.com/cklit/Be0conf-extension/releases/latest/download/Be0conf.zip)**, right-click it → **Extract All…** and extract it
   somewhere it can stay (e.g. `Documents`); moving it later means running the installer again.
2. **Install** — open the extracted `Be0conf` folder (and the `Be0conf` folder inside it) and
   double-click **`install.cmd`**.
   - If Windows says *"Windows protected your PC"*, click **More info → Run anyway**.
   - A window shows the result and should end with `Found N device(s)` and `Done!`.
     Press any key to close it.
<br>
   <details>
   <summary>Or steps 1 and 2 in one go with PowerShell</summary>

   Open **PowerShell** (Start → type `PowerShell` → Enter) and paste:

   ```powershell
   cd ~; iwr https://github.com/cklit/Be0conf-extension/releases/latest/download/Be0conf.zip -OutFile Be0conf.zip -UseBasicParsing; Expand-Archive Be0conf.zip . -Force; del Be0conf.zip; .\Be0conf\install.cmd
   ```

   This puts the `Be0conf` folder in your user folder (`C:\Users\<name>\Be0conf`) and runs
   the installer.
   </details><br>
3. **Load the extension into your browser** (Chromium-based browsers like Edge, Chrome and Vivaldi)
   1. Type `edge://extensions`, `chrome://extensions` or `vivaldi://extensions` in the address bar and press Enter.
   2. Turn on **Developer mode** (a switch in the top-right corner; in Edge it's in the left sidebar).
   3. Click **Load unpacked**.
   4. Select the `extension` folder inside `Be0conf`, then click **Select Folder**.
   5. The card "Be0conf" appears. Its ID should be
      `nkneakelhbclnhofolmpciandgmadeki`.
4. **Use it**
   1. The extension's button appears in the toolbar, or under the puzzle-piece (Extensions)
      icon, where you can pin it.
   2. Click it. After about 3 seconds the list of devices appears.

### Troubleshooting (Windows)

| Message / symptom | Fix |
|---|---|
| "Specified native messaging host not found" | Step 2 wasn't run, or the folder was moved. Double-click `install.cmd` again (or run the PowerShell command), then restart the browser. |
| "Access to the specified native messaging host is forbidden" | The extension ID differs from the one above. Make sure you loaded the `extension` folder itself. |
| Empty list | Make sure the network is set to **Private** (Settings → Network & internet → your connection), and that a third-party firewall isn't blocking PowerShell. |
| Check the helper on its own | Double-click `install.cmd` again: it runs a test search and shows the result. |

To remove: double-click **`uninstall.cmd`**, then remove the extension in the browser.

## Install (Linux)

Works with Chrome, Edge, Vivaldi, Brave, Chromium and Opera installed from their own
`.deb`/`.rpm` packages. **Snap and Flatpak browsers can't start the helper** (Ubuntu's own Chromium is a
Snap); the installer warns if it finds one. The helper needs Python 3, which practically
every desktop Linux has.

1. Open the browser you want to use at least once (the installer only sets up browsers it finds).
2. In a terminal, paste:

   ```sh
   cd ~ && curl -fLO https://github.com/cklit/Be0conf-extension/releases/latest/download/Be0conf.zip && unzip -oq Be0conf.zip && rm Be0conf.zip && cd Be0conf && bash install.sh
   ```

   No `curl`? Use this one with `wget` instead:

   ```sh
   cd ~ && wget -O Be0conf.zip https://github.com/cklit/Be0conf-extension/releases/latest/download/Be0conf.zip && unzip -oq Be0conf.zip && rm Be0conf.zip && cd Be0conf && bash install.sh
   ```

   Neither works? Download the ZIP in the browser, unzip it in your home folder and run
   `cd ~/Be0conf && bash install.sh`. If `unzip` is missing: `sudo apt install unzip`
   (Debian/Ubuntu) or `sudo dnf install unzip` (Fedora).

   Expected output: one `Installed for …` line per browser found.
3. Load the extension: open `chrome://extensions` (or `edge://`, `vivaldi://`, `brave://`),
   turn on **Developer mode**, click **Load unpacked** and pick `~/Be0conf/extension`.
4. Click the extension's button; after about 3 seconds the devices appear.

### Troubleshooting (Linux)

| Message / symptom | Fix |
|---|---|
| "Specified native messaging host not found" | The installer didn't find this browser (open it once, re-run `bash install.sh`), it's a Snap/Flatpak browser, or the folder was moved. |
| Empty list, or devices missing | A firewall may drop the devices' answers (Ubuntu's `ufw` is off by default). With `ufw`: `sudo ufw allow proto udp from any port 5353`. |
| Check the helper on its own | `./host/zeroconf_host.py --test` should print a list of devices. |

## Other Chromium browsers

The installers set the helper up for Chrome, Edge, Vivaldi, Brave and Chromium, and also
(unverified, as they aren't tested yet) Arc and Opera. On Windows, Arc and Opera most
likely use Chrome's registration, which the installer always writes.

Another browser on macOS or Linux (a beta version, Dia, Thorium, …): open its
`chrome://version` page (some use their own name, e.g. `arc://version`), copy the
**Profile Path** without the last part (`/Default` or `/Profile 1`), and pass it to the
installer:

```sh
bash install.sh "$HOME/Library/Application Support/Arc/User Data"
```

## Updating

Your browser shows the installed version on the extension's card; the newest is on the
[releases page](https://github.com/cklit/Be0conf-extension/releases). Updating keeps the folder in the
same place, so nothing needs reinstalling:

- **macOS / Linux:** paste the same Terminal command as when installing; it replaces the
  files in `~/Be0conf`. Installed with git? `cd ~/Be0conf && git pull`.
- **Windows:** extract the new ZIP and copy its contents over the old folder (choose
  **Replace the files in the destination**). Installed with the PowerShell command? Just
  paste it again.

Then click the ↻ (reload) icon on the extension's card on the browser's extensions page.

## Usage

### Devices on the network

- **Shortcut:** Alt+Shift+P opens the popup. Change it at
  `edge://extensions/shortcuts`, `chrome://extensions/shortcuts` or `vivaldi://extensions/shortcuts`.
- Type to filter by name, IP, hostname or B&O serial; Enter opens the first match.
- Click opens in a new tab (⌘/Ctrl-click opens it in the background).
- Hover a row for buttons:
  - **IP** / **Host**: copy the IP address or `.local` hostname.
  - **🔍**: B&O devices only, with brand-specific search on (see [Settings](#settings));
    opens the device's serial number at your search address.
  - **⚙**: BeoVision TVs on ASE: turns the TV on if needed, then opens its settings page (the page
    is blank while the TV is off).
- **Reboot**: right-click a B&O device (or press the context-menu key / Shift+F10 on a
  selected row) → **Reboot…** → confirm. Cancel is the default button, so Enter twice does
  nothing. The request is sent by the local helper, only to the device's private IP.

  Not offered for BLGW / BLI controllers (*BLGW* or *BLI* anywhere in the name or hostname);
  those and all other devices keep the browser's normal right-click menu. On Windows, copy the updated
  `host` folder over the old one (no reinstall needed if the path is the same).
- Keyboard: ↓/↑ move through the list, ⌘C / Ctrl+C copies the IP,
  ⇧⌘C / Ctrl+Shift+C copies the hostname.
- B&O products are listed by their friendly name with the serial number after it, e.g.
  *Living room (35554320)*. For Mozart the name comes from the `fn` field of its
  `_bangolufsen._tcp` record; the model stays visible in the hostname. The filter matches
  the friendly name, the model name and the serial.
- Hovering a device that advertises a TXT record (e.g. a Shelly's firmware info) shows it.
- The last result is shown instantly while a fresh search runs.

### Settings

Click the sliders icon next to ↻ (Esc or the icon again closes it). Everything is off by
default and remembered.

- **B&O only**: lists only native Bang & Olufsen products, i.e. devices that also advertise
  `_bangolufsen._tcp` (Mozart) or `_beoremote._tcp` (ASE). Third-party products with a Beo name
  (e.g. a Beogram) are hidden. A device seen as B&O once is remembered, so a lost network reply
  can't hide it. The status line says *(B&O only)*.
- **Brand-specific search**: look up B&O serial numbers on a web page of your choice. Turn it
  on and enter the address the serial number should be added to, e.g.
  `https://example.com/product/` → `https://example.com/product/12345678`. Then:
  - a 🔍 field at the top of the popup (it gets the cursor when the popup opens) takes an
    8-digit serial number; spaces and other characters are ignored. Press ↓ to get to the
    device filter.

## Notes

- Only services on the local network are shown: the hostname must be a plain
  `.local` name and the address private/link-local. mDNS is unauthenticated,
  so this stops a device from listing itself under a friendly name while
  pointing at an internet host. It can't stop a LAN device from pretending to
  be another LAN device.

- Moving this folder breaks the host path (in every browser); re-run `install.sh` / `install.cmd`.
- Test the host without the browser: `./host/zeroconf_host.py --test`
  (Windows: `host\zeroconf_host.bat --test`).
