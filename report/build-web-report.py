"""Publish the released Word editions as navigable, static GitHub Pages reports."""

from html import escape
from io import BytesIO
import json
from pathlib import Path
import subprocess
from urllib.parse import urlsplit

from docx import Document
from docx.opc.constants import RELATIONSHIP_TYPE as RT
from docx.oxml.ns import qn
from docx.text.paragraph import Paragraph
from lxml import etree
from PIL import Image
import inequality_maps


ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / 'docs'
SITE = 'https://amarh.github.io/MoroccanPoverty/'
PROJECT = 'https://github.com/amarh/MoroccanPoverty'
SITE_TEXT = json.loads((ROOT / 'site-text.json').read_text(encoding='utf-8'))
REPORT_LABELS = json.loads((ROOT / 'report/labels.json').read_text(encoding='utf-8'))
HIGHLIGHTS = json.loads((ROOT / 'report/website-highlights.json').read_text(encoding='utf-8'))
EDITIONS = {'fr': 'report/', 'ar': 'ar/report/', 'en': 'en/report/'}
MAP_EDITIONS = {lang: route.replace('report/', 'maps/') for lang, route in EDITIONS.items()}
INEQUALITY_EDITIONS = {lang: route + 'inequality/' for lang, route in MAP_EDITIONS.items()}
OFFLINE_MAP = 'assets/maps/MoroccanPoverty-maps-2014-2024.svg'
LANGUAGES = {'fr': 'Français', 'ar': 'العربية', 'en': 'English'}
SECTIONS = (
    'summary', 'introduction', 'methods', 'historical-poverty', 'monetary-poverty-and-vulnerability',
    'inequality', 'reforms-and-shocks', 'multidimensional-poverty', 'deprivation-gaps', 'conclusion',
    'timeline', 'appendix', 'glossary', 'bibliography',
)
STANDALONE_MAPS = {'rate': 'poverty-rate-2024', 'count': 'people-affected-2024'}
COPY = {
    'fr': {
        'dashboard': 'Données et graphiques', 'language': 'Langue du rapport',
        'pdf': 'Télécharger le PDF', 'word': 'Télécharger le document Word',
        'workbook': 'Classeur Excel', 'skip': 'Aller au rapport',
        'notes': 'Notes et sources', 'return': 'Revenir à l’appel de note',
        'full': 'Ouvrir la figure en pleine résolution', 'top': 'Retour en haut',
    },
    'ar': {
        'dashboard': 'البيانات والرسوم', 'language': 'لغة التقرير',
        'pdf': 'تنزيل ملف PDF', 'word': 'تنزيل ملف Word',
        'workbook': 'مصنف إكسل', 'skip': 'انتقل إلى التقرير',
        'notes': 'الهوامش والمصادر', 'return': 'العودة إلى موضع الإحالة',
        'full': 'عرض الشكل بالدقة الكاملة', 'top': 'العودة إلى الأعلى',
    },
    'en': {
        'dashboard': 'Data and charts', 'language': 'Report language',
        'pdf': 'Download PDF', 'word': 'Download Word',
        'workbook': 'Excel workbook', 'skip': 'Skip to the report',
        'notes': 'Source notes', 'return': 'Return to citation',
        'full': 'Open the full-size figure', 'top': 'Back to top',
    },
}


def link(href, text, attributes=''):
    return f'<a href="{escape(href)}"{attributes}>{escape(text)}</a>'


def links(entries):
    return '<ul>' + ''.join('<li>' + link('#' + target, title) + '</li>' for target, title in entries) + '</ul>'


def language_links(lang, base, routes):
    return ''.join(link(base + route, LANGUAGES[code],
                        f' lang="{code}" hreflang="{code}" data-language' +
                        (' aria-current="page"' if code == lang else ''))
                   for code, route in routes.items())


def note_ref(number):
    return f'<sup id="ref-{number}"><a href="#note-{number}" role="doc-noteref">{number}</a></sup>'


