"""Real mouse and keyboard for the illustration recordings (tz.md, 9.3 "Иллюстрации").

Reads commands from stdin, one per line, answers "ok" after each:
  move X Y MS      — glide to the physical screen point in MS milliseconds (eased)
  down / up        — left button; rdown / rup — right button
  key NAME down|up — shift, ctrl, alt, space or a letter
  wheel N          — N notches of the wheel, up (zoom in) if positive
  front            — bring the GeoPhotos window to the front (keys go only to it)
  wait MS
Real input, not page events: a drag from the strip is a drag of Windows, with its picture and cursor.
"""
import ctypes, sys, time
from ctypes import wintypes

ctypes.windll.shcore.SetProcessDpiAwareness(2)
sys.stdout.reconfigure(encoding="utf-8")
user32 = ctypes.windll.user32
W, H = user32.GetSystemMetrics(0), user32.GetSystemMetrics(1)

class MOUSEINPUT(ctypes.Structure):
    _fields_ = [('dx', wintypes.LONG), ('dy', wintypes.LONG), ('mouseData', wintypes.DWORD),
                ('dwFlags', wintypes.DWORD), ('time', wintypes.DWORD), ('dwExtraInfo', ctypes.c_size_t)]
class KEYBDINPUT(ctypes.Structure):
    _fields_ = [('wVk', wintypes.WORD), ('wScan', wintypes.WORD), ('dwFlags', wintypes.DWORD),
                ('time', wintypes.DWORD), ('dwExtraInfo', ctypes.c_size_t)]
class _U(ctypes.Union):
    _fields_ = [('mi', MOUSEINPUT), ('ki', KEYBDINPUT), ('pad', ctypes.c_byte * 32)]
class INPUT(ctypes.Structure):
    _fields_ = [('type', wintypes.DWORD), ('u', _U)]

MOVE, ABS, LDOWN, LUP, RDOWN, RUP, KEYUP = 0x1, 0x8000, 0x2, 0x4, 0x8, 0x10, 0x2
VK = {'shift': 0x10, 'ctrl': 0x11, 'alt': 0x12, 'space': 0x20, 'enter': 0x0D, 'esc': 0x1B}

def send(inp):
    user32.SendInput(1, ctypes.byref(inp), ctypes.sizeof(INPUT))

def mouse(flags, x=0, y=0):
    i = INPUT(type=0)
    i.u.mi = MOUSEINPUT(int(x * 65535 / (W - 1)), int(y * 65535 / (H - 1)), 0, flags | MOVE | ABS, 0, 0)
    send(i)

def pos():
    p = wintypes.POINT(); user32.GetCursorPos(ctypes.byref(p)); return p.x, p.y

def glide(x, y, ms):
    x0, y0 = pos()
    steps = max(1, int(ms / 8))
    t0 = time.perf_counter()
    for k in range(1, steps + 1):
        s = k / steps
        e = s * s * (3 - 2 * s)
        mouse(0, x0 + (x - x0) * e, y0 + (y - y0) * e)
        while time.perf_counter() - t0 < ms / 1000 * s:
            time.sleep(0.001)

for line in sys.stdin:
    a = line.split()
    if not a: continue
    if a[0] == 'move': glide(float(a[1]), float(a[2]), float(a[3]))
    elif a[0] == 'down': mouse(LDOWN, *pos())
    elif a[0] == 'up': mouse(LUP, *pos())
    elif a[0] == 'rdown': mouse(RDOWN, *pos())
    elif a[0] == 'rup': mouse(RUP, *pos())
    elif a[0] == 'key':
        # Keys go only to GeoPhotos: never typed into another window.
        fg = user32.GetForegroundWindow()
        buf = ctypes.create_unicode_buffer(256)
        user32.GetWindowTextW(user32.GetAncestor(fg, 3), buf, 256)  # GA_ROOTOWNER
        if 'GeoPhotos' not in buf.value:
            cls = ctypes.create_unicode_buffer(256)
            user32.GetClassNameW(fg, cls, 256)
            print(f'error: not GeoPhotos in front: "{buf.value}" {cls.value}', flush=True)
            continue
        vk = VK.get(a[1]) or ord(a[1].upper())
        # The scan code too: the page tells keys by it (KeyboardEvent.code), not by the virtual key.
        i = INPUT(type=1); i.u.ki = KEYBDINPUT(vk, user32.MapVirtualKeyW(vk, 0), KEYUP if a[2] == 'up' else 0, 0, 0); send(i)
    elif a[0] == 'wheel':
        n = abs(int(a[1]))
        for k in range(n):
            i = INPUT(type=0); i.u.mi = MOUSEINPUT(0, 0, 120 if int(a[1]) > 0 else -120 & 0xFFFFFFFF, 0x0800, 0, 0); send(i)
            if k < n - 1: time.sleep(0.25)
    elif a[0] == 'fg':
        fg = user32.GetForegroundWindow(); buf = ctypes.create_unicode_buffer(256); cls = ctypes.create_unicode_buffer(256)
        user32.GetWindowTextW(user32.GetAncestor(fg, 3), buf, 256); user32.GetClassNameW(fg, cls, 256)
        print(f'ok fg "{buf.value}" {cls.value}', flush=True)
        continue
    elif a[0] == 'front':
        found = []
        def each(h, _):
            buf = ctypes.create_unicode_buffer(256)
            user32.GetWindowTextW(h, buf, 256)
            if user32.IsWindowVisible(h) and buf.value.endswith('GeoPhotos'):
                found.append(h)
            return True
        user32.EnumWindows(ctypes.WINFUNCTYPE(ctypes.c_bool, wintypes.HWND, wintypes.LPARAM)(each), 0)
        if not found:
            print('error: no GeoPhotos window', flush=True)
            continue
        user32.SetForegroundWindow(found[0])
        time.sleep(0.05)
    elif a[0] == 'english':
        # The English layout in the window in front (GeoPhotos) only: the program reads some
        # shortcuts by the letter (Ctrl+A), and the recordings show them as in English Windows.
        hkl = user32.LoadKeyboardLayoutW('00000409', 1)
        user32.PostMessageW(user32.GetForegroundWindow(), 0x0050, 0, hkl)
        time.sleep(0.2)
    elif a[0] == 'char':
        # A character as itself, whatever the keyboard layout (KEYEVENTF_UNICODE).
        ch = ' ' if a[1] == 'space' else a[1]
        for flags in (0x4, 0x4 | KEYUP):
            i = INPUT(type=1); i.u.ki = KEYBDINPUT(0, ord(ch), flags, 0, 0); send(i)
    elif a[0] == 'wait': time.sleep(float(a[1]) / 1000)
    print('ok', flush=True)
