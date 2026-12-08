<p align="center"><img src="docs/logo.png" width="112" height="112" alt="SnapMark logo"></p>

<h1 align="center">SnapMark</h1>

<p align="center"><b>Capture, mark up and share your screen on Windows. Free and open source.</b></p>

<p align="center">
  <a href="https://github.com/mneyshtadt-stack/SnapMark/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/mneyshtadt-stack/SnapMark?label=download&color=2f6fed"></a>
  <img alt="Windows 10 and 11" src="https://img.shields.io/badge/Windows-10%20%7C%2011-2f6fed">
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-2f6fed"></a>
</p>

<p align="center"><a href="https://github.com/mneyshtadt-stack/SnapMark/releases/latest"><b>⬇ Download for Windows</b></a> · free, no account, no ads · <a href="https://mneyshtadt-stack.github.io/SnapMark/">Website</a></p>

<p align="center"><img src="docs/demo.gif" width="860" alt="Marking up a screenshot in SnapForge: a numbered step, an arrow, a box, text and a redacted email, then Copy image"></p>

## Why SnapMark

- **One key to capture.** PrintScreen picks an area or a window, Ctrl+PrintScreen copies straight to the clipboard, Shift+PrintScreen takes the whole screen. Change any of them in Settings.
- **Precise selection.** A magnifier shows the pixel position and colour. Shift makes a square, Alt draws from the centre, Space moves the selection, 1–4 lock a ratio, R repeats the last area, D waits 3 seconds. Works across monitors and display scaling.
- **Share in a second.** Every capture is copied and saved with a readable name, like `SnapMark 2026-12-07 16.02.56 – Chrome.png`. A thumbnail in the corner lets you drag it into a chat or mail, or edit, copy or pin it.
- **Mark it up in SnapForge.** Arrow, text, callout, shapes, stamps, highlight, numbered steps, pen, magnify, spotlight, crop, color picker, measure and Beautify (background, padding, rounded corners, shadow).
- **Hide what's private.** Redact with a solid box, pixelate or blur, and let SnapMark find emails, phone numbers, IP addresses, card numbers and keys for you.
- **Grab text.** Copy the text in any capture (OCR, built into Windows).
- **Never lose work.** Edits to a capture save themselves and stay editable when you reopen it.
- **Pin to screen.** Keep a picture above other windows; scroll to fade it, double-click to close.
- **Fits Windows 11.** Tray icon, a floating widget (bar, round button or auto-hide tab), dark mode and your accent colour. Updates itself.

## The SnapForge editor

<p align="center"><img src="docs/snapforge.png" width="760" alt="SnapForge, SnapMark's editor, with a numbered step, a box, a highlight, a callout and an ellipse on a report"></p>

## Install

1. Download **`SnapMark-Setup-<version>.exe`** from the [latest release](https://github.com/mneyshtadt-stack/SnapMark/releases/latest).
2. Run it. It installs for your user account only, no admin rights needed.

The installer is not code-signed yet, so Windows SmartScreen may ask you to confirm: **More info › Run anyway**. Signing is on its way: see the [code signing policy](#code-signing-policy).

Tip: to keep SnapMark at hand, open Start, right-click **SnapMark** and choose **Pin to taskbar** or **Pin to Start**.

## Keyboard shortcuts

| While selecting an area | |
|---|---|
| Drag / click | Capture an area / a window |
| F or Enter | Full screen |
| R | Last area again |
| D | Wait 3 seconds, then select |
| Shift · Alt · Space | Square · from the centre · move |
| 1 · 2 · 3 · 4 | 16:9 · 4:3 · 1:1 · free |
| Esc or right-click | Cancel |

SnapForge lists each tool's key in its tooltip (for example A arrow, T text, S step, I color picker, U measure). Ctrl+S saves, Ctrl+Shift+S saves as, Ctrl+C copies the picture (or the selected objects).

## Features and roadmap

Every capture and editor feature, marked available, partial or planned: [docs/SnapMark_Feature_Reference.txt](docs/SnapMark_Feature_Reference.txt). What changed in each version: [release notes](https://github.com/mneyshtadt-stack/SnapMark/releases).

## Like it?

If SnapMark saves you time, please **⭐ star this repo**. It helps other people find it. Sharing it with a colleague helps even more.

## Feedback

Found a bug? [Report a problem](https://github.com/mneyshtadt-stack/SnapMark/issues/new?labels=bug). Have an idea? [Suggest a feature](https://github.com/mneyshtadt-stack/SnapMark/issues/new?labels=enhancement). SnapMark links to both from Settings › About.

## Build from source

Requires Node.js 20+ on Windows (the hotkey helper is compiled with the C# compiler that ships with Windows).

```powershell
npm install
npm test
npm run dist   # -> dist\SnapMark-Setup-<version>.exe
```

Built with Electron, React, TypeScript, Tailwind CSS, electron-vite and electron-builder, plus a small C# helper (`native/hotkey-helper.cs`) for the keyboard hook, window detection and exact screenshots.

## Code signing policy

Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by [SignPath Foundation](https://signpath.org) (application in progress; until it is approved, installers are not signed).

- Releases are built only by GitHub Actions from this repository's source ([release workflow](.github/workflows/release.yml)), and each signed release is approved by hand.
- Committers, reviewers and approvers: [mneyshtadt-stack](https://github.com/mneyshtadt-stack) (owner and sole maintainer).
- Privacy: SnapMark will not transfer any information to other networked systems unless specifically requested by the user or the person installing or operating it. The one automatic request is an update check that reads the latest release from GitHub's public API; it sends no captures or personal data. See [GitHub's privacy statement](https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement).

## License

[MIT](LICENSE)