def inline(node, part, base):
    """Keep Word run formatting, original hyperlinks and cross-linked footnotes."""
    output = []
    for child in node:
        if child.tag == qn('w:r'):
            fragments = []
            for item in child:
                if item.tag == qn('w:t'):
                    fragments.append(escape(item.text or ''))
                elif item.tag == qn('w:br'):
                    fragments.append('<br>')
                elif item.tag == qn('w:tab'):
                    fragments.append(' ')
                elif item.tag == qn('w:footnoteReference'):
                    number = int(item.get(qn('w:id')))
                    fragments.append(note_ref(number))
            content = ''.join(fragments)
            for word, tag in (('b', 'strong'), ('i', 'em')):
                props = child.find(qn('w:rPr'))
                style = props.find(qn('w:' + word)) if props is not None else None
                if content.strip() and style is not None and style.get(qn('w:val'), '1') not in {'0', 'false', 'off'}:
                    content = f'<{tag}>{content}</{tag}>'
            output.append(content)
        elif child.tag == qn('w:hyperlink'):
            text = inline(child, part, base)
            rel_id = child.get(qn('r:id'))
            href = part.rels[rel_id].target_ref if rel_id else ''
            if href.startswith(SITE):
                href = base + href.removeprefix(SITE)
            elif urlsplit(href).scheme not in ('http', 'https'):
                href = ''
            output.append(f'<a href="{escape(href)}">{text}</a>' if href else text)
    return ''.join(output)


def body_text(p, base):
    return inline(p._p, p.part, base)


def bookmark(p):
    mark = p._p.find(qn('w:bookmarkStart'))
    return mark.get(qn('w:name')) if mark is not None else ''


def web_image(p, lang, base):
    embed, = p._p.xpath('.//a:blip')
    drawing, = p._p.xpath('.//wp:docPr')
    blob = p.part.related_parts[embed.get(qn('r:embed'))].blob
    figure_id = int(drawing.get('name').removeprefix('figure-'))
    relative = f'assets/reports/figures/{lang}/figure-{figure_id:02}.webp'
    path = DOCS / relative
    path.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(BytesIO(blob)) as image:
        # Retain the source pixels so chart labels and map legends stay crisp at full size.
        image.save(path, format='WEBP', lossless=True, method=4)
        width, height = image.size
    return figure_id, (base + relative, width, height, drawing.get('descr', ''))


def image_html(asset, high_priority=False):
    url, width, height, description = asset
    loading = 'fetchpriority="high"' if high_priority else 'loading="lazy"'
    return (f'<img src="{escape(url)}" width="{width}" height="{height}" alt="{escape(description)}" '
            f'{loading} decoding="async">')


