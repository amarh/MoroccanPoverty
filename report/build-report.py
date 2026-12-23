"""Build the three MoroccanPoverty Word editions from project data and captured figures."""

import csv
import json
import re
from pathlib import Path

from docx import Document
from docx.enum.style import WD_STYLE_TYPE
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_TAB_ALIGNMENT, WD_TAB_LEADER
from docx.opc.constants import RELATIONSHIP_TYPE as RT
from docx.opc.packuri import PackURI
from docx.opc.part import Part
from docx.oxml import OxmlElement
from docx.oxml.ns import nsmap, qn
from docx.shared import Cm, Inches, Pt, RGBColor
from lxml import etree
from PIL import Image
import inequality_maps

ROOT = Path(__file__).resolve().parents[1]
CONTENT = ROOT / 'report'
FIGURES = ROOT / '.report-build'
OUTPUT = ROOT / 'docs' / 'assets' / 'reports'
SITE = 'https://amarh.github.io/MoroccanPoverty/'
DATA = json.loads((ROOT / 'data/poverty.json').read_text(encoding='utf-8'))
COPY = json.loads((ROOT / 'site-text.json').read_text(encoding='utf-8'))
TIMELINE = json.loads((ROOT / 'data/timeline.json').read_text(encoding='utf-8'))
INEQUALITY = json.loads((ROOT / 'data/inequality.json').read_text(encoding='utf-8'))
STEMS = {'en': 'Poverty-in-Morocco-1959-2025-EN',
         'fr': 'Pauvrete-au-Maroc-1959-2025-FR',
         'ar': 'Poverty-in-Morocco-1959-2025-AR'}
SOURCES = dict(DATA['sources'])
SOURCES.update(INEQUALITY['sources'])
SOURCES.update({
    'site': ('MoroccanPoverty, workbook and chart data', SITE),
    'methods': ('MoroccanPoverty, sources and coverage', 'https://github.com/amarh/MoroccanPoverty/blob/main/methodology.md'),
    'events': ('MoroccanPoverty, event dates and linked sources', SITE + 'en/#reforms-and-shocks'),
    'eventdata': ('MoroccanPoverty, event comparison data', SITE + 'data/event-comparisons.csv'),
    'sdg': ('United Nations, Sustainable Development Goal 1', 'https://sdgs.un.org/goals/goal1'),
    'sdg10': ('United Nations, Sustainable Development Goal 10', 'https://sdgs.un.org/goals/goal10'),
    'regionalGini': ('HCP, Les indicateurs sociaux du Maroc, 2025, tableau 6.23', inequality_maps.DATA['source']),
    'regionalPoverty': ('HCP, Les indicateurs sociaux du Maroc, 2025, tableau 6.21', inequality_maps.POVERTY['source']),
    'povertyThresholds': ('HCP, Les indicateurs sociaux du Maroc, 2025, tableau 6.15', 'https://www.hcp.ma/file/244142/#page=255'),
    'povertyDefinitions': ('HCP, Concepts et définitions – Pauvreté et vulnérabilité', 'https://www.hcp.ma/Concepts-et-definitions-Pauvrete-et-vulnerabilite_a3218.html'),
    'counts': ('HCP, Les indicateurs sociaux du Maroc, 2025, table 6.17', 'https://www.hcp.ma/file/244142/#page=256'),
    'atlas': ('HCP, Cartographie de la pauvreté multidimensionnelle, 2025', 'https://www.hcp.ma/Synthese-Cartographie-de-la-pauvrete-multidimensionnelle-paysage-territorial-et-dynamique-Mai-2025_a4103.html'),
    'atlas_data': ('HCP, Données de la cartographie, 2014 et 2024', 'https://www.hcp.ma/file/245096/'),
    'pop2014': ('HCP, Population légale, RGPH 2014', 'https://www.hcp.ma/attachment/2235511/'),
    'pop2024': ('HCP, Population légale, RGPH 2024', 'https://www.hcp.ma/file/242341/'),
    'joint_report': ('HCP and World Bank, Pauvreté et prospérité partagée au Maroc, fig. 22', 'https://www.hcp.ma/file/231436/#page=22'),
    'geometry': ('geoBoundaries, MAR ADM2 geometry', 'https://www.geoboundaries.org/api/current/gbOpen/MAR/ADM2/'),
    'osm': ('© OpenStreetMap contributors, ODbL', 'https://www.openstreetmap.org/copyright'),
})
REFERENCES = {
    'project': ['site', 'methods'], 'policy': ['events', 'eventdata'],
    'international': ['sdg', 'pip', 'wbNowcast'],
    'archive': ['rabat1954', 'surveyHistory', 'historicalDepf', 'historicalRelative', 'historicalBank', 'surveyScope'],
    'profiles': ['profileUpper', 'depfRetrospective', 'map1994Method'],
    'monetary': ['monetaryVulnerability', 'counts', 'incomeSurvey', 'living'],
    'panel': ['ondhPanel', 'sdg2020'], 'census': ['atlas', 'atlas_data'],
    'population': ['pop2014', 'pop2024'], 'joint': ['joint_report'],
    'mpi_history': ['surveyMpi', 'legacyCensusMpi'], 'regions': ['regions', 'census'],
    'gini': ['giniJoint', 'giniIndicators', 'giniRecent'],
    'palma': ['palmaPip', 'palmaDefinition'], 'distribution': ['sdg10'],
    'regional_inequality': ['regionalGini', 'regionalPoverty'],
    'poverty_definitions': ['povertyDefinitions', 'povertyThresholds', 'monetaryVulnerability'],
}
FIGURE_LINKS = {
    'comparison': 'comparison', 'archives': 'archives', 'oldprofiles': 'surveys-1984-2000',
    'monetary': 'poverty-2000-2025', 'vulnerability': 'monetary-poverty-vulnerability',
    'international': 'poverty-2000-2025', 'changes': 'event-change-chart', 'ranking': 'event-coverage-ranking',
    'censusHistory': 'poverty-2000-2025', 'regional': 'poverty-2000-2025',
    'rates': 'province-poverty', 'counts': 'province-poverty', 'persistence': 'province-poverty',
    'dimensions': 'province-deprivations', 'deprivation': 'province-deprivations',
    'residenceEducation': 'province-residence-gaps', 'residenceHealth': 'province-residence-gaps',
    'residenceLiving': 'province-residence-gaps', 'drivers': 'gap-driver-maps',
    'gini': 'report/#figure-20', 'palma': 'report/#figure-21',
}
FIGURE_ASSETS = {key: index for index, key in enumerate(FIGURE_LINKS, 1)}


