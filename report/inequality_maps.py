"""Build the trilingual interactive atlas of observed consumption inequality."""

import csv
import json
from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = json.loads((ROOT / 'data/regional-gini.json').read_text(encoding='utf-8'))
INEQUALITY = json.loads((ROOT / 'data/inequality.json').read_text(encoding='utf-8'))
POVERTY = json.loads((ROOT / 'data/regional-monetary-poverty.json').read_text(encoding='utf-8'))
LEVELS = ['#e9f4ef', '#b8dccd', '#78bda8', '#368b75', '#105448']
CHANGES = ['#186954', '#9dd2be', '#e7ece8', '#e7bba4', '#a84f2b']
MISSING = '#eceeec'
COPY = {
    'fr': {
        'title': 'Cartes des inégalités au Maroc',
        'intro': 'Explorez l’indice de Gini de la consommation par région et les repères nationaux du ratio de Palma.',
        'back': 'Cartes de la pauvreté', 'chapter': 'Chapitre sur les inégalités',
        'measure': 'Indicateur', 'period': 'Année ou période', 'area': 'Territoire', 'national': 'Maroc · National',
        'instruction': 'Choisissez un territoire sur la carte ou dans la liste.',
        'gini': 'Indice de Gini', 'palma': 'Ratio de Palma', 'change': 'Variation', 'points': 'points de Gini',
        'noData': 'Aucune donnée régionale vérifiée',
        'giniNote': 'Le Gini est exprimé sur une échelle de 0 à 100. Le HCP publie un résultat commun pour Guelmim-Oued Noun, Laâyoune-Sakia El Hamra et Dakhla-Oued Ed-Dahab. Les changements sont calculés à partir des chiffres d’enquête publiés et de leurs arrondis.',
        'palmaNote': 'Le ratio de Palma compare la part de consommation des 10 % les plus aisés à celle des 40 % les moins aisés. La série vérifiée est nationale, sans valeur régionale ni observation après 2013.',
        'noPalma': 'Le ratio de Palma de la consommation n’est pas disponible pour ce territoire dans les sources vérifiées.',
        'break': 'Les périodes 1984–1998 et 2000–2013 sont séparées par une rupture de comparabilité.',
        'data': 'Voir les données', 'download': 'Télécharger les données régionales (CSV)', 'sources': 'Sources et fond de carte',
        'top': 'Part des 10 % les plus aisés', 'bottom': 'Part des 40 % les moins aisés',
        'label': 'Carte interactive des régions du Maroc',
    },
    'ar': {
        'title': 'خرائط عدم المساواة في المغرب',
        'intro': 'استكشف معامل جيني للاستهلاك حسب الجهة، والقيم الوطنية المتاحة لنسبة بالما.',
        'back': 'خرائط الفقر', 'chapter': 'فصل عدم المساواة',
        'measure': 'المؤشر', 'period': 'السنة أو الفترة', 'area': 'المجال الجغرافي', 'national': 'المغرب على المستوى الوطني',
        'instruction': 'اختر جهة من الخريطة أو القائمة.',
        'gini': 'معامل جيني', 'palma': 'نسبة بالما', 'change': 'التغير', 'points': 'نقطة في معامل جيني',
        'noData': 'لا توجد بيانات جهوية موثقة',
        'giniNote': 'يُعرض معامل جيني على مقياس من صفر إلى مئة. وتنشر المندوبية قيمة مشتركة لكلميم–واد نون والعيون–الساقية الحمراء والداخلة–وادي الذهب. وتُحسب التغيرات من القيم المسحية المنشورة بعد التقريب.',
        'palmaNote': 'تقارن نسبة بالما حصة العشرة في المئة الأعلى إنفاقاً بحصة الأربعين في المئة الأقل إنفاقاً. والسلسلة الموثقة وطنية، دون قيم جهوية أو مشاهدات بعد 2013.',
        'noPalma': 'لا تتوفر نسبة بالما للاستهلاك في هذه الجهة ضمن المصادر الموثقة.',
        'break': 'يفصل انقطاع في قابلية المقارنة بين الفترة من 1984 إلى 1998 والفترة من 2000 إلى 2013.',
        'data': 'عرض البيانات', 'download': 'تنزيل البيانات الجهوية بصيغة CSV', 'sources': 'المصادر والخريطة الأساسية',
        'top': 'حصة العشرة في المئة الأعلى إنفاقاً', 'bottom': 'حصة الأربعين في المئة الأقل إنفاقاً',
        'label': 'خريطة تفاعلية لجهات المغرب',
    },
    'en': {
        'title': 'Inequality maps of Morocco',
        'intro': 'Explore regional consumption Gini and the available national Palma benchmarks.',
        'back': 'Poverty maps', 'chapter': 'Inequality chapter',
        'measure': 'Measure', 'period': 'Year or period', 'area': 'Area', 'national': 'Morocco · National',
        'instruction': 'Choose an area on the map or from the list.',
        'gini': 'Gini index', 'palma': 'Palma ratio', 'change': 'Change', 'points': 'Gini points',
        'noData': 'No verified regional data',
        'giniNote': 'Gini is shown on a 0–100 scale. HCP publishes one combined value for Guelmim-Oued Noun, Laâyoune-Sakia El Hamra and Dakhla-Oued Ed-Dahab. Changes use the rounded survey estimates as published.',
        'palmaNote': 'Palma compares the consumption shares of the highest-spending 10% and the lowest-spending 40%. The verified series is national, with no regional values or observations after 2013.',
        'noPalma': 'The verified sources do not give a consumption Palma ratio for this area.',
        'break': 'A comparability break separates 1984–1998 from 2000–2013.',
        'data': 'View the data', 'download': 'Download regional data (CSV)', 'sources': 'Sources and boundaries',
        'top': 'Top 10% consumption share', 'bottom': 'Bottom 40% consumption share',
        'label': 'Interactive map of Moroccan regions',
    },
}


