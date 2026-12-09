# Tiny Earth as one HTML file, to open from the Finder (no server, no network) or to send: index.html with its modules,
# three.js (vendor/three) and the land's outlines in it. Each module becomes a blob the page makes as it opens, its imports
# pointed at the blobs of the modules it imports (made first); the modules minified (esbuild), all gzipped (base64) and
# unzipped by the page, or as they are, comments and all (--plain).
# python3 tools/bundle.py [--plain] [out.html]   (out: « Tiny Earth resources/Tiny Earth v<n> compressed|plain.html », beside
# the repo; n: its commits so far)
import base64, gzip, json, os, posixpath, re, shutil, subprocess, sys
from uncomment import tidy

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
args = [a for a in sys.argv[1:] if a != '--plain']
plain = '--plain' in sys.argv
read = lambda name: open(os.path.join(root, name), encoding='utf-8').read()
n = subprocess.run(['git', '-C', root, 'rev-list', '--count', 'HEAD'], capture_output=True, text=True).stdout.strip()
out = args[0] if args else os.path.join(os.path.dirname(root), 'Tiny Earth resources', f'Tiny Earth v{n}{" plain" if plain else " compressed"}.html')
html = read('index.html')

# the page's import map (its bare names: three, three/addons/…) and its first module
imports = json.loads(re.search(r'<script type="importmap">(.*?)</script>', html, re.S)[1])['imports']
entry = re.search(r'<script type="module" src="([^"]+)"></script>', html)[1]
def resolve(spec, at):
    if spec.startswith('.'): return posixpath.normpath(posixpath.join(posixpath.dirname(at), spec))
    for key, to in imports.items():
        if spec == key or (key.endswith('/') and spec.startswith(key)): return posixpath.normpath(to + spec[len(key):])
    sys.exit(f'{spec} (in {at}): not in the import map')

# the modules, each after those it imports: their specifiers turned to @@i@@ (i: the imported one's place)
SPEC = re.compile(r"""(\bfrom\s*|\bimport\s*\(?\s*)(['"])([^'"]+)\2""")
order, place = [], {}
def visit(path):
    if path in place: return
    place[path] = None
    src = read(path)
    if not path.endswith('.json'):
        for m in SPEC.finditer(src): visit(resolve(m[3], path))
        src = SPEC.sub(lambda m: f'{m[1]}{m[2]}@@{place[resolve(m[3], path)]}@@{m[2]}', src)
    place[path] = len(order)
    order.append((path, src))
visit(entry)

# a module minified by esbuild (brew install esbuild): local names shortened, comments gone but the licences'
def minified(src, loader='js'):
    return subprocess.run(['esbuild', '--minify', '--charset=utf8', f'--loader={loader}', '--log-level=warning'] + (['--format=esm'] if loader == 'js' else []),
                          input=src, capture_output=True, text=True, check=True).stdout
if not plain and not shutil.which('esbuild'): sys.exit('esbuild not found: brew install esbuild')
mods = [[json.dumps(json.loads(src), separators=(',', ':')) if path.endswith('.json') else src if plain else minified(src), 'json' if path.endswith('.json') else 'js'] for path, src in order]

# the loader: each module a blob, its @@i@@ the i-th blob's address; the last one (the page's own) run
make = ("const urls = [];\n"
        "for (const [code, type] of mods) urls.push(URL.createObjectURL(new Blob([code.replace(/@@(\\d+)@@/g, (_, i) => urls[i])], { type: type === 'json' ? 'application/json' : 'text/javascript' })));\n"
        "import(urls[urls.length - 1]);\n")
payload = json.dumps(mods, ensure_ascii=False).replace('</', '<\\/')
if plain:
    loader = '<script type="module">\n// (the modules, each after those it imports; their imports @@i@@: the i-th one)\nconst mods = ' + payload + ';\n' + make + '</script>'
else:
    zipped = base64.b64encode(gzip.compress(payload.encode('utf-8'), 9)).decode()
    loader = ('<script type="module">\n'
              f'const zipped = Uint8Array.from(atob("{zipped}"), (c) => c.charCodeAt(0));\n'
              "const mods = JSON.parse(await new Response(new Blob([zipped]).stream().pipeThrough(new DecompressionStream('gzip'))).text());\n"
              + make + '</script>')
html = re.sub(r'<script type="importmap">.*?</script>\n?', '', html, flags=re.S)
html = html.replace(f'<script type="module" src="{entry}"></script>', loader)
# (compressed: the page's comments gone, its style minified)
if not plain:
    html = re.sub(r'<style>(.*?)</style>', lambda m: '<style>\n' + minified(m[1], 'css') + '</style>', html, flags=re.S)
    html = tidy(re.sub(r'<!--.*?-->', '', html, flags=re.S)) + '\n'
os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
open(out, 'w', encoding='utf-8').write(html)
print(out)
print(f'{os.path.getsize(out) / 1e6:.2f} MB ({"plain" if plain else "minified, gzipped"}), {len(order)} modules', file=sys.stderr)
