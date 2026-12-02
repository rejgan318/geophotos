"""Illustration 8 from the author's screen recording (Bandicam, full 4K screen, scale 250 %).

Cuts the dead time, speeds the waits, crops the two windows (GeoPhotos on the left, Chrome on the
right) and draws the keys pressed — as the drawn keycaps of the other clips.
  python -I author-clip.py <recording.mp4> <out folder>
Times are of the recording made on 2026-12-03; another take needs its own times.
"""
import subprocess
import sys
from pathlib import Path

FFMPEG = 'C:/Programs/Service/ffmpeg/bin/ffmpeg.exe'
FONT = 'C\\:/Windows/Fonts/segoeuib.ttf'

# (from, to, speed) of the recording, in order.
SEGMENTS = [
    (3.5, 6.5, 1),    # right click on the tower in Google Maps, coordinates copied
    (6.5, 10.4, 3),   # waiting
    (10.4, 12.2, 1),  # Ctrl+V (11.0) in GeoPhotos: the marker on the tower
    (12.2, 15.2, 2.5),  # a look at it
    (15.2, 17.4, 1),  # dragged away for the second way
    (17.4, 19.9, 2),  # the address of the page selected
    (19.9, 22.0, 1),  # Ctrl+C (20.4)
    (22.0, 23.3, 3),  # waiting
    (23.3, 26.3, 1),  # Ctrl+V (23.9): the marker on the tower again
]
# (time in the recording, label, where: 'left' = GeoPhotos, 'right' = Chrome). The changes of the
# picture found by frame differences; Ctrl+C has none of its own — between selecting and leaving.
KEYS = [(11.0, 'Ctrl + V', 'left'), (20.4, 'Ctrl + C', 'right'), (23.9, 'Ctrl + V', 'left')]
# A drawn key shows from a little before the press and stays about 1.5 s: to be read, not to flicker.
KEY_BEFORE, KEY_SHOW = 0.3, 1.6

# The parts of the screen kept (x from, width), the same height, without the taskbar.
LEFT, RIGHT, HEIGHT = (0, 1600), (1920, 1600), 2040


def out_time(t):
    """Time in the clip of a moment of the recording."""
    acc = 0.0
    for a, b, k in SEGMENTS:
        if t <= b:
            return acc + max(0.0, t - a) / k
        acc += (b - a) / k
    return acc


def main(src, out):
    out = Path(out)
    parts = []
    for i, (a, b, k) in enumerate(SEGMENTS):
        parts.append(f'[s{i}]trim={a}:{b},setpts=(PTS-STARTPTS)/{k}[p{i}]')
    split = f"[0:v]crop={LEFT[1]}:{HEIGHT}:{LEFT[0]}:0[l];[0:v]crop={RIGHT[1]}:{HEIGHT}:{RIGHT[0]}:0[r];[l][r]hstack,split={len(SEGMENTS)}" + ''.join(f'[s{i}]' for i in range(len(SEGMENTS)))
    concat = ''.join(f'[p{i}]' for i in range(len(SEGMENTS))) + f'concat=n={len(SEGMENTS)}:v=1,fps=30'
    # Keycaps: a dark box with the label, over the bottom left of the map of the window pressed in.
    draws = []
    for t, label, side in KEYS:
        s = out_time(t) - KEY_BEFORE
        e = s + KEY_SHOW
        x = 60 if side == 'left' else LEFT[1] + 60
        y = 1300
        en = f"enable='between(t,{s:.2f},{e:.2f})'"
        draws.append(f"drawbox=x={x}:y={y}:w=330:h=110:color=0x3a3a3a@1:t=fill:{en}")
        draws.append(f"drawbox=x={x}:y={y}:w=330:h=110:color=0x666666@1:t=3:{en}")
        draws.append(f"drawtext=fontfile='{FONT}':text='{label}':fontsize=60:fontcolor=0xeeeeee:x={x}+(330-tw)/2:y={y}+(110-th)/2:{en}")
    graph = ';'.join([split] + parts) + ';' + concat + ',' + ','.join(draws) + '[v]'
    raw = out / 'google-maps.raw.mp4'
    subprocess.run([FFMPEG, '-loglevel', 'error', '-y', '-i', src, '-filter_complex', graph, '-map', '[v]', '-an',
                    '-c:v', 'libx264', '-crf', '10', '-preset', 'fast', str(raw)], check=True)
    subprocess.run([FFMPEG, '-loglevel', 'error', '-y', '-i', str(raw), '-vf', 'scale=1120:-2:flags=lanczos',
                    '-c:v', 'libvpx-vp9', '-crf', '42', '-b:v', '0', '-row-mt', '1', '-an', str(out / 'google-maps.webm')], check=True)
    subprocess.run([FFMPEG, '-loglevel', 'error', '-y', '-i', str(raw), '-vf', 'fps=12,scale=960:-2:flags=lanczos',
                    '-c:v', 'libwebp_anim', '-quality', '55', '-compression_level', '6', '-loop', '0', str(out / 'google-maps.webp')], check=True)
    print(out / 'google-maps.webm', round(out_time(SEGMENTS[-1][1]), 1), 's')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