def interactive_map(lang, kind, anchor, geography):
    copy = HIGHLIGHTS[lang]
    shapes = []
    options = []
    comparisons = [('2014', '2014'), ('2024', '2024'), ('Change', copy['mapChange'])]
    fields = [metric + period for period, _ in comparisons for metric in ('rate', 'count')]
    for province in sorted(geography['provinces'], key=lambda item: item['labels'][lang]['name'].casefold()):
        code = escape(province['code'])
        entry = province['labels'][lang]
        name = escape(entry['name'])
        colors = province['colors']
        fills = ' '.join(f'data-fill-{period.lower()}="{colors[kind + period]}"' for period, _ in comparisons)
        shapes.append(f'<g data-province="{code}"><title>{name}</title>'
                      f'<use href="#map-shape-{code}" fill="{colors[kind + "2024"]}" {fills}/></g>')
        values = ' '.join(f'data-{key.lower()}="{escape(entry[key])}"' for key in fields)
        options.append(f'<option value="{code}" {values}>{name}</option>')
    legend = ''.join(f'<li><span style="background:{color}" aria-hidden="true"></span>{escape(label)}</li>'
                     for color, label in zip(geography['legends'][kind], copy[kind]['legend']))
    change_legend = ''.join(f'<li><span style="background:{color}" aria-hidden="true"></span>{escape(label)}</li>'
                            for color, label in zip(geography['legends']['change'], copy[kind + 'ChangeLegend']))
    controls = []
    for period, label in comparisons:
        checked = ' checked' if period == '2024' else ''
        controls.append(f'<label><input type="radio" name="{anchor}-period" value="{period.lower()}"{checked}>'
                        f'<span>{escape(label)}</span></label>')
    selector = f'{anchor}-select'
    rows = []
    for period, label in comparisons:
        unit = f' <span class="map-unit">{escape(copy["mapPoints"])}</span>' if period == 'Change' else ''
        rows.append(f'<tr><th scope="row">{escape(label)}</th>'
                    f'<td><bdi data-value="rate{period.lower()}"></bdi>{unit}</td>'
                    f'<td><bdi data-value="count{period.lower()}"></bdi></td></tr>')
    return (f'<div class="interactive-map" hidden>'
            f'<fieldset class="map-period"><legend>{escape(copy["mapPeriod"])}</legend>'
            f'<div class="map-period-controls">{"".join(controls)}</div></fieldset>'
            f'<label for="{selector}">{escape(copy["selectProvince"])}</label>'
            f'<select id="{selector}"><option value="">{escape(copy["selectProvince"])}</option>{"".join(options)}</select>'
            f'<p class="map-prompt">{escape(copy["provincePrompt"])}</p>'
            f'<div class="map-canvas"><svg viewBox="0 0 {geography["width"]} {geography["height"]}" aria-hidden="true">'
            f'{"".join(shapes)}</svg>'
            f'<div class="map-values" hidden><div class="map-popover-heading"><strong class="map-area"></strong>'
            f'<button type="button" class="map-popover-close" aria-label="{escape(copy["closeMap"])}">×</button></div>'
            f'<table><thead><tr><td></td><th scope="col">{escape(copy["rateLabel"])}</th>'
            f'<th scope="col">{escape(copy["countLabel"])}</th></tr></thead><tbody>{"".join(rows)}</tbody></table>'
            f'</div></div><ul class="atlas-legend map-period-legend" data-period-legend="levels">{legend}</ul>'
            f'<div class="map-period-legend" data-period-legend="change" hidden>'
            f'<p class="map-change-period">{escape(copy["changePeriod"])}</p>'
            f'<ul class="atlas-legend">{change_legend}</ul></div>'
            f'<div class="map-announcement" role="status"></div></div>')


def map_gallery(lang, base, geography):
    copy = HIGHLIGHTS[lang]
    cards = []
    for kind, anchor in STANDALONE_MAPS.items():
        map_copy = copy[kind]
        path = f'assets/reports/maps-2024/{lang}/{anchor}.png'
        if not (DOCS / path).is_file():
            raise FileNotFoundError(f'{path}. Run node report/export-2024-maps.mjs to build the maps.')
        asset = (base + path, 1920, 1995, map_copy['subtitle'] + '. ' + map_copy['note'])
        preview = f' target="_blank" rel="noopener" data-map-preview="{escape(map_copy["title"])}"'
        open_button = link(asset[0], copy['open'] + ' (2024)', preview + ' class="button"')
        map_title = map_copy['title'].removesuffix(' · 2024')
        cards.append(
            f'<figure id="{anchor}"><figcaption><h3>{escape(map_title)}</h3></figcaption>'
            f'{interactive_map(lang, kind, anchor, geography)}'
            f'<noscript>{image_html(asset)}</noscript><div class="map-actions">'
            f'{open_button}'
            f'{link(asset[0], copy["downloadMap"] + " (2024)", " download")}</div></figure>'
        )
    paths = ''.join(f'<path id="map-shape-{p["code"]}" d="{p["path"]}" fill-rule="evenodd"/>'
                    for p in geography['provinces'])
    title = escape(copy['mapsTitle']).replace('2014–2024', '<bdi dir="ltr">2014–2024</bdi>')
    offline = link(base + OFFLINE_MAP, copy['offlineMap'], ' download')
    open_svg = link(base + OFFLINE_MAP, copy['openOfflineMap'])
    return (f'<section id="maps-2024"><h1>{title}</h1>'
            f'<p>{escape(copy["mapsSync"])}</p>'
            f'<p>{open_svg} · {offline}</p>'
            f'<div class="map-zoom" role="group" aria-label="{escape(copy["mapZoom"])}" aria-describedby="map-pan-tip" hidden>'
            f'<button type="button" data-zoom="out" aria-label="{escape(copy["mapZoomOut"])}" disabled>−</button>'
            f'<output>100%</output>'
            f'<button type="button" data-zoom="in" aria-label="{escape(copy["mapZoomIn"])}">+</button>'
            f'<button type="button" data-zoom="reset" disabled>{escape(copy["mapZoomReset"])}</button>'
            f'<p class="map-pan-tip" id="map-pan-tip">{escape(copy["mapPan"])}</p></div>'
            f'<svg class="atlas-geometry" width="0" height="0" aria-hidden="true"><defs>{paths}</defs></svg>'
            f'<div class="standalone-maps">{"".join(cards)}</div>'
            f'<dialog class="map-dialog" aria-labelledby="map-dialog-title">'
            f'<header><h3 id="map-dialog-title"></h3><form method="dialog"><button>{escape(copy["closeMap"])}</button></form></header>'
            f'<a class="map-dialog-file" target="_blank" rel="noopener">{escape(copy["open"])}</a>'
            f'<div class="map-dialog-image"></div></dialog></section>')


