"""Build the trilingual interactive atlas of observed consumption inequality."""

import csv
import json
from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = json.loads((ROOT / 'data/regional-gini.json').read_text(encoding='utf-8'))
INEQUALITY = json.loads((ROOT / 'data/inequality.json').read_text(encoding='utf-8'))
POVERTY = json.loads((ROOT / 'data/regional-monetary-poverty.json').read_text(encoding='utf-8'))
VULNERABILITY = json.loads((ROOT / 'data/regional-monetary-vulnerability.json').read_text(encoding='utf-8'))
MONETARY = json.loads((ROOT / 'data/poverty.json').read_text(encoding='utf-8'))
LEVELS = ['#e9f4ef', '#b8dccd', '#78bda8', '#368b75', '#105448']
CHANGES = ['#186954', '#9dd2be', '#e7ece8', '#e7bba4', '#a84f2b']
MISSING = '#eceeec'
SCALES = {'gini': ((34, 37, 40, 43), 2), 'poverty': ((2, 5, 10, 20), 10),
          'vulnerability': ((5, 10, 15, 25), 10)}
COPY = {
    'fr': {
        'title': 'Cartes de la pauvreté et des inégalités au Maroc',
        'intro': 'Comparez la pauvreté monétaire, la vulnérabilité et l’indice de Gini par région en 2001, 2014 et 2022. Consultez aussi les repères nationaux du ratio de Palma.',
        'back': 'Cartes de la pauvreté', 'chapter': 'Chapitre sur les inégalités',
        'measure': 'Indicateur', 'period': 'Année ou période', 'area': 'Territoire', 'national': 'Maroc · National',
        'instruction': 'Choisissez un territoire sur la carte ou dans la liste.',
        'gini': 'Indice de Gini', 'palma': 'Ratio de Palma', 'change': 'Variation', 'points': 'points de Gini',
        'poverty': 'Pauvreté monétaire', 'pp': 'points de pourcentage',
        'vulnerability': 'Vulnérabilité monétaire',
        'comparisonHeads': ['Période', 'Gini', 'Pauvreté', 'Vulnérabilité'],
        'vulnerabilityNote': 'Le taux de vulnérabilité mesure la part de la population au-dessus du seuil de pauvreté, avec une dépense par personne allant jusqu’à 1,5 fois ce seuil. Le HCP publie des taux distincts pour les trois régions du Sud, dont le Gini est publié pour l’ensemble.',
        'comparisonNote': 'Les variations sont en points de Gini ou en points de pourcentage. Un tiret signale une valeur manquante.',
        'povertyNote': 'Le taux de pauvreté mesure la part de la population sous le seuil monétaire national applicable. Le HCP publie un taux distinct pour chacune des trois régions du Sud, dont le Gini est publié uniquement pour l’ensemble. Un tiret signale une valeur non disponible.',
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
        'title': 'خرائط الفقر وعدم المساواة في المغرب',
        'intro': 'قارن الفقر النقدي والهشاشة ومعامل جيني حسب الجهة في 2001 و2014 و2022، واطّلع على القيم الوطنية لنسبة بالما.',
        'back': 'خرائط الفقر', 'chapter': 'فصل عدم المساواة',
        'measure': 'المؤشر', 'period': 'السنة أو الفترة', 'area': 'المجال الجغرافي', 'national': 'المغرب على المستوى الوطني',
        'instruction': 'اختر جهة من الخريطة أو القائمة.',
        'gini': 'معامل جيني', 'palma': 'نسبة بالما', 'change': 'التغير', 'points': 'نقطة في معامل جيني',
        'poverty': 'الفقر النقدي', 'pp': 'نقطة مئوية',
        'vulnerability': 'الهشاشة النقدية',
        'comparisonHeads': ['الفترة', 'جيني', 'الفقر', 'الهشاشة'],
        'vulnerabilityNote': 'يقيس معدل الهشاشة نسبة السكان الذين يفوق إنفاق الفرد لديهم عتبة الفقر ولا يتجاوز مرة ونصف تلك العتبة. وتنشر المندوبية معدلات الهشاشة للجهات الجنوبية الثلاث كلٌّ على حدة، بينما تنشر معامل جيني لها مجتمعة.',
        'comparisonNote': 'يُقاس التغير بنقاط جيني أو بالنقاط المئوية. وتشير الشرطة إلى غياب القيمة.',
        'povertyNote': 'يقيس معدل الفقر نسبة السكان دون عتبة الفقر النقدي المعتمدة. وتنشر المندوبية معدل الفقر لكل جهة من الجهات الجنوبية الثلاث، بينما تنشر معامل جيني لها مجتمعة. وتشير الشرطة إلى غياب البيانات.',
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
        'title': 'Poverty and inequality maps of Morocco',
        'intro': 'Compare regional monetary poverty, vulnerability and consumption Gini in 2001, 2014 and 2022. Explore the national Palma benchmarks.',
        'back': 'Poverty maps', 'chapter': 'Inequality chapter',
        'measure': 'Measure', 'period': 'Year or period', 'area': 'Area', 'national': 'Morocco · National',
        'instruction': 'Choose an area on the map or from the list.',
        'gini': 'Gini index', 'palma': 'Palma ratio', 'change': 'Change', 'points': 'Gini points',
        'poverty': 'Monetary poverty', 'pp': 'percentage points',
        'vulnerability': 'Monetary vulnerability',
        'comparisonHeads': ['Period', 'Gini', 'Poverty', 'Vulnerability'],
        'vulnerabilityNote': 'The vulnerability rate is the share of people whose spending is above the poverty line and up to 1.5 times that line. HCP publishes separate vulnerability rates for the three southern regions and one Gini estimate for them combined.',
        'comparisonNote': 'Changes are in Gini points or percentage points. A dash marks an unavailable value.',
        'povertyNote': 'The poverty rate is the share of people below the applicable national monetary poverty line. HCP publishes separate poverty rates for the three southern regions and one Gini estimate for them combined. A dash marks an unavailable value.',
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
    changes = [round(values[end] - values[start], 1)
               if values[start] is not None and values[end] is not None else None
               for start, end in ((0, 1), (1, 2), (0, 2))]
    return [*values, *changes]


def national_periods(series):
    national = {row[0]: row[1] for row in MONETARY[series]}
    return period_values([national[year] for year in DATA['years']])


def regional_vulnerability(key):
    return period_values(VULNERABILITY['areas'].get(key, [None, None, None]))


def comparison_rows():
    assert DATA['years'] == POVERTY['years'] == VULNERABILITY['years']
    poverty_by_id = {row['id']: row for row in POVERTY['areas']}
    assert set(poverty_by_id) == set(VULNERABILITY['areas'])
    missing = [None] * len(period_values(DATA['national']))
    for region in DATA['areas']:
        poverty = poverty_by_id.pop(region['id'], None)
        yield region, period_values(region['gini']), period_values(poverty['poverty']) if poverty else missing
    for poverty in poverty_by_id.values():
        yield poverty, missing, period_values(poverty['poverty'])


def fills(values, level_breaks, change_break):
    colors = [MISSING if value is None else LEVELS[sum(value >= cutoff for cutoff in level_breaks)]
              for value in values[:3]]
    for value in values[3:]:
        if value is None:
            colors.append(MISSING)
        else:
            band = 0 if value <= -change_break else 1 if value < 0 else 2 if value == 0 else 3 if value < change_break else 4
            colors.append(CHANGES[band])
    return colors


def render(lang, base, geography):
    copy = COPY[lang]
    rows = list(comparison_rows())
    names = {'national': copy['national'], **{row['id']: row.get(lang, row['name']) for row, _, _ in rows}}
    geometry = {region: ''.join(p['path'] for p in geography['provinces'] if p['region'] == region)
                for region in sorted({p['region'] for p in geography['provinces']})}
    assert set(geometry) == {int(row['id']) for row in POVERTY['areas']}
    grouped = next(row['regions'] for row in DATA['areas'] if row['id'] == 'south')
    ranges = ['2001–2014', '2014–2022', '2001–2022']
    periods = [*map(str, DATA['years']), *[f'\u2066{value}\u2069' if lang == 'ar' else value for value in ranges]]
    benchmarks = {'gini': {'national': period_values(DATA['national'])},
                  'poverty': {'national': national_periods('monetary')},
                  'vulnerability': {'national': national_periods('monetaryVulnerability')}}
    shapes = []
    defs = ''.join(f'<path id="ineq-shape-{region}" d="{path}" fill-rule="evenodd"/>' for region, path in geometry.items())
    for row, gini, poverty in rows:
        key = row['id']
        label = escape(names[key])
        for measure, values in zip(benchmarks, (gini, poverty, regional_vulnerability(key))):
            benchmarks[measure][key] = values
        layer = 'group' if key == 'south' else 'split' if int(key) in grouped else 'all'
        paths = ''.join(f'<use href="#ineq-shape-{region}"/>' for region in (grouped if key == 'south' else [int(key)]))
        colors = {measure: fills(benchmarks[measure][key], *scale) for measure, scale in SCALES.items()}
        attributes = ' '.join(f'data-{measure}-fills="{",".join(color)}"' for measure, color in colors.items())
        shapes.append(f'<g data-region="{key}" tabindex="0" role="button" aria-pressed="false" '
                      f'aria-label="{label}" data-layer="{layer}" {attributes} fill="{colors["gini"][2]}"'
                      f'{" hidden" if layer == "split" else ""}><title>{label}</title>{paths}</g>')
    area_options = ''.join(f'<option value="{key}">{escape(name)}</option>' for key, name in names.items())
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
    config = json.dumps({'copy': copy, 'names': names, 'benchmarks': benchmarks,
                         'periods': periods, 'palma': palma,
                         'missing': MISSING}, ensure_ascii=False).replace('<', chr(92) + 'u003c')

    def legend(colors, labels, kind, hide=False):
        items = ''.join(f'<li><span style="background:{color}" aria-hidden="true"></span><bdi>{escape(label)}</bdi></li>'
                        for color, label in zip(colors, labels))
        return f'<ul class="atlas-legend" data-legend="{kind}"{" hidden" if hide else ""}>{items}</ul>'

    styles = []
    for measure, (bounds, cutoff) in SCALES.items():
        unit = '' if measure == 'gini' else '%'
        levels = [f'<{bounds[0]}{unit}', *[f'{low}–<{high}{unit}' for low, high in zip(bounds, bounds[1:])],
                  f'≥{bounds[-1]}{unit}']
        changes = [f'≤−{cutoff}', f'−{cutoff} < Δ < 0', '0', f'0 < Δ < {cutoff}', f'≥{cutoff}']
        styles.append(legend(LEVELS, levels, f'{measure}-levels', measure != 'gini'))
        styles.append(legend(CHANGES, changes, f'{measure}-changes', True))
    styles.append(legend([MISSING], [copy['noData']], 'missing', True))
    column_heads = ''.join(f'<th scope="col"><bdi dir="ltr">{period}</bdi></th>'
                           for period in (*DATA['years'], *ranges))

    def data_table(label, values):
        rows = ''.join(
            f'<tr><th scope="row">{escape(names[key])}</th>' +
            ''.join(f'<td><bdi>{number(value, lang) if value is not None else "—"}</bdi></td>' for value in row)
            + '</tr>' for key, row in values.items())
        return (f'<div class="table-scroll" tabindex="0"><table><thead><tr><th scope="col">{label}</th>'
                f'{column_heads}</tr></thead><tbody>{rows}</tbody></table></div>')

    comparison_heads = ''.join(f'<th scope="col">{label}</th>' for label in copy['comparisonHeads'])
    tables = '\n'.join(data_table(copy[measure] + (' (%)' if measure != 'gini' else ''), values)
                       for measure, values in benchmarks.items())

    return f'''<p>{escape(copy['intro'])}</p>
<div data-inequality-atlas>
<div class="inequality-controls" hidden>
  <label for="ineq-measure">{copy['measure']}<select id="ineq-measure">
    <option value="gini">{copy['gini']}</option><option value="poverty">{copy['poverty']}</option>
    <option value="vulnerability">{copy['vulnerability']}</option>
    <option value="palma">{copy['palma']}</option>
  </select></label>
  <label for="ineq-gini-year">{copy['period']}<select id="ineq-gini-year">{gini_periods}</select></label>
  <label for="ineq-palma-year" hidden>{copy['period']}<select id="ineq-palma-year">{palma_periods}</select></label>
  <label for="ineq-area">{copy['area']}<select id="ineq-area">{area_options}</select></label>
</div>
<p class="table-note">{escape(copy['instruction'])}</p>
<div class="inequality-layout">
  <div class="inequality-visual">
    <svg class="inequality-map" viewBox="0 0 {geography['width']} {geography['height']}"
         role="group" aria-label="{escape(copy['label'])}"><defs>{defs}</defs>{"".join(shapes)}</svg>
    {"".join(styles)}
  </div>
  <div class="inequality-detail" aria-live="polite">
    <h2 data-area-name>{escape(copy['national'])}</h2>
    <p class="inequality-key" data-key><bdi>{number(DATA['national'][-1], lang)}</bdi></p>
    <p data-detail>{copy['gini']} · <bdi>2022</bdi></p>
    <div class="inequality-comparison" data-comparison hidden>
      <table><thead><tr>{comparison_heads}</tr></thead><tbody></tbody></table>
      <p class="table-note">{copy['comparisonNote']}</p>
    </div>
    <dl data-history hidden></dl>
  </div>
</div>
<p data-method>{escape(copy['giniNote'])}</p>
<details><summary>{copy['data']}</summary>
  {tables}
</details>
<p><a href="{base}data/regional-gini-poverty.csv" download>{copy['download']}</a></p>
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
                         *[f'monetary_poverty_{key}' for key in periods], 'gini_source', 'poverty_source',
                         *[f'monetary_vulnerability_{key}' for key in periods], 'vulnerability_source'])
        for area, gini, poverty in comparison_rows():
            vulnerability = regional_vulnerability(area['id'])
            writer.writerow([area['id'], area['name'], area['ar'], *gini, *poverty,
                             DATA['source'] if gini[0] is not None else '',
                             POVERTY['source'] if poverty[0] is not None else '',
                             *vulnerability, VULNERABILITY['source'] if any(value is not None for value in vulnerability) else ''])
