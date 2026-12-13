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
SPLASH_BACKGROUND = '#111B30'
DENSITIES = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}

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
        legacy = render(full_svg, size)
        folder = RES / f'mipmap-{density}'
        save_png(legacy, folder, 'cf_launcher.png')
        mask = Image.new('L', (size, size), 0)
        ImageDraw.Draw(mask).ellipse((0, 0, size - 1, size - 1), fill=255)
        save_png(Image.composite(legacy, Image.new('RGBA', legacy.size), mask),
                 folder, 'cf_launcher_round.png')

        adaptive_size = round(108 * scale)
        foreground = Image.new('RGBA', (adaptive_size, adaptive_size))
        safe_size = round(adaptive_size * 0.85)
        off = (adaptive_size - safe_size) // 2
        foreground.alpha_composite(render(glyph_svg, safe_size), (off, off))
        drawable_dir = RES / f'drawable-{density}'
        save_png(foreground, drawable_dir, 'cf_launcher_foreground.png')
        mono = Image.new('RGBA', foreground.size, (255, 255, 255, 0))
        mono.putalpha(foreground.getchannel('A'))
        save_png(mono, drawable_dir, 'cf_launcher_monochrome.png')
        # Android 12+ displays an icon inside a 192dp safe circle of the 288dp canvas.
        splash_size = round(288 * scale)
        splash = render(splash_svg, splash_size)
        if splash.getbbox() is None:
            raise SystemExit('Blank splash symbol')
        save_png(splash, drawable_dir, 'cf_splash_mark.png')

    xml = '''<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
  <background android:drawable="@drawable/cf_launcher_background" />
  <foreground android:drawable="@drawable/cf_launcher_foreground" />
  <monochrome android:drawable="@drawable/cf_launcher_monochrome" />
</adaptive-icon>
'''
    xml_dir = RES / 'mipmap-anydpi-v26'
    xml_dir.mkdir(parents=True, exist_ok=True)
    for name in ('cf_launcher.xml', 'cf_launcher_round.xml'):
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
    print('CapitalFlow CF launcher and splash rendered at all 5 densities')

if __name__ == '__main__':
    install()
