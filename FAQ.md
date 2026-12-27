# GeoPhotos: questions and answers

**English** | [Українська](FAQ.uk.md) | [Русский](FAQ.ru.md)

## What it is and what for

**What is it?** GeoPhotos is a light, free program for placing photos on a map. It is another way to look at your photo collection — from a bird's-eye view, from the height of a map. It never touches the picture itself: the coordinates go into the file's metadata or next to it, into an XMP file. Lightroom, Immich, Google Photos, phones and other programs see the result — for photos and for videos alike. Photos from a phone already have coordinates? Open them or drag the folder into the window — GeoPhotos shows all of them on one map at once.

**How do I try it?** On the first start, demo photos open with the track of a walk: one is already in place, three land on the track with a single drop, and the last one you find and place yourself. A track is not required: without one, photos are simply dragged onto the map.

![The demo: three photos onto the track with one drop; the last one found with Ctrl+F and dropped on the mark](docs/img/try-demo.webp)

**How else can I add photos?** *File → Add Photos…* (Ctrl+Shift+O), drag files from Explorer into the window, or copy them in Explorer (Ctrl+C) and press Ctrl+V in GeoPhotos — they are added to the open ones. A folder dropped or pasted the same way (or several at once) opens whole, in place of the open photos.

**Lightroom puts photos on a map too. Why GeoPhotos?** GeoPhotos takes photos, videos and GPS tracks together and puts a hundred photos on a track with a single drop — each by the time it was taken. No catalog: open the photos and get to work.

## Placing photos

**How do I give a photo its coordinates?** There are several ways; pick the handy one.

- **The most intuitive.** Take a photo in the strip and drag it onto the map, to where it was taken.

  ![A photo dragged from the strip onto its place on the map](docs/img/photo-on-map.webp)

- **Like another one.** Drag one or several selected photos onto a marker already on the map, or onto a photo in the strip that already has coordinates. They land on the same point and form a group on the map.

  ![A photo dropped onto a photo with coordinates in the strip gets them](docs/img/photo-on-photo.webp)

- **By a track.** Select photos and drop them on the track line — each lands where you were when it was taken. More in the *Tracks* section.
- **With a right click.** Select photos and right-click an empty spot of the map (not a marker) — a mark appears; in its menu choose *Assign Selected Photos*. The same works for a found place (Ctrl+F) and for a favorite. A double click on the map only zooms in.

  ![Right click on the map, then Assign Selected Photos](docs/img/assign-right-click.webp)

- **Through the clipboard.** Copy the coordinates (Ctrl+C) from a photo or in Google Maps (right-click the map — the coordinates are at the top of the menu, a click on them copies them) and paste them (Ctrl+V) — they go to all the selected photos. From a photo, the address and altitude come along with the coordinates. You can also paste:
    - a link from the browser's address bar while a place is open on a map (Google Maps, OpenStreetMap, Yandex Maps, Apple, Bing);
    - a coordinate line from Wikipedia (in any language of the program) or the address of the article about the place itself — GeoPhotos asks Wikipedia for its coordinates, an internet connection is needed;
    - a line from a GPX file;
    - a Plus Code.

  ![Coordinates copied in Google Maps (right click, then the coordinates), Ctrl+V on the photo; then the address of the Google Maps page, Ctrl+C, Ctrl+V](docs/img/google-maps.webp)


**I dragged it to the wrong place.** Drag the marker to the right spot. If the photo is in a group, click the group — it fans out or the map zooms in — and pull out the marker you need. A group of photos taken at one point can be dragged as a whole. Or press Ctrl+Z — as many steps back as you like, even after saving: the photo returns to its old place, and you save once more. Not only placing is undone, but most other actions too. Changed your mind — Ctrl+Y brings back what was undone.

![The marker slips into a pond, Ctrl+Z brings it back, the thumbnail is dropped where the photo was taken](docs/img/marker-move.webp)

**How do I see all the photos on the map at once?** Ctrl+A, then C: the map shows all the photos with coordinates. The same for any part of them: select them and press C.

![Ctrl+A, then C: the map takes in all the photos](docs/img/all-on-map.webp)

**Which photos are hidden in a group?** There are three ways to find out:

- **Point at it** — the photos go by in a carousel, starting with the earliest.
- **Click it** — the group fans out, and each photo gets its own marker. If the photos were taken in different places, the map zooms in to them.
- **Right-click it** — all the photos of the group are selected in the strip, and their menu opens.

## Tracks

**A GPX track — isn't the program about photos?** GeoPhotos works not only with photos but with videos and tracks too (GPX, KML, KMZ, FIT, TCX, GeoJSON). After opening the photos, use *File → Add Photos…* and choose one or several tracks. The track shows on the map where you went, and photos land on their places along it by themselves. Or you can simply browse the collection after placing.

**Where do tracks come from?** Smartwatches and fitness bands record workouts. On a walk you can save the track and copy it to the computer. This used to take a separate GPS navigator; now any phone records a track — in a track recording app. Start recording and go for a walk with your camera or phone.

**I shot with a camera without GPS, and the phone recorded the track. How do I combine them?** Open the photos, add the track, select the photos and drop them on the track line on the map. Each lands where you were when it was taken — by the photo's time and its time zone.

**How can I tell before the drop where a photo will land?** The selected photo without coordinates has a blue ring on the track. While you drag several, dashed circles show where each will go.

![The ring on the track; the photo dropped next to it lands right in it](docs/img/track-ring.webp)

**The camera clock was off — the photos landed in the wrong places.** The usual way is to enter the difference between the camera clock and the track, but first you have to find it out somehow. In GeoPhotos it takes one drop. You need one reference photo where the place is easy to recognize on the track: a sharp turn, a bridge, the way out to a river. Or take the same shot from the same spot with the phone and the camera almost at once: the marker of the phone photo shows the place. Find that place on the track line and drop the reference photo there while holding Shift. GeoPhotos works out the difference itself and offers to apply it to all photos of that camera; the time in the files does not change. After that you can simply drop them on the track, and they land precisely. Photos already placed stay where they are: to place them again, delete their coordinates (Ctrl+Del) and drop them anew.

![The ring of a photo is far from where it was taken; Shift + drop there corrects the camera clock for all its photos](docs/img/camera-clock.webp)

## Files

**I shoot RAW+JPEG — what happens to the pairs?** A pair of one name in one folder is one photo in the strip: "IMG_0001.CR2 + JPG". The JPEG is shown, and the coordinates are written for both files: for the RAW — into the XMP next to it, for the JPEG — into the file itself. Both have to be open for that: if you chose only one, the program leaves the other alone.

