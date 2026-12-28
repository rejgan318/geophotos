# GeoPhotos changelog

**English** | [Русский](CHANGELOG.ru.md)

What changes in the program and in the decisions behind it — for users, without code details (those are in the git history). Newest first. How the changelog is kept: `make-project.md`, § 8. Each feature is the next minor version (from 0.2.0); before that, development went in steps.

## In progress

## 0.65.1 — grey controls on the map — 2026-12-28

**Changed**
- The controls on the map are dark grey instead of white, a little lighter than the window: the search field with the list of places, the zoom buttons, the choice of the layer, the scale, the map source line, the hints and the name field of a favorite place. The map itself, the markers and the photos in their white frames are as before (author's decision 2026-12-28).

## 0.65.0 — JPEG XL — 2026-12-27

**Added**
- JPEG XL photos (`.jxl`): shown on the strip, in the photo view and on the map; coordinates, address and altitude are written into the file itself, the picture does not change (author's decision 2026-12-27).
- FAQ: what to know before writing into a JPEG XL made from a JPEG without loss.

## 0.64.0 — a carousel of a group's photos — 2026-12-27

**Added**
- Point at a group on the map and its photos go by over it, from the earliest one: the current photo is as large as over a single marker, the next ones grow out of the group on the right, the ones before go back under it on the left. In the thumbnail mode (T) the photos change in place of the group's thumbnail (author's decision 2026-12-27).
- FAQ: how to see which photos are in a group.

## 0.63.2 — folders by Ctrl+V: hints — 2026-12-27

**Changed**
- The start screen and the help (F1) say that folders and photos can be copied in Explorer and pasted with Ctrl+V: it works like dropping them onto the window, several folders at once too (author's decision 2026-12-27).

## 0.63.1 — Electron and libraries updated — 2026-12-27

**Changed**
- Electron (45.8.2) and the libraries are updated; the program works as before.
- README: Undo works after saving too; the notes about which old version brought what are gone.

## 0.63.0 — videos play in the photo view — 2026-12-27

**Added**
- Videos play in the photo view (author's decision 2026-12-27): Space on a video, or an arrow to it, and it plays at once with its sound. The player's panel has pause, seeking, volume and full screen; the volume is remembered. Space and Esc go back to the map, as with photos. The program has not grown: Electron itself plays them.

**Changed**
- The "Open in Player" button is only for videos the program cannot play itself (old AVI, MPG) or plays without sound.
- The length of a video is shown without the part of a second, as the player and Explorer show it; it used to be rounded and could be a second longer.

## 0.62.0 — RAW+JPEG as one photo — 2026-12-27

**Added**
- A RAW and a JPEG (or HEIC) of one name from one folder are one photo in the strip: "IMG_0001.CR2 + JPG". The JPEG is shown; the coordinates, the address, the altitude and the clock correction are written for both files; Del takes both off (author's decision 2026-12-27).

**Fixed**
- The "not saved" pencil came back a second after Ctrl+Z on a photo with an altitude of 0 in its file: the program checked it against the terrain at once and replaced it.

## 0.61.0 — Undo after saving, groups, several folders, coordinates in the search — 2026-12-27

**Added**
- A right click on a group on the map selects all its photos and opens the usual menu; the group does not open (author's decision 2026-12-27).
- The search field (Ctrl+F) takes coordinates, a map link, a Plus Code — all that Ctrl+V understands: Enter goes to the point and puts the mark (author's decision 2026-12-27).
- Several folders dropped into the window at once all open, as one strip; before, only the first did (author's decision 2026-12-27).
- If some of the photos dropped onto a track have no place on it, the status bar says how many were placed (author's decision 2026-12-27).

**Changed**
- Ctrl+Z works after saving, too, and after adding or taking off photos: the old coordinates come back as an unsaved change (author's decision 2026-12-27). Taking off the strip (Del) can be redone (Ctrl+Y).
- The list of places below the search field (Ctrl+F): favorites show their key on the right, "Ctrl+1"…"Ctrl+9"; recent places no longer have numbers, Alt + digit or choosing by a digit — a click, or the arrows and Enter (author's decision 2026-12-27).
- The settings file: defaults changed in a new version reach a file already created; your own values stay (author's decision 2026-12-27).

## 0.60.0 — a group dragged on the map, Samsung panoramas — 2026-12-27

**Added**
- A group of photos standing at one point (or a few metres apart) can be dragged on the map like a marker, without opening it: all its photos move, Ctrl+Z brings them back in one step. The cursor over such a group is four arrows. A group of photos from different places, gathered only because the map is zoomed out, is not dragged (author's decision 2026-12-27).

**Fixed**
- Coordinates were not saved into some Samsung panoramas: "JPEG EOI marker not found". Such a file has no end-of-image marker; the program now adds it when saving, the picture itself does not change. A file with a damaged Samsung block is not repaired — an error, as before (author's decision 2026-12-27).

## 0.59.0 — plug-in for Lightroom Classic — 2026-12-27

**Added**
- A plug-in for Lightroom Classic (author's decision 2026-12-27): *File → Plug-in Extras → Open in GeoPhotos* opens the photos you see in the filmstrip, or the selected ones, without File Explorer. It comes with the program, in `resources\lightroom`; how to add it — in the FAQ.

## 0.58.0 — photos rejected in Lightroom are not loaded — 2026-12-27

**Added**
- Photos rejected in Lightroom (the X flag, rejected) are not loaded when a whole folder is opened; of a RAW+JPEG pair, neither file is. Photos chosen by themselves are always loaded (author's decision 2026-12-27).

## 0.57.0 — camera clock by a photo, corrections written into the files — 2026-12-27

**Added**
- The camera clock by a photo (author's decision 2026-12-06): drop a photo with Shift onto a photo of another camera in the strip — "taken at the same time"; the program works out how far the clocks are apart and offers to take it into account for all photos of the camera. No track is needed: the strip falls into the real order, the coordinates go as with an ordinary drop. While dragging with Shift, the photos of the same camera dim.
- *Tools → Utilities → Write Camera Clock Corrections*: the corrections of all cameras of the project go into the files (RAW and with `save.xmpOnly` — into the XMP sidecar); before writing, a list by camera. Fractions of a second are kept, so a burst stays in order.

**Changed**
- The shooting time of a photo is read in the same order as its coordinates: the XMP sidecar, the embedded XMP, EXIF (author's decision 2026-12-06).

## 0.56.0 — zoom in the photo view — 2026-12-06

**Added**
- Zoom in the photo view (author's decision 2026-12-06): the wheel zooms at the cursor, «+» / «−» at the centre, a double click switches between fitted and 100 %; the zoomed photo moves with the mouse and Ctrl + arrows. When the view's picture is not enough, the full resolution is loaded: for JPEG and PNG the file itself, for RAW and DNG the largest embedded image, for HEIC the full picture. Helps to read a street name and a house number.
- Esc goes back from the view to the map, as Space does (author's decision 2026-12-06).

**Decisions**
- Before 1.0, a check in real work (author's decision 2026-12-05): the author uses the program on many of the author's own photos and tracks; bugs found are fixed in 0.55.x, wishes are discussed separately; 1.0 comes after this check and the README proofreading.
- Planned: the camera clock corrected by a photo — Shift + drop onto a thumbnail of another camera — and the corrections written to the files by a utility; the shooting time will be read in the same order as the coordinates: the XMP sidecar, the embedded XMP, EXIF (author's decision 2026-12-06).

## 0.55.0 — GitHub link in About, languages in order — 2026-12-05

**Added**
- *Help → About* links to the program's page on GitHub.
- README: a Feedback section — a star for the repository, questions and ideas in Issues.

**Changed**
- Languages are always listed as English, Ukrainian, Russian (author's decision 2026-12-04): *Tools → Language*, the installer, the language switchers of README and FAQ, texts that name the languages.

**Decisions**
- No donations (author's decision 2026-12-05; planned on 2026-12-04): the usual services could not take payments to the author's account, and the other ways bring more trouble than use. Feedback — stars and Issues on GitHub.
- More interface languages after 1.0 — a possible plan (author's decision 2026-12-04): a minimal set of 11 languages, a medium one of 20; translations by volunteers via Weblate or Crowdin; README and FAQ stay in English and Ukrainian (Russian as now).

## 0.54.0 — GeoPhotos mark in the XMP edit history — 2026-12-04

**Added**
- On saving, GeoPhotos marks itself in the XMP edit history (author's decision 2026-12-02): an event "saved /metadata" with the program name, version and local time, in every XMP it changes — inside the file (created if the file has none) and in sidecars. Saved again, the program updates its last event instead of adding another; other programs' history is kept. A sidecar the program creates also names it as the creator tool. EXIF `Software` is not changed. The utilities do not mark files.

## 0.53.0 — Event animation — 2026-12-03

**Added**
- Event animation (author's decision 2026-12-02): a badge that comes to a thumbnail from an action comes to life for a moment in its colour, then settles to grey — the pin drops and bounces, the house is built, the mountain rises with a flash, the pencil scribbles; the same on hovering the badge itself: a video runs its film by two frames, a live photo beats like a heart (its badge larger and clearer). A marker that gets coordinates lands on the map; one that changes its place (Ctrl+Z, Ctrl+V) slides there. Saving sends the pencils off with a brief check mark. Many events at once go as a wave, only in the visible part of the strip. With animations off in Windows, nothing moves.

## 0.52.1 — Ctrl+A in the Russian layout — 2026-12-03

**Fixed**
- Ctrl+A in the Russian layout ("Ф") sometimes selected the whole text of the window instead of all the photos: the shortcut was told by the letter, now by the key, as the others.

## 0.52.0 — exiftool utilities — 2026-12-02

**Added**
- Tools → Utilities: exiftool commands for the selected photos (author's decision 2026-12-02).
  - Show All Metadata: all tags of the files by group, with their names, opened as a text file (one section per photo). Changes nothing.
  - Remove All Metadata Except Location and Date: keeps the coordinates, altitude, direction, subject and address, the date and time of shooting, the orientation and the colour profile, and the HDR gain map and motion photo video; everything else goes (author's decision 2026-12-02). RAW and video are skipped. An iPhone live photo becomes a plain one: the tie to its MOV goes with Apple's data, the MOV stays on the strip as a video of its own with its metadata; the question warns about it (author's decision 2026-12-02).
  - Remove Motion Photo Video: the video inside an Android motion photo (Google format: Xiaomi, Pixel and others) goes, the HDR gain map stays. exiftool cannot remove only the video, so the program cuts it off a copy of the file and replaces the file only after exiftool confirms the copy (author's decision 2026-12-02). Samsung's own format is not supported yet.
  - Your own utilities: the `utilities` list in the settings file — a name, the arguments of exiftool, `readOnly`, `showOutput`. They run exactly as written, RAW included.
  - A utility that changes files writes at once, past Save and Undo: it asks first, with the number of files and what is skipped; unsaved changes of the selected photos are saved first (Save and Run). The changed photos are read again. The result is in the status bar, the output of exiftool in the log.
  - A built-in utility is not available when it would skip every selected photo (an iPhone live photo for Remove Motion Photo Video, say) (author's decision 2026-12-02); with `save.xmpOnly` the built-in utilities that change files are not available.

## 0.51.0 — Context menu items in Edit, Show on Map for several photos, direction for one photo — 2026-12-02

**Added**
- Get Address / Delete Address, Get Altitude / Delete Altitude and Set Direction… are in the Edit menu too, not only in the photo's context menu: for the selected photos, as there (author's decision 2026-12-02: in the context menu alone they are not found).
- Show on Map (C) with several photos selected fits all of them with coordinates, and the selected tracks whole; the whole strip — Ctrl+A, then C. With one photo selected it works as before.

**Changed**
- Set Direction…: if the photo's marker is off the edge of the map, the map first pans to it.
- The direction is set for one photo only: Set Direction… is available when one photo is selected; Alt+drag from a marker selects that photo alone, as a click (author's decision 2026-12-02: with several photos the result was seen only on the current one).
- Access keys (the underlined letters for Alt) of the Edit menu and of the photo's context menu no longer repeat within a menu, in all three languages.

**Decisions**
- Planned: exiftool utilities — Tools → Utilities, ready-made exiftool commands for the selected photos (Show All Metadata, Remove All Metadata Except Location, Remove Motion Photo Video) and your own ones in the settings (author's decision 2026-12-02).
- Possible later: GeoPhotos marking itself in the XMP edit history (`xmpMM:History`) when it writes; EXIF `Software` is not touched (author's decision 2026-12-02).

## 0.50.0 — FAQ in the repository, a link from the help — 2026-12-02

**Added**
- FAQ in the repository, in English, Russian and Ukrainian (`FAQ.md`, `FAQ.ru.md`, `FAQ.uk.md`); a link to it from README and from the bottom of the help (F1) — Questions and answers opens it in the browser in the language of the program.

## 0.49.0 — Address and altitude on command — 2026-12-02

**Added**
- Esc cancels saving while it waits for addresses and altitudes (Wait and Save): nothing is written, the changes stay unsaved, the addresses and altitudes keep coming. Before, the wait could not be stopped.

**Decisions**
- Addresses and altitudes come on command, not by the switches of the Tools menu: Get Address and Get Altitude in the context menu of a photo, for the selected photos; photos that have them already are skipped; a photo with an address or altitude that gets new coordinates gets new ones by itself. When all the selected photos have it, the item becomes Delete Address / Delete Altitude (undone by Ctrl+Z): to refresh an address, delete it and get it again. The switches acted on every photo of the folder and went on into the next opened folders (author's decision 2026-12-01).

## 0.48.0 — Smart paste of coordinates, files by Ctrl+V — 2026-12-01

**Added**
- Ctrl+V reads coordinates from map links (Google, OpenStreetMap, Yandex, Apple, Bing, `geo:`), a Wikipedia coordinate line (English, Russian, Ukrainian; several records of the same point in one line; the addresses of the map links next to it, GeoHack too; a link to a Wikipedia article or its map — the coordinates are asked from Wikipedia), a line of a GPX file (`lat="…" lon="…"`) and a full Plus Code. When the text cannot be read one way only, the status bar says “Coordinates not recognized”.
- Ctrl+V with files copied in Explorer adds them to the project, like a drop into the window.

**Decisions**
- Smart paste patterns are in the program, not in the settings: a changed link format is fixed by a new version; KML, GeoJSON and short Plus Codes are not read (author's decision 2026-12-01).
- Ctrl+V with files copied in Explorer will add them to the project, like a drop from Explorer into the window; coordinates are not taken from files in the clipboard (author's decision 2026-12-01).

## 0.47.0 — Concise help, clearer map gestures — 2026-12-01

**Changed**
- ↑ and ↓ now go to the previous and next photo also with the strip at the bottom and in the photo view, as ← and →; in the grid they still move by rows; with no row that way ↑ goes to the first photo and ↓ to the last (author's decision 2026-12-01).
- Help (F1) is shorter: one line for the keys that choose a photo (arrows, Home, End, PgUp, PgDn), one for Ctrl+Z / Ctrl+Y and one for Ctrl+C / Ctrl+V; what is plain from Windows or seen on screen is gone (a click, a right click, F1, digits in the list of places). Corrected: dragging a marker moves only its photo, also out of an opened group; dropping onto a track works on the map and in the strip; a double click on the mark or a favorite place; Space on a track; F2 in the list of places.
- A double click on the map only zooms in (Shift — out), also on a photo marker, the mark, a favorite place and a track line; it no longer gives the current photo coordinates — one gesture behaved in two ways (author's decision 2026-12-01). A double click on a group is one click: it zooms to its photos or fans them out.
- Help groups the keys in the order of work, with a thin line between the groups; of the marks only the map ones are left, drawn as they look there and at their sizes to one another — the thumbnail badges and the status bar counters explain themselves in their tooltips.

**Added**
- Assign Selected Photos — the first item of the menu of the mark and of a favorite place: the selected photos get exactly its point, the mark goes. A right click on the empty map puts the mark and opens this menu, so photos are assigned without dragging (author's decision 2026-12-01).
- Set Direction… in the photo's context menu: the sector follows the mouse, the point of what was shot is set where the button is released; Esc or a right click cancels. The same as Alt + drag, which is hard to find without Help (author's decision 2026-12-01).

**Fixed**
- Alt+F4 closes the program also while Help or About GeoPhotos is open.
- The direction sector and Alt + drag work in the thumbnail mode too: the sector comes out from under the thumbnail's tail (author's decision 2026-12-01).
- Help scrolls with ↑ ↓, PgUp, PgDn, Home, End and Space.

## 0.46.0 — Camera clock correction — 2026-11-29

**Added**
- Camera clock correction without numbers: if photos land on a track in the wrong places because the camera's clock was off, drop one of them with Shift onto the track line where you really were. GeoPhotos works out how far the clock is off ("The clock of “Canon EOS 5D Mark II” is 1 h 03 min behind the track") and offers to take it into account for all photos of that camera; photos of other cameras (a phone) are not touched. The ring, the dashed marks, drops onto the track and the order of the strip follow it; the status bar shows the corrected time with the correction, "12:16:40 (+1:03)". The times in the files do not change: the correction is kept with the folder in "Open Recent". Ctrl+Z undoes it together with the place of the photo. Photos already placed stay where they are.

**Changed**
- The question about subfolders has no "Don't ask again" box any more: no other question has one. Not to be asked, set `folders.subfolders` to `yes` or `no` in the settings file.

## 0.45.0 — Open chosen photos, a project per recent folder — 2026-11-29

**Changed**
- "File → Open Photos…" (Ctrl+O; it was "Open Folder…") opens only the photos chosen in its window — several with Shift/Ctrl+click, all of a folder with Ctrl+A (the title of the window says so). Before, it always opened the whole folder, and only one photo could be chosen. Dropping a folder onto the window still opens all of it.
- "File → Add Photos…" (it was "Add Files…") adds photos to the strip, from the same folder or others. "Photos" means photos, videos and tracks.
- "File → Open Recent" brings each folder back as you left it: the chosen photos, the added ones from other folders, without those taken off the strip, with the current photo — as when the program starts. Before, a folder from the list always opened whole.
- Photos that appear in a folder on disk after it was opened do not join the strip by themselves: add them with "Add Photos…".
- "Add Photos…" opens in the folder of the photos just opened, and then where photos were last added to this strip from; each folder of "Open Recent" remembers its own (before, it was one place for the whole program).

- Dragging a marker on the map moves only its photo — so one photo can be taken out of the fan of a group. Before, all photos at its point moved together. To move several, select them (say, Ctrl + box on the map) and drag any of them, as before.

**Fixed**
- On start, the status bar showed "Nothing open — File → Open Photos…" for a moment although the last photos were being opened. Now it says so only when there is nothing to open.

**Removed**
- "File → Refresh" (F5): the strip is the chosen photos now, so there is no folder to read again. To see what another program changed, open the folder again from "Open Recent".

## 0.44.0 — Back and forward through places — 2026-11-29

**Added**
- Back and forward through places, as in a browser: Alt+← returns to where you were before the map jumped — the map view together with the current photo and the selection; Alt+→ goes forward again. The side buttons of the mouse do the same. Jumps are a click on a photo that takes the map to it, C and double click, a found or favourite place, showing a whole track, Undo and Redo; moving and zooming the map by hand are not, and arrow steps one after another count as one jump. Data never change — it is not Undo. About 50 steps, until the end of the session; opening another folder starts afresh.

## 0.43.0 — Field of view and subject point — 2026-11-29

**Added**
- The shooting direction sector is as wide as the field of view of the frame: it is worked out from the focal length in the file (for phones, from the 35 mm equivalent), taking the proportions and rotation of the photo into account; without these data it is 50°, as before.
- Alt+drag from a marker also records what was shot: the point where the mouse is released is written to the file (EXIF and XMP: `GPSDestLatitude/Longitude`, the bearing and the distance to it). The sector reaches that point. If several photos are selected, each one turns to it from its own place.
- A handle dot at the end of the sector of the current photo: drag it, and the subject point moves (Undo — one step).

**Changed**
- The sector is shown when it is long enough on the map at the current zoom: a subject 800 m away is seen already at city zoom, one 30 m away only up close. The `map.directionZoom` setting is no longer needed and removes itself from the settings file.
- When a photo with a subject point is moved, the direction is kept if the move is no farther than half the distance to the subject (but not less than 30 m), and turns to the subject from the new place; farther, the direction and the subject point are removed. A photo with a direction but no subject point keeps the old 30 m rule.
- The demo photos have the 35 mm equivalent focal length written in them: their sectors are of their true width.
- The changelog is in English (`CHANGELOG.md`) and in Russian (`CHANGELOG.ru.md`).

## 0.42.0 — Demo photos — 2026-11-29

**Added**
- Demo photos: five photos and the track of a walk come with the program — one photo is fully placed (coordinates, address, altitude), three go onto the track with a single drop, and the last one has to be found and placed by hand. On its "Shortcuts" page the installer offers a "Demo photos (≈ 3.5 MB)" box — they are copied to "Pictures\GeoPhotos Demo"; automatic updates leave them alone; when the program is uninstalled, it asks whether to remove them too (yes by default). In the zip version they are in the program folder, `GeoPhotos\Demo`. On the very first start the program opens the demo folder.
- README: a "Quick start" section — what to do with the demo photos.
- Folders in "File → Open Recent" are numbered 1…9 and 0: with the submenu open, a digit opens the folder at once, in any language of the program.

## 0.41.0 — Photos on a track, drop onto a track line, Undo for "Take off the Strip" — 2026-11-28

**Added**
- In the track view (Space) the photos taken during the track are shown on it: a red dot — a photo with coordinates, a dashed ring — a photo without coordinates, where it will land by its time. Hovering over a dot shows the photo's thumbnail. Hovering over a thumbnail in the strip highlights its dot on the track and marks the moment of shooting on the elevation profile.
- Photos dropped on the map onto a track line land on the track, each in its own place by the time of shooting (before, they all landed at the drop point; that is still what happens when the drop misses the line). While the photos are being dragged, dashed rings on the tracks show where the photos without coordinates will land, and the line under the cursor gets thicker. The same rings are shown for all selected photos without coordinates (the current one still gets the large ring), not only for the current one. The whole drop is undone with one Ctrl+Z. The track view (Space) is for viewing only: it does not take drops.

**Changed**
- The mark of a found place no longer stays on the map for nothing: it goes when a photo is put on it, when a photo with coordinates or a track is selected, and on Esc. With a photo without coordinates selected it stays, so that the photo can be put on it. The removed place is at once the first in the history of Ctrl+F (before, while the mark stood, it was not there).
- "Take off the Strip" (Del) is undone by Ctrl+Z: what was taken off comes back to its places, selected, with its unsaved changes. Before, it could only be brought back by opening the folder again.
- "Refresh" (F5) shows the folder as it is on disk: what was taken off the strip comes back (before, neither F5 nor a restart brought it back).

**Fixed**
- A click on a thumbnail during which the mouse moved slightly made the photo current, but the map did not move to it and the blue marker was not seen. Now the map shows the photo, as after a normal click.

## 0.40.0 — Shooting direction by hand, writing only to XMP — 2026-11-28

**Added**
- Shooting direction by hand: Alt+drag from a photo's marker sets the direction for it and for the other selected photos with coordinates — a sector follows the mouse from the marker. Only in marker mode: in thumbnail mode the sector is not shown, the thumbnail would hide it. Undone by Ctrl+Z, written on save (for ordinary photos — to EXIF, for RAW — to the XMP sidecar). If a photo is moved more than 30 m, the direction is removed; a small correction of the place keeps it. Releasing Alt after this does not open the menu.
- The `save.xmpOnly` setting (in the settings file only): photo and video files are not changed at all — coordinates, address, altitude and direction are written to an XMP sidecar named after the full file name (`IMG_0001.JPG.xmp`). Such an XMP is always read first, also with the setting off.
- The `map.directionZoom` setting — from which zoom the direction sector is shown (15).
- New settings are added to an already created settings file by themselves, with their explanations, once.

**Changed**
- Shift+click on a map marker adds the photo to the selection or removes it, like Ctrl+click (before, Shift did nothing on the map).
- While the help or "About GeoPhotos" is open, the menu bar is unavailable, as with a modal window.

## 0.39.0 — Filter as one menu item — 2026-11-28

**Changed**
- The strip filter in the "View" menu is one item instead of four: "Filter: All Photos", with the name of the filter that is on. A click on it or the F key turns on the next filter in turn (all → with coordinates → without coordinates → modified), empty ones are skipped. The name follows the filter however it was turned on, also by the counter buttons.

**Decisions**
- When the menu bar is walked with the keyboard (Alt, arrows), Windows in the dark theme marks the item only with faint lines at its sides; this is a limitation of Windows and is not fixed — otherwise the menu would have to be drawn by the program itself (author's decision 2026-11-28).
- In the requirements, names of menu items, buttons and windows are in English, as in the English version of the program (author's decision 2026-11-28).

## 0.38.0 — "ATB bag" easter eggs — 2026-11-27

**Added**
- "ATB bag" easter eggs: 14 photos of a Ukrainian meme are hidden on the map. An easter egg is found when its place is looked at closely enough (from zoom 16) for at least a second: a card with the photo flies out of its point and turns over, "Easter egg 3 of 14 · place", confetti in the colours of the bag flies; the last one has its own finale. Found ones stay on the map at close zoom — a round thumbnail with a bag badge; a click shows the card again. After the first find, "Help → About GeoPhotos" shows "Easter eggs found: N of 14", a click opens the list; the date of the find is in the tooltip, a click on a place takes you there. The README has a spoiler section for those who give up.

**Decisions**
- The photos are taken from the internet without a licence; the author accepted the risk deliberately (author's decision 2026-11-27). In the repository the photos and places are stored encoded, so that they do not open when browsing GitHub; the list of places is not written in the open documents.

## 0.37.0 — Undo and Redo, places and favourites, colours, strip size — 2026-11-27

**Added**
- Undo and Redo of coordinate changes: Ctrl+Z and Ctrl+Y (or Ctrl+Shift+Z), "Edit → Undo" and "Redo" in the menu. One step is one action: a marker that carried 12 photos away brings all 12 back. Works until saving; after an undo the affected photos are selected, and the status bar says what was undone.
- Strip size: the edge between the map and the strip can be dragged with the mouse — the strip and its thumbnails get larger or smaller (from 60 pixels to half the window); the same with Ctrl+wheel over the strip and Ctrl + "+" / "−" (Ctrl+0 — normal). The current thumbnail stays in place (in the grid too). Remembered.
- Search history: Ctrl+F (or a click in the empty search box) shows the places you went to before (up to 5; the place where the mark is now is not shown — it is on the map anyway). The first line is highlighted — Enter goes there; a digit with Enter — the place with that number (Alt + digit — at once). Remembered between runs. After a place is chosen, the search box clears itself, and the map at once obeys the "+" / "−" keys.
- Favourite places: the star at a place in the list, or "Add to Favorites" in the mark's menu. In the Ctrl+F list they are below a line, in the order they were added; Ctrl+1…9 — straight to the favourite place with that number. On the map — always, as a yellow circle with a star above the photos. They can be moved with the mouse; right click — copy coordinates, open in Google Maps, rename (or F2 in the list), remove. Ctrl+Z undoes changes to the favourites.
- The mark on the map: put by search or by a right click on the map. It can be moved with the mouse; right click — copy coordinates, open in Google Maps, add to favourites (the name — of the found place or the address of the point, can be corrected right away), remove the mark. The mark became red, like the photo markers (it was blue — the colour of selection). A photo dropped near the mark or a favourite place lands exactly on it — now also a marker dragged on the map.
- Shift + arrows (and Home, End, PgUp, PgDn) select photos in a row, like Shift+click; Ctrl + arrows move the map, "+" and "−" change its zoom, wherever the focus is (before — only after a click on the map).

**Changed**
- Marker colours and sizes as in Google Maps: a red pin with a dark outline and dot, 28 pixels instead of 40; selected photos are blue (it was red — the colour of errors), the current one is blue and slightly larger. Groups have one size, like a pin, with the number exactly in the centre. Old colours in the settings file are replaced by themselves, your own stay.
- Badges on thumbnails (coordinates, address, altitude, live photo, track) and the pin in the status bar counter are one calm grey colour and differ in shape. The "not saved" pencil is white, in the lower left corner of the picture: it is not information about the photo but the state of the work. On the smallest strip the badges get slightly smaller, and all of them fit.
- Blue is the colour of selection everywhere: selected photos in the strip have a blue frame (it was white), the current one a thicker frame; on the map in thumbnail mode the current one has a blue frame and is a quarter larger, like the pin. The selection box on the map and the progress bar in the address window are blue too.
- The "Open Folder…" button on the start screen is grey and of normal size, like the other buttons of the program (it was large and blue).

**Fixed**
- After a quick drag of photos from the strip, the strip sometimes stayed dimmed (since 0.28.0): the "cannot drop here" dimming was turned on after the drag had already ended. Now it is always removed.
- When you started dragging the thumbnail of a photo with coordinates, the map moved to its marker — and there was nowhere to drag to. Now the map stays where it is.
- Ctrl+click on a thumbnail worked every other time: if the hand moved the mouse slightly, the click counted as a drag and reset the selection. Now it is a click again.

**Decisions**
- Undo is needed (before, it was considered unnecessary): there are many ways to change coordinates now, and a mistake could be corrected only by giving up all unsaved work.

## 0.36.0 — Google Maps from the photo menu, camera model in the photo view — 2026-11-25

**Added**
- The photo menu (right click) has "Open in Google Maps": the browser opens at the photo's point, from where there are Street View and satellite.
- In the photo view (Space), under the name — the camera or phone model: "iPhone 14 Pro Max", "Canon EOS 5D Mark II".

**Fixed**
- The window that finishes addresses and altitudes after exit (and the batch mode window) was too large, with empty space under the progress bar. Now it is narrower, and exactly as tall as its content; a long list of errors scrolls.

## 0.35.1 — The start screen does not flash on start — 2026-11-25

**Fixed**
- On start the start screen flashed for a moment, although the previous folder was being opened. Now it is shown only when there is nothing to open (or the previous folder is gone).

## 0.35.0 — One window, recent folders on the icon, shooting direction — 2026-11-25

**Added**
- One window: starting GeoPhotos again does not open a second window but brings the open one to the front; a folder or files given at start or dropped on the icon open in it (as when dropped into the window).
- Recent folders on the GeoPhotos icon in the taskbar and in Start (right click): a click opens the folder — even when the program is closed.
- Shooting direction: if the phone recorded where the camera looked (iPhone), the marker of the current photo on the map has a muted sector in that direction, when zoomed in to street level.

**Fixed**
- Text in the place search box was typed white on white (since 0.32.1, after the dark Windows dialogs) — now it is dark again.

## 0.34.0 — Context menu, thumbnail size in the grid, start screen — 2026-11-25

**Added**
- The photo context menu — right click on a thumbnail or on a map marker (from the keyboard — the Menu key or Shift+F10): show on map, copy, paste and delete coordinates, take off the strip, and new — "Show in Explorer" and "Open in Another Program".
- Thumbnail size in the grid: Ctrl+mouse wheel or Ctrl + "+" / "−", Ctrl+0 — normal; remembered.
- Start screen: when nothing is open — the "Open Folder…" button, recent folders and a hint about dragging.

**Decisions**
- There will be no day separators in the grid.

## 0.33.0 — Strip layout: strip on the left and grid — 2026-11-25

**Added**
- The thumbnail strip at the bottom or on the left: "View → Strip Position". On the left it is a column of thumbnails, scrolled with the mouse wheel and the ↑ ↓ arrows (← → work too). The choice is remembered between runs. On a wide monitor the map keeps more height this way.
- Thumbnail grid (G or "View → Grid"): the strip fills the window instead of the map, in several rows — convenient for choosing among many photos. ↑ ↓ arrows — the row above and below, Home / End — the first and last photo, Space — photo view (Space — back to the grid), double click or C — show the photo on the map. Exit — G or Esc.
- PageUp / PageDown move the selection a screen of photos back and forward, in the grid and in the strip on the left and at the bottom; the strip scrolls along (before, only the strip scrolled, and the selection stayed in place).

**Decisions**
- There will be no full-window map (without the strip): little use, and it is one more key and menu item.
- A version is what is checked and accepted at one time: one feature or several related ones.

## 0.32.1 — Dark Windows menus and dialogs — 2026-11-25

**Fixed**
- The menu bar, window title, scroll bars and Windows dialogs (file choice, messages) were light with the light Windows theme — now they are always dark, like the program itself; the window does not flash white when it opens.

**Decisions**
- There will be no light theme and no theme switch: in photo programs a dark interface is the standard.
- There will be a choice of strip position: at the bottom (as now) or on the left — "View → Strip Position". On a wide monitor a strip on the left leaves more height to the map. When — to be decided separately.

## 0.32.0 — The Edit menu — 2026-11-25

**Added**
- The "Edit" menu: "Copy Coordinates" (Ctrl+C), "Paste Coordinates" (Ctrl+V), "Delete Coordinates" (Ctrl+Del), "Take off the Strip" (Del), "Select All" (Ctrl+A). Before, these were only in the help; the keys work as before, in text boxes — with text.

**Changed**
- The "Installation" section of the README says what to choose: beyond the zip, the installer does only three things (a folder in the profile, Start, Windows "Apps") and in return updates the program by itself; the zip only reports a new version.
- The README and the requirements say explicitly: "Open Folder…" always opens the whole folder — the photo in the dialog is chosen only to point at the folder, choosing several there is not possible on purpose. Only some photos of a folder — through "Add Files…" (several can be chosen there) or Del of the rest after opening.

## 0.31.0 — Values in badge tooltips — 2026-11-25

**Changed**
- The tooltip of a badge on a thumbnail is the value itself: the pin — coordinates, the house — address, the mountain — altitude, the video — duration (it was "Has coordinates", "Has address"…).
- The beginning of the README (in three languages) has an introduction: what the program is for — a track, phone and camera photos on one map, and how it differs from Lightroom.

**Decisions**
- There will be an "Edit" menu: copy, paste and delete coordinates, take off the strip, select all — now these are only in the help, and that Ctrl+C copies coordinates and not the photo cannot be guessed.
- The "how it works" tour shows only what cannot be seen in the menu — above all, the drags. The first cards: from Explorer into the window, a photo onto the map, moving a marker; the last — a photo onto a track. An explanation in words is behind a small "?" in the corner of a card, for those who need it.

## 0.30.0 — Installer and automatic updates — 2026-11-25

**Added**
- A Windows installer (`GeoPhotos-Setup-<version>.exe`): installs the program for the current user only, without administrator rights; welcome page, folder choice, a "Desktop shortcut" box, start after installation; in Russian, English or Ukrainian — by the language of Windows. Uninstalling — through Windows "Apps", the settings stay. The zip to unpack is still there too.
- Automatic updates: the installed program learns about a new version at start, downloads it in the background and shows "Version X is ready — restart" on the right of the status bar; a click restarts it with the installation, otherwise it is installed on exit. The zip version reports a new version, a click opens the release page. Turned off with the `checkUpdates` setting.
- Protection of the built program (Electron fuses): it cannot be run as plain Node.js, and its code cannot be swapped.

**Decisions**
- There will be no "Open in GeoPhotos" item in the Explorer context menu — neither in the installer nor in the program.
- There will be a "how it works" tour: a few cards with short clips of non-obvious actions (drags, drops, double clicks) — without text, the action explains itself. To be done later. Hints with keys in the status bar — not done: all of that is already in the menu and in the help.

## 0.29.0 — Releases built in the cloud — 2026-11-25

**Added**
- Releases are built in the GitHub cloud (Actions) from the open code, not on the developer's computer; GitHub attests each zip, and anyone can check that a file was built from this repository and not changed (`gh attestation verify`, README → Installation).
- The README has step-by-step building of the program from source (the "Building from source" section).
- Tests run in the cloud on every change of the code, on Windows and on Linux.

**Decisions**
- There is no "final stage" any more: every version works and may turn out to be the last, so distribution is done now, like ordinary features. The nearest ones — building releases in the GitHub cloud with a check of where files came from and instructions for building from source, then a Windows installer and automatic updates.
- Linux — later, when it can be checked (WSL); until then no Linux builds are released, but the tests under Linux will run already with the cloud build. macOS — still only if users with a Mac turn up.

## 0.28.0 — Placing by a track — 2026-11-25

**Added**
- Placing by a track. For the current photo without coordinates a red ring appears on the track — where you were at the moment of shooting (by the photo's time and its time zone). A photo dropped on the map near the ring (or a double click near it) lands exactly there.
- Photos can be dropped in the strip onto a track: each gets its own place on the track by the time of shooting, the coordinates are replaced; those taken outside the track are not changed.
- While photos are dragged along the strip, the thumbnails they cannot be dropped onto (for example, a track of another day) fade.

## 0.27.0 — Folder reading speed — 2026-11-24

**Changed**
- A folder opens several times faster: 122 phone photos — 0.6 s instead of 4, a folder of 1,713 RAW files — 7 s instead of 39. The program does not read files to the end and reads them with several processes — by the number of files, but no more than the number of processor cores.

**Decisions**
- A thumbnail cache on disk is not needed: thumbnails are made fast and only for the visible part of the strip. Showing the strip in parts while the folder is read is not needed either — reading is fast as it is.

## 0.26.0 — Tracks — 2026-11-24

**Added**
- Tracks: GPX, KML, KMZ, FIT, TCX and GeoJSON — from the open folder, through "Add Files…" and by dragging. In the strip a track stands by its start time, with a silhouette thumbnail in its colour and a "track" badge; it is not counted or filtered. On the map — a line (colours from a list in the settings), waypoints — flags in the track's colour with names (seen on hover and at large zoom). Hovering over the line shows the time of the nearest point at that place of the track, altitude, heart rate, speed, cadence, temperature, power — whatever the file has.
- Choosing a track: a click in the strip or on the line on the map; the selected track is thicker; double click and C — show the whole track.
- Track view (Space on a track): the map is slightly dimmed and still, only this track is seen; on the left a summary — start and end, distance, total and moving time, stops, average and top speed, ascent and descent, altitude, heart rate, number of points, device; at the bottom the elevation profile and, if present, heart rate; hovering over the profile runs a dot along the track.
- Ctrl+Del — delete the coordinates, address and altitude of the selected photos.

**Fixed**
- When several tracks were added, all of them became selected → now the added photos are selected, and if only tracks were added — the first of them (one track is selected at a time).
- Leaving the track view brought the map back to the track it started from, even if another one was chosen in the view → now the map shows the whole current track (or the current photo).

**Changed**
- "Add Files…" opens in the folder files were added from last time (also after a restart), not in the open folder.
- Del now always takes the selected photos or track off the strip; if a photo has unsaved changes — a question first. Deleting coordinates — Ctrl+Del.

**Decisions**
- There will be tracks: in 0.26.0 — showing them (GPX, KML, KMZ, FIT, TCX, GeoJSON) in the strip and on the map, waypoints, a tooltip on the line, the track view on Space with a summary and an elevation profile; in the next versions — help with placing photos by time. The earlier refusal of tracks is cancelled.
- Del will always take a photo or track off the strip (with a question if there are unsaved changes), and deleting coordinates moves to Ctrl+Del — one key, one action.
- The repository is open. The ready program is a zip in GitHub Releases (the first one — 0.25.0); installation — by unpacking, instructions in the README. An installation wizard and automatic updates are still at the final stage.

**Added**
- The README has an "Installation" section (download, unpack, first start, exiftool, updating, removal) and the features of 0.25.0.
- The README in Russian (`README.ru.md`) and Ukrainian (`README.uk.md`) — everything for users, except the section for developers; a language switch at the top of each.

## 0.25.0 — A folder and separate files — 2026-11-24

**Added**
- "File → Add Files…" (Ctrl+Shift+O): the chosen files are added to the strip, to what is already there — the strip can be put together from different folders. Dragging files from Explorer and files given at start do the same; dragging a folder opens it, as before.
- Del on photos without coordinates takes them off the strip (the files on disk do not change).
- Added files, photos taken off the strip and the folder are restored at the next start; F5 rereads both the folder and the added files.

**Changed**
- "Open Photo…" is called "Open Folder…" (Ctrl+O); it works the same way — the chosen photo opens its folder.
- Dragging a single photo from Explorer no longer opens its folder but adds the photo to the strip.
- Photos not from the open folder are shown with their full path.

**Decisions**
- The strip is put together from a folder and separate files. Opening a folder ("Open Folder…", Ctrl+O — formerly "Open Photo…"; dragging a folder; a start parameter) starts everything anew, as before. "Add Files…" (Ctrl+Shift+O), dragging files and files given at start add them to the strip without resetting anything — the strip can be put together from different folders. Only folders go to "Open Recent".
- Del on photos without coordinates (or a second Del) takes them off the strip; the files on disk do not change. Files of the folder taken off the strip do not come back on F5 or at the next start.
- Terms: "folder" (not "directory"); "photo" — the common word for photos and videos.
- Tracks (GPX and others) will be discussed after this version; the earlier refusal of them is being reconsidered.

## 0.24.2 — Thumbnail fan — 2026-11-24

**Fixed**
- In thumbnail mode on the map, photos at one point fanned out too tightly: the thumbnails overlapped the half-transparent thumbnail of the group left in the centre. Now the fan spreads by the size of the thumbnails, and the group is hidden while it is open.

## 0.24.1 — Window title, decisions — 2026-11-22

**Changed**
- The window title has only the folder name, without the full path: "master — GeoPhotos". A long path in the taskbar cut off the name.

**Decisions**
- A folder with no photos of its own, only with subfolders, is opened by dragging it from Explorer; there will be no "Open Folder…" item for it — the menu stays concise.
- There will be no code signing. The installer is unsigned: Windows warns on the first start, which is passed through "More info → Run anyway".

## 0.24.0 — Live photos — 2026-11-22

**Added**
- Live photos: with a clip inside the file (Xiaomi, Google Pixel, Samsung) and iPhone Live Photos (photo + MOV). A badge with yellow rings on the thumbnail, "Live photo" in the tooltip.
- In the strip the clip plays silently in a loop while the mouse is over the thumbnail; when a live photo becomes selected, it plays once. In the photo view (Space) — once, then the photo stays.

**Changed**
- An iPhone Live Photo is one item of the strip: the MOV is not shown or counted separately. Coordinates, address and altitude are written both to the photo and to its MOV (before, the MOV was a separate video).
- The hint in the search box is "Find a place" instead of "Find a place — Enter".

**Decisions**
- The ← → arrows in an open menu do not switch top-level items: that is how Electron's own menu works (a known bug, not fixed), it cannot be fixed in the program.

## 0.23.0 — Installing exiftool, choosing the language — 2026-11-22

**Added**
- The "exiftool not found" window (if it is neither at the path from the settings nor in the usual places) now offers, in order:
  - "Install for GeoPhotos" — the program downloads the official exiftool from exiftool.org itself (about 11 MB), checks the checksum and puts it next to GeoPhotos.exe, then goes on starting at once; the progress is in a small window with "Cancel". If the program folder cannot be written to, it installs it into the user profile and remembers the path in the settings.
  - "Install from the website" — opens exiftool.org.
  - "Locate exiftool.exe…" — choosing the file; the path is checked and remembered in the settings.
  - "Close".

- The "Tools → Language" menu: English, Русский, Українська. The choice is remembered in the settings file, and the program restarts at once with the same folder (if there are unsaved changes — the usual question first).

**Changed**
- The "Open Settings File" button was removed from that window: the path to exiftool is now chosen as a file.
- The default language is the language of Windows (if there is a translation for it), not always English. So the very first window (for example, "exiftool not found") is in the language of the system.

## 0.22.1 — Security fixes — 2026-11-22

**Fixed**
- Dangerous: a line break in a place name inside a photo (or in the reply of the address service) turned into exiftool commands on save, and arbitrary code could be run through them. Now place names are always on one line, and exiftool never gets arguments with a line break.
- The name of a found place was shown on the map as HTML — now as text.

**Changed**
- The "exiftool not found" window and the README explain how to put exiftool next to the program without installing it: exiftool.exe together with the exiftool_files folder; the file "exiftool(-k).exe" from the zip has to be renamed.

## 0.22.0 — Videos: placing — 2026-11-22

**Added**
- Videos are placed like photos: by dragging onto the map and within the strip, with a marker, by a double click on the map, Ctrl+V, Del; they get an address and altitude; the batch mode processes videos too.
- Where it is written: MOV, MP4, M4V, 3GP — into the file itself, where phones keep coordinates (Google Photos, Apple Photos and other programs see them); the address — into the file's XMP. AVI, MPG, MTS, MKV, WMV and others — into an XMP sidecar (MVI_0001.xmp), the clip itself is not changed.
- The modification time of a video file is kept on writing — for some clips it is the only date.

**Decisions**
- Coordinates from a track (GoPro, dashcams) cannot be deleted — Del on such a clip gives a write error; new coordinates are written on top and read first.
- Windows Explorer reads coordinates written to MOV and MP4 just like those of a phone, but does not show them in its window (Windows 11 has no latitude and longitude columns). FastStone Image Viewer does not show video coordinates at all, including those written by a phone.

## 0.21.0 — Status bar, altitude 0, finding exiftool — 2026-11-22

**Changed**
- Status bar: the name of the current photo — light, the date, file size and (for videos) duration — the same colour, muted, separated by a dim dot: `IMG_3381_DxO.jpg   2010-07-03 21:19:56 · 6.4 MB`. The size is new.
- The notes "(file date)" and "(from the file name)" were removed everywhere — in the status bar, the tooltip and the photo view.
- Dates are in the regional format of Windows, as in Explorer ("03.07.2010 21:19:56"), not "2010-07-03".

- Altitude 0 of photos with coordinates is checked while "Tools → Get Altitude" is on (and in batch mode): if the terrain at the point is higher than 10 m above sea level (or lower than −10), 0 is replaced by the terrain altitude — as an unsaved change. At the seashore 0 stays.
- If exiftool is not found at the path from the settings, the program looks for it in the usual places itself (next to the program, the exiftool installer for Windows and winget, Chocolatey, Scoop, the Windows folder). Not found — the window has "Download exiftool", "Open Settings File" (created if it does not exist yet) and "Close" buttons. Before, there was only "OK", and on the first start the settings file did not exist yet.

**Decisions**
- Placing videos moves to 0.22.0.
- exiftool is still not part of the program — it is installed separately.

## 0.20.0 — Videos: showing — 2026-11-22

**Added**
- Videos in the strip and on the map together with photos: MOV, MP4, M4V, 3GP, AVI, MPG, MPEG, VOB, MTS, M2TS, MKV, WMV, FLV and others that exiftool reads. The thumbnail is the same as in Windows Explorer (ffmpeg is not needed); if Windows gives no frame — a placeholder. A "film" badge in the top row of the thumbnail; "Video, 0:47" in the tooltip.
- Photo view (Space) for videos: a large frame and an "Open in Player" button — the clip opens in the default Windows program. There is no playback in the program itself.
- Video coordinates are read: from the phone's metadata (QuickTime), an XMP sidecar, and if there are none — the first point of the track (GoPro, dashcams, drones, Sony; such clips take longer to read).
- "Open Photo…" shows videos too.
- A date from the file name (`20190816_192927`, `VID_20250426_101211`, `1998 03 19 …`) — for photos and videos without a shooting date, before the file modification time; marked "(from the file name)" in the tooltip.

**Decisions**
- The shooting time of a video is only for the order of the strip and for showing, it is not written anywhere. Phones write the time in UTC — it is turned into the local time of the place of shooting by the coordinates; cameras (Canon, Olympus etc.) write local time — it is taken as is (checked against photos from the same camera); a time zone given in the file takes precedence (requirements, § 4.2).
- Videos are only shown for now: they cannot be dragged, their coordinates cannot be pasted or deleted, and they get no address or altitude — that is 0.21.0. A photo dropped onto a video with coordinates gets them; Ctrl+C from a video works.
- Writing video coordinates (0.21.0): MOV, MP4 and related — into the file itself, the rest — into an XMP sidecar.

## 0.19.0 — Selecting on the map, retrying requests — 2026-11-12

**Added**
- Selecting on the map with a box: Ctrl+drag on the map — the photos whose markers are in the box (also those hidden in groups) are selected, instead of the previous selection. Shift+drag still zooms in to an area.
- If several photos are selected and the marker of one of them is dragged, all selected photos with coordinates move to the new point.
- Addresses and altitudes that the service did not give (an error, a timeout) are requested again in the background: after 30 s, 2 min and 10 min. The status bar counts such points, and the time is until the nearest retry. In batch mode they are retried at the end, twice more. The wait for the service's reply is 20 s instead of 15.
- Lines about the box and moving the selected photos are in the help (F1).

**Decided**
- GPX tracks are not needed — neither placing by a track nor showing a track on the map: a rare case that would make the program more complex; Geosetter is there for it.

**Changed**
- README: the batch mode is described (parameters, progress window, exit codes, examples), and the features that appeared after 0.4.0 are updated (address, altitude, Del, Ctrl+C/V, thumbnails on the map, subfolders, "Refresh", the "Tools" menu).

## 0.18.0 — Refresh (F5) — 2026-11-11

**Added**
- "File → Refresh" (F5): reread the open folder if the files changed outside — new ones appear, deleted ones disappear, those changed by another program are shown anew. The selected photos, the filter, the map and the scroll of the strip stay as they were; with unsaved changes — the usual question. The line is in the help (F1).

**Fixed**
- Ukrainian: in the "File" menu, "Відкрити фото…" and "Зберегти вибрані" had the same access key.

**Decided**
- Not needed: entering coordinates by hand in fields, camera time correction, shooting direction, "Revert" (discarding unsaved changes) — removed from the plans (requirements, §§ 9.3–9.4).
- Video is not needed: MP4/MOV support was tried and rolled back — most clips are MPG and AVI, which coordinates cannot be written to, there is no preview without ffmpeg, and the function is rarely needed (requirements, § 3.3.6).

## 0.17.0 — Batch mode, Ukrainian — 2026-11-11

**Added**
- Batch mode: `GeoPhotos.exe --batch [--no-address] [--no-altitude] [--subfolders] [--overwrite] <folder | file ...>` — addresses and altitudes for photos with coordinates are written straight to the files, without the main window. By default both the address and the altitude are got; photos that already have them are skipped (`--overwrite` — overwrite). Instead of the main window there is a small progress window: what is being done, a bar (also on the taskbar icon), roughly how much is left, "Cancel". At the end — a summary (written, skipped, errors with a list); without errors the window closes by itself after 10 seconds. Exit code: 0 — all done, 1 — errors, 2 — wrong parameters, 3 — cancelled.
- Ukrainian interface: `"language": "uk"` in the settings file.
- Exiting while addresses and altitudes are still being got: a question with the number of photos left and the time — "Stay", "Save and finish in the background" (the changes are saved, the main window closes, the progress window writes the rest and closes by itself), "Exit without them".

## 0.16.0 — Altitude by coordinates — 2026-11-11

**Added**
- "Tools → Get Altitude" (a check item, remembered): the altitude above sea level for all photos of the folder with coordinates and without an altitude, from Open-Meteo (Copernicus terrain, 90 m grid; up to 100 points in one request — almost instant). An altitude already written in the file (for example, by a phone) is read and not requested.
- A mountain badge in the top row of the thumbnail — the photo has an altitude. The altitude itself is in the photo view next to the coordinates ("· 290 m").
- The status bar and the question on saving say how many addresses and altitudes are still to be got.
- "About GeoPhotos" names the source of altitudes (Open-Meteo, Copernicus DEM GLO-90), as the terms of the service require.

**Changed**
- Ctrl+C copies not only the coordinates but also the address and altitude of the current photo; Ctrl+V pastes all three while the clipboard holds what the program copied. Text from elsewhere (for example, Google Maps) — as before, only coordinates.
- The status bar shows only the name and date of the current photo: the coordinates (they are available through Ctrl+C and in the photo view) and "modified, not saved" (seen by the pencil on the thumbnail) were removed.
- Dragging within the strip works both ways: a photo with coordinates dropped onto a photo without coordinates gives it its coordinates (if several photos are dragged — only if they are all at one point). As before, photos dropped onto a photo with coordinates get its coordinates.
- When the coordinates change, the photo's old altitude is removed too (before, it stayed and could become wrong); with the check item on, a new one is got. The altitude is written where the coordinates go: to the file's EXIF and to the XMP sidecar.

## 0.15.0 — Address by coordinates — 2026-11-11

**Added**
- The "Tools" menu with a "Get Address" check item. While it is on, the program gets the address (country, country code, state, city, street with house number) for all photos of the open folder that have coordinates but no address — including right after dragging onto the map. The names are in the language of the interface. The service is Nominatim (by default the public one, no more than one request per second; the address and the pause are in the `geocode` settings). Photos at one point get their address with one request. The check item is remembered between runs.
- The status bar says how many addresses are still to be got and roughly in what time.
- Saving while addresses are still being got asks: "Wait and save", "Save without them", "Cancel".
- A house badge in the top row of the thumbnail, next to the coordinates badge — the photo has an address. The places in this row are fixed: next come altitude and one more spare place. The address itself is in the photo view (Space) under the name, date and coordinates (the coordinates there are new too).
- An address already written in the file (for example, by Lightroom) is read and shown.

**Changed**
- When the coordinates change, the photo's old address is removed — with the check item on, a new one is got instead. The address is written to XMP (as in Lightroom); old place names in IPTC are removed on writing, so that the two do not differ.
- Place search and getting addresses share the "no more than one request per second" limit to one server.
- In the "About GeoPhotos" window: "Photo geotagging on a map" — without "Manual" and without a full stop at the end.
- The log is called `geophotos.log` (it was `main.log` — the library's default name); spare ones — `geophotos-<date>-<time>-<process>.log`. Files with the old name are deleted at start, with a line about it in the new log.
- "Open Settings File" moved from the "File" menu to "Tools", where there is also the new item "Open Log Folder". The links to settings and logs were removed from the "About GeoPhotos" window, the links to licences stayed.

## 0.14.0 — Deleting coordinates (Del) — 2026-11-11

**Added**
- Del deletes the coordinates of the selected photos, and with them the altitude and address. This is an unsaved change: it gets into the file on "Save" — the whole GPS block of EXIF, the GPS fields of XMP (embedded and in the sidecar) and the place names (country, state, city, location) in XMP and IPTC are deleted; other fields are not touched. A RAW file itself is still never changed: if coordinates are written inside a RAW file, they cannot be deleted — the photo goes to the list of errors. The line is in the help (F1).

## 0.13.0 — Subfolders — 2026-11-11

**Added**
- Subfolders: if the folder being opened has subfolders, the program asks whether to load photos from them too (all levels). The "Don't ask again" box writes the answer to the settings file (`folders.subfolders`: `ask` / `yes` / `no`); to get the question back, put `ask` there. Photos from subfolders are in the common strip by time, their name is shown with the path (`2024-05\IMG_0001.jpg`). The previous session opens with the same choice, without the question.

**Decided**
- The next features: Del — deleting coordinates, address and altitude; the "Tools" menu with the "Get Address" (Nominatim) and "Get Altitude" (Open-Meteo) modes; the `--batch` mode with a progress window (requirements, §§ 5.5, 5.6, 6.6, 10).

## 0.12.0 — State between runs — 2026-11-11

**Added**
- The program remembers between runs: the position and size of the window (and whether it is maximised; if the window ended up outside the monitors, it goes to the default place), the place and zoom of the map, the chosen map (OSM, satellite, topo), the "markers / thumbnails" mode and the scroll of the strip.
- When starting with the folder of the previous session, the map is the same as on exit, not "show all photos".

**Changed**
- A folder without photos with coordinates no longer moves the map to the initial place from the settings — the map stays where it was. The initial place from the settings is used only on the very first start.

## 0.11.0 — Thumbnail mode on the map — 2026-11-11

**Added**
- Thumbnail mode on the map: the T key or "View → Thumbnails on Map" (a check item). Instead of pins — thumbnails of the photos in a white frame with a tail pointing at the point; selected ones — in a red frame, the current one — above the others. A group is the thumbnail of the earliest photo of the group with the number in the corner, as in Lightroom. Click, drag and the C key work as with markers. The size is the `map.thumbnails.size` setting, 64 px by default. The mode is not remembered between runs yet.

**Changed**
- The current photo is always drawn above the other selected ones (both the marker and the thumbnail).

## 0.10.0 — Thumbnail on hovering over a marker — 2026-11-11

**Added**
- Hovering over a marker shows a thumbnail of the photo above it with the file name below (instead of the old tooltip with only the name). The size is the `map.hoverThumbSize` setting, 80 px on the long side by default. If there is no preview — a placeholder. No thumbnail is shown over groups or while a marker is dragged.

## 0.9.0 — Copying and pasting coordinates — 2026-11-11

**Added**
- Ctrl+V — pasting coordinates from the clipboard into all selected photos. Understands decimal degrees, degrees-minutes-seconds, the letters N/S/E/W and their Russian counterparts, labels like "lat:", a comma as the decimal separator — everything that can be understood unambiguously (requirements, § 4.12); for example, coordinates copied from Google Maps. If the new point is beyond the edge of the map, the map moves to it. If the clipboard does not hold coordinates — "No suitable data in the clipboard" for a moment.
- Ctrl+C — copying the coordinates of the current photo, to paste them into others with Ctrl+V. Later the address and altitude will be carried the same way. For a photo without coordinates — "The photo has no coordinates" for a moment.
- Both keys work in any keyboard layout; in the search box — ordinary copy and paste. The lines are in the help (F1).

**Fixed**
- A group with selected photos sometimes stayed green after the map moved far away (for example, after pasting distant coordinates) → now it is always red.

## 0.8.0 — Topographic map — 2026-11-11

**Added**
- The OpenTopoMap topographic map — last in the map switcher. It also appears for those whose settings file already exists. Its largest zoom is 17; at larger zoom its tiles are shown enlarged (slightly blurred).

**Changed**
- Any map can be chosen at any zoom: before, the Esri satellite was unavailable at zoom 20, which only Google has — now its tiles are simply enlarged.

## 0.7.0 — Double click on the map — 2026-11-11

**Added**
- Double click on the map: if the current photo has no coordinates, it gets the coordinates of that point (near the mark of a found place or on the mark itself — exactly the mark's). The other selected photos do not change. If the photo has coordinates, a double click zooms in, as before. With the "Without Coordinates" filter, photos can be placed one after another this way. The line is in the help (F1).

**Changed**
- The marker of the selected photo is now the same size as the others — it differs only in colour (before, it was 1.3 times larger).

## 0.6.0 — "Without Coordinates" filter, the C key — 2026-11-11

**Added**
- The "Without Coordinates" filter (suggested by the user): a grey crossed-out pin in the status bar after "With Coordinates" and the item "View → Photos Without Coordinates". It makes a queue for placing: a photo dropped onto the map leaves the strip, and the next one becomes selected.
- The C key and the item "View → Show on Map" — the same as a double click: show the current photo on the map. Works in the Russian layout too (the "С" key); Ctrl+C and typing in the search box are not affected. The line is in the help (F1).

**Decided**
- exiftool backup copies (`*_original`) are not made, and there will be no setting for them.
- There will be no entering of coordinates by hand in fields — only pasting from the clipboard (Ctrl+V).
- "Not needed" moved to "Not decided whether needed" (requirements, § 9.4).
- The next features were agreed: double click on the map gives coordinates to the current photo, topographic map, pasting from the clipboard, thumbnail on hovering over a marker, thumbnail mode on the map, keeping the state between runs (requirements, § 9.3).

## 0.5.1 — Limit on spare logs — 2026-11-11

**Fixed**
- Spare log files (made when main.log is open in another program that forbids writing) piled up without limit → at start only the latest stay (as many as log files are kept, 5 by default), the rest are deleted; a line in the log says so.

## 0.5.0 — Double click: photo on the map — 2026-11-11

**Added**
- A double click on a thumbnail shows the photo on the map: the map centres on it; if the photo is hidden in a group, the map zooms in until it is seen separately, and photos at one point fan out. From the photo view — back to the map first. The line about it is in the help (F1).

## 0.4.0 — Icon, licences, README — 2026-11-11

**Added**
- The program icon: a green pin (like the markers on the map) with a landscape inside — for GeoPhotos.exe, in the taskbar and in the window title.
- "About GeoPhotos": links to the licence of the program (MIT) and to the licences of third-party components. Next to GeoPhotos.exe there are now LICENSE.txt and THIRD-PARTY-NOTICES.txt — the second is made at every build from the packages that go into the program.
- Repository: a description and topics on GitHub; a README in English (what the program does, where coordinates are written, requirements, running and building, settings and logs, terms of the map tiles, development) and the MIT licence.

## 0.3.1 — "About GeoPhotos" with links — 2026-11-11

**Changed**
- "About GeoPhotos" is a window over the program instead of the system one: the paths to the settings and logs became links (the settings open as with "File → Open Settings File", the logs — as a folder in Explorer). The "Help → Open Log Folder" item was removed — the link replaces it.

## 0.3.0 — Help — 2026-11-11

**Added**
- The "Help" menu: "Keyboard Shortcuts" (F1) — a window with a list of keys, mouse actions and badges; closed with Esc, the cross or a click outside. "Open Log Folder". "About GeoPhotos" — the versions of the program and exiftool, where the settings and logs are. In English and Russian.

## 0.2.0 — Editing (step 2) — 2026-11-11

The content of step 2 is done, and along the way of checking it — the strip filter, the photo view, the "View" menu, restoring the previous session. After this the steps were cancelled: each feature is the next minor version.

**Added**
- Selection in the strip: click, Ctrl+click, Shift+click (Ctrl+Shift+click adds a range), Ctrl+A. The markers of all selected photos are red; the map and the status bar follow the last selected photo, the status bar shows "Selected: N".
- Dragging from the strip onto the map: the selected photos get the coordinates of the point, several photos — one point. If an unselected photo is dragged, only it is moved (as in Lightroom).
- Dragging within the strip onto a photo with coordinates: the dragged photos get its coordinates. Photos cannot be dropped onto a photo without coordinates.
- Dragging a marker on the map: the coordinates of all photos at that marker's point change.
- Place search on the map (the box at the top left): a query on Enter, a list of results (the ↑ ↓ arrows and Enter work too), choosing moves the map and puts a blue ring mark. A photo dropped near the mark (up to ~24 pixels) lands exactly on it. "×" clears the search and the mark. No more than one request per second, the program names itself to the service.
- The "modified, not saved" mark in the strip: a pencil badge (the yellow frame was removed by the user's choice — it overloaded the strip); the same in the tooltip and the status bar. If a photo is put back exactly at its old point, the mark goes.
- The "Modified" counter in the status bar and `*` in the window title.
- "File → Save" (Ctrl+S) and "Save Selected": the items are available only when there is something to save. If writing takes longer than a fraction of a second — a "Saving n of N" window. At the end — "Saved: N" in the status bar; if something was not written — a window with a list of files and reasons, their "modified" mark stays. After writing, the coordinates are reread from the files.
- Where it is written: JPEG, HEIC, DNG, PNG, TIFF etc. — to the EXIF of the file itself; if the embedded XMP or the XMP sidecar already has coordinates — there too. CR2 and other RAW — only to `name.xmp` next to it: an existing one is added to (all its previous content stays), a missing one is created. No `*_original` copies.
- A warning about unsaved changes on exit (menu, cross, Alt+F4) and on opening another folder: "Save", "Don't Save", "Cancel".
- The log has every write: the file, the old and new coordinates, where it was written; write errors; giving up unsaved changes.
- Strip filter (suggested by the user): the counter in the status bar became three mini buttons: a badge and a number (the "photo" badge — total, the pin — with coordinates, the pencil — modified; words — in the tooltip). A click shows only those photos, the filter that is on is outlined in the colour of its badge ("total" — white), a second click turns the filter off. The filter also applies to the map markers (after the user's remark: at first it was only for the strip): hidden photos have no markers; on a click on a filter button the map shows all its photos (editing and saving do not move the map); dragging a marker moves only the visible photos at its point. The filter updates at once: after "Save" photos leave "Modified". Ctrl+A, Shift+click and the arrows work on the visible photos.

- A filter that no photo passes is unavailable (both the button and the menu item); if the filter that is on became empty (for example, "Modified" after saving), "Total" is turned on.
- In a folder a photo is always selected: on opening the folder — the first photo of the strip; the last selection is not removed by Ctrl+click; if the filter hid the selected ones — the first visible one.
- Starting without a parameter opens the folder and photo of the previous session (they are remembered on exit). No folder — the program opens without a folder; no photo — the folder with the first photo; only a line in the log.
- Photo view: Space or "View → Photo View". The photo in place of the map, fitted whole, the name and date in the corner; the strip and the status bar stay, ← → leaf through. RAW, DNG, HEIC — by the embedded preview.
- The "View" menu in the built program: "Photo View" and three filters (the same as the buttons in the status bar).

**Fixed**
- The "modified" badge in the strip was larger and brighter than the coordinates badge → the same dark circle of the same size, the pencil yellow.
- The Russian language file was broken when the "Save Selected" item was edited — the Russian interface would not have loaded. Fixed; a test now checks that the language files have no syntax errors.

**Decisions**
- If "Save" is chosen on exit or on opening another folder, and some files could not be written, the program stays in the current folder — so as not to lose those changes.
- A read-only file is checked before calling exiftool: otherwise exiftool leaves a temporary `*_exiftool_tmp` file next to it. Such a file from earlier failures is deleted before writing.
- Coordinates are kept to 7 decimal places (about 1 cm).
- The mark of a found place lies under the photo markers, so that a photo dropped onto it is easy to pick up again.
- A known limitation: writing changes the file modification date, so photos without a shooting date (placed in the strip by the file date) may move to the end of the strip after the folder is opened again.

## 0.1.0 — Viewing (step 1) — 2026-11-11

Accepted by the user: "mostly everything works"; small inaccuracies will be fixed separately.

**Fixed (remarks after the first check)**
- Choosing a photo in the strip did not show it on the map → the marker of the selected photo becomes yellow and larger; if it is beyond the edge of the map, the map moves to it; if it is in a group, the group is highlighted. A click on a marker selects the photo in the strip.
- The arrows scrolled the strip or moved the map → ← → select the previous and next photo, Home and End — the first and last, wherever the focus is; the strip scrolls to the selected one.
- Markers were hard to see → bright red pins with a white outline and shadow, groups — red circles with a number. Colours and size are in the settings (`map.markers`).

**Changed (remarks after the second check)**
- Marker colours: all photos — green pins and groups, the selected photo and its group — red.
- "Open Settings File" opened an almost empty file → the file is created with all settings, their default values and an explanation in English above each field (allowed values, ranges); values are changed in place. An already created file without the settings is recreated.
- "Open Folder…" did not show the files in folders → now it is a photo choice dialog: choose any photo, and its whole folder opens.
- English is the main language of the program; Russian and others are an additional localisation of the interface.
- The "has coordinates" badge in the strip is in the marker colours: green, red for the selected photo.
- "Open Folder…" opened in the wrong place each time → it opens in the current folder, and after a restart — in the last opened one. It is kept in the service file `%APPDATA%\GeoPhotos\state.json`.
- The "Open" button in the choice dialog did not work without a chosen photo → the item is called "Open Photo…": the chosen photo (double click) opens its folder and at once becomes selected in the strip, on the map and in the status bar.
- Added "File → Open Recent": the last 10 folders and "Clear Recent"; a folder that disappeared is removed from the list with a message.
- Added dragging from Explorer: a folder opens, a photo opens its folder and becomes selected. A photo can also be given as a start parameter.

**Changed (reliability)**
- If `main.log` is open in another program that forbids writing, the log is written to a spare file `main-<date>-<time>-<process>.log` in the same folder (the first line says why), instead of being lost silently.
- If `state.json` is open in another program, the list of recent folders is still saved (when writing is allowed) or works until the end of the session (when it is forbidden; a warning in the log).
- The suspicion that the user's sessions did not get into the log was not confirmed: the log and the list of folders were written correctly; Claude, from its isolated environment, saw its own copy of these files.

**Added**
- The "File" menu: "Open Folder…" (Ctrl+O; now "Open Photo…"), "Open Settings File", "Exit".
- Opening a folder through the menu or as a start parameter; only the folder itself is read, without subfolders.
- The thumbnail strip at the bottom by shooting date; if there is no date — by the file date, marked "(file date)". The mouse wheel scrolls the strip.
- Thumbnails of all formats from the requirements: JPEG, PNG, WebP, AVIF, TIFF — from the file itself; RAW, DNG and HEIC — from the embedded preview. If one cannot be shown — a placeholder with the file name.
- A badge on photos with coordinates. Coordinates are read from the XMP sidecar, then from the embedded XMP, then from EXIF.
- Map: OpenStreetMap, Esri satellite, Google satellite with a switcher at the top right; attributions; a scale bar. Links in the attributions open in the browser.
- Markers of photos with coordinates; nearby markers are grouped into a circle with a number. On opening a folder the map shows all its photos with coordinates, otherwise — the place from the settings.
- Status bar: the selected photo (name, date, coordinates) and the "total / with coordinates / modified" counter. A tooltip on hovering over a thumbnail. The folder in the window title.
- Checking exiftool at start: if it is not found — a message with the path to the settings file and exit.
- Broken files and files that are not images do not get in the way: a placeholder in the strip, a window with a list, a line in the log.
- Settings: a default file and a user file laid over it field by field, a check against the schema, a message with the file, field and reason. "Open Settings File" creates the user file with a link to the schema (hints in VS Code).
- A log in `%APPDATA%\GeoPhotos\logs`: start, exiftool version, folders opened, errors; file rotation.
- The interface in English and Russian (`"language": "ru"` in the settings).

**Decisions**
- An XMP sidecar of a RAW+JPEG pair with one name belongs only to the RAW (`tz.md`, § 3.7).
- A file counts as unreadable if exiftool reports an error or detects its type as not an image.
- Texts of exiftool errors and of the settings check are in English in any language of the interface.

## Preparation — 2026-11-10

**Added**
- Requirements: `tz.md`, `tz-config.md`; development process: `make-project.md`.
- Skeleton: Electron 45, electron-vite, TypeScript, electron-builder, Vitest; an empty window; the build in `dist\win-unpacked\GeoPhotos.exe`.
- A private repository on GitHub.
- A test set of photos in `D:\dev\data\geophotos-testdata`.

**Decisions**
- There are no built-in settings editors: settings are edited in any text editor, the schema gives hints. React is not used.
- exiftool updated to 13.62; the list of formats in the requirements was rechecked on this version.
