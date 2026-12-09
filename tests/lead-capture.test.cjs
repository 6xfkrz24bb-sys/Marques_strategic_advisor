const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { execFile, spawn } = require('node:child_process');
const { createServer } = require('node:http');
const { mkdtemp, readFile, rm, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { before, after, test } = require('node:test');
const { setTimeout: delay } = require('node:timers/promises');
const { promisify } = require('node:util');
const { Pool } = require('pg');
const { chromium, devices } = require('playwright-core');

const retryToken = 'test-only-retry-token';
const diagnostic = {
  name: 'Pessoa Fictícia', email: 'diagnostico@example.test', company: 'Empresa Fictícia',
  agentId: 'ceo', answers: Array(10).fill(true)
};
const contact = {
  name: 'Contato Fictício', email: 'contato@example.test', subject: 'Assunto fictício', message: 'Mensagem fictícia.'
};

let directory, database, pool, adapter, next, browser, origin;
let failCapture = false;
let mailMode = 'accepted';
let appLog = '';
const mail = [];

async function listen(handler) {
  const server = createServer(handler);
  await new Promise((resolve, reject) => server.listen(0, '127.0.0.1', resolve).once('error', reject));
  return server;
}

async function stopServer(server) {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
}

async function stopProcess(child, signal = 'SIGTERM') {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  await new Promise((resolve) => {
    child.once('exit', resolve);
    child.kill(signal);
  });
}

async function providerReply(request, response, body) {
  mail.push(body);
  assert.equal(request.headers.authorization, 'Bearer fake-mail-token');
  assert.equal(body.to[0].email, 'notifications@example.test');
  if (mailMode === 'dropped') {
    response.destroy();
    return;
  }
  if (mailMode === 'slow') await delay(250);
  if (mailMode === 'rejected') {
    response.writeHead(422).end();
    return;
  }
  if (mailMode === 'paused') response.setHeader('x-send-paused', 'true');
  if (mailMode !== 'no-id') response.setHeader('x-message-id', `test-message-${mail.length}`);
  response.writeHead(202).end();
}

async function handleAdapter(request, response) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const body = JSON.parse(Buffer.concat(chunks).toString());
  if (request.url === '/test-mail') {
    await providerReply(request, response, body);
    return;
  }

  const calls = {
    '/rest/v1/rpc/capture_site_lead': [
      'select public.capture_site_lead($1, $2, $3) as result',
      [body.p_key, body.p_lead, body.p_notification]
    ],
    '/rest/v1/rpc/claim_lead_notification': [
      'select * from public.claim_lead_notification($1, $2)', [body.p_lead_id, body.p_retry_failed]
    ],
    '/rest/v1/rpc/resolve_lead_notification': [
      'select public.resolve_lead_notification($1, $2, $3, $4, $5, $6) as result',
      [body.p_lead_id, body.p_attempt, body.p_expected, body.p_status, body.p_provider_id, body.p_detail]
    ]
  };
  const call = calls[request.url];
  if (!call) throw new Error(`Unexpected adapter request ${request.url}`);
  if (failCapture && request.url.endsWith('/capture_site_lead')) throw new Error('Simulated database failure');

  const client = await pool.connect();
  try {
    await client.query('set role service_role');
    const { rows } = await client.query(...call);
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify(request.url.endsWith('/claim_lead_notification') ? rows : rows[0].result));
  } finally {
    await client.query('reset role');
    client.release();
  }
}

