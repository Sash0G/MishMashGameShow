"""Страниците за избор на начало. Пускане: python3 tools/zoom/serve.py  после http://127.0.0.1:8933/"""
import http.server, json, pathlib, threading
D = pathlib.Path(__file__).parent; F = D / 'starts.json'; lock = threading.Lock()
KEYS = {p['key'] for p in json.loads((D / 'pictures.json').read_text())}
class H(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    def __init__(s, *a): super().__init__(*a, directory=str(D))
    def log_message(s, *a): pass
    def end_headers(s):
        s.send_header('Cache-Control', 'max-age=86400' if s.path.startswith('/tiles/') else 'no-store'); super().end_headers()
    def out(s, code, o):
        b = json.dumps(o, ensure_ascii=False).encode(); s.send_response(code); s.send_header('Content-Type', 'application/json'); s.send_header('Content-Length', str(len(b))); s.end_headers(); s.wfile.write(b)
    def do_GET(s):
        p = s.path.split('?')[0]
        if p == '/starts.json' and not F.exists(): return s.out(200, {})
        if p.strip('/') in KEYS: s.path = '/index.html'
        super().do_GET()
    def do_POST(s):
        b = s.rfile.read(min(int(s.headers.get('Content-Length', 0)), 5000))
        try:
            if s.path != '/save' or s.headers.get('Content-Type') != 'application/json': raise ValueError
            o = json.loads(b); k = o['key']; v = {n: round(float(o[n]), 1) for n in ('x', 'y', 'w', 'hold', 'dur')}
            if k not in KEYS: raise ValueError
        except (ValueError, KeyError, TypeError): return s.out(400, {'ok': False})
        with lock:
            a = json.loads(F.read_text()) if F.exists() else {}; a[k] = v; F.write_text(json.dumps(a, indent=1))
        s.out(200, {'ok': True})
http.server.ThreadingHTTPServer(('127.0.0.1', 8933), H).serve_forever()
