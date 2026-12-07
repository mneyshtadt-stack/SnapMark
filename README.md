<p align="center"><img src="docs/logo.png" width="128" height="128" alt="SnapMark logo"></p>

# SnapMark

A fast, free screen capture and annotation tool for Windows.

- **Capture**: drag a region (magnifier with pixel position and colour, live size), click a window, or press F for the full screen. Shift, Alt, Space and 1–4 shape the selection; R repeats the last region; D waits 3 seconds. Works across monitors and DPI settings.
- **Three hotkeys you choose**, even keys other apps own: PrintScreen (Capture & edit), Ctrl+PrintScreen (Capture & copy), Shift+PrintScreen (Full screen).
- **Share fast**: every capture is copied and saved to `Pictures\SnapMark` with a readable name. After Capture & copy a floating thumbnail lets you drag the picture into any app, edit, copy or pin it.
- **Annotate in SnapForge**, SnapMark's editor: arrow, text, callout, shapes, stamp, highlight, Redact (solid, pixelate or blur, plus automatic redaction of emails, phone numbers and keys), numbered steps, pen, magnify, spotlight, crop, grab text (OCR), color picker, measure and Beautify. Edits to captures save themselves and stay editable.
- **Pin to screen**, drag out, Save / Save as (PNG, JPG, WebP or editable .snapforge).
- **Tray icon and a floating widget** (button bar, round button or auto-hide bar). Dark mode and the Windows accent colour. Starts at sign-in.
- **Help**: Settings › About links to What's new, Report a problem, Suggest a feature and this repository.

## Features and roadmap

The full list of capture and editor features, each marked available, partial or planned, is in [docs/SnapMark_Feature_Reference.txt](docs/SnapMark_Feature_Reference.txt).

## Install

Download `SnapMark-Setup-<version>.exe` from [Releases](https://github.com/mneyshtadt-stack/SnapMark/releases/latest) and run it. It installs for the current user only (no admin). The installer is not code-signed, so Windows SmartScreen may ask you to confirm ("More info" > "Run anyway").

## Build from source

Requires Node.js 20+ and Windows (the hotkey helper is compiled with the C# compiler included in Windows).

```powershell
npm install
npm test
npm run dist   # -> dist\SnapMark-Setup-<version>.exe
```

Stack: Electron, React, TypeScript, Tailwind CSS, electron-vite, electron-builder, and a small C# helper (`native/hotkey-helper.cs`) for the keyboard hook, window detection and exact screenshots.

## Feedback

Found a bug? [Report a problem](https://github.com/mneyshtadt-stack/SnapMark/issues/new?labels=bug). Have an idea? [Suggest a feature](https://github.com/mneyshtadt-stack/SnapMark/issues/new?labels=enhancement).

## License

MIT