**Isn't it risky that the program changes my files?** The picture is not recompressed and the quality does not change; the movie of a "live" photo stays whole. Only the coordinates, address, altitude and direction change — in the fields Lightroom reads; nothing else is touched, and there are no `*_original` copies. The program also marks itself in the XMP edit history, as Lightroom does: you can see which program changed the location and when. RAW files are never changed — an XMP is written next to them. If you don't want files changed at all — set `"save": { "xmpOnly": true }` in the settings file: everything goes into an XMP next to the file (but for JPEG, Lightroom and Explorer don't read such XMP files).

One exception is for those who compressed an archive of JPEGs into JPEG XL without loss, to turn it back later: after the coordinates are written the picture is the same, but an exact copy of the original JPEG can no longer be made from it. Turn on `"xmpOnly": true` for such files — the coordinates go into an XMP next to them.

## Other

**I opened photos from an iPhone and the markers have some cones. What are they?** An iPhone records not only the point but also where the camera was looking. GeoPhotos draws this as a sector from the marker; the width of the sector is the real angle of the lens, from the focal length.

**Can I do that for photos from a camera?** Yes, for any. Hold Alt, press on the marker and pull toward what you shot — release on it. The sector reaches that point, and the map shows where you shot from, where you looked and what was shot. To adjust, pull the circle at the end of the sector. Another way is *Set Direction…* in the *Edit* menu or in the right-click menu of a photo: the sector follows the mouse; click on what you shot.

![The photo is moved to where it was taken from; Alt+drag points the camera at the tower, the end of the sector is adjusted](docs/img/direction.webp)

**"Get Address", "Get Altitude" — what are they for?** Your photos have reserved fields for this data. Using the coordinates, GeoPhotos can save into them addresses and altitudes got from the internet. Select photos, right-click one of them (or open the *Edit* menu) and choose *Get Address* or *Get Altitude* — the data comes in the background for the selected photos with coordinates. When all the selected photos have an address (altitude), the item becomes *Delete Address* (*Delete Altitude*): this is how an address is refreshed — delete it and get it again. If a photo with an address or altitude is moved to another place, it gets the new address and altitude by itself.

![Get Address and Get Altitude from the photo menu; the hints of the new marks show them](docs/img/address-altitude.webp)

**My phone photos already have coordinates; I only need addresses and altitudes. Do I open every folder?** No need. Run GeoPhotos from the command line with `--batch` (the full path to GeoPhotos.exe) and give the folder:

```
GeoPhotos.exe --batch --subfolders "D:\Photos\Phone"
```

The main window does not open: the program goes through all photos and videos with coordinates, subfolders included (`--subfolders`), gets the addresses and altitudes and writes them to the files right away. Progress and the time left show in a small window; *Cancel* keeps what was already got.

**What if some photos already have an address?** They are skipped; to replace — `--overwrite`. Addresses only — `--no-altitude`, altitudes only — `--no-address`.

**Does my data go anywhere — to a satellite, to the internet?** No. GPS only receives, like a radio or a TV: a watch or a phone listens to the satellites' signals and works out where you are by itself. GeoPhotos collects nothing either: it has no account and no statistics, and your photos stay with you. It goes online the way any map program does: for the map, for a place search and an update check; if you asked — for the address and altitude of a point; when you paste a link to a Wikipedia article — to Wikipedia. These are public services — OpenStreetMap, Google, Open-Meteo, GitHub, Wikipedia — used by millions of sites and programs.

**How do I open photos in GeoPhotos right from Lightroom?** Add the plug-in, once: in Lightroom Classic choose *File → Plug-in Manager → Add*, paste `%LOCALAPPDATA%\Programs\GeoPhotos\resources\lightroom` into the address bar (in the zip version — the folder `resources\lightroom` next to `GeoPhotos.exe`) and choose `GeoPhotos.lrplugin`. Then choose *File → Plug-in Extras → Open in GeoPhotos*: all photos you see in the Lightroom filmstrip open, with its filter taken into account. If you need only some of them, select those first, two or more. After placing and saving, select these photos in Lightroom and choose *Metadata → Read Metadata from Files*, so that it sees the coordinates.

**I rejected photos in Lightroom (the X flag, rejected), but GeoPhotos still shows them. Why?** The flag is only in the Lightroom catalog, and GeoPhotos reads the files. Lightroom does not write the X flag alone into the file, even if *Automatically write changes into XMP* is on. Save the flags by hand, after culling and before placing the photos on the map:

1. If a filter is on, turn it off: all photos of the folder must be visible, the rejected ones too.
2. Go to the grid (G) and press Ctrl+A, then Ctrl+S. In the filmstrip only one photo is saved.
3. Open the folder in GeoPhotos again.

A folder needs this once: after that, with automatic writing on, new flags get into the files by themselves. Once the photos are placed, first read them again in Lightroom (*Metadata → Read Metadata from Files*): otherwise Ctrl+S may replace the coordinates in the files with those in the catalog.

**I came back to a folder a week later — do I start over?** No. In *Open Recent* each folder opens the way you left it: the same photos in the strip, the same current photo and the camera clock correction.

**Which keys and mouse moves are not in the menus?** Here they are; everything else works as in ordinary Windows programs.

| Keys | What they do |
| --- | --- |
| Alt+← / Alt+→ | Back and forward through the places the map has been (also the mouse side buttons) |
| Ctrl+1…9 | To the favorite place with this number |
| Digit + Enter in an empty search | To a place from the search history |
| Digit in the open *Open Recent* | Open the folder with this number |
| Ctrl+wheel, Ctrl+± or the strip edge with the mouse | Size of the thumbnails in the strip and the grid |
| Ctrl + a box on the map | Select the photos in the box, also those hidden in groups |
| Enter / Esc in a question window | The highlighted button (the one needed more often) / refusal — *No* or *Cancel* |

![Ctrl + a box on the map selects the photos, those in a group too](docs/img/box-select.webp)