def table_html(table, label_id, base, plain_dates=False):
    rows = []
    for i, row in enumerate(table.rows):
        cells = []
        for j, cell in enumerate(row.cells):
            contents = '<br>'.join(body_text(p, base) for p in cell.paragraphs)
            missing = ' class="missing"' if cell.text.strip() == '—' else ''
            if plain_dates and i > 0 and j < 2:
                contents = '<bdi dir="ltr">' + contents + '</bdi>'
            if i == 0:
                cells.append(f'<th scope="col">{contents}</th>')
            elif j == 0:
                cells.append(f'<th scope="row">{contents}</th>')
            else:
                cells.append(f'<td{missing}>{contents}</td>')
        rows.append('<tr>' + ''.join(cells) + '</tr>')
    return (f'<div class="table-scroll" role="region" tabindex="0" aria-labelledby="{label_id}">'
            f'<table><thead>{rows[0]}</thead><tbody>{"".join(rows[1:])}</tbody></table></div>')


def footnotes(doc, copy, base, expected):
    part = next(rel.target_part for rel in doc.part.rels.values() if rel.reltype == RT.FOOTNOTES)
    notes = []
    ids = set()
    for note in etree.fromstring(part.blob):
        ident = int(note.get(qn('w:id')))
        if ident <= 0:
            continue
        ids.add(ident)
        text = ' '.join(inline(p, part, base).strip() for p in note.findall(qn('w:p')))
        back = link(f'#ref-{ident}', '↩', f' aria-label="{escape(copy["return"])}" role="doc-backlink"')
        notes.append(f'<li id="note-{ident}" value="{ident}">{text} {back}</li>')
    if ids != expected:
        raise ValueError('The report citations do not match the footnotes.')
    return f'<section id="notes"><h2>{escape(copy["notes"])}</h2><ol class="source-notes">{"".join(notes)}</ol></section>'