def csv_rows(name):
    with (ROOT / 'docs/data' / (name + '.csv')).open(encoding='utf-8-sig', newline='') as file:
        return list(csv.DictReader(file))


def place_name(value):
    return re.sub(r"^(Province|Préfecture) (de |d')", '', value)


def element(tag, **attrs):
    node = OxmlElement('w:' + tag)
    for name, value in attrs.items():
        node.set(qn('w:' + name), str(value))
    return node


def hyperlink(parent, owner, label, url=None, anchor=None):
    node = element('hyperlink', **({'anchor': anchor} if anchor else {}))
    if url:
        node.set(qn('r:id'), owner.relate_to(url, RT.HYPERLINK, is_external=True))
    run = element('r')
    if url:
        properties = element('rPr')
        properties.append(element('color', val='1D6158'))
        properties.append(element('u', val='single'))
        run.append(properties)
    text = element('t')
    text.text = label
    run.append(text)
    node.append(run)
    parent.append(node)


def field(p, code, cache='1'):
    p._p.append(element('fldSimple', instr=code))
    p._p[-1].append(element('r'))
    text = element('t')
    text.text = cache
    p._p[-1][-1].append(text)


class Footnotes:
    def __init__(self, doc, rtl):
        self.root = OxmlElement('w:footnotes', nsdecls={'w': nsmap['w'], 'r': nsmap['r']})
        self.part = Part(PackURI('/word/footnotes.xml'),
                         'application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml',
                         b'', doc.part.package)
        doc.part.relate_to(self.part, RT.FOOTNOTES)
        self.id = 0
        self.rtl = rtl
        for ident, kind in [(-1, 'separator'), (0, 'continuationSeparator')]:
            note = element('footnote', id=ident, type=kind)
            p, r = element('p'), element('r')
            r.append(element(kind))
            p.append(r)
            note.append(p)
            self.root.append(note)

    def add(self, p, keys):
        self.id += 1
        mark = p.add_run()
        mark.font.superscript = True
        mark._r.append(element('footnoteReference', id=self.id))
        note = element('footnote', id=self.id)
        paragraph = element('p')
        props = element('pPr')
        props.append(element('pStyle', val='FootnoteText'))
        if self.rtl:
            props.append(element('bidi'))
        paragraph.append(props)
        run = element('r')
        style = element('rPr')
        style.append(element('vertAlign', val='superscript'))
        run.append(style)
        run.append(element('footnoteRef'))
        paragraph.append(run)
        for index, key in enumerate(dict.fromkeys(keys)):
            run = element('r')
            text = element('t')
            text.set(qn('xml:space'), 'preserve')
            text.text = ' ' if index == 0 else '. '
            run.append(text)
            paragraph.append(run)
            hyperlink(paragraph, self.part, *SOURCES[key])
        note.append(paragraph)
        self.root.append(note)

    def finish(self):
        self.part._blob = etree.tostring(self.root, encoding='UTF-8', xml_declaration=True, standalone=True)


