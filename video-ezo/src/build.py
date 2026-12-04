import pathlib
root = pathlib.Path(__file__).resolve().parent.parent
shared = (root/'src/shared.css').read_text(encoding='utf-8')
orb = (root/'src/orb.html').read_text(encoding='utf-8').strip()
for n in ['hook','problem','reveal','memory','agents','privacy','band','audience','endcard']:
    s = (root/f'src/{n}.html').read_text(encoding='utf-8').replace('/*SHARED*/', shared).replace('<!--ORB-->', orb)
    (root/f'compositions/{n}.html').write_text(s, encoding='utf-8')
print('built')
