"""Нарязва големите картини на парчета. Нужно: pip install "pyvips[binary]". Пускане: python tiles.py ~/Downloads"""
import sys, json, pathlib, pyvips
from concurrent.futures import ThreadPoolExecutor
D = pathlib.Path(__file__).parent; src = pathlib.Path(sys.argv[1]).expanduser()
P = [('nosht', 'Звездна нощ', 'Starry Night.jpg'),
     ('mona', 'Мона Лиза', 'Mona_Lisa,_by_Leonardo_da_Vinci,_from_C2RMF_retouched.jpg'),
     ('venera', 'Раждането на Венера', 'Birth of Venus.jpg'),
     ('gradina', 'Градината на земните удоволствия', 'Garden of Earthly Delights.jpg'),
     ('kula', 'Вавилонската кула', 'Tower of Babel.jpg')]
def cut(p):
    k, t, f = p; i = pyvips.Image.new_from_file(str(src / f), access='sequential')
    i.dzsave(str(D / 'tiles' / k), tile_size=512, overlap=0, suffix='.jpg[Q=93,subsample_mode=off]')
    return {'key': k, 'title': t, 'file': f, 'w': i.width, 'h': i.height}
with ThreadPoolExecutor(3) as e: L = list(e.map(cut, P))
(D / 'pictures.json').write_text(json.dumps(L, ensure_ascii=False, indent=1))
