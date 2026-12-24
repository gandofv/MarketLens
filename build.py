"""Bundle the offline preview without a JS build tool."""
from pathlib import Path

root = Path(__file__).resolve().parent
web = root / 'web'
html = (web/'index.html').read_text(encoding='utf8')
html = html.replace('<link rel="stylesheet" href="style.css" />', '<style>'+ (web/'style.css').read_text(encoding='utf8')+'</style>')
for file in ['sessions.js','policy.js','data.js','market.js','research.js','brief.js','desk.js','app.js']:
    html = html.replace(f'<script src="{file}"></script>', '<script>'+ (web/file).read_text(encoding='utf8').replace('</script>',r'<\/script>')+'</script>')
(root.parent/'MarketLens.html').write_text(html,encoding='utf8')