def article(doc, lang, base):
    index = {'chapters': [], 'figures': [], 'tables': []}
    fragments = []
    contents = iter(doc.iter_inner_content())
    section = None
    lead = None
    cover = []
    for block in contents:
        if not isinstance(block, Paragraph):
            if section != 'timeline':
                raise ValueError(f'Table without a caption in {section}')
            fragments.append(table_html(block, 'timeline-heading', base, plain_dates=True))
            continue
        style = block.style.style_id
        mark = bookmark(block)
        if style == 'Heading1' and mark.startswith('sec_'):
            if section:
                fragments.append('</section>')
            if section == 'summary':
                copy = HIGHLIGHTS[lang]
                map_links = ' '.join(link('../maps/#' + anchor, copy[kind]['title'].removesuffix(' · 2024'),
                                          ' id="' + anchor + '"')
                                     for kind, anchor in STANDALONE_MAPS.items())
                maps_button = link('../maps/', copy['mapsLink'], ' class="button"')
                fragments.append(f'<section id="maps-2024"><h2>{escape(copy["mapsTitle"])}</h2>'
                                 f'<div class="report-actions">{maps_button}'
                                 f'{map_links}</div></section>')
                index['chapters'].append(('maps-2024', copy['mapsTitle']))
            section = SECTIONS[int(mark.split('_')[1]) - 1]
            index['chapters'].append((section, block.text))
            fragments.append(f'<section id="{section}"><h2 id="{section}-heading">{body_text(block, base)}</h2>')
            if section == 'inequality':
                fragments.append('<p>' + link(base + INEQUALITY_EDITIONS[lang], inequality_maps.COPY[lang]['title']) + '</p>')
        elif not section:
            if style in {'Subtitle', 'Normal'} and block.text.strip() and not block._p.xpath('./w:hyperlink'):
                cover.append(block.text)
        elif style == 'Caption':
            kind, num = mark.split('_')
            anchor = kind + '-' + num
            title = body_text(block, base)
            if kind == 'figure':
                picture, notes = next(contents), next(contents)
                figure_id, asset = web_image(picture, lang, base)
                anchor = f'figure-{figure_id}'
                index['figures'].append((anchor, block.text))
                if lead is None:
                    lead = (asset, block.text)
                full = link(asset[0], COPY[lang]['full'])
                if figure_id in {11, 12}:
                    map_id = STANDALONE_MAPS['rate' if figure_id == 11 else 'count']
                    full += ' · ' + link('../maps/#' + map_id, HIGHLIGHTS[lang]['mapsLink'])
                fragments.append(f'<figure id="{anchor}"><figcaption><h3>{title}</h3></figcaption>'
                                 f'{image_html(asset)}<div class="figure-notes"><p>{body_text(notes, base)}</p>'
                                 f'<p>{full}</p></div></figure>')
            elif kind == 'table':
                index['tables'].append((anchor, block.text))
                fragments.append(f'<h3 id="{anchor}">{title}</h3>')
                fragments.append(table_html(next(contents), anchor, base))
            else:
                raise ValueError(f'Unrecognized caption bookmark {mark}')
        elif style == 'Heading2':
            anchor = ' id="regional-gini-poverty"' if section == 'inequality' else ''
            fragments.append(f'<h3{anchor}>{body_text(block, base)}</h3>')
        elif style in {'Normal', 'Small', 'SourceEntry'}:
            text = body_text(block, base)
            if text.strip():
                css = ' class="table-note"' if style == 'Small' else ''
                fragments.append(f'<p{css}>{text}</p>')
        elif style not in {'Heading1', 'IndexEntry'}:
            raise ValueError(f'Unrecognized paragraph style {style} in {section}')
    expected = [len(SECTIONS) + 1, 21, 13]
    counts = [len(items) for items in index.values()]
    if counts != expected:
        raise ValueError(f'Unexpected chapter, figure or table count for {lang}: {counts}')
    citations = {int(ref.get(qn('w:id'))) for ref in doc.element.xpath('.//w:footnoteReference')}
    fragments.extend(('</section>', footnotes(doc, COPY[lang], base, citations)))
    return '\n'.join(fragments), index, lead, cover


