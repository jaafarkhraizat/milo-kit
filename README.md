<div align="center">

# Milo Kit

A dark VS Code theme with a restyled Claude Code, plus **Milo's Scroll**:<br>
a desktop card that tells you when Claude is done or needs you.

**macOS** · VS Code, Insiders, Cursor or VSCodium · Claude Code

[Install](#-install) · [Update](#-update) · [What you get](#-what-you-get) · [Settings](#-settings) · [Options](#-options) · [Uninstall](#-uninstall) · [Troubleshooting](#-troubleshooting)

<br>

<img src="assets/readme/hero.png" alt="Claude Code in VS Code with Milo Kit: a reply bubble with typed chips, the chat header with usage and token count, Milo on the empty chat screen and the sessions panel" width="100%">

</div>

---

## 📦 Install

**1. Run this in Terminal**

```sh
curl -fsSL https://raw.githubusercontent.com/jaafarkhraizat/milo-kit/main/install.sh | bash
```

On first install it asks for your name (your initials become the chat avatar), then how to set up:

- **Everything** (press Enter): the kit as designed.
- **Let me choose**: pick an accent color and a theme, and say yes or no to fonts, Milo's Scroll, the usage summary and the chat extras.

You can change all of it later in **Milo Kit settings** (see [Settings](#-settings)).

**2. Reload VS Code**

Open the Command Palette (`Cmd+Shift+P`) and run **Custom UI Style: Reload**. VS Code restarts with the kit applied.

> [!NOTE]
> If VS Code says your installation "appears to be corrupt", choose **Don't show again**. Custom UI Style causes this warning. Nothing is broken.

<details>
<summary><b>What the installer changes on your machine</b></summary>

<br>

| Part | What happens |
|---|---|
| Extensions | Installs Theme Mix, Symbols, Custom UI Style, Claude Code, Claude Usage Bar, the bundled RemixIcon product icons, Milo Kit settings and Agents Panel |
| Your choices | Saved in `~/.milo-kit/config.json`, with a copy of the kit's helper files in `~/.milo-kit/kit/` |
| Fonts | Installs Geist and Geist Mono if you don't have them |
| VS Code settings | Merges the kit's settings into yours. Your other settings stay as they are |
| Backup | Saves your original settings before the first install, so uninstall can restore them |
| Milo's Scroll | Adds the notification card and the Claude Code hooks that trigger it |
| Usage summary | Adds a hook that sums up your Claude Code usage from local history after each reply |

</details>

---

## 🔄 Update

> [!IMPORTANT]
> **Updates don't install themselves.** The installer copies the kit once and never checks GitHub again. When a new version comes out, your VS Code keeps the version you installed until you update it yourself.

To update, do the same two steps as the install:

1. Run the install command again:

   ```sh
   curl -fsSL https://raw.githubusercontent.com/jaafarkhraizat/milo-kit/main/install.sh | bash
   ```

2. In VS Code, run **Custom UI Style: Reload** from the Command Palette.

Your own settings, your avatar initials and everything you chose in Milo Kit settings stay. To answer the setup questions again, put `MILO_ASK=1` before `bash`.

**When to update**

- When the kit has a new version. See the [commit history](https://github.com/jaafarkhraizat/milo-kit/commits/main).
- When the kit stops showing after a **Claude Code update**. After any VS Code or Claude Code update, the kit re-applies itself on the next start (VS Code restarts once). If the update renamed the parts the kit restyles, you get a "Milo Kit is not applied" warning instead. Running the install again brings those parts back.

---

## ✨ What you get

### 🎨 Theme

- **Colors:** Theme Mix with darker side bars, pill tabs and rounded floating panels
- **Type and icons:** Geist and Geist Mono, RemixIcon product icons, Symbols file icons
- **Status bar:** only your Claude usage: yellow at 80%, red at 90%

### 💬 Claude Code

<details open>
<summary><b>Look</b></summary>

<br>

- **Reading layout:** blue accent, colored headings and links, lines capped at 72 characters
- **Reply bubble:** Claude's final reply in each turn sits in a soft bubble, with copy and bookmark pinned to its corner while you scroll
- **Typed chips:** skills, commands, keys, files, times, dates, durations, numbers, statuses, commits, agents and MCP tools in inline code each get their own style. Hex colors show a swatch
- **Callouts:** a quote that starts with a bold title (**Next**, **Warning**, **Decision**...) becomes a tinted card. Number columns in tables line up
- **Avatars:** for you and Claude: initials, text or your own image (set in Milo Kit settings > Chat features). With VS Code profiles, your avatar is per profile: set it from a window of that profile. It shows beside your messages, on the account card (matched by the profile's Claude account) and next to the window title (matched by the profile's `window.title`)
- **Sessions panel:** account and usage in one card, a clear **New session** button
- **Skills:** a section in the sessions panel listing your skills (project, personal, plugins, claude.ai, built in), with search. Open a skill to see its actions, each with a short explanation; click one to put it in the message box. The list follows each profile's Claude account and refreshes when a skills folder changes. Actions live in `lib/skill-actions.js`; skills not listed there get one from their `argument-hint`, or a plain **Use**
- **Milo:** on the empty chat screen
- **Tab icons:** show state: idle, working, done, needs you
- **Image previews:** thumbnails of images Claude reads, right under the "Read file.png" line
- **App icon:** optional Milo icon for VS Code (macOS), tinted with your accent. It comes back after VS Code updates

</details>

<details open>
<summary><b>Chat header</b></summary>

<br>

- **Usage:** your plan usage, with only Bookmarks and the chat map on the right
- **Token count:** tokens spent in this chat, a small number left of Bookmarks. Hover for input, output and cache figures
- **Space button:** an optional lantern icon in the chat header, left of Bookmarks, that opens a web page you choose (a Claude artifact, a dashboard). Off by default. Set the URL, the tooltip label and "Open when VS Code starts" in Milo Kit settings > Chat features > Space button, or in `~/.milo-kit/config.json`:

  ```json
  "space": { "enabled": true, "label": "Emberwake", "url": "https://claude.ai/artifact/...", "openOnStartup": true }
  ```

  The button asks Claude Code's own `open_url` request to open the page, which ends in VS Code's `openExternal`, so it opens in your default browser. The command **Open space** (`miloKit.openSpace`) does the same from the Command Palette. With "Open when VS Code starts" on, each new VS Code window opens the page once. Opening it as an in-editor panel with `simpleBrowser.show` was not tested (it needs a live VS Code), so there is no `openIn` setting yet.
- **MCP avatars:** servers used in the chat, as overlapping logo avatars. Hover one for its calls and tools. Logos ship with the kit, so nothing is fetched
- **Tasks:** a badge. Click it for task and agent details

</details>

<details open>
<summary><b>Working in the chat</b></summary>

<br>

- **Chat map:** a minimap of the whole conversation, opened from the header. Click or drag to move, hover a blue bar to preview a prompt
- **Pinned prompt:** your last prompt pins to the top only while you scroll up
- **Expand:** click a long message to open it in full
- **Queued messages:** messages you send while Claude works show in the chat, greyed, with Edit and Delete until Claude takes them
- **Agents chip:** in the message box. Click it for task and agent details
- **Rename:** right-click a Claude tab to rename the session
- **Quote:** select any text in the chat and click **Add to chat**. It goes in as a quote attachment, labeled with who said it
- **Reply:** a Reply button on your messages and Claude's quotes that message into the box
- **Hover to add:** hover a file, link or image in the chat for a second, then click the pill to add it to your message
- **Model menu:** opens right above the model button instead of across the whole box

</details>

<details open>
<summary><b>Usage dashboard</b></summary>

<br>

- **Open it:** from the **Account & usage** card in the sessions panel. It opens as a popup over the chat; expand it to fill the panel
- **Cost and rework:** your Claude Code tokens by project and kind of work, what they would cost at API prices, and how much went to rework (fixes and revisions after the first try)
- **Friction:** the files re-edited most, the tasks that needed the most retries, and what stands out
- **Private:** built from local history only. Nothing leaves your machine

</details>

### 📜 Milo's Scroll

- **When it shows:** a frosted card with Milo and a short court phrase when Claude finishes, asks a question, needs permission, sits idle, or compacts
- **Colors:** blue for news, orange when Claude needs an answer. Click it to jump back to VS Code
- **Quiet:** no sound by default. A soft chime is optional
- **Settings:** Milo Kit settings, or ask Claude with `/scroll`: turn it off, move it, keep it on screen longer, or test it

### 🤖 Agents Panel

- **Where:** a robot icon in the activity bar, or `Cmd+Shift+A`
- **What it shows:** your Claude Code agents as an avatar list, from every Claude account folder you have
- **Per agent:** send it a message, read its past runs and results, and change its workflow by prompt or by form
- **Flow:** draw an agent's workflow as a flow diagram (UML activity nodes)
- **Settings:** search "Agents Panel" in VS Code settings for the accounts folder and refresh rate. Leave it out with `MILO_SKIP=agents`

---

## 🔧 Settings

Open the **"..."** menu at the top right of any editor and choose **Milo Kit settings**. The Command Palette has it too.

<img src="assets/readme/settings.png" alt="Milo Kit settings tab: presets, colors and a live preview" width="100%">

| Section | What you can change |
|---|---|
| Look | Presets (Milo, Ember, Moss, Ink), accent, backgrounds, text colors, corners |
| Icons and fonts | App icon (Milo or stock, macOS), interface icons, file icons (any pack you have installed), interface and code fonts, code size |
| Chat features | Your avatar and Claude's (text or your own image; images you put in `~/.milo-kit/avatars/` show as presets), and each extra on or off: Milo, tab icons, image previews, token count, Space button, MCP avatars, tasks, chat map, pinned prompt, expand, queued messages, rename |
| Milo's Scroll | On or off, which events show it, position, how long it stays, a soft chime, a test card |
| Status bar | Usage only, which limit, progress bar, when it turns yellow and red, the usage summary |

The preview on the right updates as you choose. **Save** applies your changes. Color, corner and feature changes reload VS Code; the rest applies right away. **Reset to defaults** brings back the kit as designed.

---

## 🚩 Options

Set options before `bash`:

```sh
curl -fsSL https://raw.githubusercontent.com/jaafarkhraizat/milo-kit/main/install.sh | MILO_SKIP=scroll bash
```

| Variable | What it does | Values |
|---|---|---|
| `MILO_EDITOR` | Which editor to install into | `code` (default), `code-insiders`, `cursor`, `codium` |
| `MILO_INITIALS` | Avatar initials, skips the name question | Up to 3 letters, e.g. `AB` |
| `MILO_SKIP` | Parts to leave out, comma separated | `theme`, `scroll`, `fonts`, `usage`, `agents` |
| `MILO_ASK` | Ask the setup questions again on an update | `1` |

---

## 🧹 Uninstall

**1. Run this in Terminal**

```sh
curl -fsSL https://raw.githubusercontent.com/jaafarkhraizat/milo-kit/main/install.sh | bash -s -- uninstall
```

**2. Roll back VS Code**

Open the Command Palette and run **Custom UI Style: Rollback**, then restart VS Code.

This restores the settings you had before the first install and removes Milo's Scroll and the usage summary.

---

## 🩺 Troubleshooting

<details>
<summary><b>Nothing changed after installing</b></summary>

<br>

Run **Custom UI Style: Reload** from the Command Palette. The kit only shows after VS Code restarts.

</details>

<details>
<summary><b>Some Claude Code styling stopped working</b></summary>

<br>

Claude Code probably updated. Run the install command again, then **Custom UI Style: Reload**. If a part still doesn't match the new Claude Code, the installer skips it and tells you which one.

</details>

<details>
<summary><b>"VS Code not found"</b></summary>

<br>

In VS Code, open the Command Palette and run **Shell Command: Install 'code' command in PATH**. Then run the installer again.

</details>

<details>
<summary><b>"Need Node.js"</b></summary>

<br>

The installer uses your Node.js, or the one inside VS Code. If it can't find either, install Node.js from [nodejs.org](https://nodejs.org) and try again.

</details>

---

## 📋 Requirements

- VS Code, VS Code Insiders, Cursor or VSCodium, with Claude Code
- macOS. Linux should work for the theme. Milo's Scroll is macOS only. Windows is not supported

## 🙏 Credits

[Theme Mix](https://marketplace.visualstudio.com/items?itemName=tal7aouy.theme) · [Symbols](https://marketplace.visualstudio.com/items?itemName=miguelsolorio.symbols) · [Custom UI Style](https://marketplace.visualstudio.com/items?itemName=subframe7536.custom-ui-style) · [Claude Usage Bar](https://marketplace.visualstudio.com/items?itemName=harshagarwal1012.claude-usage-bar) · [RemixIcon](https://github.com/Remix-Design/RemixIcon) (Apache-2.0) · [Geist](https://github.com/vercel/geist-font) · [jsonc-parser](https://github.com/microsoft/node-jsonc-parser) (MIT)
