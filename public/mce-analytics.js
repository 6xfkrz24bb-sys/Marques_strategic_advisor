/* First-party MCE analytics: consent gates every Google destination. No remote code on rejection. */
(() => {
  'use strict';
  if (window.MCEAnalytics) return;
  const PREF = 'mce.privacy.v1';
  const REVOKE = 'mce.privacy.pending-revoke.v1';
  const DAY = 86400000;
  const TTL = 180 * DAY;
  const products = Object.freeze({
    estoque: 'Raio-X de Estoque', 'fluxo-de-caixa': 'Fluxo de Caixa', dre: 'DRE Gerencial',
    precos: 'Formação de Preço', fornecedores: 'Gestão de Fornecedores'
  });
  const views = { inicio: 'Página inicial', areas: 'Áreas de atuação', diagnostico: 'Diagnóstico', contato: 'Contato' };
  const allowedRoutes = ['/', '/radar', '/ferramentas.html', '/privacidade'];
  const allowedLeadTypes = ['diagnostico', 'contato', 'estoque', 'radar'];
  const isSku = v => typeof v === 'string' && Object.hasOwn(products, v);
  const isDate = v => typeof v === 'string' && /^20\d{2}-\d{2}-\d{2}$/.test(v) &&
    !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;
  const isId = v => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
  const isPublic = () => allowedRoutes.includes(location.pathname) &&
    !['code','token','access_token','refresh_token','payment','payment_id','pedido','authError'].some(k => new URLSearchParams(location.search).has(k)) &&
    !location.hash.includes('access_token');
  const read = key => { try { return localStorage.getItem(key); } catch { return null; } };
  const write = (key, value) => { try { localStorage.setItem(key, value); return true; } catch { return false; } };
  const remove = key => { try { localStorage.removeItem(key); } catch {} };
  function readPref() {
    try {
      const p = JSON.parse(read(PREF));
      if (!p || typeof p.analytics !== 'boolean' || typeof p.ads !== 'boolean' ||
          !Number.isFinite(p.at) || p.at > Date.now() || Date.now() - p.at >= TTL ||
          (p.analytics && !isId(p.id))) return null;
      return p;
    } catch { return null; }
  }
  let pref = readPref(), cfg = null, started = false, activeGA = false, activeAds = false;
  let lastPage = '', lastLocation = '', pageReferrer = '', context = {}, banner, button;
  // Only fixed, public routes and allowlisted dimensions are used in Google events.
  function getPage() {
    if (!isPublic() || location.pathname === '/privacidade') return null;
    const query = new URLSearchParams(location.search);
    const url = new URL(location.pathname, location.origin);
    const data = {};
    let title = 'Página inicial | MCE';
    if (location.pathname === '/ferramentas.html') {
      const tool = isSku(context.tool) ? context.tool : isSku(query.get('analise')) ? query.get('analise') : 'estoque';
      url.searchParams.set('analise', tool); data.tool_id = tool;
      title = products[tool] + ' | MCE';
    } else if (location.pathname === '/radar') {
      const day = context.edition || document.querySelector('[data-mce-radar-day]')?.getAttribute('data-mce-radar-day');
      if (isDate(day)) { url.searchParams.set('data', day); data.edition_date = day; }
      title = 'Radar Econômico | MCE';
    } else {
      const v = context.view || document.querySelector('[data-mce-view]')?.getAttribute('data-mce-view');
      const view = Object.hasOwn(views, v || '') ? v : 'inicio';
      if (view !== 'inicio') url.searchParams.set('tela', view);
      title = views[view] + ' | MCE';
    }
    // Known acquisition labels only; never forward arbitrary query string values.
    const campaigns = {
      utm_source: ['google','linkedin','instagram','facebook','youtube','whatsapp','newsletter','mce'],
      utm_medium: ['organic','social','cpc','email','referral','paid_social'],
      utm_campaign: ['radar','mce','ferramentas','estoque','fluxo-de-caixa','dre','precos','fornecedores','prospeccao_jan_2027']
    };
    for (const [key, values] of Object.entries(campaigns)) {
      const value = query.get(key)?.toLowerCase();
      if (values.includes(value)) url.searchParams.set(key, value);
    }
    return { url: url.href, title, data, key: url.pathname + JSON.stringify(data) + title };
  }
  function safeReferrer() {
    try {
      const ref = new URL(document.referrer);
      if (!['https:', 'http:'].includes(ref.protocol) || ref.username || ref.password) return '';
      if (ref.origin !== location.origin) {
        // Keep acquisition domain only (never external paths, query parameters or fragments).
        return ref.origin + '/';
      }
      return allowedRoutes.includes(ref.pathname) ? ref.origin + ref.pathname : '';
    } catch { return ''; }
  }
  function allowedNow(type) {
    const p = readPref();
    return Boolean(p && pref && p.id === pref.id && p.at === pref.at && p[type] && isPublic());
  }
  function command(...args) { try { window.gtag?.(...args); } catch {} }
  function parameters(name, p) {
    if (!p || typeof p !== 'object') return null;
    const sku = isSku(p.tool_id) ? p.tool_id : null;
    if (name === 'demo_download' && sku) return { tool_id: sku, file_type: 'xlsx' };
    if (name === 'tool_analysis_completed' && sku) return { tool_id: sku };
    if (name === 'checkout_click' && sku) return { tool_id: sku, checkout_provider: 'kiwify', currency: 'BRL', listed_price: 79.9 };
    if (name === 'radar_pdf_download' && isDate(p.edition_date)) return { edition_date: p.edition_date, file_type: 'pdf' };
    if (name === 'whatsapp_click' && ['footer_link','footer_qr'].includes(p.placement)) return { placement: p.placement };
    if (name === 'generate_lead' && allowedLeadTypes.includes(p.lead_type)) return { lead_type: p.lead_type };
    return null; // No browser purchase/refund, free-form strings, identifiers or form data.
  }
  function send(name, data, callback) {
    const page = getPage();
    if (!activeGA || !page || !allowedNow('analytics')) { callback?.(); return false; }
    const params = { ...data, send_to: cfg.gaId, page_location: page.url,
      page_title: page.title, page_referrer: pageReferrer || safeReferrer() };
    if (cfg.debug) params.debug_mode = true;
    if (callback) { params.event_callback = callback; params.event_timeout = 300; }
    command('event', name, params);
    return true;
  }
  function page(next = {}) {
    context = { ...next };
    const current = getPage();
    // Wait for the canonical edition before counting Radar; hydration must not create a second pageview.
    if (!current || !activeGA || !allowedNow('analytics') || current.key === lastPage ||
        (location.pathname === '/radar' && !current.data.edition_date)) return;
    const previous = lastLocation || safeReferrer();
    pageReferrer = previous;
    command('set', { page_location: current.url, page_title: current.title, page_referrer: previous });
    command('event', 'page_view', { ...current.data, page_location: current.url, page_title: current.title,
      page_referrer: previous, send_to: cfg.gaId, ...(cfg.debug ? { debug_mode: true } : {}) });
    lastPage = current.key;
    if (current.data.tool_id) {
      const sku = current.data.tool_id;
      send('view_item', { tool_id: sku, currency: 'BRL', items: [{ item_id: sku, item_name: products[sku], price: 79.9, quantity: 1 }] });
    } else if (current.data.edition_date) send('radar_view', { edition_date: current.data.edition_date });
    lastLocation = current.url;
  }
  function start() {
    if (started || !cfg || !pref || !isPublic() || location.pathname === '/privacidade') return;
    activeGA = !!cfg.gaId && allowedNow('analytics');
    activeAds = !!cfg.adsId && allowedNow('ads');
    if (!activeGA && !activeAds) return;
    const current = getPage();
    if (!current) return;
    started = true;
    window.dataLayer = window.dataLayer || [];
    window.gtag = function() { window.dataLayer.push(arguments); };
    command('consent', 'default', {
      analytics_storage:'denied', ad_storage:'denied', ad_user_data:'denied', ad_personalization:'denied'
    });
    command('consent', 'update', {
      analytics_storage:activeGA?'granted':'denied', ad_storage:activeAds?'granted':'denied',
      ad_user_data:activeAds?'granted':'denied', ad_personalization:'denied'
    });
    command('set', { page_location: current.url, page_title: current.title, page_referrer: safeReferrer(),
      allow_google_signals:false, allow_ad_personalization_signals:false, url_passthrough:false });
    command('js', new Date());
    // Manual pageviews require history/automatic detection disabled in the destination Google tag too.
    if (activeGA) command('config', cfg.gaId, {
      send_page_view:false, allow_google_signals:false, allow_ad_personalization_signals:false,
      ...(cfg.debug ? { debug_mode:true } : {})
    });
    if (activeAds) command('config', cfg.adsId, { allow_ad_personalization_signals:false });
    const script = document.createElement('script');
    script.async = true; script.referrerPolicy = 'origin';
    script.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(activeGA ? cfg.gaId : cfg.adsId);
    document.head.append(script);
    page(context);
  }
  function eraseGoogleCookies(analytics, ads) {
    for (const cookie of document.cookie.split(';')) {
      const name = cookie.split('=')[0].trim();
      if (!((!analytics && /^(_ga(?:_|$)|_gid$|_gat(?:_|$))/.test(name)) || (!ads && /^_gcl_/.test(name)))) continue;
      for (const domain of ['', location.hostname, '.marquesadvisors.com.br']) {
        document.cookie = name + '=; Max-Age=0; Path=/' + (domain ? '; Domain=' + domain : '');
      }
    }
  }
  async function flushRevocations() {
    let pending; try { pending = JSON.parse(read(REVOKE) || '[]'); } catch { pending = []; }
    if (!Array.isArray(pending)) return;
    for (const id of pending.filter(isId)) {
      try {
        const r = await fetch('/api/analytics/checkout', {
          method:'DELETE', headers:{'Content-Type':'application/json'}, body:JSON.stringify({consent_id:id}), keepalive:true
        });
        if (r.ok) {
          let current; try { current = JSON.parse(read(REVOKE) || '[]'); } catch { current = []; }
          if (Array.isArray(current)) write(REVOKE, JSON.stringify(current.filter(v => v !== id)));
        }
      } catch {}
    }
  }
  function revoke(id) {
    if (!isId(id)) return;
    let pending; try { pending = JSON.parse(read(REVOKE) || '[]'); } catch { pending = []; }
    if (!Array.isArray(pending)) pending = [];
    write(REVOKE, JSON.stringify([...new Set([...pending.filter(isId), id])]));
    void flushRevocations();
  }
  function save(analytics, ads) {
    const old = pref;
    const wasStarted = started;
    if (old?.analytics && !analytics && old.checkout) revoke(old.id);
    const next = { analytics, ads, at:Date.now(), id:analytics ? (old?.analytics && isId(old.id) ? old.id : crypto.randomUUID()) : null, checkout:analytics && !!old?.checkout };
    if (!write(PREF, JSON.stringify(next))) { activeGA = false; activeAds = false; if (wasStarted) location.reload(); return; }
    pref = next;
    if (!analytics || !ads) eraseGoogleCookies(analytics, ads);
    if (wasStarted) {
      activeGA = false; activeAds = false;
      if (cfg?.gaId) window['ga-disable-' + cfg.gaId] = true;
      // Reload eliminates the previously loaded tag; no further app events.
      location.reload();
      return;
    }
    banner.hidden = true;
    start();
  }
  function buildUI() {
    if (banner || !isPublic()) return;
    const style = document.createElement('style');
    style.textContent = '#mce-privacy-banner{position:fixed;inset:auto 12px 12px;z-index:10000;max-width:700px;margin:auto;background:#131e31;border:1px solid #dfbf80;color:#f6f2e8;padding:16px;border-radius:12px;box-shadow:0 8px 32px #0008;font:14px/1.45 system-ui}#mce-privacy-banner[hidden],#mce-privacy-options[hidden]{display:none!important}#mce-privacy-banner p{margin:6px 0 12px;color:#f6f2e8}#mce-privacy-banner a{color:#dfbf80;text-decoration:underline}#mce-privacy-banner button,#mce-privacy-control{color:#f6f2e8;background:#131e31;border:1px solid #dfbf80;border-radius:6px;padding:10px 14px;font:600 13px system-ui;cursor:pointer}#mce-privacy-banner button:focus-visible,#mce-privacy-control:focus-visible{outline:3px solid white;outline-offset:2px}#mce-privacy-buttons{display:flex;gap:8px;flex-wrap:wrap}#mce-privacy-banner label{display:flex;gap:8px;align-items:center;font:14px system-ui;color:#f6f2e8}#mce-privacy-banner input{width:auto}#mce-privacy-control{display:block;margin:14px auto 22px}';
    document.head.append(style);
    banner = document.createElement('aside'); banner.id = 'mce-privacy-banner';
    banner.setAttribute('role','region'); banner.setAttribute('aria-label','Preferências de cookies');
    banner.innerHTML = '<strong>Suas escolhas de privacidade</strong><p>Cookies essenciais mantêm o site funcionando. Com sua autorização, usamos estatísticas de audiência e medição de campanhas (quando disponível). Você pode recusar sem perder acesso. <a href="/privacidade">Política de privacidade e cookies</a>.</p><div id="mce-privacy-buttons"><button type="button" data-choice="reject">Rejeitar opcionais</button><button type="button" data-choice="accept">Aceitar opcionais</button><button type="button" data-choice="custom">Personalizar</button></div><div id="mce-privacy-options" hidden><label><input type="checkbox" id="mce-analytics-choice"> Estatísticas de audiência</label><label><input type="checkbox" id="mce-ads-choice"> Medição de campanhas (sem personalização de anúncios)</label><button type="button" data-choice="save">Salvar preferências</button></div>';
    banner.hidden = !!pref;
    const options = banner.querySelector('#mce-privacy-options');
    const analyticsChoice = banner.querySelector('#mce-analytics-choice');
    const adsChoice = banner.querySelector('#mce-ads-choice');
    analyticsChoice.disabled = !cfg?.gaId; adsChoice.disabled = !cfg?.adsId;
    banner.addEventListener('click', e => {
      const choice = e.target.closest('button')?.dataset.choice;
      if (choice === 'reject') save(false,false);
      else if (choice === 'accept') save(!!cfg?.gaId,!!cfg?.adsId);
      else if (choice === 'custom') {
        analyticsChoice.checked = !!pref?.analytics && !analyticsChoice.disabled;
        adsChoice.checked = !!pref?.ads && !adsChoice.disabled; options.hidden = false; analyticsChoice.focus();
      } else if (choice === 'save') save(!analyticsChoice.disabled && analyticsChoice.checked, !adsChoice.disabled && adsChoice.checked);
    });
    button = document.createElement('button'); button.type='button'; button.id='mce-privacy-control'; button.textContent='Preferências de cookies';
    button.addEventListener('click', () => { banner.hidden=false; banner.querySelector('button').focus(); });
    document.body.append(button, banner);
  }
  const getClient = () => new Promise(resolve => {
    if (!activeGA || !allowedNow('analytics')) return resolve(null);
    const timer = setTimeout(() => resolve(null), 300);
    command('get', cfg.gaId, 'client_id', id => { clearTimeout(timer); resolve(/^\d{1,20}\.\d{1,20}$/.test(id) ? id : null); });
  });
  async function checkout(url, sku) {
    if (!isSku(sku)) return;
    const fixture = url === '/api/analytics/test-checkout?tool=' + sku;
    if (!fixture && !/^https:\/\/pay\.kiwify\.com\.br\/[a-zA-Z0-9_-]+$/.test(url)) return;
    // The internal preview route returns 404 in production. It cannot create an order or contact Kiwify.
    if (fixture && cfg?.debug !== true) { location.assign(url); return; }
    let destination = url;
    const tracking = new Promise(resolve => {
      const done = () => resolve();
      const timer = setTimeout(done, 350);
      send('checkout_click', parameters('checkout_click', {tool_id:sku}), () => { clearTimeout(timer); done(); });
    });
    const matching = (async () => {
      if (fixture || !cfg?.purchaseAttribution || !activeGA || !allowedNow('analytics')) return;
      const client = await getClient();
      if (!client || !allowedNow('analytics')) return;
      try {
        pref.checkout = true; if (!write(PREF, JSON.stringify(pref))) return;
        const r = await fetch('/api/analytics/checkout', {
          method:'POST', headers:{'Content-Type':'application/json'},
          body:JSON.stringify({tool_id:sku, consent_id:pref.id, client_id:client, consent_expires_at:pref.at + TTL}),
          signal:AbortSignal.timeout(500)
        });
        const data = await r.json();
        if (r.ok && isId(data.token) && allowedNow('analytics')) {
          const u = new URL(url); u.searchParams.set('sck', data.token); destination = u.href;
        }
      } catch {}
    })();
    await Promise.race([Promise.all([tracking, matching]), new Promise(r => setTimeout(r,850))]);
    location.assign(destination);
  }
  window.MCEAnalytics = Object.freeze({
    adsAllowed: () => activeAds && allowedNow('ads'),
    page, track(name, input) {
      const p = parameters(name,input);
      return p ? send(name,p) : false;
    }, checkout
  });
  async function init() {
    if (!isPublic()) return;
    void flushRevocations();
    try {
      const res = await fetch('/api/analytics/config', {cache:'no-store'});
      if (!res.ok) return;
      const c = await res.json();
      cfg = {gaId:/^G-[A-Z0-9]{5,20}$/.test(c.gaId || '')?c.gaId:'',
        adsId:c.adsId==='AW-18130712066'?c.adsId:'',debug:c.debug===true,purchaseAttribution:c.purchaseAttribution===true};
      buildUI(); start();
    } catch {}
  }
  // Stop immediately if another tab changes consent. Reload discards loaded tags.
  window.addEventListener('storage', e => {
    if (e.key !== PREF && e.key !== null) return;
    const next=readPref();
    if (next && pref && next.at===pref.at && next.id===pref.id && next.analytics===pref.analytics && next.ads===pref.ads) {pref=next;return;}
    if (pref?.analytics && pref.checkout && !next?.analytics) revoke(pref.id);
    pref = next;
    if (started) { activeGA=false; activeAds=false; if(cfg?.gaId) window['ga-disable-' + cfg.gaId]=true; eraseGoogleCookies(!!pref?.analytics, !!pref?.ads); location.reload(); }
    else { if(banner) banner.hidden=!!pref; start(); }
  });
  function checkPreferences() {
    if (started && ((!allowedNow('analytics') && activeGA) || (!allowedNow('ads') && activeAds))) {
      activeGA=false;activeAds=false;if(cfg?.gaId)window['ga-disable-'+cfg.gaId]=true;
      const next=readPref();eraseGoogleCookies(!!next?.analytics,!!next?.ads);location.reload();
    }
  }
  window.addEventListener('pageshow', checkPreferences);
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')checkPreferences();});
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, {once:true}); else void init();
})();
