<p align="center"><img src="docs/logo.png" width="112" height="112" alt="SnapMark logo"></p>

<h1 align="center">SnapMark</h1>

<p align="center"><b>Screen capture and a full image editor for Windows.</b><br>Capture with one key, then mark up, retouch and polish in <b>SnapForge</b>.<br>Free and open source. No account, no ads, no tracking.</p>

<p align="center">
  <a href="https://github.com/mneyshtadt-stack/SnapMark/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/mneyshtadt-stack/SnapMark?label=release&color=2f6fed"></a>
  <img alt="Windows 10 and 11" src="https://img.shields.io/badge/Windows-10%20%7C%2011-2f6fed">
  <a href="https://github.com/mneyshtadt-stack/SnapMark/actions/workflows/release.yml"><img alt="Release build" src="https://img.shields.io/github/actions/workflow/status/mneyshtadt-stack/SnapMark/release.yml?label=build"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-2f6fed"></a>
</p>

<p align="center">
  <a href="https://github.com/mneyshtadt-stack/SnapMark/releases/latest"><b>Download for Windows</b></a> ·
  <a href="https://mneyshtadt-stack.github.io/SnapMark/">Website</a> ·
  <a href="https://mneyshtadt-stack.github.io/SnapMark/find.html">Find a feature</a> ·
  <a href="https://github.com/mneyshtadt-stack/SnapMark/wiki">Wiki</a> ·
  <a href="https://github.com/mneyshtadt-stack/SnapMark/releases">Release notes</a> ·
  <a href="https://github.com/mneyshtadt-stack/SnapMark/issues/new/choose">Report a problem</a>
</p>

<p align="center"><img src="docs/demo.gif" width="860" alt="Marking up a screenshot in SnapForge: a numbered step, an arrow, a box, text and a redacted email, then Copy image"></p>

## Two apps in one

<table>
<tr>
<td width="50%" valign="top">

### SnapMark captures

One key for an area, a window, the whole screen or a **whole scrolling page**. Every capture is copied to the clipboard and saved, ready to paste.

</td>
<td width="50%" valign="top">

### SnapForge edits

A **full image editor**, not just a markup layer: 18 tools, AI background removal, resize, skew, colour adjust and Beautify. It opens your captures **and any picture on your PC**.

</td>
</tr>
</table>

## SnapForge, the editor

<p align="center"><img src="docs/snapforge-editor.png" width="860" alt="SnapForge with a report marked up: a numbered step, a red box round the title, a yellow highlight, a blue callout and an arrow, with the tool bar on the left and arrow settings on the right"></p>

SnapForge has its own Start menu entry and desktop shortcut, so you can use it as an everyday image editor. Open a PNG, JPG, BMP, GIF, TIFF, WebP, SVG or a PDF with **File › Open** (Ctrl+O), drag it onto the window, or right-click it in File Explorer › Open with › SnapForge, or start from a blank canvas (Ctrl+N). A picture opened from File Explorer starts in view mode: step through the folder with ← and →, and double-click to edit. Mark up a PDF and **Save as › PDF** to get a marked-up copy with the same pages.

- **Annotate.** Arrows (curved, two heads, shadow), text in any font, callouts in six shapes, numbered steps that count themselves, stamps, highlight, magnify and spotlight.
- **Paint and draw.** Pen, fill and eraser, rectangles, ellipses, lines and 14 more shapes (stars, arrows, heart, lightning), an eyedropper in every colour palette, a measuring tool and gridlines.
- **Combine pictures.** Paste a copied picture on top of the open one, then move, resize, rotate or fade it.
- **Edit the whole picture.** The Image tab has crop and cut out, rotate and flip, resize by percent or pixels, skew, brightness and contrast, border and shadow.
- **AI on your PC.** **Remove background** cuts out the subject in seconds, and Fill and Eraser can make any area see-through (saved as a transparent PNG). Nothing is uploaded.
- **Hide what's private.** Redact with a solid box, pixelate or blur, and let SnapForge find emails, phone numbers, IP addresses, card numbers and keys for you.
- **Grab text.** Copy the text out of any picture with the OCR built into Windows.
- **Beautify.** Background, padding, rounded corners and a shadow for screenshots that look good in docs and slides.
- **Print.** A preview with paper, margins, size and several copies on one page.
- **Works like a real editor.** Every mark stays an object you can select, move, restyle, copy, duplicate and put in front or behind. Undo and redo, quick styles, a toolbar you can reorder, and projects (`.snapforge`) that stay editable when you reopen them.

