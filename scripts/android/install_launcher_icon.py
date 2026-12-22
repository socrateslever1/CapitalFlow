#!/usr/bin/env python3
"""Install the approved CapitalFlow CF icon into all Android launchers."""
from io import BytesIO
from pathlib import Path
import re
import xml.etree.ElementTree as ET
import cairosvg
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / 'public/brand/capitalflow-app-icon.svg'
GLYPH = ROOT / 'public/brand/capitalflow-mark-dark.svg'
SPLASH = ROOT / 'public/brand/capitalflow-splash.svg'
RES = ROOT / 'android/app/src/main/res'
MANIFEST = ROOT / 'android/app/src/main/AndroidManifest.xml'
NAVY = '#0B3B6F'
SPLASH_BACKGROUND = '#020617'
DENSITIES = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}

# Tema sazonal do ícone de lançamento (activity-alias normal/Natal/Ano Novo).
# Mesmo desenho vetorial do logo interno (components/icons/seasonal.tsx,
# grade 240): gorro assentado sobre o F / estrela dourada com confetes.
# O teste de arquitetura trava os caminhos dos dois lados iguais.
NATAL_BADGE = """<g>
<path fill="#D92323" d="M118 72 C121 34 148 10 179 13 C205 16 221 36 224 58 C225 66 220 72 212 72 C183 62 149 62 118 72 Z"/>
<path fill="#B91C1C" d="M203 70 C204 46 195 29 179 20 C202 24 219 40 224 58 C225 66 220 72 212 72 Z"/>
<path fill="#F87171" opacity="0.9" d="M132 64 C135 36 151 18 172 14 C153 24 143 42 141 64 Z"/>
<path fill="#FFFFFF" d="M111 68 C149 56 193 55 215 64 C224 68 223 81 213 84 C175 92 137 91 117 85 C108 82 105 71 111 68 Z"/>
<path fill="#E2E8F0" d="M117 85 C137 91 175 92 213 84 C208 90 196 94 180 95 C151 97 127 93 120 89 C116 87 115 86 117 85 Z"/>
<path fill="#041E3D" opacity="0.22" d="M122 94 C154 100 190 99 208 93 C204 99 192 103 174 104 C148 105 128 101 122 94 Z"/>
<circle cx="219" cy="74" r="15" fill="#FFFFFF"/>
<path fill="#E2E8F0" d="M207 82 C212 88 222 90 229 85 C226 92 217 95 211 91 C206 88 205 85 207 82 Z"/>
<circle cx="211" cy="65" r="5.5" fill="#F1F5F9"/>
</g>"""
ANO_NOVO_BADGE = """<g>
<path fill="#041E3D" opacity="0.25" d="M168 78 L176 62 L184 78 L200 80 L188 90 L192 106 L176 97 L160 106 L164 90 L152 80 Z"/>
<path fill="#FBBF24" d="M176 30 L184.5 52 L208 54 L189.5 68.5 L196 91 L176 78 L156 91 L162.5 68.5 L144 54 L167.5 52 Z"/>
<path fill="#FDE68A" d="M176 30 L184.5 52 L208 54 L189.5 68.5 L176 60 Z"/>
<circle cx="128" cy="34" r="6" fill="#22D3EE"/>
<circle cx="216" cy="104" r="5.5" fill="#F472B6"/>
<circle cx="104" cy="58" r="5" fill="#FBBF24"/>
<rect x="52" y="40" width="18" height="6" rx="3" fill="#34D399" transform="rotate(-28 61 43)"/>
<rect x="196" y="118" width="18" height="6" rx="3" fill="#22D3EE" transform="rotate(24 205 121)"/>
<rect x="120" y="16" width="16" height="6" rx="3" fill="#F472B6" transform="rotate(18 128 19)"/>
<path fill="#FDE68A" d="M66 78 L69 86 L77 89 L69 92 L66 100 L63 92 L55 89 L63 86 Z"/>
</g>"""
# (sufixo do recurso, selo, escala do foreground adaptativo). O sazonal usa
# 0.80 (normal: 0.85) para o gorro/estrela não cortarem na máscara circular.
SEASONAL_VARIANTS = (('', '', 0.85), ('_natal', NATAL_BADGE, 0.80), ('_ano_novo', ANO_NOVO_BADGE, 0.80))

