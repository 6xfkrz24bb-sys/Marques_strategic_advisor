import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Privacidade e cookies | MCE',
  description: 'Preferências de privacidade da Marques Consultoria Estratégica.'
};

export default function PrivacyPage() {
  return <main className="mx-auto max-w-3xl px-6 py-12 text-brand-ivory">
    <a href="/" className="text-brand-gold underline">Voltar à MCE</a>
    <h1 className="mt-7 text-3xl text-brand-gold">Privacidade e cookies</h1>
    <p className="mt-4">A Marques Consultoria Estratégica (MCE) respeita suas escolhas de privacidade.</p>
    <section className="mt-8 space-y-3">
      <h2 className="text-xl text-brand-gold">Funcionamento do site</h2>
      <p>Preferências, segurança e serviços solicitados podem exigir armazenamento essencial. Escolher não autorizar estatísticas ou publicidade não impede o uso das ferramentas, o download ou a compra.</p>
      <h2 className="text-xl text-brand-gold">Estatísticas opcionais</h2>
      <p>Quando você autoriza, utilizamos o Google Analytics para medir páginas, interações com ferramentas, downloads, registros comerciais e cliques. Se houver integração habilitada, uma referência aleatória temporária poderá conectar o checkout a uma compra aprovada. Não enviamos nome, e-mail, CPF, telefone, respostas de diagnóstico ou dados das planilhas ao Analytics.</p>
      <h2 className="text-xl text-brand-gold">Medição de campanhas</h2>
      <p>É opcional e separada das estatísticas. Se habilitada e autorizada, a tag do Google Ads mede campanhas; não configuramos personalização de anúncios. Esses serviços do Google podem envolver tratamento internacional de dados. Consulte a <a href="https://policies.google.com/privacy?hl=pt-BR" className="text-brand-gold underline" rel="noopener noreferrer">política de privacidade do Google</a>.</p>
      <h2 className="text-xl text-brand-gold">Cadastros e compras</h2>
      <p>Dados fornecidos para baixar relatórios ou entrar em contato são tratados para atender à sua solicitação. Pagamentos e entrega são realizados pela plataforma de checkout; a MCE registra os dados mínimos necessários à reconciliação comercial. Esses tratamentos não dependem de autorização para Analytics.</p>
      <h2 className="text-xl text-brand-gold">Preferências e retenção</h2>
      <p>Sua escolha é armazenada neste navegador por até 180 dias. Você pode recusar ou modificar as preferências a qualquer momento pelo botão ao fim desta página. A retenção granular planejada no GA4 é de dois meses; a referência temporária de checkout é limitada a 7 dias para vincular a compra. Registros comerciais permanecem sujeitos às obrigações legais pertinentes.</p>
      <h2 className="text-xl text-brand-gold">Seus direitos</h2>
      <p>Para solicitar informações, correção, exclusão ou exercer outros direitos relativos aos seus dados, utilize o <a href="/?contato=geral" className="text-brand-gold underline">canal de contato da MCE</a>. A revogação do consentimento impede novas coletas opcionais; não altera tratamentos anteriores legítimos.</p>
    </section>
  </main>;
}