<p align="center"><img src="docs/snapforge-image.png" width="860" alt="The Image tab in SnapForge: rotate and flip, resize, skew, brightness and contrast, Remove background, border and shadow, and Beautify"></p>

## Capture with SnapMark

- **One key to capture.** PrintScreen picks an area or a window, Ctrl+PrintScreen copies straight to the clipboard, Shift+PrintScreen takes the whole screen. Any of them can be changed, including Win shortcuts such as Win+Shift+S.
- **Scrolling capture.** Capture a whole web page, chat or list in one picture. SnapMark scrolls it for you and joins the pictures, without repeating sticky headers or footers.
- **Precise selection.** A magnifier shows the pixel position and colour. Square, from-the-centre and fixed-ratio selections, repeat the last area, or wait 3 seconds. Works across monitors and display scaling.

## Share and keep

- **Share in a second.** Every capture is copied and saved with a readable name, like `SnapMark 2026-12-07 16.02.56 – Chrome.png`. A thumbnail in the corner lets you drag it into a chat or mail, or edit, copy or pin it.
- **Never lose work.** Edits to a capture save themselves and stay editable when you reopen it.
- **Pin to screen.** Keep a picture above other windows; scroll to fade it, double-click to close.
- **At home on Windows 11.** Tray icon, a floating widget (bar, round button or auto-hide tab), dark mode, your accent colour, and one-click updates that download only what changed (about 1 MB).

## Install

1. Download **`SnapMark-Setup-<version>.exe`** from the [latest release](https://github.com/mneyshtadt-stack/SnapMark/releases/latest).
2. Run it. It installs for your user account only, no admin rights needed.

Requires Windows 10 or 11 (64-bit). The installer is not code-signed yet, so Windows SmartScreen may ask you to confirm: **More info › Run anyway**. Every release is built from this repository by [GitHub Actions](.github/workflows/release.yml).

Tip: open Start, right-click **SnapMark** and choose **Pin to taskbar** to keep it at hand.

## Keyboard shortcuts

| On the capture screen | |
|---|---|
| Drag / click | Capture an area / a window |
| F or Enter | Full screen |
| S | Scrolling capture on or off |
| R | Last area again |
| D | Wait 3 seconds, then select |
| Shift · Alt · Space | Square · from the centre · move |
| 1 · 2 · 3 · 4 | 16:9 · 4:3 · 1:1 · free |
| Esc or right-click | Cancel |

**In SnapForge**, each tool's key is in its tooltip (for example A arrow, T text, S step, F fill, E eraser, U measure; I picks a colour from the picture). Ctrl+F finds a feature, F1 opens help for the current tool, Ctrl+O opens a picture, Ctrl+N starts a blank one, Ctrl+S saves, Ctrl+Shift+S saves as, Ctrl+C copies the picture or the selected objects, Ctrl+G shows gridlines, Ctrl+P prints.

## Privacy

SnapMark works offline. Captures stay on your PC, text recognition and background removal run locally, and nothing is uploaded. The network is used only for the update check, which reads the latest release from GitHub's public API, and, the first time you use Remove background and agree, a one-time download of the AI model (about 200 MB, checked against a fixed hash). Neither sends captures or personal data.

## Feedback

[Report a problem](https://github.com/mneyshtadt-stack/SnapMark/issues/new?labels=bug) or [suggest a feature](https://github.com/mneyshtadt-stack/SnapMark/issues/new?labels=enhancement); SnapMark links to both from Settings › About. Every capture and editor feature, marked available, partial or planned, is listed in the [feature reference](docs/SnapMark_Feature_Reference.txt).

If SnapMark saves you time, a ⭐ star helps other people find it.

## Build from source

Requires Node.js 20+ on Windows (the hotkey helper is compiled with the C# compiler that ships with Windows).

```powershell
npm install
npm test
npm run dist   # -> dist\SnapMark-Setup-<version>.exe
```

Built with Electron, React, TypeScript, Tailwind CSS, electron-vite and electron-builder, plus a small C# helper (`native/hotkey-helper.cs`) for the keyboard hook, window detection, scrolling and exact screenshots.

## License

[MIT](LICENSE)