def style_doc(doc, lang):
    rtl = lang == 'ar'
    section = doc.sections[0]
    section.page_width, section.page_height = Cm(21), Cm(29.7)
    section.top_margin = section.bottom_margin = Cm(2.25)
    section.left_margin = section.right_margin = Cm(2.25)
    section.footer_distance = Cm(1.05)
    doc.settings.element.append(element('updateFields', val='true'))
    styles = {
        'Normal': (12, False, '222222', 0, 8),
        'Title': (29, True, '173C36', 0, 12),
        'Subtitle': (17, False, '4D625B', 0, 14),
        'Heading 1': (22, True, '173C36', 0, 12),
        'Heading 2': (14, True, '173C36', 13, 7),
        'Caption': (10.5, True, '173C36', 8, 5),
        'Small': (10, False, '43554F', 0, 6),
        'Index Entry': (11, False, '222222', 0, 3),
        'Source Entry': (10, False, '43554F', 0, 0),
        'Data Cell': (9.5, False, '222222', 0, 0),
        'Footnote Text': (9, False, '43554F', 0, 2),
    }
    for name, (size, bold, color, before, after) in styles.items():
        style = doc.styles[name] if name in doc.styles else doc.styles.add_style(name, WD_STYLE_TYPE.PARAGRAPH)
        style.font.name = 'Times New Roman'
        style.font.size = Pt(size)
        style.font.bold = bold
        style.font.color.rgb = RGBColor.from_string(color)
        rpr = style.element.get_or_add_rPr()
        fonts = rpr.find(qn('w:rFonts'))
        for attr in list(fonts.attrib):
            if 'theme' in attr.lower():
                del fonts.attrib[attr]
        fonts.set(qn('w:cs'), 'Times New Roman')
        rpr.append(element('szCs', val=int(size * 2)))
        if bold:
            rpr.append(element('bCs'))
        rpr.append(element('lang', val={'en': 'en-GB', 'fr': 'fr-MA', 'ar': 'ar-MA'}[lang], bidi='ar-MA'))
        fmt = style.paragraph_format
        fmt.space_before, fmt.space_after = Pt(before), Pt(after)
        fmt.line_spacing = 1.13 if size >= 11 else 1.07
        fmt.keep_with_next = name in {'Title', 'Subtitle', 'Heading 1', 'Heading 2', 'Caption'}
        fmt.keep_together = name != 'Normal'
        fmt.alignment = WD_ALIGN_PARAGRAPH.LEFT
        style.font.italic = False
        if rtl:
            style.element.get_or_add_pPr().append(element('bidi'))
    for border in doc.styles['Title'].element.xpath('./w:pPr/w:pBdr/w:bottom'):
        border.set(qn('w:val'), 'nil')
    doc.styles['Index Entry'].paragraph_format.tab_stops.add_tab_stop(Inches(6.45), WD_TAB_ALIGNMENT.RIGHT, WD_TAB_LEADER.DOTS)
    footer = section.footer.paragraphs[0]
    footer.alignment = WD_ALIGN_PARAGRAPH.CENTER
    field(footer, 'PAGE')


