// Read-only public smoke check. Does not submit forms, consent, or deploy.
const { isRadarDate } = require('../app/radar/edition-catalog.ts');
const ORIGIN = 'https://www.marquesadvisors.com.br';

function markers(html) {
  return [...new Set([...html.matchAll(/\bdata-mce-radar-day=["'](\d{4}-\d{2}-\d{2})["']/g)].map(match => match[1]))];
}

async function check(expected, fetcher = fetch, stamp = Date.now()) {
  if (!isRadarDate(expected)) throw new Error('Data esperada inválida: use AAAA-MM-DD.');
  const checks = [];
  for (const path of ['/', '/radar']) {
    for (const bust of [false, true]) {
      const url = new URL(path, ORIGIN);
      if (bust) url.searchParams.set('_mce_check', String(stamp));
      try {
        const response = await fetcher(url, {
          redirect: 'error', signal: AbortSignal.timeout(15000),
          ...(bust ? { cache:'no-store', headers:{'cache-control':'no-cache', pragma:'no-cache'} } : {})
        });
        const type = response.headers.get('content-type') || '';
        const found = response.ok && type.includes('text/html') ? markers(await response.text()) : [];
        checks.push({path, mode:bust?'fresh':'canonical', status:response.status, found, ok:response.ok && found.length===1 && found[0]===expected});
      } catch (error) {
        checks.push({path, mode:bust?'fresh':'canonical', error:String(error), found:[], ok:false});
      }
    }
  }
  return {expected, ok:checks.every(result => result.ok), checks};
}
module.exports = { markers, check };
if (require.main === module) {
  const date = process.argv[2];
  check(date).then(result => {
    console.log(JSON.stringify(result, null, 2));
    if (!result.ok) process.exitCode = 1;
  }).catch(error => { console.error(String(error)); process.exitCode = 1; });
}
