A fast, free screen capture and annotation tool for Windows.

**New in 2.15.28:**
- **Open SVG files.** File › Open, drag it in, or Open with › SnapForge. An SVG opens as a picture to mark up; small icons are enlarged and stay sharp, and see-through backgrounds stay see-through. Scripts and links inside the file are ignored, and the SVG itself is never changed.
- **Fixed:** in a small window, the message shown after Ctrl+A could cover the corner you drag to resize the picture.

**2.15.27:**
- **Resize the selected picture, as in Paint.** Press Ctrl+A in SnapForge and drag a corner to make the picture smaller on a white background, a side to stretch it, or the round handle to rotate it. Then drag it where you want. One Ctrl+Z brings the original back.

**2.15.26:**
- **Put one picture on top of another.** Copy a picture and press Ctrl+V in SnapForge: it lands on the open picture as an object you can move, resize, rotate, fade and put in front or behind. It stays movable when you reopen the capture. Before, Ctrl+V replaced the open picture; to do that, press Ctrl+A first.
- **Copy image pastes into another picture.** A picture copied with SnapForge's own Copy image could not be pasted in SnapForge.

**2.15.25:**
- **SnapForge fits narrow windows.** The file name stays readable, the top bar no longer runs off the edge, and the bin button stays in the zoom bar. **Find a feature** has room for its text, and in a narrow window it becomes a magnifier you click.
- **Better dark mode.** Sliders no longer have a glaring white track, and dark colours in the palettes have an edge.

**2.15.24:**
- **Delete the selected picture with Del.** Press Ctrl+A to select the whole picture, then Del. SnapForge asks first, moves the file to the Recycle Bin and opens the next picture. Marks on the picture go with it; to remove only marks, select them and press Del as before.

**2.15.23:**
- **A big picture that opens slowly can't replace another one.** If you opened a large picture and quickly moved on to a capture, the large one could finish loading late, land on that capture and be saved over it. SnapForge now ignores a picture you have already moved on from.

**2.15.22:**
- **Delete the picture you are looking at.** SnapForge has a bin button at the end of the zoom bar, and **Delete** in the picture's right-click menu. It asks first, moves the file to the Recycle Bin and opens the next picture. Marks you haven't saved on a picture that isn't a capture stay on screen, so you can still use Save as.

**2.15.21:**
- **A capture is never overwritten with another picture.** If you opened another capture while **Redact private details** or **Remove background** was still working, the result could land on that capture and be saved over it. SnapForge now drops the result and asks you to try again.
- **Open in new window** on the recent strip really opens a new window, and a capture that is already open in another window is brought to the front instead of being opened twice.
- **Fewer surprises while editing.** Paste in the right-click menu works when you copied a picture in another app, a failed **Save as** tells you why, and step numbers no longer repeat after you delete one.
- **Originals of redacted captures don't linger.** SnapMark keeps an editable original of each annotated capture. When you delete the capture in File Explorer, that original is now removed the next time SnapMark starts (for captures edited in 2.15.21 or later).
- **Start with Windows** keeps working when Windows refuses to create the sign-in task, paused hotkeys stay paused, and an update stops with an error instead of hanging when the disk is full.

**2.15.20:**
- **No more SnapMark button for the widget on the taskbar.** After a restart the widget could get its own (black) taskbar button; it is now a tool window, which Windows never puts on the taskbar.

**2.15.19:**
- **The widget stays where you put it.** After a restart it comes back to the spot you dragged it to, even when a monitor or the display scaling is ready only after you sign in.
- **SnapForge starts with your top-left tool.** Drag the tool you use most to the top of the tool rail and SnapForge starts with it.

**2.15.18:**
- **Double-click a picture in the folder strip to edit it.** In view mode a click on a thumbnail shows that picture; a double-click opens it for editing. The **Find a feature** box is hidden while you only view a picture; it comes back when you edit.
- **The tray menu shows a waiting update.** When SnapMark has found a newer version (it checks when it starts), the top of the tray menu says “Version … is available” with **Update now**, instead of only the current version.