class Report:
    def __init__(self, lang):
        self.lang = lang
        self.rtl = lang == 'ar'
        self.labels = json.loads((CONTENT / 'labels.json').read_text(encoding='utf-8'))[lang]
        self.copy = COPY[lang]
        self.site = SITE + {'fr': '', 'en': 'en/', 'ar': 'ar/'}[lang]
        self.doc = Document()
        style_doc(self.doc, lang)
        self.notes = Footnotes(self.doc, self.rtl)
        self.bookmark_id = 0
        self.sections, self.figures, self.tables = [], [], []
        self.indexes = []

    def mark(self, p, anchor):
        self.bookmark_id += 1
        p._p.append(element('bookmarkStart', id=self.bookmark_id, name=anchor))
        p._p.append(element('bookmarkEnd', id=self.bookmark_id))

    def heading(self, text, new_page=True):
        p = self.doc.add_heading(text, level=1)
        p.paragraph_format.page_break_before = new_page
        anchor = 'sec_' + str(len(self.sections) + 1)
        self.mark(p, anchor)
        self.sections.append((text, anchor))
        return p

    def index_page(self, name, entries, new_page=True):
        heading = self.doc.add_paragraph(self.labels[name], 'Heading 1')
        heading.paragraph_format.page_break_before = new_page
        if not new_page:
            heading.paragraph_format.space_before = Pt(16)
        self.indexes.append((heading, entries))

    def fill_indexes(self):
        for heading, entries in self.indexes:
            after = heading
            for title, anchor in entries:
                p = self.doc.add_paragraph(style='Index Entry')
                hyperlink(p._p, self.doc.part, title, anchor=anchor)
                p.add_run().add_tab()
                field(p, 'PAGEREF ' + anchor + r' \h')
                after._p.addnext(p._p)
                after = p

    def caption(self, title, entries, label):
        number = len(entries) + 1
        caption = f'{self.labels[label]} {number}. {title}'
        p = self.doc.add_paragraph(caption, style='Caption')
        anchor = label + '_' + str(number)
        self.mark(p, anchor)
        entries.append((caption, anchor))
        return p

    def body(self, line):
        keys = re.findall(r'\[\[([a-z_]+)\]\]', line)
        text = re.sub(r'\s*\[\[[a-z_]+\]\]', '', line)
        p = self.doc.add_paragraph()
        if text.startswith('**'):
            _, title, body = text.split('**', 2)
            p.add_run(title).bold = True
            p.add_run(body)
        else:
            p.add_run(text)
        if keys:
            self.notes.add(p, [source for key in keys for source in REFERENCES[key]])

    def figure(self, key, title, note):
        self.caption(title, self.figures, 'figure')
        image = self.doc.add_paragraph()
        image.paragraph_format.space_after = Pt(3)
        image.paragraph_format.keep_with_next = True
        image.alignment = WD_ALIGN_PARAGRAPH.CENTER
        path = FIGURES / (self.lang + '-' + key + '.png')
        with Image.open(path) as picture:
            width = min(6.47, 6.85 * picture.width / picture.height)
        shape = image.add_run().add_picture(str(path), width=Inches(width))
        shape._inline.docPr.set('descr', title + '. ' + note)
        shape._inline.docPr.set('name', f'figure-{FIGURE_ASSETS[key]}')
        p = self.doc.add_paragraph(note + ' ', style='Small')
        target = FIGURE_LINKS[key]
        hyperlink(p._p, self.doc.part, self.labels['online'], self.site + (target if '/#' in target else '#' + target))

    def number(self, value, places=1, suffix=''):
        if value is None or value == '':
            return '—'
        text = f'{float(value):,.{places}f}'
        if self.lang == 'fr':
            text = text.replace(',', ' ').replace('.', ',')
        return text + suffix

    def points(self, value, digits=1):
        if value == '' or value is None:
            return '—'
        v = float(value)
        return ('+' if v > 0 else '') + self.number(v, digits)

    def native_table(self, headers, rows, weights, numeric=()):
        table = self.doc.add_table(rows=1, cols=len(headers))
        table.autofit = False
        if self.rtl:
            table._tbl.tblPr.append(element('bidiVisual'))
        widths = [Inches(6.47 * weight / sum(weights)) for weight in weights]
        for col, width in zip(table.columns, widths):
            col.width = width
        for i, row in enumerate([headers, *rows]):
            obj = table.rows[0] if i == 0 else table.add_row()
            trpr = obj._tr.get_or_add_trPr()
            trpr.append(element('cantSplit'))
            if i == 0:
                trpr.append(element('tblHeader'))
            for j, (cell, value, width) in enumerate(zip(obj.cells, row, widths)):
                cell.width = width
                cell._tc.get_or_add_tcPr().append(element('shd', fill='DEEDE7' if i == 0 else ('F2F5F3' if i % 2 == 0 else 'FFFFFF')))
                p = cell.paragraphs[0]
                p.style = 'Data Cell'
                if j in numeric:
                    p.alignment = WD_ALIGN_PARAGRAPH.RIGHT
                    if self.rtl:
                        p._p.get_or_add_pPr().append(element('bidi', val=0))
                if isinstance(value, tuple):
                    hyperlink(p._p, self.doc.part, *value)
                else:
                    run = p.add_run(str(value))
                    run.bold = i == 0
                p.paragraph_format.space_before = p.paragraph_format.space_after = Pt(2.7)
                if i == 0:
                    p.paragraph_format.keep_with_next = True

    def data_table(self, index, headers, rows, weights, numeric=(), file=None):
        self.caption(self.labels['tableTitles'][index], self.tables, 'table')
        self.native_table(headers, rows, weights, numeric)
        p = self.doc.add_paragraph(self.labels['tableNotes'][index], 'Small')
        if file:
            hyperlink(p._p, self.doc.part, ' CSV', SITE + 'data/' + file + '.csv')

    def chronology(self):
        self.heading(self.labels['chronology'])
        self.doc.add_paragraph(self.labels['chronologyNote'])
        rows = [[item['id'], item['date'], (item['title'][self.lang], item['source'][1]), item['note'][self.lang]]
                for item in TIMELINE]
        self.native_table(self.labels['chronologyHeaders'], rows, [8, 19, 27, 64], [0, 1])

    def appendix(self):
        self.heading(self.labels['appendix'])
        self.doc.add_paragraph(self.labels['appendixNote'])
        num = self.number
        great, high, low = self.copy['coverage']
        yr = self.copy['year']
        titles = self.copy['figures']
        labels = self.labels
        survey = labels['survey']
        flag = labels['flag']
        keys = ('historicalDepf', 'historicalRelative', 'historicalBank')
        rows = [[titles[key][0], period, num(a), num(b), num(c)]
                for key in keys for _, a, b, c, period, *_ in DATA[key]]
        self.data_table(0, [labels['series'], yr, great, high, low], rows, [43, 21, 12, 12, 12], [1, 2, 3, 4], 'comparison')
        keys = ('profileUpper', 'profileLower', 'depfRetrospective')
        rows = [[titles[key][0], period, num(a), num(b), num(c)]
                for key in keys for _, a, b, c, period, *_ in DATA[key]]
        self.data_table(1, [labels['series'], yr, great, high, low], rows, [43, 21, 12, 12, 12], [1, 2, 3, 4], 'profileUpper')
        self.data_table(2, [yr, great, high, low, labels['gap'], survey],
                        [[year, num(n), num(u), num(r), num(r-u) if r is not None else '—', s if n is not None else labels['missing']]
                         for year, n, u, r, s in DATA['monetary']],
                        [13, 12, 12, 12, 20, 33], [0, 1, 2, 3, 4], 'monetary')
        paired = [r for r in csv_rows('monetary-poverty-vulnerability') if r['survey']]
        rows = [[r['year'], *(num(r[key]) for key in (
            'urban_poverty_pct', 'urban_vulnerability_pct', 'rural_poverty_pct', 'rural_vulnerability_pct')), r['survey']] for r in paired]
        self.data_table(3, [yr, *labels['pairedHeaders'], survey], rows, [14, 17, 17, 17, 17, 20],
                        [0, 1, 2, 3, 4], 'monetary-poverty-vulnerability')
        events = csv_rows('event-comparisons')
        flags = dict(zip(('ranked', 'partial', 'break', 'missing'), labels['eventFlags']))
        rows = [[r['reference'], (r['before_period'] or '—') + ' / ' + (r['after_period'] or '—'),
                 *(self.points(r[key], 2) for key in ('national_change_pp_per_year', 'urban_change_pp_per_year', 'rural_change_pp_per_year')),
                 flags[r['ranking_status']]] for r in events]
        self.data_table(4, [labels['ref'], labels['window'], great, high, low, flag], rows,
                        [10, 25, 12, 12, 12, 23], [0, 1, 2, 3, 4], 'event-comparisons')
        rows = [[r['reference'], *(self.points(r[f'ranked_{place}_pp_per_year'], 2) +
                 ' (' + r[place + '_rank'] + ')' for place in ('national', 'urban', 'rural'))]
                for r in events if r['ranking_status'] == 'ranked']
        self.data_table(5, [labels['ref'], great, high, low], rows, [15, 25, 25, 25], [0, 1, 2, 3], 'event-comparisons')
        provinces = csv_rows('provinces')
        name = 'province_or_prefecture_ar' if self.rtl else 'province_or_prefecture'
        examples = ('Azilal', 'Figuig', 'Taounate', 'Casablanca', 'Nouaceur', 'Médiouna', 'Kénitra')
        rows = []
        for province in examples:
            r = next(row for row in provinces if place_name(row['province_or_prefecture']) == province)
            rows.append([r[name], num(r['rate_2014_pct']), num(r['rate_2024_pct']),
                         num(r['estimated_people_2014'], 0), num(r['estimated_people_2024'], 0)])
        self.data_table(6, labels['provinceHeaders'], rows, [34, 13, 13, 20, 20], [1, 2, 3, 4], 'provinces')
        dimensions = self.copy['deprivations']['dimensions']
        national = [r for r in csv_rows('province-dimensions') if r['hcp_code'] == '0']
        gaps = [r for r in csv_rows('province-residence-dimensions') if r['hcp_code'] == '0']
        rows = [[name, num(r['share_of_mpi_decline_pct']), num(r['share_of_2024_mpi_pct']),
                 num(g['gap_2014'], 2), num(g['gap_2024'], 2)] for name, r, g in zip(dimensions, national, gaps)]
        self.data_table(7, labels['dimensionHeaders'], rows, [30, 20, 20, 15, 15], [1, 2, 3, 4], 'province-dimensions')
        indicators = dict(zip(['childMortality', 'disability', 'schoolAttendance', 'schoolYears', 'electricity',
                               'water', 'sanitation', 'housing', 'cooking', 'communication'],
                              self.copy['deprivations']['indicators']))
        examples = {'Ouezzane': 'housing', 'Figuig': 'sanitation', 'Boujdour': 'sanitation',
                    'Tan-Tan': 'water', 'Es-Semara': 'housing', 'Essaouira': 'cooking'}
        detail = csv_rows('province-gap-contributions')
        summary = csv_rows('province-gap-summary')
        rows = []
        for place, indicator in examples.items():
            s = next(r for r in summary if place_name(r['area']) == place)
            r = next(r for r in detail if r['hcp_code'] == s['hcp_code'] and r['indicator'] == indicator)
            rows.append([s['area_ar' if self.rtl else 'area'], num(s['mpi_gap_2014'], 2) + ' / ' + num(s['mpi_gap_2024'], 2),
                         indicators[indicator], num(r['prevalence_gap_2014_pp']) + ' / ' + num(r['prevalence_gap_2024_pp'])])
        self.data_table(8, labels['gapHeaders'], rows, [26, 25, 23, 26], [1, 3], 'province-gap-contributions')
        rows = [[r['reference_year'], *(num(r[key]) for key in tuple(r)[1:4])] for r in csv_rows('wbNowcast')]
        self.data_table(9, [yr, '$3.00', '$4.20', '$8.30'], rows, [25, 25, 25, 25], [0, 1, 2, 3], 'wbNowcast')
        rows = [[r['year'], r['survey'], num(r['national']), num(r['urban']), num(r['rural']),
                 num(r.get('crosscheck'))] for r in INEQUALITY['gini']]
        self.data_table(10, [yr, survey, great, high, low, labels['alternateGini']], rows,
                        [13, 25, 15, 15, 15, 17], [0, 2, 3, 4, 5], 'consumption-gini')
        rows = [[r['year'], r['comparable_spell'], num(100 * float(r['decile_10_share']), 2),
                 num(100 * float(r['bottom_40_share']), 2), num(r['national_palma'], 2), '—', '—']
                for r in csv_rows('consumption-palma')]
        self.data_table(11, [yr, labels['palmaSpell'], *labels['palmaShares'], great, high, low], rows,
                        [11, 17, 17, 17, 14, 12, 12], [0, 2, 3, 4, 5, 6], 'consumption-palma')
        rows = [[area.get(self.lang, area['name']), num(gini[0]), num(gini[2]), self.points(gini[-1]),
                 num(poverty[0]), num(poverty[2]), self.points(poverty[-1])]
                for area, gini, poverty in inequality_maps.comparison_rows()]
        self.data_table(12, labels['regionalComparisonHeaders'], rows, [28, 11, 11, 12, 12, 12, 14],
                        range(1, 7), 'regional-gini-poverty')

    def glossary(self):
        self.heading(self.labels['glossaryTitle'])
        for term, definition in self.labels['glossary']:
            p = self.doc.add_paragraph()
            p.add_run(term + '. ').bold = True
            p.add_run(definition)

    def bibliography(self):
        self.heading(self.labels['bibliography'])
        groups = [
            ['rabat1954', 'surveyHistory', 'surveyScope', 'historicalDepf', 'historicalRelative', 'historicalBank',
             'profileUpper', 'depfRetrospective', 'map1994Method'],
            ['monetaryVulnerability', 'counts', 'living', 'incomeSurvey', 'monetary', 'sdg2020', 'ondhPanel',
             'surveyMpi', 'legacyCensusMpi', 'atlas', 'atlas_data', 'regions', 'pop2014', 'pop2024',
             'giniJoint', 'giniIndicators', 'giniRecent', 'regionalGini', 'regionalPoverty',
             'povertyThresholds', 'povertyDefinitions'],
            ['sdg', 'sdg10', 'joint_report', 'pip', 'palmaPip', 'palmaDefinition', 'wbNowcast', 'geometry', 'osm'],
            ['site', 'methods', 'events', 'eventdata'],
        ]
        for heading, sources in zip(self.labels['sourceGroups'], groups):
            title = self.doc.add_heading(heading, level=2)
            title.paragraph_format.space_before = Pt(10)
            for key in sources:
                p = self.doc.add_paragraph(style='Source Entry')
                hyperlink(p._p, self.doc.part, *SOURCES[key])

    def build(self):
        text = (CONTENT / (self.lang + '.txt')).read_text(encoding='utf-8').splitlines()
        title, subtitle = text[0].removeprefix('# '), text[1]
        self.doc.core_properties.title = title
        self.doc.core_properties.author = 'MoroccanPoverty'
        self.doc.core_properties.language = self.lang
        cover_title = title.replace('1959–2025', '\u200e1959–2025\u200e') if self.rtl else title
        p = self.doc.add_paragraph(cover_title, 'Title')
        p.paragraph_format.space_before = Pt(90)
        self.doc.add_paragraph(subtitle, 'Subtitle')
        self.doc.add_paragraph(self.labels['cover'], 'Normal')
        p = self.doc.add_paragraph()
        hyperlink(p._p, self.doc.part, 'MoroccanPoverty', self.site)
        h = 0
        for line in text[2:]:
            if not line:
                continue
            if line.startswith('### '):
                self.doc.add_heading(line[4:], level=2)
            elif line.startswith('## '):
                if h == 1:
                    self.index_page('contents', self.sections)
                    self.index_page('figures', self.figures)
                    self.index_page('tables', self.tables, new_page=False)
                new_page = h not in {2, 3, 5, 6} and (h != 9 or self.lang != 'fr')
                heading = self.heading(line[3:], new_page=new_page)
                if not new_page:
                    heading.paragraph_format.space_before = Pt(17)
                h += 1
            elif line.startswith('@figure '):
                self.figure(*line[8:].split(' | '))
            else:
                self.body(line)
        self.chronology()
        self.appendix()
        self.glossary()
        self.bibliography()
        self.fill_indexes()
        self.notes.finish()
        assert len(self.figures) == len(FIGURE_LINKS)
        assert len(self.tables) == len(self.labels['tableTitles'])
        OUTPUT.mkdir(parents=True, exist_ok=True)
        self.doc.save(OUTPUT / (STEMS[self.lang] + '.docx'))


if __name__ == '__main__':
    for language in STEMS:
        Report(language).build()
