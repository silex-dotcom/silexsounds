"""Run before publishing: stamps the page with the current version of its style and script files,
so phones that already have an old copy fetch the new one straight away."""
import hashlib, pathlib, re
root = pathlib.Path(__file__).parent
for page in root.rglob("index.html"):
    old = page.read_text(encoding="utf-8")
    new = re.sub(r'"/(site\.css|line\.js)(?:\?v=\w+)?"', lambda m: '"/%s?v=%s"' % (m[1], hashlib.sha256((root / m[1]).read_bytes()).hexdigest()[:8]), old)
    if new != old:
        page.write_text(new, encoding="utf-8")
