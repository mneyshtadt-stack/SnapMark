<p align="center"><img src="docs/logo.png" width="128" height="128" alt="SnapMark logo"></p>

# SnapMark

A fast, free screen capture and annotation tool for Windows.

- **Capture**: drag a region (live size readout), click a window, or press F for the full screen. Works across monitors and DPI settings.
- **Annotate in SnapForge**, SnapMark's editor: arrow, rectangle, ellipse, line, pen, text, highlight, blur (pixelate for redaction), numbered steps, crop, undo.
- **Share fast**: Ctrl+C copies to the clipboard; Ctrl+S saves PNG/JPG. Every capture is also saved to `Pictures\SnapMark`.
- **Quick capture**: region straight to the clipboard, no editor.
- **Hotkeys you choose**, even keys other apps already own (e.g. PrintScreen). Defaults: PrintScreen (capture + edit), Ctrl+PrintScreen (quick capture).
- **Tray icon and a floating widget** in your choice of style (Settings): round button, button bar, or an auto-hiding button bar at the top edge. Starts at sign-in.

## Features and roadmap

The full list of capture and editor features, each marked available, partial or planned, is in [docs/SnapMark_Feature_Reference.txt](docs/SnapMark_Feature_Reference.txt).

## Install

Download `SnapMark-Setup-<version>.exe` from [Releases](../../releases) and run it. It installs for the current user only (no admin). The installer is not code-signed, so Windows SmartScreen may ask you to confirm ("More info" > "Run anyway").

## Build from source

Requires Node.js 20+ and Windows (the hotkey helper is compiled with the C# compiler included in Windows).

```powershell
npm install
npm test
npm run dist   # -> dist\SnapMark-Setup-<version>.exe
```

Stack: Electron, React, TypeScript, Tailwind CSS, electron-vite, electron-builder, and a small C# helper (`native/hotkey-helper.cs`) for the keyboard hook, window detection and exact screenshots.

## License

MIT
