# Operação da captura de leads

O diagnóstico completo e o contato usam uma chave por envio. A primeira gravação cria o lead e a notificação pendente na mesma transação do PostgreSQL. A repetição com os mesmos dados devolve o ID original. O mesmo e-mail pode ser usado em novos envios. Uma página que perder a resposta pode repetir o envio enquanto estiver aberta.

## Testes isolados

Use Node.js 24, Chromium e uma máquina Linux x64 com usuário sem privilégios de root. A suíte sobe PostgreSQL descartável em loopback, aplica o schema e a migração e testa o build do site servido pelo Next.js. Um adaptador local encaminha as chamadas RPC ao PostgreSQL e simula as respostas do MailerSend. A suíte ignora as credenciais herdadas do shell, usa e-mails no domínio reservado `example.test` e bloqueia a rede externa da aplicação testada e das páginas do navegador.

```sh
npm ci
NEXT_TELEMETRY_DISABLED=1 npm run build
npx --no-install tsc --noEmit --incremental false
lead_test_tools="$(mktemp -d)"
npm install --prefix "$lead_test_tools" @embedded-postgres/linux-x64@17.12.0-beta.19 pg playwright-core
CHROMIUM_PATH=/usr/bin/chromium NODE_PATH="$lead_test_tools/node_modules" \
  node --test --test-reporter=tap tests/lead-capture.test.cjs
```

## Publicação após aprovação

1. Identifique o projeto Vercel vinculado ao repositório e confirme suas regras de preview e produção. Faça revisão local ou configure uma exclusão de implantação comprovada antes de enviar a branch. Use um ambiente privado e Supabase separado para homologar a migração com PostgREST real e notificação simulada.
2. No Supabase autorizado para produção, confirme o backup e aplique `supabase/migrations/202612090001_lead_capture.sql` antes do aplicativo. Após o commit da migração, verifique se o PostgREST reconhece `capture_site_lead`, `claim_lead_notification` e `resolve_lead_notification` no schema exposto. O código anterior continua compatível com as colunas adicionais.
3. Confirme no servidor a credencial de serviço do Supabase, `ADMIN_NOTIFY_EMAIL`, `MAILERSEND_API_TOKEN` e o remetente verificado em `EMAIL_FROM`. Configure um segredo aleatório exclusivo em `LEAD_NOTIFICATION_RETRY_TOKEN` para habilitar o reprocessamento. Publique frontend e APIs juntos, depois monitore os erros das APIs e os estados da fila. Páginas abertas antes da troca podem precisar ser recarregadas para adquirir o novo contrato de envio.

## Reprocessamento

Consulte primeiro o estado atual em `public.lead_notifications` e o histórico em `public.lead_notification_attempts`. O valor `sent` representa aceite pelo MailerSend com ID de mensagem. A entrega na caixa de entrada pode ser consultada no provedor. Uma tentativa `processing` há mais de cinco minutos passa a `uncertain` quando o envio é consultado novamente pelo fluxo de captura ou de reprocessamento.

| Estado | Ação |
| --- | --- |
| `pending` | Reprocesse pelo endpoint administrativo. |
| `failed` | Corrija a configuração ou a causa da recusa e reprocesse pelo endpoint administrativo. |
| `sent` | Consulte o identificador do provedor para acompanhar a entrega. |
| `processing` | Aguarde a tentativa em curso. Retorne após o prazo se ela permanecer aberta. |
| `uncertain` | Concilie com o provedor pelo ID da mensagem, quando disponível, ou pela tag com o UUID do lead. |

Envie `POST /api/admin/lead-notifications` com `Authorization: Bearer <segredo>`, `Content-Type: application/json` e corpo `{"leadId":"<uuid>"}`. A função do banco reserva exclusivamente uma tentativa antes do envio, inclusive quando dois operadores pedem reprocessamento simultâneo.

Para um resultado incerto, use `public.resolve_lead_notification` somente após conciliação. Informe o UUID, o número atual da tentativa e o estado esperado `uncertain`. Se o provedor confirmar o aceite, passe `sent` e o ID do provedor. Se confirmar que não houve aceite, passe `failed` e o motivo da conciliação antes de reprocessar. Mantenha o estado `uncertain` quando a evidência for insuficiente. Assim, uma eventual perda da confirmação do provedor tem revisão humana antes de qualquer novo envio.

## Rollback

Restaure o deployment anterior na Vercel e confirme que o domínio aponta para ele. Preserve a migração aditiva, os leads e o histórico das notificações. Durante o rollback, as notificações pendentes e incertas ficam registradas para retomada quando a versão corrigida voltar. Faça a conciliação das tentativas ainda abertas antes de reprocessar.
