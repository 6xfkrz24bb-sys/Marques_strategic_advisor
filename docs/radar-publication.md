# Radar Econômico MCE — fluxo de publicação verificável

## Escopo, invariantes e homologação

A fonte única continua sendo `app/radar/editions.json`. A Home escolhe a maior data ISO válida; /radar escolhe a data histórica solicitada ou a mais recente; a API de PDF usa a data exata e rejeita datas ausentes. O JSON não é reordenado nem reescrito pelo catálogo. Edições de 21 e 22/12/2026 são legado sem gráficos/análise integral; não inventar conteúdo retrospectivo. As demais exigem esses campos. O build falha para arquivo vazio, data impossível/duplicada, campos ausentes, fontes não HTTPS, gráficos vazios, valores não finitos, rótulos longos e séries fora de 2–7 pontos. A validação estrutural não substitui a pesquisa e a revisão editorial dos indicadores e suas fontes.

A Home tem o atributo `data-mce-radar-day`, já existente no componente de ações do Radar. O verificador público compara a edição real em ambas as rotas, não apenas BUILD/READY. Não altera cache, DNS, aliases, banco nem GA4. Não envia formulários, e-mails ou eventos de teste. Mantêm-se o renderizador de PDF, o cadastro, o consentimento e os eventos GA4 existentes.

### Comandos (Node 24, já utilizado no Vercel)

- `npm run radar:validate`: valida todo o arquivo; também integra `npm run build` antes de Next.
- `npm run radar:validate -- AAAA-MM-DD`: além da estrutura, exige que a maior data seja a edição esperada.
- `npm run radar:test`: testes locais, sem rede/serviços reais.
- `node --experimental-strip-types --test tests/analytics.test.cjs tests/analytics-client.test.cjs`: regressão de consentimento, Radar e Kiwify, sem tráfego real.
- `npm run radar:verify -- AAAA-MM-DD`: verifica as rotas públicas normal e com parâmetro único + no-cache. Se a resposta canônica estiver antiga e a fresca correta, investigar cache; se ambas antigas, conferir artefato/alias e SHA. Falha em qualquer verificação retorna código 1. Usar somente depois de promover o código que introduziu o marcador na Home; antes disso, verificar as datas visualmente nas páginas públicas. Se a rede do executor não permitir o domínio público, usar navegador/consulta autorizada, sem declarar sucesso pela ausência de acesso.

## Fluxo diário (proposta, depende de aprovação para produção e ajustes de agendamento)

As rotinas existentes de relatório (segunda a sexta) e publicação (sábado e domingo) continuam às 18h de Fortaleza. A rotina de segunda a sexta preserva o relatório integral privado no chat e o apêndice privado, se houver; nenhum dado interno entra na versão pública. O acompanhamento GA4/Looker temporário permanece separado da conclusão da publicação. Não adicionar API paga, plano, cron do Vercel nem serviço externo.

1. Gerar uma única edição pública integral datada em America/Fortaleza, com dados verificados, realizado/projetado e indisponíveis, comparações 2026/2027, indicadores, gráficos, análise, ações e fretes/cabotagem; a mesma versão pública compõe o chat e o PDF.
2. Ler HEAD da main e arquivo integral; preservar cada edição histórica. Se a data do dia já estiver completa, reutilizar sem alterar ou criar novo deploy. Inserir somente a edição do dia faltante ou corrigir, com evidência, uma edição do próprio dia. Nunca usar dados posteriores como se fossem do dia anterior. Nunca publicar placeholders como edição.
3. Validar o arquivo candidato **antes do commit** (estrutura do catálogo; data esperada; fontes, séries, seções e correspondência editorial). O build repete o controle estrutural. Se falhar, não alterar main nem sobrescrever a edição anterior.
4. Somente dentro da autorização de publicação diária já existente, gravar exclusivamente o JSON por commit baseado no HEAD lido, sem force, abortando se o HEAD mudar; releia e revalide, mantendo as edições de outra execução. Não misturar alterações de código ou configurações.
5. Consultar o Vercel pelo SHA exato e projeto correto, aguardar READY de production e verificar se o alias www.marquesadvisors.com.br está realmente apontando para esse deploy. READY/Success isoladamente não comprova publicação. Não promover deploy de preview, SHA desconhecido, versão antiga ou versão com alteração alheia. Não disparar novo deploy se a versão já estiver disponível.
6. Verificar o domínio público em / e /radar, versão canônica e recarga fresca, com a data e título esperados; confirmar resumo da edição, o botão de PDF vinculado à mesma data e a existência dos indicadores do JSON. Não cadastrar lead fictício em produção nem gerar tráfego sintético no GA4. Registrar data da edição, SHA, ID/target/estado do deploy, hora Fortaleza e resultado das quatro verificações. Somente classificar como publicado quando ambos os endereços confirmarem a edição.
7. Se o deploy ainda estiver processando, aguardar com limite e informar pendência, nunca marcar publicado sem confirmação. Em falha de build ou promoção, investigar e manter a última versão válida; não promover/reverter ou alterar configurações sem autorização específica. Entregar o relatório integral no chat ainda que a publicação falhe.

### Contingência às 19h de Fortaleza (proposta a aprovar)

Reutilizar as duas automações existentes, com uma segunda ocorrência no mesmo dia, às 19h (MO–FR na rotina macro; SA/SU na rotina fim de semana). Não executar novamente o relatório normal nem o acompanhamento GA4/Looker nessa ocorrência. A ocorrência das 19h confere a edição do dia, HEAD, registro de execução/commit, deploy e domínio (normal/fresco) antes de tentar qualquer recuperação. Se tudo estiver correto, encerrar silenciosamente. Se faltar o commit, usar o relatório público integral da execução das 18h quando disponível; se não existir, reconstituir **a edição do próprio dia** somente após pesquisa verificável e validação integral, preservando histórico. Se o commit existir, continuar verificando o deploy/alias, sem commit ou deploy duplicado. Se houver execução concorrente em andamento, não disputar a escrita. Se a edição permanecer ausente, divergente ou inacessível, avisar Mateus uma vez no chat, com etapa, evidência e próximo passo; não enviar e-mails, alterar DNS, banco, GA4, plano ou promover deploy duvidoso.

Apenas após aprovação explícita de Mateus: atualizar os dois prompts e horários mantendo os demais requisitos, o chat de destino, as regras de privacidade e o bloco de monitoramento GA4/Looker; confirmar próximas execuções das 18h e 19h. Se a plataforma não aceitar duas ocorrências diárias ou exigir gasto adicional, preservar as automações atuais e pedir decisão antes de mudar a rotina.

## Homologação e aceite

1. Testes offline do catálogo e monitor com HTML simulado; regressões GA4 e histórico.
2. Preview isolado do Vercel, nunca associar domínio oficial. Testar Home e /radar em data atual/histórica, marcador de data, formulário da edição e histórico. Se a configuração de fixture isolada permitir, baixar PDF com o endereço de teste autorizado somente no preview e verificar cabeçalho/data, seções, gráficos e número de páginas. Não criar lead, evento comercial ou compra em produção.
3. Confirmar que main e domínio oficial continuam na versão pré-existente. Apresentar resultado, limitações e diff. Sem merge, promoção ou ativação das mudanças de agendamento até autorização explícita.