def with_badge(svg: str, badge: str) -> str:
    if not badge:
        return svg
    if svg.count('</svg>') != 1:
        raise SystemExit('Unexpected brand SVG structure for seasonal badge')
    return svg.replace('</svg>', badge + '</svg>')

def render(svg: str, size: int) -> Image.Image:
    data = cairosvg.svg2png(bytestring=svg.encode('utf-8'), output_width=size, output_height=size)
    return Image.open(BytesIO(data)).convert('RGBA')

def save_png(img: Image.Image, folder: Path, name: str):
    folder.mkdir(parents=True, exist_ok=True)
    img.save(folder / name, format='PNG', optimize=True)

def install():
    if not SOURCE.is_file() or not GLYPH.is_file() or not SPLASH.is_file() or not MANIFEST.is_file():
        raise SystemExit('Official SVG or native AndroidManifest is missing')
    full_svg = SOURCE.read_text(encoding='utf-8')
    if full_svg.count('<rect') != 1 or full_svg.count('<path') != 4:
        raise SystemExit('Unexpected official icon geometry')
    # Adaptive launcher: the white-and-emerald CF is independent of its background.
    glyph_svg = GLYPH.read_text(encoding='utf-8')
    if '<rect' in glyph_svg or '<image' in glyph_svg or glyph_svg.count('<path') != 4:
        raise SystemExit('Invalid independent brand symbol')
    splash_svg = SPLASH.read_text(encoding='utf-8')
    if '<image' in splash_svg or '<rect' in splash_svg or splash_svg.count('<path') != 4:
        raise SystemExit('Invalid independent splash vector')
    for density, scale in DENSITIES.items():
        size = round(48 * scale)
        folder = RES / f'mipmap-{density}'
        drawable_dir = RES / f'drawable-{density}'
        adaptive_size = round(108 * scale)
        for suffix, badge, fg_scale in SEASONAL_VARIANTS:
            legacy = render(with_badge(full_svg, badge), size)
            save_png(legacy, folder, f'cf_launcher{suffix}.png')
            mask = Image.new('L', (size, size), 0)
            ImageDraw.Draw(mask).ellipse((0, 0, size - 1, size - 1), fill=255)
            save_png(Image.composite(legacy, Image.new('RGBA', legacy.size), mask),
                     folder, f'cf_launcher{suffix}_round.png')
            foreground = Image.new('RGBA', (adaptive_size, adaptive_size))
            safe_size = round(adaptive_size * fg_scale)
            off = (adaptive_size - safe_size) // 2
            # Sazonal desce um pouco: gorro/estrela ficam dentro da máscara circular.
            y_off = off + (round(adaptive_size * 0.04) if badge else 0)
            foreground.alpha_composite(render(with_badge(glyph_svg, badge), safe_size), (off, y_off))
            save_png(foreground, drawable_dir, f'cf_launcher{suffix}_foreground.png')
            mono = Image.new('RGBA', foreground.size, (255, 255, 255, 0))
            mono.putalpha(foreground.getchannel('A'))
            save_png(mono, drawable_dir, f'cf_launcher{suffix}_monochrome.png')
        # Android 12+ displays an icon inside a 192dp safe circle of the 288dp canvas.
        splash_size = round(288 * scale)
        splash = render(splash_svg, splash_size)
        if splash.getbbox() is None:
            raise SystemExit('Blank splash symbol')
        save_png(splash, drawable_dir, 'cf_splash_mark.png')

    xml_dir = RES / 'mipmap-anydpi-v26'
    xml_dir.mkdir(parents=True, exist_ok=True)
    for suffix, _badge, _fg_scale in SEASONAL_VARIANTS:
        xml = f'''<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
  <background android:drawable="@drawable/cf_launcher_background" />
  <foreground android:drawable="@drawable/cf_launcher{suffix}_foreground" />
  <monochrome android:drawable="@drawable/cf_launcher{suffix}_monochrome" />
</adaptive-icon>
'''
        for name in (f'cf_launcher{suffix}.xml', f'cf_launcher{suffix}_round.xml'):
            (xml_dir / name).write_text(xml, encoding='utf-8')
    drawable_dir = RES / 'drawable'
    drawable_dir.mkdir(parents=True, exist_ok=True)
    (drawable_dir / 'cf_launcher_background.xml').write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">'
        '<gradient android:angle="315" android:startColor="#225A9D" '
        'android:centerColor="#0B3B6F" android:endColor="#102D59" />'
        '</shape>\n', encoding='utf-8'
    )
    values_dir = RES / 'values'
    values_dir.mkdir(parents=True, exist_ok=True)
    (values_dir / 'capitalflow_icon_colors.xml').write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<resources><color name="cf_icon_background">' + NAVY + '</color>'
        '<color name="cf_splash_background">' + SPLASH_BACKGROUND + '</color></resources>\n',
        encoding='utf-8'
    )
    # Capacitor ships a default Android robot vector using ic_launcher_foreground.
    # Unique cf_launcher names ensure the resource resolver cannot select it.
    if (RES / 'drawable-anydpi-v24' / 'cf_launcher_foreground.xml').exists():
        raise SystemExit('Unexpected conflicting CapitalFlow vector foreground')
    manifest = MANIFEST.read_text(encoding='utf-8')
    if manifest.count('<application') != 1:
        raise SystemExit('Unexpected generated AndroidManifest')
    for key, resource in (('icon', '@mipmap/cf_launcher'), ('roundIcon', '@mipmap/cf_launcher_round')):
        attr = f'android:{key}'
        if re.search(rf'\b{attr}="[^"]+"', manifest):
            manifest = re.sub(rf'\b{attr}="[^"]+"', f'{attr}="{resource}"', manifest, count=1)
        else:
            manifest = manifest.replace('<application', f'<application {attr}="{resource}"', 1)
    MANIFEST.write_text(manifest, encoding='utf-8')
    # Capacitor generates its launch theme anew on every CI run. Update only
    # styles derived from Theme.SplashScreen, never the application's regular theme.
    configured = 0
    for styles in sorted(RES.glob('values*/styles.xml')):
        tree = ET.parse(styles)
        changed = False
        for style in tree.getroot().findall('style'):
            items = {item.get('name'): item for item in style.findall('item')}
            if 'windowSplashScreenAnimatedIcon' not in items and 'Theme.SplashScreen' not in style.get('parent', ''):
                continue
            for name, value in (('windowSplashScreenAnimatedIcon', '@drawable/cf_splash_mark'),
                                ('windowSplashScreenBackground', '@color/cf_splash_background')):
                item = items.get(name)
                if item is None:
                    item = ET.SubElement(style, 'item', {'name': name})
                item.text = value
            if 'android:windowBackground' in items:
                items['android:windowBackground'].text = '@color/cf_splash_background'
            if 'windowSplashScreenIconBackgroundColor' in items:
                items['windowSplashScreenIconBackgroundColor'].text = '@android:color/transparent'
            changed = True
            configured += 1
        if changed:
            tree.write(styles, encoding='utf-8', xml_declaration=True)
    if configured == 0:
        raise SystemExit('Capacitor launch theme not found; cannot ship default splash')
    print('CapitalFlow CF launcher (normal/Natal/Ano Novo) and splash rendered at all 5 densities')

if __name__ == '__main__':
    install()
