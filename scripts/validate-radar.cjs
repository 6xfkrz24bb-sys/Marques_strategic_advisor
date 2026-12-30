const { createRadarCatalog, isRadarDate } = require('../app/radar/edition-catalog.ts');
const editions = require('../app/radar/editions.json');

try {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && !isRadarDate(args[0]))) {
    throw new Error('Uso: npm run radar:validate -- [AAAA-MM-DD]');
  }
  const catalog = createRadarCatalog(editions);
  if (args.length && catalog.latest.date !== args[0]) {
    throw new Error('Radar: esperada edição mais recente ' + args[0] + ', encontrada ' + catalog.latest.date);
  }
  const e = catalog.latest;
  console.log(JSON.stringify({
    status:'valid', latest:e.date, archive:catalog.ordered.length,
    indicators:e.data.length, charts:e.charts?.length ?? 0,
    analysis:e.analysis?.length ?? 0, actions:e.actions.length
  }));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