**2.15.17:**
- **Big photos open and step much faster.** SnapForge shows a camera photo straight from its file instead of converting it first, so opening one or pressing ← → takes a fraction of a second instead of several. The strip along the bottom shows at once and fills in its thumbnails afterwards (from Windows' own thumbnail cache), starting next to the picture you're on.
- **The folder strip lists every picture of the folder in name order**, as File Explorer does, so → goes to the next file name. It keeps the picture you're on in view.

**2.15.16:**
- **Pictures from File Explorer open in view mode.** Open a picture with **Open with › SnapForge** (or double-click it when SnapForge is your picture app) and SnapForge shows just the picture: step through the folder with the arrow buttons or ← →, with the folder's pictures along the bottom. Double-click the picture, press Enter or click **Edit** to start marking it up.
- **Print preview.** Print… (Ctrl+P) now shows the page first. Choose A4 or Letter, portrait or landscape, fit the picture to the page or print it at a scale, set the margins (None, Narrow, Normal, Wide or each side in mm), and put several copies on one page: 2, 4, 6, 9 or 12, or any number across and down with a gap. SnapForge remembers your choices.
- **The colour picker moved into the colour palette.** Instead of a separate tool, every colour palette in SnapForge now ends with an eyedropper button. Click it, then click the picture: that colour is used for the tool you're drawing with (or the selected object), and you stay in that tool. Press **I** to start it, **Esc** to cancel. The Fill, Outline, Text color and Border color palettes have one too.

**2.15.15:**
- **The recent strip follows your folder.** Open a picture from anywhere else, for example with Explorer's Open with › SnapForge in Downloads, and the strip at the bottom of SnapForge shows the newest PNG and JPG pictures of that folder, with the folder's name at the left. Click one to open it. Captures still show your captures folder.

**2.15.14:**
- **One SnapMark icon in the tray.** The separate SnapForge tray icon is gone. Open SnapForge from the tray menu (Open SnapForge), the widget, or its Start menu and desktop shortcuts.

**2.15.13:**
- **SnapForge no longer shakes in short windows.** Since 2.15.10, a SnapForge window of a certain height could shake non-stop: the tool rail switched between two and three columns of tools on every frame, the picture stayed blank and "Saving…" never finished. The rail now settles on one layout at every window size.

**2.15.12:**
- **A calmer start when you sign in.** With Start with Windows on, SnapMark now waits 30 seconds after you sign in, so Windows has finished setting up the desktop. Starting too early could give the widget a black button on the taskbar and leave SnapForge showing a blank picture.
- **The widget stays off the taskbar.** If Windows adds a taskbar button for the widget anyway, SnapMark removes it.

**2.15.11:**
- **Delete captures from the recent strip with one click.** Hover a thumbnail at the bottom of SnapForge and click the **X** in its corner. SnapForge asks first, then moves the capture to the Recycle Bin, so you can restore it. With several thumbnails Ctrl+clicked, the X deletes them all.

**2.15.10:**
- **Read PDFs comfortably.** A PDF opens at its page width, with **Page 2 of 4** and previous/next buttons in the zoom bar (Page Up and Page Down work too). **Fit width** takes the place of Fit, and the zoom menu adds **Fit width**, **Fit page**, **Actual size** and **Whole document**.
- **Pan tool.** The hand after Select drags the view around. Hold **Space** to pan with any tool, as in PDF readers.

**2.15.9:**
- **Updates restart SnapMark cleanly.** After a quick update, the widget and the Settings window could come back blank until SnapMark was restarted. The update now waits until the old SnapMark has fully closed and starts the new one the same way as a double-click. (The update that installs 2.15.9 still uses the old restart; if the windows are blank after it, quit SnapMark from the tray and start it again.)
- **Find a feature knows PDFs:** type *pdf* in SnapForge's search field.

**2.15.8:**
- **Mark up PDFs.** Open a PDF in SnapForge (File › Open, drag it in, or Explorer › Open with › SnapForge). Its pages show one under another, ready for every tool. **Save as › PDF** writes *name (marked up).pdf* with the same pages and page sizes; the original stays as it is. The saved pages are pictures, so their text can't be selected. Long PDFs open their first pages (about 14 A4 pages); password-protected PDFs can't be opened.
- **Arrow keys in the recent captures strip.** Click a capture, then Left/Right step to the next one and open it; Home and End jump to the first and last.
- **The top bar no longer wraps** in a narrow SnapForge window: Save as and Copy image stay on one line, and the search field shrinks instead.

**2.15.7:**
- **Open with SnapForge from File Explorer.** Right-click any picture › Open with › SnapForge.
- **Every picture type opens:** PNG, JPEG, BMP, GIF, TIFF, ICO and WebP, plus HEIC and AVIF when Windows has their extensions. Types SnapForge can't save back are saved as PNG.

**2.15.6:**
- **Grab text works on small boxes.** A tight box around one word, a number or a short line now reads the text instead of finding nothing ([#1](https://github.com/mneyshtadt-stack/SnapMark/issues/1)).

**2.15.5:**
- **Find a feature.** SnapForge has a search field at the top (Ctrl+F). Type what you want to do, such as *background*, *text*, *blur* or *resize*, and pick a result: SnapForge opens the right tool or tab and points at the button. Simple commands such as Open, Print and Gridlines run straight away.
- **Search every feature on the web:** [Find a feature](https://mneyshtadt-stack.github.io/SnapMark/find.html) shows where to click for all 120+ things SnapMark can do.

**2.15.4:**
- **Help in SnapForge.** A ? button at the right of the top bar (or F1) opens the SnapMark wiki at the tool you are using, or at the Image tab, with every button explained.

**2.15.3:**
- **The right version in Windows' Installed apps.** After a quick update, Settings › Apps › Installed apps kept showing the version of the last full install (for example 2.13.2). SnapMark now corrects it each time it starts.

**2.15.2:**
- **Starts reliably with Windows.** SnapMark now starts at sign-in from its own scheduled task instead of the Windows startup list. Windows starts that list one app at a time, and when one app never finishes starting, every app after it is skipped. Your Start with Windows setting moves over by itself after this update; no admin rights needed.

**2.15.1:**
- **Color picker magnifier.** With the color picker (I), a zoom window follows the pointer: 11 x 11 pixels, the one you will pick outlined, with its colour code and position.
- **Border color.** Image › Border and shadow has its own colour swatches (and a custom colour), so the border no longer takes the drawing colour.
- **Fixed:** the Apply background button under Beautify showed as an empty white box.

**2.15.0:** a tidier SnapForge.
- **File menu** at the top left: New, Open… (Ctrl+O), Save, Save as…, Print, captures folder and Settings. Ctrl+N starts a blank picture.
- **Image has its own tab.** The right panel now has Tool and Image tabs: rotate, resize, skew, adjust, Remove background, border and Beautify live on Image, so you no longer scroll past the tool settings to reach them. The tabs stay at the top while you scroll.
- **The toolbar fits small windows.** It shows labels when there is room, icons when there is less, and two or three columns of icons in a small window, so no tool hides behind a scroll bar.

**2.14.3:** SnapForge has its own icon.
- **A SnapForge icon in the tray** next to SnapMark's: click it to open the editor with your last capture, or a blank canvas.
- **SnapForge shortcuts in the Start menu and on the desktop**, so you can pin SnapForge to the taskbar. Delete one and it stays deleted.

**2.14.2:** open SnapForge from the tray.
- **Open SnapForge** in the tray menu opens the editor with your last capture, or a blank canvas to paste a picture into (Ctrl+V) when you have none.

**2.14.1:** cleaner background removal.
- **Remove background no longer leaves a faded haze.** Edges are crisp, and on a photo with no clear subject (such as a landscape) SnapMark now says so and leaves the picture as it was.

**2.14.0:** remove backgrounds and see-through pictures.
- **Remove background** (Image section) – AI finds the subject and makes the rest see-through, in a few seconds. It runs on your PC: the first time, SnapMark asks before a one-time download of about 200 MB (the AI model), and after that it works offline. Your pictures are never uploaded.
- **Transparent fill and eraser** – Fill and Eraser can now make areas see-through instead of a colour or white. See-through parts show as a checkerboard; save as PNG to keep them (JPG turns them white).

**2.13.3:** fixes.
- **Settings shows again.** In 2.13.1 and 2.13.2 the Settings window was empty. To update from those versions, right-click the SnapMark tray icon and choose Check for updates.
- **The tray menu no longer runs behind the taskbar** when you open it from the hidden-icons popup.

**2.13.2:** fixes for the new quick updates.
- **Quick updates now finish and SnapMark restarts by itself.** In 2.13.1 the step that swaps in the new version never ran.
- From 2.13.2 on, **Update now downloads only about 1 MB** and takes a few seconds. Updating to 2.13.2 itself is still one full download.

**2.13.1:** faster updates.
- **Update now downloads only what changed** – about 1 MB instead of the whole 120 MB setup, so updating takes seconds. When a release also changes the parts underneath (Electron or the hotkey helper), SnapMark downloads the full setup as before. This works from your next update onwards: updating to 2.13.1 itself is one last full download.
- **Update now shows as soon as you open Settings** when a new version is out – no need to click Check for updates first.

**2.13.0:** Paint tools in SnapForge.
- **Fill (F)** – click an area to fill it with the colour, like Paint's bucket. Your arrows and text stay editable.
- **Eraser (E)** – paint over the picture in white.
- **14 new shapes** – triangle, right triangle, diamond, pentagon, hexagon, arrows, 4-, 5- and 6-point stars, heart and lightning. Move, resize, rotate and recolour them like any shape.
- **Resize by percentage or pixels**, with a link button that keeps the proportions, and the new size shown before you apply it.
- **Skew** the picture in degrees, and **Rotate 180°**.
- **Strikethrough** text, **gridlines** (Ctrl+G), **Print** (Ctrl+P) and **Set as desktop background** (right-click the picture).

**2.12.2:** capture fixes from a pixel-accuracy test.
- **You can keep working right after a capture.** The app you were in gets the keyboard back at once, and browsers and other apps (Edge, Chrome, Teams) keep updating. Before, typing went nowhere and a page or video could look frozen until SnapMark was closed.
- **Exact sizes.** A captured area is now always exactly the size shown while you drag (it could be 1 pixel off on screens scaled to 150%).

**2.12.1:** fixes from a deep test of every button.
- **Quitting is reliable.** Quit no longer shows a "JavaScript error in the main process" or hangs. If you pick Cancel when SnapMark asks to save, your hotkeys and the floating widget keep working (before, hotkeys stopped until a restart).
- **Your captures are safe.** Ctrl+A then Ctrl+X no longer saves a blank picture over the capture. A capture you delete from the recent strip is not saved again by its open window. Opening a capture that is already open shows that window instead of a second copy.
- **Saving problems are handled.** If the captures folder is missing, the capture is kept in a temporary folder and copied, and later captures still work. If a save fails when you close SnapForge, it asks whether to close without saving.
- **SnapForge:** text you are still typing is no longer lost; Ctrl+V right after a capture pastes your copied objects; copy, drag and pin include a Brightness/Contrast change you haven't applied yet.

**2.12.0:** scrolling capture.
- **Capture a whole page, chat or list in one picture.** Choose **Scrolling capture** in the tray menu, or press **S** on the capture screen, then drag the part that scrolls or click a window. SnapMark scrolls it for you and joins the pictures, without repeating sticky headers or footers. It stops by itself at the end; press **Esc** or **Stop** to finish sooner. Works in browsers, web apps with a scrolling pane, feeds that load more as you scroll, and classic Windows lists and text boxes.
- **Win shortcuts as hotkeys.** You can now set Win+Shift+S (and other Win shortcuts Windows keeps for itself) as a SnapMark hotkey, so it opens SnapMark instead of the Snipping Tool.
- The tray menu's update status is no longer cut off.

**2.11.4:** clearer Capture setting. In Settings › Capture, "After Capture & copy" is now **After each capture**, and the line under it explains the choice you picked: Show thumbnail, Open SnapForge (every capture opens in the editor) or Copy only.

**2.11.3:** updating is reliable. After **Update now**, SnapMark always starts again by itself once the new version is installed (it could stay closed before), and it always installs the newest version (a check made earlier could install an older one). The floating widget can no longer start hidden.

**2.11.2:** fixes from testing every button.
- **Pinned pictures work again.** Right-click for the menu, scroll for opacity, double-click or Esc to close, Ctrl+C to copy, and drag to move. Before, none of these did anything.
- **Settings:** after you press a new hotkey, the box shows it at once, without staying in "Press a shortcut…". The Settings window has its own name in the taskbar.
- **The capture screen lists its keys** at the top: F full screen, R last area, D in 3 s, Esc cancel.

**2.11.1:** Settings opens at once from the widget, tray or update message (it used to take up to a few seconds). SnapMark no longer shows a "JavaScript error in the main process" if its hotkey helper stops; it starts a new one.

**2.11.0:** a big polish release.
- **Never lose work.** Edits to a capture save by themselves and stay editable when you reopen it. Other pictures ask Save, Don't save or Cancel when you close them. Updates wait until your edits are saved. Two captures in the same second no longer overwrite each other: files are named like `SnapMark 2026-12-07 16.02.56 – Chrome.png`.
- **Safer hotkeys.** A shortcut must use Ctrl, Alt, Shift or Win (PrintScreen, Pause, Scroll Lock and F1–F24 may stand alone), so a stray key can't take over typing. New third hotkey: Full screen (Shift+PrintScreen).
- **Better capture screen.** A magnifier with the pixel position and colour (Alt hides it). While dragging: Shift for a square, Alt from the centre, Space to move, 1–4 for 16:9, 4:3, 1:1 or free. R repeats the last region, D captures in 3 seconds. Regions can span monitors.
- **Share faster.** After Capture & copy a thumbnail appears in the corner: drag it into a chat or mail, or Edit, Copy, Pin or Show in folder. Pin any picture above other windows. SnapForge has Save, Drag and Pin buttons.
- **SnapForge.** Redact (was Blur) hides with a solid box by default, or Pixelate or Blur, and Redact private details finds emails, phone numbers, IP addresses and keys for you. New Color picker (I), Measure (U) and Beautify (background, padding, rounded corners, shadow). Messages appear in one place, with Undo.
- **Looks at home on Windows 11.** Dark mode, your Windows accent colour, Mica in Settings and SnapForge, a shorter tray menu with recent captures and arrow keys.
- **Settings apply right away**, with new Capture options: what Capture & copy does next, save on or off, PNG or JPG, magnifier, mouse pointer, sound. Help links: What's new, Report a problem, Suggest a feature, SnapMark on GitHub.

**2.10.0:** choose the widget's default. Drag the widget's capture buttons into the order you like: the leftmost one is the default, shown as a wide blue button with its name, and a click on the round button does the same. For example, drag Quick capture to the left to send captures straight to the clipboard. The order is remembered. (This replaces 2.9.1's fixed clipboard buttons: Region, Full screen and Quick capture work as before 2.9.1.)

**2.9.1:** the floating widget captures straight to the clipboard. Region (or a click on the round button) and Full screen copy the capture and save it to your captures folder, without opening SnapForge. To edit, use the widget's Capture and edit button or the hotkey.

**2.9.0:** capture is instant and quiet again. Pressing the hotkey or a widget button shows just the frozen screen with a crosshair: no bar, no hint, no window outline. Drag and the region is captured the moment you let go; click a window to capture it, F for the full screen, Esc to cancel. The capture screen also opens faster (about 0.15 s, with no more occasional 2-second waits). SnapForge has Brightness and Contrast sliders in the Image panel, with a live preview and Apply.

**2.8.2:** saving a picture with transparent parts as JPG puts it on white instead of black (JPG has no transparency). PNG and WebP still keep it.

**2.8.1:** SnapForge fixes from a full QA pass. Tall pictures now fit the window on open instead of hiding behind the zoom bar. Ctrl+V pastes a picture you copied in another app (Ctrl+Z brings the previous one back). Save as offers WebP, which keeps transparency. Drop an image file on the picture to open it in a new SnapForge window.

**2.8.0:** SnapForge has a new, cleaner layout. The tools sit in a rail on the left, grouped (pick, draw, hide or emphasize, edit), which leaves more room for the picture. The top bar shows the file and the folder it is saved in, with Undo, Redo, Save as and Copy all. The panel starts with the tool's name and a one-line tip. Zoom, Fit and Show/Hide recent float at the bottom of the picture, and recent captures show when they were taken.

**2.7.0:** a friendlier capture screen. The window under the pointer is outlined in blue with its size, so you see what a click will capture. A bar at the top switches between Region and Window (or press R / W), takes the full screen in one click, and says what to do; it gets out of the way while you drag.

**2.6.2:** the floating widget's default style is now the Button bar: every capture button in one dark row, with a tooltip on each. Round and Auto-hide are still in the tray menu and Settings. A style you already picked is kept.

**2.6.1:** callout shapes: Rounded, Rectangle, Oval, Cloud, Thought (a cloud with a trail of small bubbles) and Line (a box with a straight pointer line and a dot on the spot). Pick one under Callout shape in the panel; it applies to the selected callout and to the next ones.

**2.6.0:** SnapForge's properties panel gets full controls for arrows, text and callouts. Arrow: Start size and End size of the heads, Shadow, and Bezier curve (drag the round handle to bend the arrow). Text and Callout: font, Bold, Italic, Underline, alignment (left, center, right), several lines (Shift+Enter), Fill, Outline and (for callouts) Text colour, Padding and Shadow. A text can now have a box behind it. Lines, pens and shapes can have a shadow too.

**2.5.5:** the tray menu (right-click the SnapMark tray icon) opens instantly. It is built once in the background instead of on every click.

**2.5.4:** every capture is copied to the clipboard the moment you take it, so you can paste it into a document or email straight away, before or without editing it in SnapForge. (Quick capture already did this.)

**2.5.3:** in SnapForge, Ctrl+A then Ctrl+X cuts the picture, as in Windows Paint: it goes to the clipboard and the canvas is left blank, ready to paste into a document or email. Ctrl+Z brings the picture back; the saved capture file is not touched. The picture's right-click Cut does the same. The tray menu (right-click the tray icon) has Check for updates next to the version, and Update now installs a new version in one click.

**2.5.2:** SnapMark updates itself. Settings, Check for updates shows "Update now" when a new version is out: one click downloads it, checks it against the checksum GitHub publishes, installs it silently and restarts SnapMark, with no browser and no setup screens. SnapMark also checks once at start and shows a Windows notification; click it to update. In SnapForge, Ctrl+A then Ctrl+X copies the picture and clears the dashed mark, and a message over the picture confirms it is on the clipboard.

**2.5.1:** a new SnapMark logo: one pen line drawing an S between two drag handles, on a dark circle. It is the app, tray, installer and window icon, the round widget button, and it appears in the tray menu, Settings and the README.

**2.5.0:** capturing is much faster: the selection screen opens in about 0.2 seconds instead of 1.5-2 seconds, and the floating widget stays on screen (it is left out of the screenshot). The installer now asks where to install SnapMark and where to save captures (default Pictures\SnapMark); you can change the captures folder later in Settings. In the recent-captures bar, Ctrl+A selects all captures and Ctrl+click adds one, and Del moves the selected captures to the Recycle Bin. The picture's right-click menu has Cut.

**2.4.3:** Ctrl+A (or right-click, Select all) marks the whole picture with a dashed frame, as in Windows, even when nothing is drawn on it; then Ctrl+C or Ctrl+X copies the picture for pasting into a document or email. Click the picture or press Esc to clear the mark.

**2.4.2:** SnapForge shortcuts work with a Hebrew (or any other) keyboard layout switched on: Ctrl+A, Ctrl+C, Ctrl+X, Ctrl+V, Ctrl+Z and the tool letters use the key's position, so Ctrl+C works whether the layout is English or Hebrew. Ctrl+A then Ctrl+X (or Ctrl+C) copies the whole picture, with your annotations, so you can paste it into a document or email; Ctrl+X only cuts objects when you selected some of them. A recent capture you click stays selected, so Del deletes it and Ctrl+C, Ctrl+O and Ctrl+E work on it until you click the picture.

**2.4.1:** Ctrl+C, Ctrl+V, Ctrl+Z and Ctrl+A now work in SnapForge after you use the size or opacity slider, the colour picker or the Fill checkbox (before, they did nothing until you clicked the image). Ctrl+C with objects selected also puts the image on the Windows clipboard, so you can paste it into other apps. Region and Window capture start straight away, without the instruction text on screen. Quick styles are now picture tiles for the Shape, Text and Callout tools: rounded boxes, text with a white outline and shadow, and white callout bubbles with a coloured border. Quick styles follow the tool you picked. Fixed: Ctrl+Z, Ctrl+C, Ctrl+V and Ctrl+A did nothing in SnapForge (a hidden Windows menu took them), and after clicking a recent capture its shortcuts took Ctrl+C and Del away from the editor. New: Ctrl+X cuts the selected objects. New right-click menus: on an object (copy, duplicate, delete, bring to front, send to back, paste, select all), on the image (paste, select all, copy image, save as, grab text) and on a recent capture (open, open in a new window, copy image, show in folder, delete to the Recycle Bin). Menus show the shortcut keys; on a selected recent capture, Del, Ctrl+C, Ctrl+O and Ctrl+E work too. Widget buttons no longer show hover tooltips. Arrow quick styles are arrow tiles (standard, bold, two heads, dashed), and every tool's tiles show what it draws. Drag the toolbar buttons to put them in your own order (right-click the toolbar to reset). Tools that don't use colour, size or opacity no longer show those controls.

**2.4.0:** SnapForge gets object editing: resize with handles, rotate, select several at once (Shift+click, drag a box, Ctrl+A), arrange front/back, copy, paste and duplicate (Ctrl+C/V/D) and nudge with the arrow keys. New tools: Magnify, Spotlight and Grab text (reads text with Windows' built-in OCR and copies it). New Image panel: rotate, flip, resize, border and drop shadow. Save as a .snapforge project to keep annotations editable and open it again later. Lines, shapes and arrows can be dashed or dotted, arrows can have two heads, and steps can count 1 2 3, A B C, a b c or I II III. The Crop tool can also cut out a vertical or horizontal strip. SnapForge remembers your tool settings. Fixed: clicking with the Text tool sometimes closed the text box at once; SnapMark.exe --edit <file> did nothing when SnapMark was already running; resizing a rotated object no longer shifts it.

**2.3.0:** the editor is now **SnapForge**, with a new layout: labelled toolbar, a properties panel (quick styles, colors, size, opacity, fill), zoom and image size at the bottom, and a strip of recent captures. New tools: Select (click to select, drag to move, Delete, restyle, double-click to edit text), Callout (text bubble with a pointer), Stamp (check, cross, warning and other symbols), and solid shapes. Redo (Ctrl+Y). The tray menu can open the last capture or any image in SnapForge. The installer asks whether to install SnapMark with or without the floating widget. The Button bar widget is redesigned as a compact dark bar with icons (and a SnapForge button). Start at sign-in now always shows its real state.

**2.2.0:** choose the widget in Settings: Round button, Button bar, or Button bar, auto-hide (hidden as a small tab at the top of the screen; it slides out when you point at it). A new tray menu (right-click the tray icon) with capture actions, widget on/off and style, and switches. Settings has a new look: hotkeys side by side, widget styles as picture cards, a sign-in switch, and an About line with the version and Check for updates.

**2.1.1:** new default hotkeys: PrintScreen = capture + edit, Ctrl+PrintScreen = quick capture (existing settings are kept).

**2.1.0:** the widget is now a round floating button. Drag it anywhere (position remembered); click it to capture a region; hover for Region, Full screen, Quick, Settings and Hide.

**Install:** download `SnapMark-Setup-<version>.exe` below and run it (per-user, no admin). The installer is not code-signed, so SmartScreen may ask you to confirm: More info > Run anyway.

- Tray icon and round floating capture button, starts at sign-in
- Region (live size), window and full-screen capture, exact pixels on any DPI
- SnapForge editor: select and move, arrow, text, callout, shapes, stamps, highlight, blur, numbered steps, pen, crop, undo/redo, zoom, recent captures
- Ctrl+C copy, Ctrl+S save PNG/JPG; every capture auto-saved to Pictures\SnapMark
- Quick capture straight to the clipboard
- Remappable hotkeys (default PrintScreen / Ctrl+PrintScreen), can override keys other apps own