before(async () => {
  assert.equal(process.getuid?.() === 0, false, 'Run isolated PostgreSQL as an unprivileged user');
  directory = await mkdtemp(join(tmpdir(), 'marques-lead-test-'));
  const freePort = await listen();
  const port = freePort.address().port;
  await stopServer(freePort);
  const { initdb, postgres } = await import(pathToFileURL(require.resolve('@embedded-postgres/linux-x64')).href);
  const databaseDirectory = join(directory, 'database');
  const password = randomUUID();
  const passwordFile = join(directory, 'password');
  await writeFile(passwordFile, password, { mode: 0o600 });
  const localEnvironment = { PATH: process.env.PATH, LC_ALL: 'C.UTF-8' };
  await promisify(execFile)(initdb, [
    '-D', databaseDirectory, '-U', 'postgres', '-A', 'scram-sha-256', '--pwfile', passwordFile
  ], { env: localEnvironment });
  database = spawn(postgres, ['-D', databaseDirectory, '-h', '127.0.0.1', '-p', String(port),
    '-c', 'unix_socket_directories='
  ], { env: localEnvironment, stdio: ['ignore', 'ignore', 'pipe'] });
  let databaseLog = '';
  database.stderr.on('data', (chunk) => { databaseLog += chunk; });
  pool = new Pool({ host: '127.0.0.1', port, database: 'postgres', user: 'postgres', password, max: 12 });
  let version;
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      const { rows } = await pool.query('show server_version');
      version = rows[0].server_version;
      break;
    } catch (error) {
      if (error.code !== 'ECONNREFUSED' || database.exitCode !== null) {
        throw new Error(databaseLog || error.message, { cause: error });
      }
      await delay(100);
    }
  }
  assert.ok(version, databaseLog || 'Local PostgreSQL timeout');
  console.log(`PostgreSQL local ${version}`);
  await pool.query(`
    create role service_role bypassrls;
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql as 'select null::uuid';
  `);
  await pool.query(await readFile('supabase/schema.sql', 'utf8'));
  await pool.query('grant select, insert on public.leads to service_role');
  await pool.query("insert into public.leads (name, email) values ('Lead anterior fictício', 'legado@example.test')");
  await pool.query(await readFile('supabase/migrations/202612090001_lead_capture.sql', 'utf8'));

  adapter = await listen((request, response) => {
    handleAdapter(request, response).catch((error) => {
      response.writeHead(error.code === 'PT409' ? 409 : 500, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ code: error.code || 'TEST_ERROR', message: error.message }));
    });
  });
  const appPort = await listen();
  const appNumber = appPort.address().port;
  await stopServer(appPort);
  origin = `http://127.0.0.1:${appNumber}`;
  next = spawn(process.execPath, [
    '--require', join(__dirname, 'lead-network.cjs'),
    'node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', String(appNumber)
  ], {
    env: {
      PATH: process.env.PATH,
      NEXT_TELEMETRY_DISABLED: '1',
      NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${adapter.address().port}`,
      SUPABASE_SECRET_KEY: 'fake-supabase-secret',
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: '',
      ADMIN_NOTIFY_EMAIL: 'notifications@example.test',
      MAILERSEND_API_TOKEN: 'fake-mail-token',
      EMAIL_FROM: 'origin@example.test',
      LEAD_NOTIFICATION_RETRY_TOKEN: retryToken
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  for (const output of [next.stdout, next.stderr]) output.on('data', (chunk) => { appLog += chunk; });
  for (let attempt = 0; attempt < 100; attempt++) {
    if (await fetch(origin).then((result) => result.ok, () => false)) break;
    assert.equal(next.exitCode, null, appLog);
    if (attempt === 99) assert.fail(appLog || 'Local Next.js timeout');
    await delay(100);
  }
}, { timeout: 30000 });

after(async () => {
  await browser?.close();
  await stopProcess(next);
  if (adapter) await stopServer(adapter);
  await pool?.end();
  await stopProcess(database);
  if (directory) await rm(directory, { recursive: true, force: true });
});

async function post(path, payload, key, auth) {
  const headers = { 'Content-Type': 'application/json' };
  if (key) headers['Idempotency-Key'] = key;
  if (auth) headers.Authorization = auth;
  const response = await fetch(origin + path, { method: 'POST', headers, body: JSON.stringify(payload) });
  return { status: response.status, data: await response.json() };
}

function notifyAgain(id, token = retryToken) {
  return post('/api/admin/lead-notifications', { leadId: id }, null, `Bearer ${token}`);
}

async function byKey(key) {
  const { rows } = await pool.query(`
    select l.*, n.status as notification_status, n.attempts, n.provider_message_id
    from public.leads l join public.lead_notifications n on n.lead_id = l.id where l.submission_key = $1
  `, [key]);
  return rows;
}

async function sentFor(leadId) {
  return mail.filter(({ tags }) => tags[0] === leadId).length;
}

test('API diagnóstico completo confirma a gravação, a pontuação e o aceite do provedor', async () => {
  const key = randomUUID();
  const result = await post('/api/leads', { ...diagnostic, score: 3 }, key);
  assert.equal(result.status, 200);
  const [saved] = await byKey(key);
  assert.equal(saved.score, 100);
  assert.deepEqual(saved.answers, diagnostic.answers);
  assert.equal(saved.notification_status, 'sent');
  assert.match(saved.provider_message_id, /^test-message-/);
  assert.deepEqual(result.data, { ok: true, id: saved.id, emailSent: true, notificationStatus: 'sent' });
  assert.equal(await sentFor(saved.id), 1);
});

test('API de contato persiste a mensagem e confirma a notificação', async () => {
  const key = randomUUID();
  const { data, status } = await post('/api/contact', contact, key);
  assert.equal(status, 200);
  const [saved] = await byKey(key);
  assert.deepEqual(saved.answers, [{ subject: contact.subject, message: contact.message }]);
  assert.equal(saved.source, 'contact');
  assert.equal(data.emailSent, true);
});

test('solicitações simultâneas compartilham um lead, um disparo e uma tentativa', async () => {
  for (const [route, payload] of [['/api/leads', diagnostic], ['/api/contact', contact]]) {
    const key = randomUUID();
    mailMode = 'slow';
    try {
      const results = await Promise.all(Array.from({ length: 8 }, () => post(route, payload, key)));
      const [saved, ...duplicates] = await byKey(key);
      assert.equal(duplicates.length, 0);
      assert.equal(saved.attempts, 1);
      assert.equal(await sentFor(saved.id), 1);
      assert.ok(results.every(({ status, data }) => status === 200 && data.id === saved.id));
      assert.ok(results.some(({ data }) => data.notificationStatus === 'processing'));
    } finally {
      mailMode = 'accepted';
    }
  }
});

test('transação reverte o lead se a notificação pendente não puder ser gravada', async () => {
  const key = randomUUID();
  await assert.rejects(pool.query('select public.capture_site_lead($1, $2, null)', [
    key, { ...contact, answers: [], source: 'contact' }
  ]), { code: '23502' });
  const { rowCount } = await pool.query('select id from public.leads where submission_key = $1', [key]);
  assert.equal(rowCount, 0);
});

test('restrição do banco impede duplicação e API bloqueia chave reutilizada com outros dados', async () => {
  const key = randomUUID();
  const { data } = await post('/api/contact', contact, key);
  await assert.rejects(
    pool.query('insert into public.leads (name, email, submission_key) values ($1, $2, $3)', ['Fictício', contact.email, key]),
    { code: '23505' }
  );
  const conflict = await post('/api/contact', { ...contact, message: 'Outro conteúdo fictício' }, key);
  assert.equal(conflict.status, 409);
  assert.equal(await sentFor(data.id), 1);
});

test('novo diagnóstico legítimo com o mesmo e-mail gera outro lead', async () => {
  const first = await post('/api/leads', diagnostic, randomUUID());
  const second = await post('/api/leads', diagnostic, randomUUID());
  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  assert.notEqual(first.data.id, second.data.id);
});

test('e-mail inválido, diagnóstico incompleto e chave ausente não persistem leads', async () => {
  const count = mail.length;
  for (const [route, payload] of [
    ['/api/contact', { ...contact, email: 'inválido' }],
    ['/api/leads', { ...diagnostic, email: 'inválido' }],
    ['/api/leads', { ...diagnostic, answers: [true] }],
    ['/api/leads', { ...diagnostic, answers: ['true', ...diagnostic.answers.slice(1)] }]
  ]) {
    const key = randomUUID();
    assert.equal((await post(route, payload, key)).status, 400);
    assert.equal((await byKey(key)).length, 0);
  }
  assert.equal((await post('/api/contact', contact)).status, 400);
  assert.equal(mail.length, count);
});

test('HTTP 500 na persistência permite repetir a chave e gravar uma única vez', async () => {
  const key = randomUUID();
  failCapture = true;
  try {
    assert.equal((await post('/api/leads', diagnostic, key)).status, 500);
    assert.equal((await byKey(key)).length, 0);
  } finally {
    failCapture = false;
  }
  assert.equal((await post('/api/leads', diagnostic, key)).status, 200);
  assert.equal((await byKey(key)).length, 1);
});

test('recusa do provedor preserva o lead e permite reprocessamento autorizado com histórico', async () => {
  const key = randomUUID();
  mailMode = 'rejected';
  let id;
  try {
    const { status, data } = await post('/api/contact', contact, key);
    id = data.id;
    assert.equal(status, 200);
    assert.equal(data.emailSent, false);
    assert.equal(data.notificationStatus, 'failed');
    assert.equal((await post('/api/contact', contact, key)).data.notificationStatus, 'failed');
    assert.equal((await notifyAgain(id, 'wrong-token')).status, 401);
    assert.equal(await sentFor(id), 1);
  } finally {
    mailMode = 'accepted';
  }

  const retries = await Promise.all(Array.from({ length: 5 }, () => notifyAgain(id)));
  assert.ok(retries.every(({ status }) => status === 200));
  assert.ok(retries.some(({ data }) => data.emailSent));
  assert.equal((await byKey(key)).length, 1);
  assert.equal(await sentFor(id), 2);
  const { rows } = await pool.query(`
    select status, detail from public.lead_notification_attempts where lead_id = $1 order by attempt
  `, [id]);
  assert.deepEqual(rows, [{ status: 'failed', detail: 'provider_http_422' }, { status: 'sent', detail: null }]);
});

test('resposta ambígua do provedor fica em revisão e não gera reenvio automático', async () => {
  for (const mode of ['dropped', 'no-id', 'paused']) {
    const key = randomUUID();
    mailMode = mode;
    try {
      const { data } = await post('/api/leads', diagnostic, key);
      assert.equal(data.emailSent, false);
      assert.equal(data.notificationStatus, 'uncertain');
      assert.equal((await notifyAgain(data.id)).data.notificationStatus, 'uncertain');
      assert.equal(await sentFor(data.id), 1);
    } finally {
      mailMode = 'accepted';
    }
  }
});

test('tentativa interrompida expira para revisão e resolução antiga não sobrescreve o estado', async () => {
  const key = randomUUID();
  const [{ result: id }] = (await pool.query('select public.capture_site_lead($1, $2, $3) as result', [
    key, { ...contact, answers: [], source: 'contact' }, {}
  ])).rows;
  await pool.query('select public.claim_lead_notification($1, false)', [id]);
  await pool.query("update public.lead_notifications set attempted_at = now() - interval '6 minutes' where lead_id = $1", [id]);
  assert.equal((await notifyAgain(id)).data.notificationStatus, 'uncertain');
  const late = await pool.query("select public.resolve_lead_notification($1, 1, 'processing', 'sent', 'late', null) as saved", [id]);
  assert.equal(late.rows[0].saved, false);
  const reconciled = await pool.query("select public.resolve_lead_notification($1, 1, 'uncertain', 'sent', 'confirmed', 'operator_confirmed') as saved", [id]);
  assert.equal(reconciled.rows[0].saved, true);
  assert.equal((await notifyAgain(id)).data.emailSent, true);
  assert.equal(await sentFor(id), 0);
});

test('migração preserva leads antigos e impede uso das funções por papéis de cliente', async () => {
  const { rows } = await pool.query("select id, submission_key from public.leads where email = 'legado@example.test'");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].submission_key, null);
  for (const role of ['anon', 'authenticated']) {
    const permission = await pool.query(
      "select has_function_privilege($1, 'public.capture_site_lead(uuid,jsonb,jsonb)', 'EXECUTE') as capture, has_function_privilege($1, 'public.claim_lead_notification(uuid,boolean)', 'EXECUTE') as claim, has_function_privilege($1, 'public.resolve_lead_notification(uuid,integer,text,text,text,text)', 'EXECUTE') as resolve, has_table_privilege($1, 'public.lead_notification_attempts', 'SELECT') as audit",
      [role]
    );
    assert.deepEqual(permission.rows[0], { capture: false, claim: false, resolve: false, audit: false });
  }
});

async function inBrowser(options, run) {
  if (!browser) {
    browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
      args: ['--no-proxy-server']
    });
    console.log(`Chromium local ${browser.version()}`);
  }
  const context = await browser.newContext({ serviceWorkers: 'block', ...options });
  try {
    await context.route('**/*', (route) => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    await page.goto(origin);
    await run(page);
  } finally {
    await context.close();
  }
}

async function answerDiagnostic(page, { doubleClickFirst = false, touch = false } = {}) {
  await page.getByRole('button', { name: 'Diagnóstico', exact: true }).click();
  await page.getByPlaceholder('Seu nome *').fill(diagnostic.name);
  await page.getByPlaceholder('Seu e-mail *').fill(diagnostic.email);
  await page.getByRole('button', { name: 'Iniciar diagnóstico' }).click();
  const yes = page.getByRole('button', { name: 'Sim', exact: true });
  for (let step = 1; step <= 10; step++) {
    await page.getByText(`${step} de 10`, { exact: true }).waitFor();
    if (step === 1 && doubleClickFirst) await yes.dblclick();
    else if (touch) await yes.tap();
    else await yes.click();
  }
}

async function fillContact(page) {
  await page.getByRole('button', { name: 'Fale comigo', exact: true }).click();
  await page.getByPlaceholder('Seu nome *').fill(contact.name);
  await page.getByPlaceholder('Seu e-mail *').fill(contact.email);
  await page.getByPlaceholder('Assunto *').fill(contact.subject);
  await page.getByPlaceholder('Conte um pouco').fill(contact.message);
}

test('desktop: clique duplo e confirmação da persistência antes de mostrar o resultado', async () => {
  await inBrowser({ viewport: { width: 1440, height: 900 } }, async (page) => {
    let requests = 0;
    let release;
    const hold = new Promise((resolve) => { release = resolve; });
    await page.route('**/api/leads', async (route) => {
      requests++;
      await hold;
      await route.continue();
    });
    try {
      await answerDiagnostic(page, { doubleClickFirst: true });
      await page.getByRole('button', { name: 'Registrando diagnóstico...' }).waitFor();
      assert.equal(await page.getByText('Resultado inicial', { exact: true }).count(), 0);
      assert.equal(await page.getByRole('button', { name: 'Registrando diagnóstico...' }).isDisabled(), true);
    } finally {
      release();
    }
    await page.getByText('Resultado inicial', { exact: true }).waitFor();
    assert.equal(requests, 1);
  });
});

test('mobile: toque no diagnóstico e no contato com aviso de e-mail não confirmado', async () => {
  await inBrowser(devices['iPhone 13'], async (page) => {
    await answerDiagnostic(page, { touch: true });
    await page.getByText('Resultado inicial', { exact: true }).waitFor();
    await fillContact(page);
    mailMode = 'rejected';
    try {
      await page.getByRole('button', { name: 'Enviar para Mateus' }).tap();
      await page.getByText('Mensagem registrada. A notificação por e-mail ainda não foi confirmada.').waitFor();
      assert.equal(await page.getByPlaceholder('Assunto *').inputValue(), '');
      const widths = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
      assert.ok(widths[0] <= widths[1], `Horizontal overflow: ${widths.join(' / ')}`);
    } finally {
      mailMode = 'accepted';
    }
  });
});

for (const failure of ['falha de conexão', 'HTTP 500', 'JSON inválido', 'resposta contraditória', 'resposta perdida após gravação']) {
  test(`navegador: ${failure} preserva as respostas e repete o mesmo envio`, async () => {
    await inBrowser({}, async (page) => {
      const submissions = [];
      let persistedId;
      await page.route('**/api/leads', async (route) => {
        submissions.push({
          key: route.request().headers()['idempotency-key'],
          payload: route.request().postDataJSON()
        });
        if (submissions.length > 1) return route.continue();
        if (failure === 'falha de conexão') return route.abort('failed');
        if (failure === 'HTTP 500') return route.fulfill({ status: 500, json: { ok: false, error: 'Fictício' } });
        if (failure === 'JSON inválido') return route.fulfill({ status: 200, body: '<html>' });
        if (failure === 'resposta contraditória') {
          return route.fulfill({ status: 200, json: { ok: true, id: randomUUID(), emailSent: true, notificationStatus: 'failed' } });
        }
        const response = await route.fetch();
        persistedId = (await response.json()).id;
        return route.abort('failed');
      });
      await answerDiagnostic(page);
      await page.getByRole('status').waitFor();
      assert.equal(await page.getByText('Resultado inicial', { exact: true }).count(), 0);
      await page.getByRole('button', { name: 'Tentar novamente' }).click();
      await page.getByText('Resultado inicial', { exact: true }).waitFor();
      assert.equal(submissions.length, 2);
      assert.deepEqual(submissions[0], submissions[1]);
      const [saved, ...duplicates] = await byKey(submissions[0].key);
      assert.equal(duplicates.length, 0);
      if (persistedId) assert.equal(saved.id, persistedId);
      assert.equal(await sentFor(saved.id), 1);
    });
  });
}

test('navegador: e-mail inválido no diagnóstico e no contato não dispara requisições', async () => {
  await inBrowser({}, async (page) => {
    let requests = 0;
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().startsWith(origin + '/api/')) requests++;
    });
    await page.getByRole('button', { name: 'Diagnóstico', exact: true }).click();
    await page.getByPlaceholder('Seu nome *').fill(diagnostic.name);
    await page.getByPlaceholder('Seu e-mail *').fill('sem-dominio@example');
    await page.getByRole('button', { name: 'Iniciar diagnóstico' }).click();
    await page.getByText('Informe um e-mail válido para iniciar o diagnóstico.').waitFor();
    await fillContact(page);
    await page.getByPlaceholder('Seu e-mail *').fill('sem-dominio@example');
    await page.getByRole('button', { name: 'Enviar para Mateus' }).click();
    await page.getByText('Informe um e-mail válido.', { exact: true }).waitFor();
    assert.equal(requests, 0);
  });
});

test('contato desktop: clique duplo, falha de rede, dados preservados e chave reaproveitada', async () => {
  await inBrowser({}, async (page) => {
    const keys = [];
    await page.route('**/api/contact', async (route) => {
      keys.push(route.request().headers()['idempotency-key']);
      if (keys.length === 1) {
        await delay(250);
        return route.abort('failed');
      }
      return route.continue();
    });
    await fillContact(page);
    await page.getByRole('button', { name: 'Enviar para Mateus' }).dblclick();
    await page.getByText('Não foi possível conectar ao site. Tente novamente.').waitFor();
    assert.equal(await page.getByPlaceholder('Assunto *').inputValue(), contact.subject);
    assert.equal(await page.getByPlaceholder('Conte um pouco').inputValue(), contact.message);
    await page.getByRole('button', { name: 'Tentar novamente' }).click();
    await page.getByText('Mensagem enviada.', { exact: false }).waitFor();
    assert.equal(keys.length, 2);
    assert.equal(keys[0], keys[1]);
    assert.equal((await byKey(keys[0])).length, 1);
  });
});