def write_edition(lang):
    path = EDITIONS[lang]
    base = '../' * path.count('/')
    edition_text = SITE_TEXT[lang]
    report = edition_text['report']
    copy = COPY[lang]
    labels = REPORT_LABELS[lang]
    stem = base + 'assets/reports/' + report['file']
    doc = Document(DOCS / 'assets/reports' / (report['file'] + '.docx'))
    text, index, (hero_asset, hero_caption), (subtitle, cover_line) = article(doc, lang, base)
    title = doc.core_properties.title
    title_html = escape(title).replace('1959–2025', '<bdi dir="ltr">1959–2025</bdi>')
    alternates = '\n'.join(f'<link rel="alternate" hreflang="{code}" href="{SITE}{route}">'
                           for code, route in EDITIONS.items())
    languages = language_links(lang, base, EDITIONS)
    sections = links(index['chapters'] + [('notes', copy['notes'])])
    downloads = (
        link(stem + '.pdf', copy['pdf'], ' download'),
        link(stem + '.docx', copy['word'], ' download'),
    )
    html = f'''<!doctype html>
<html lang="{lang}" dir="{'rtl' if lang == 'ar' else 'ltr'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#114e45">
<meta name="description" content="{escape(report['summary'])}">
<title>{escape(title)} | MoroccanPoverty</title>
<link rel="canonical" href="{SITE}{path}">
{alternates}
<link rel="alternate" hreflang="x-default" href="{SITE}{EDITIONS['fr']}">
<link rel="stylesheet" href="{base}style.css">
<link rel="stylesheet" href="{base}report.css?v=map-zoom">
<script src="{base}report-reader.js?v=map-zoom" defer></script>
</head>
<body id="top" class="report-reader">
<a class="skip-report" href="#summary">{escape(copy['skip'])}</a>
<header class="report-masthead">
  <div class="report-wrap report-top">
    <div class="report-brand"><a href="../"><bdi>MoroccanPoverty</bdi></a> {link('../', copy['dashboard'])}</div>
    <nav class="langs" aria-label="{escape(copy['language'])}">{languages}</nav>
  </div>
</header>
<main>
  <header class="report-cover">
    <div class="report-wrap report-cover-grid">
      <div>
        <h1 id="report-title">{title_html}</h1>
        <p class="report-subtitle">{escape(subtitle)}</p>
        <p class="report-cover-line">{escape(cover_line)}</p>
        <div class="report-actions">{link('#summary', report['read'], ' class="button"')}
          {link('../maps/', HIGHLIGHTS[lang]['mapsLink'])}{''.join(downloads)}</div>
      </div>
      <a href="#figure-1" class="report-cover-figure">{image_html(hero_asset, high_priority=True)}
        <span>{escape(hero_caption)}</span>
      </a>
    </div>
  </header>
  <div class="report-wrap report-layout">
    <aside class="report-rail" aria-label="{escape(labels['contents'])}">
      <nav class="chapter-nav" aria-label="{escape(labels['contents'])}">
        <h2>{escape(labels['contents'])}</h2>{sections}
      </nav>
      <details class="chapter-nav-mobile"><summary>{escape(labels['contents'])}</summary>
        <nav aria-label="{escape(labels['contents'])}">{sections}</nav>
      </details>
      <details class="report-index"><summary>{escape(labels['figures'])}</summary>{links(index['figures'])}</details>
      <details class="report-index"><summary>{escape(labels['tables'])}</summary>{links(index['tables'])}</details>
    </aside>
    <article class="report-text" aria-labelledby="report-title">{text}</article>
  </div>
</main>
<footer class="report-footer"><div class="report-wrap">
  {link(PROJECT, 'GitHub')}{link(base + 'assets/MoroccanPoverty.xlsx', copy['workbook'])}
  {''.join(downloads)}{link('#top', copy['top'])}
</div></footer>
</body>
</html>
'''
    output = DOCS / path / 'index.html'
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(html, encoding='utf-8', newline='\n')
    print(f'{lang}  {len(index["chapters"])} chapters, {len(index["figures"])} figures, {len(index["tables"])} appendix tables')


def write_maps_page(lang, geography):
    path = MAP_EDITIONS[lang]
    base = '../' * path.count('/')
    copy = COPY[lang]
    title = HIGHLIGHTS[lang]['mapsTitle']
    alternates = '\n'.join(f'<link rel="alternate" hreflang="{code}" href="{SITE}{route}">'
                           for code, route in MAP_EDITIONS.items())
    share_metadata = ''
    if lang == 'fr':
        share_metadata = f'''<meta property="og:type" content="website">
<meta property="og:locale" content="fr_MA">
<meta property="og:url" content="{SITE}{path}">
<meta property="og:title" content="Clique-moi pour voir la carte interactive de pauvreté du Maroc">
<meta property="og:description" content="Pauvreté multidimensionnelle par province en 2014 et en 2024. © Amar Hammouche.">
<meta property="og:image" content="{SITE}assets/maps/Taux-de-pauvrete-2024-partage.png?v=2">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Carte des taux de pauvreté multidimensionnelle par province en 2024. © Amar Hammouche.">
'''
    html = f'''<!doctype html>
<html lang="{lang}" dir="{'rtl' if lang == 'ar' else 'ltr'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#114e45">
<meta name="description" content="{escape(title)}">
{share_metadata}<title>{escape(title)} | MoroccanPoverty</title>
<link rel="canonical" href="{SITE}{path}">
{alternates}
<link rel="alternate" hreflang="x-default" href="{SITE}{MAP_EDITIONS['fr']}">
<link rel="stylesheet" href="{base}style.css">
<link rel="stylesheet" href="{base}report.css?v=map-zoom">
<script src="{base}report-reader.js?v=map-zoom" defer></script>
</head>
<body id="top" class="report-reader maps-page">
<header class="report-masthead">
  <div class="report-wrap report-top">
    <div class="report-brand"><a href="../"><bdi>MoroccanPoverty</bdi></a>
      {link('../', copy['dashboard'])}{link('../report/', SITE_TEXT[lang]['report']['read'])}</div>
    <nav class="langs" aria-label="{escape(copy['language'])}">{language_links(lang, base, MAP_EDITIONS)}</nav>
  </div>
</header>
<main class="report-wrap report-text maps-main">
  <p>{link('inequality/', inequality_maps.COPY[lang]['title'])}</p>
  {map_gallery(lang, base, geography)}
</main>
<footer class="report-footer"><div class="report-wrap">
  {link(PROJECT, 'GitHub')}{link(base + 'assets/MoroccanPoverty.xlsx', copy['workbook'])}
  {link('#top', copy['top'])}
</div></footer>
</body>
</html>
'''
    output = DOCS / path / 'index.html'
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(html, encoding='utf-8', newline='\n')


