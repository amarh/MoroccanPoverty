# Poverty in Morocco, 1959–2024

A research project on the evolution of poverty in Morocco, following the data, chart and publication structure of [MoroccanEducation](https://amarh.github.io/MoroccanEducation/). The archive update adds poverty estimates beginning in 1959–60 and limited evidence on household living conditions from 1954–55. Household surveys and censuses document the later national, rural–urban and regional trends.

- [Read the trilingual website](https://amarh.github.io/MoroccanPoverty/).
- [Download the Excel workbook](docs/assets/MoroccanPoverty.xlsx).
- [Inspect the inputs and source references](data/poverty.json) or use the [CSV tables](docs/data/).
- [Read the methods and open research questions](methodology.md).

Run `node build-site.mjs` to rebuild the site, static charts and CSV tables. Run `node build-workbook.mjs` with `@oai/artifact-tool` available in the workspace to rebuild the workbook. Both builds use the same source data.