def number(value, lang, digits=1):
    return f'{value:.{digits}f}'.replace('.', ',' if lang == 'fr' else '.')


def period_values(values):
    return [*values, round(values[1] - values[0], 1), round(values[2] - values[1], 1),
            round(values[2] - values[0], 1)]


def comparison_rows():
    assert DATA['years'] == POVERTY['years']
    poverty_by_id = {row['id']: row for row in POVERTY['areas']}
    missing = [None] * len(period_values(DATA['national']))
    for region in DATA['areas']:
        poverty = poverty_by_id.pop(region['id'], None)
        yield region, period_values(region['gini']), period_values(poverty['poverty']) if poverty else missing
    for poverty in poverty_by_id.values():
        yield poverty, missing, period_values(poverty['poverty'])


def fills(values):
    return [
        *[LEVELS[sum(value >= cutoff for cutoff in (34, 37, 40, 43))] for value in values[:3]],
        *[CHANGES[0 if value <= -2 else 1 if value < 0 else 2 if value == 0 else 3 if value < 2 else 4]
          for value in values[3:]],
    ]


def render(lang, base, geography):
    copy = COPY[lang]
    names = {row['id']: row.get(lang, row['name']) for row in DATA['areas']}
    names['national'] = copy['national']
    regions = {region for row in DATA['areas'] for region in row['regions']}
    assert regions == {p['region'] for p in geography['provinces']}
    ranges = ['2001–2014', '2014–2022', '2001–2022']
    periods = [*map(str, DATA['years']), *[f'\u2066{value}\u2069' if lang == 'ar' else value for value in ranges]]
    values = {'national': period_values(DATA['national'])}
    shapes = []
    for row in DATA['areas']:
        key = row['id']
        label = escape(names[key])
        values[key] = period_values(row['gini'])
        path = ''.join(p['path'] for p in geography['provinces'] if p['region'] in row['regions'])
        color = fills(values[key])
        shapes.append(f'<g data-region="{key}" tabindex="0" role="button" aria-pressed="false" '
                      f'aria-label="{label}" data-fills="{",".join(color)}"><title>{label}</title>'
                      f'<path d="{path}" fill="{color[2]}" fill-rule="evenodd"/></g>')
    area_options = ''.join(f'<option value="{key}">{escape(names[key])}</option>' for key in values)
    gini_periods = ''.join(f'<option value="{i}"{" selected" if i == 2 else ""}>'
                           f'{escape(period if i < 3 else copy["change"] + " " + period)}</option>'
                           for i, period in enumerate(periods))
    palma = []
    for row in INEQUALITY['palma']:
        top = row['deciles'][-1]
        bottom = sum(row['deciles'][:4])
        palma.append({'year': row['year'], 'spell': row['spell'], 'top': top, 'bottom': bottom, 'ratio': top / bottom})
    palma_periods = ''.join(f'<option value="{i}"{" selected" if i == len(palma)-1 else ""}>{row["year"]}</option>'
                            for i, row in enumerate(palma))
    table_rows = ''.join(
        f'<tr><th scope="row">{escape(names[key])}</th>' +
        ''.join(f'<td><bdi>{number(val, lang)}</bdi></td>' for val in row) + '</tr>'
        for key, row in values.items())
    config = json.dumps({'copy': copy, 'names': names, 'values': values, 'periods': periods, 'palma': palma,
                         'missing': MISSING}, ensure_ascii=False).replace('<', chr(92) + 'u003c')

    def legend(colors, labels, kind, hide=False):
        items = ''.join(f'<li><span style="background:{color}" aria-hidden="true"></span><bdi>{escape(label)}</bdi></li>'
                        for color, label in zip(colors, labels))
        return f'<ul class="atlas-legend" data-legend="{kind}"{" hidden" if hide else ""}>{items}</ul>'

    styles = (legend(LEVELS, ['<34', '34–<37', '37–<40', '40–<43', '≥43'], 'levels') +
              legend(CHANGES, ['≤−2', '−2 < Δ < 0', '0', '0 < Δ < 2', '≥2'], 'changes', True) +
              legend([MISSING], [copy['noData']], 'missing', True))
    column_heads = ''.join(f'<th scope="col"><bdi dir="ltr">{period}</bdi></th>'
                           for period in (*DATA['years'], *ranges))
    return f'''<p>{escape(copy['intro'])}</p>
<div data-inequality-atlas>
<div class="inequality-controls" hidden>
  <label for="ineq-measure">{copy['measure']}<select id="ineq-measure">
    <option value="gini">{copy['gini']}</option><option value="palma">{copy['palma']}</option>
  </select></label>
  <label for="ineq-gini-year">{copy['period']}<select id="ineq-gini-year">{gini_periods}</select></label>
  <label for="ineq-palma-year" hidden>{copy['period']}<select id="ineq-palma-year">{palma_periods}</select></label>
  <label for="ineq-area">{copy['area']}<select id="ineq-area">{area_options}</select></label>
</div>
<p class="table-note">{escape(copy['instruction'])}</p>
<div class="inequality-layout">
  <div class="inequality-visual">
    <svg class="inequality-map" viewBox="0 0 {geography['width']} {geography['height']}"
         role="group" aria-label="{escape(copy['label'])}">{"".join(shapes)}</svg>
    {styles}
  </div>
  <div class="inequality-detail" aria-live="polite">
    <h2 data-area-name>{escape(copy['national'])}</h2>
    <p class="inequality-key" data-key><bdi>{number(DATA['national'][-1], lang)}</bdi></p>
    <p data-detail>{copy['gini']} · <bdi>2022</bdi></p>
    <dl data-history></dl>
  </div>
</div>
<p data-method>{escape(copy['giniNote'])}</p>
<details><summary>{copy['data']}</summary>
  <div class="table-scroll" tabindex="0"><table><thead><tr><th scope="col">{copy['gini']}</th>
  {column_heads}</tr></thead><tbody>{table_rows}</tbody></table></div>
</details>
<p><a href="{base}data/regional-gini.csv" download>{copy['download']}</a></p>
<script type="application/json" data-atlas-config>{config}</script>
</div>'''


def write_csv(path):
    with path.open('w', newline='', encoding='utf-8') as file:
        writer = csv.writer(file)
        writer.writerow(['area_id', 'area', 'area_ar', 'hcp_region_codes', 'gini_2001', 'gini_2014', 'gini_2022',
                         'change_2001_2014_points', 'change_2014_2022_points', 'change_2001_2022_points', 'source_url'])
        for row in DATA['areas']:
            writer.writerow([row['id'], row['name'], row['ar'], '|'.join(map(str, row['regions'])),
                             *period_values(row['gini']), DATA['source']])


def write_comparison_csv(path):
    periods = ['2001', '2014', '2022', 'change_2001_2014', 'change_2014_2022', 'change_2001_2022']
    with path.open('w', newline='', encoding='utf-8') as file:
        writer = csv.writer(file)
        writer.writerow(['area_id', 'area', 'area_ar', *[f'gini_{key}' for key in periods],
                         *[f'monetary_poverty_{key}' for key in periods], 'gini_source', 'poverty_source'])
        for area, gini, poverty in comparison_rows():
            writer.writerow([area['id'], area['name'], area['ar'], *gini, *poverty,
                             DATA['source'] if gini[0] is not None else '',
                             POVERTY['source'] if poverty[0] is not None else ''])