def write_inequality_page(lang, geography):
    route = INEQUALITY_EDITIONS[lang]
    base = '../' * route.count('/')
    copy = inequality_maps.COPY[lang]
    title = escape(copy['title'])
    alternates = '\n'.join(f'<link rel="alternate" hreflang="{code}" href="{SITE}{path}">'
                           for code, path in INEQUALITY_EDITIONS.items())
    source = link(inequality_maps.DATA['source'], 'HCP, Les indicateurs sociaux du Maroc, 2025, tableau 6.23')
    poverty = link(inequality_maps.POVERTY['source'], 'HCP, Les indicateurs sociaux du Maroc, 2025, tableau 6.21')
    vulnerability = link(inequality_maps.VULNERABILITY['source'], 'HCP, Les indicateurs sociaux du Maroc, 2025, tableau 6.22')
    palma = link(inequality_maps.INEQUALITY['sources']['palmaPip'][1], 'World Bank, Poverty and Inequality Platform')
    boundaries = link('https://www.geoboundaries.org/api/current/gbOpen/MAR/ADM2/', 'geoBoundaries')
    osm = link('https://www.openstreetmap.org/copyright', '© OpenStreetMap contributors')
    html = f'''<!doctype html>
<html lang="{lang}" dir="{'rtl' if lang == 'ar' else 'ltr'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="{escape(copy['intro'])}">
<title>{title} | MoroccanPoverty</title>
<link rel="canonical" href="{SITE}{route}">
{alternates}
<link rel="stylesheet" href="{base}style.css">
<link rel="stylesheet" href="{base}report.css?v=regional-vulnerability">
<script src="{base}inequality-maps.js?v=regional-vulnerability" defer></script>
</head>
<body class="report-reader maps-page">
<header class="report-masthead"><div class="report-wrap report-top">
  <div class="report-brand"><a href="{base}"><bdi>MoroccanPoverty</bdi></a>
  {link('../', copy['back'])}{link(base + EDITIONS[lang] + '#regional-gini-poverty', copy['chapter'])}</div>
  <nav class="langs" aria-label="{escape(COPY[lang]['language'])}">{language_links(lang, base, INEQUALITY_EDITIONS)}</nav>
</div></header>
<main class="report-wrap report-text maps-main">
  <h1>{title}</h1>
  {inequality_maps.render(lang, base, geography)}
  <section aria-label="{escape(copy['sources'])}">
    <h2>{escape(copy['sources'])}</h2>
    <ul><li>{source}</li><li>{poverty}</li><li>{vulnerability}</li><li>{palma}</li><li>{boundaries} · {osm}</li></ul>
  </section>
</main>
</body></html>
'''
    output = DOCS / route / 'index.html'
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(html, encoding='utf-8', newline='\n')


if __name__ == '__main__':
    geography = json.loads(subprocess.check_output(
        ['node', str(ROOT / 'report/province-map-data.mjs')], encoding='utf-8'))
    for language in EDITIONS:
        write_edition(language)
        write_maps_page(language, geography)
        write_inequality_page(language, geography)
    inequality_maps.write_csv(DOCS / 'data/regional-gini.csv')
    inequality_maps.write_comparison_csv(DOCS / 'data/regional-gini-poverty.csv')
