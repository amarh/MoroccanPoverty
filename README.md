# Poverty and inequality in Morocco, 1959–2025

A research project on the evolution of poverty and inequality in Morocco, following the data, chart and publication structure of [MoroccanEducation](https://amarh.github.io/MoroccanEducation/). It covers monetary poverty and vulnerability, census deprivation, and the distribution of household consumption. The last HCP national-line poverty and consumption Gini survey points are in 2022. The national consumption Palma series ends in 2013.

- [Read the trilingual website](https://amarh.github.io/MoroccanPoverty/).
- Read the full research report in [French](https://amarh.github.io/MoroccanPoverty/report/), [Arabic](https://amarh.github.io/MoroccanPoverty/ar/report/) or [English](https://amarh.github.io/MoroccanPoverty/en/report/). All three editions include Word and PDF downloads.
- [Read the consumption inequality chapter](https://amarh.github.io/MoroccanPoverty/en/report/#inequality) and download the [Gini](docs/data/consumption-gini.csv) and [Palma](docs/data/consumption-palma.csv) data.
- Compare regional monetary poverty, vulnerability and Gini alongside national Palma benchmarks in [French](https://amarh.github.io/MoroccanPoverty/maps/inequality/?measure=vulnerability), [Arabic](https://amarh.github.io/MoroccanPoverty/ar/maps/inequality/?measure=vulnerability) or [English](https://amarh.github.io/MoroccanPoverty/en/maps/inequality/?measure=vulnerability). Poverty and vulnerability rates are available for all 12 regions. The Gini layer groups the three southern regions as published by HCP, and regional Palma is unavailable. [Regional comparison data](docs/data/regional-gini-poverty.csv)
- [Compare regional Gini and monetary poverty changes from 2001 to 2022](https://amarh.github.io/MoroccanPoverty/en/report/#regional-gini-poverty). [Matched data and coverage gaps](docs/data/regional-gini-poverty.csv)
- Open the standalone interactive maps in [French](https://amarh.github.io/MoroccanPoverty/maps/), [Arabic](https://amarh.github.io/MoroccanPoverty/ar/maps/) or [English](https://amarh.github.io/MoroccanPoverty/en/maps/).
- [Open the multilingual interactive SVG directly](https://amarh.github.io/MoroccanPoverty/assets/maps/MoroccanPoverty-maps-2014-2024.svg). Save the file to use both maps offline.
- [Compare national, urban and rural monetary poverty, 1959–2025](https://amarh.github.io/MoroccanPoverty/#comparison).
- [Compare monetary poverty and vulnerability by residence, with survey gaps marked](https://amarh.github.io/MoroccanPoverty/en/#monetary-poverty-vulnerability).
- [Chart annualized poverty changes around the 15 reforms and shocks](https://amarh.github.io/MoroccanPoverty/en/#event-change-chart).
- [Compare event rankings with consistent survey coverage](https://amarh.github.io/MoroccanPoverty/en/#event-coverage-ranking).
- [Explore provincial multidimensional poverty in 2014 and 2024](https://amarh.github.io/MoroccanPoverty/en/#province-poverty).
- [Read the analysis of provincial declines, persistent deprivation and estimated counts](analysis/provincial-poverty-2014-2024.md).
- [Explore education, health and living conditions in provincial multidimensional poverty](https://amarh.github.io/MoroccanPoverty/en/#province-deprivations).
- [Compare provincial urban–rural deprivation gaps](https://amarh.github.io/MoroccanPoverty/en/#province-residence-gaps).
- [See which indicators narrowed the rural–urban MPI gap and where prevalence gaps persisted](https://amarh.github.io/MoroccanPoverty/en/#residence-gap-drivers).
- [Map the leading deprivation behind each province’s urban–rural gap](https://amarh.github.io/MoroccanPoverty/en/#gap-driver-maps).
- [Read the analysis of where deprivation gaps persisted or widened](analysis/provincial-gap-maps.md).
- [Read the analysis of the largest observed increases and declines](analysis/event-changes.md).
- [Read the analysis of the long-run poverty comparison](analysis/comparison-1959-2025.md).
- [Download the Excel workbook](docs/assets/MoroccanPoverty.xlsx).
- [Inspect the inputs and source references](data/poverty.json) or use the [CSV tables](docs/data/).
- [Read the methods and open research questions](methodology.md).

Run `node build-site.mjs` to rebuild the site, static charts and CSV tables. Run `node build-workbook.mjs` with `@oai/artifact-tool` available in the workspace to rebuild the workbook. Both builds use the same source data.

The report sources are in `report/`. Run `node report/capture-figures.mjs` for the poverty figures and `node report/build-inequality-figures.mjs` for the Gini and Palma figures and CSVs, then `python report/build-report.py` with python-docx, lxml and Pillow. On Windows with Microsoft Word available, `report/export-pdf.ps1` updates page references in the editable files and exports the PDFs to `docs/assets/reports/`.

Run `node report/export-2024-maps.mjs` with Sharp available to regenerate the six standalone map images. Run `python report/build-web-report.py` with Node on the path to rebuild the HTML report editions from the published Word files, localized summaries, and province map data.
