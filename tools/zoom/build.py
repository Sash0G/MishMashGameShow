"""От starts.json прави слоевете за играта в media/zoom и печата редовете за questions.js.
Всеки слой е 3840 точки широк и хваща два пъти повече от предишния. Пускане: python build.py ~/Downloads"""
import sys, json, pathlib, pyvips
from concurrent.futures import ThreadPoolExecutor
D = pathlib.Path(__file__).parent; src = pathlib.Path(sys.argv[1]).expanduser(); out = D.parent.parent / 'media' / 'zoom'; out.mkdir(exist_ok=True)
P = json.loads((D / 'pictures.json').read_text()); ST = json.loads((D / 'starts.json').read_text()); L = 3840; BG = [7, 13, 34]
def build(p):
    s = ST[p['key']]; W = max(p['w'], p['h'] * 16 / 9); fx, fy = (p['w'] - W) / 2, (p['h'] - W * 9 / 16) / 2; w0 = s['w']
    ws = [L]
    while ws[-1] * 2 < W * .9: ws.append(ws[-1] * 2)
    ws.append(round(W)); im = pyvips.Image.new_from_file(str(src / p['file'])).copy_memory()
    for i, w in enumerate(ws):
        k = (w - w0) / (W - w0); x, y, h = s['x'] + (fx - s['x']) * k, s['y'] + (fy - s['y']) * k, w * 9 / 16
        # цели точки: изрязваме и допълваме с фона там, където картината свършва
        c = im.embed(-round(x), -round(y), round(w), round(h), extend='background', background=BG)
        if w != L: c = c.resize(L / c.width, vscale=2160 / c.height)
        c.webpsave(str(out / f"{p['key']}-{i}.webp"), Q=88, effort=4, strip=True)
    a = [round((s[c] - f) / (T - t), 5) for c, f, T, t in (('x', fx, W, w0), ('y', fy, W * 9 / 16, w0 * 9 / 16))]
    return f"zoom: {{ id: '{p['key']}', from: {w0:g}, w: {ws}, at: {a}, hold: {s['hold']:g}, sec: {s['dur']:g} }}"
with ThreadPoolExecutor(2) as e: print('\n'.join(e.map(build, P)))
