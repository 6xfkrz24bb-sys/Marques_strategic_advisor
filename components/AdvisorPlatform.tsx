'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BadgeDollarSign, BarChart3, Boxes, BriefcaseBusiness, Calculator, CheckCircle2,
  ClipboardList, Cpu, CreditCard, Crown, Mail, Megaphone, MessageCircle, Scale, ShieldCheck, Sparkles, Target,
  TrendingUp, Truck, UsersRound, Workflow
} from 'lucide-react';
import { advisors, getAdvisor } from '@/lib/advisors';
import { isEmail } from '@/lib/api-validation';
import { LeadSubmissionError, submitSiteLead } from '@/lib/lead-submission';

type ViewName = 'inicio' | 'areas' | 'diagnostico' | 'contato';
type ContactForm = { name: string; email: string; whatsapp: string; company: string; subject: string; message: string };

const iconMap = { BadgeDollarSign, Boxes, BriefcaseBusiness, Calculator, ClipboardList, Cpu, CreditCard, Crown, Megaphone, Scale, ShieldCheck, Target, Truck, UsersRound, Workflow };
const emptyContact: ContactForm = { name: '', email: '', whatsapp: '', company: '', subject: '', message: '' };
const fieldClass = 'border border-brand-ivory/[0.08] bg-brand-night/70 p-3 text-sm font-light text-brand-ivory placeholder:text-brand-muted outline-none transition focus:border-brand-gold/60';
const goldButtonClass = 'border text-brand-gold transition-colors';
const primaryButtonClass = `${goldButtonClass} border-brand-rim bg-brand-button text-[11px] font-medium uppercase tracking-[0.16em] hover:bg-brand-button-hover`;
const outlineButtonClass = `${goldButtonClass} border-brand-rim hover:bg-brand-button`;
const buttonClass = `${outlineButtonClass} px-6 py-3 text-[11px] font-medium uppercase tracking-[0.16em]`;

const freeTools = [
  { slug: 'estoque', title: 'Estoque', question: 'Quanto dinheiro está parado e o que pode faltar?', Icon: Boxes },
  { slug: 'fluxo-de-caixa', title: 'Fluxo de caixa', question: 'Quando o saldo pode ficar negativo?', Icon: TrendingUp },
  { slug: 'dre', title: 'DRE gerencial', question: 'Em quais períodos a operação perdeu margem?', Icon: BarChart3 },
  { slug: 'precos', title: 'Formação de preço', question: 'Seu preço cobre os custos e a margem desejada?', Icon: Calculator },
  { slug: 'fornecedores', title: 'Fornecedores', question: 'Quem entrega no prazo e concentra suas compras?', Icon: Truck }
];
const stockExample = [
  { item: 'Embalagem M', signal: 'Sem venda há 75 dias', action: 'Rever novas compras' },
  { item: 'Embalagem G', signal: 'Estoque para 8 dias', action: 'Priorizar reposição' },
  { item: 'Fita adesiva', signal: 'Estoque para 24 dias', action: 'Acompanhar' },
];
const stockSubject = 'Interesse no Raio-X de Estoque';
const stockDefaultMessage = 'Quero saber como funciona o Raio-X de Estoque para minha empresa.';

function maturity(score: number) {
  if (score < 40) return { label: 'Nível crítico', text: 'Há fragilidades importantes que podem afetar caixa, margem ou continuidade. A prioridade é organizar controles básicos e atacar os riscos mais urgentes.' };
  if (score < 70) return { label: 'Nível de atenção', text: 'A empresa já possui algumas práticas, mas ainda há lacunas relevantes. Um plano de ação focado pode gerar ganhos rápidos e reduzir exposição.' };
  if (score < 85) return { label: 'Nível estruturado', text: 'A gestão apresenta boa base. O próximo passo é aumentar consistência, integração entre áreas e qualidade dos indicadores.' };
  return { label: 'Nível avançado', text: 'A área demonstra maturidade elevada. As oportunidades estão em refinamento, inovação, produtividade e criação de vantagem competitiva.' };
}

export function AdvisorPlatform({radar}: {radar?: import("react").ReactNode}) {
  const [view, setView] = useState<ViewName>('inicio');
  const [reportFile, setReportFile] = useState<File | null>(null);
  const [stockContact, setStockContact] = useState(false);
  const [diagnosticAdvisorId, setDiagnosticAdvisorId] = useState('ceo');
  const [quizStep, setQuizStep] = useState(0);
  const [quizAnswers, setQuizAnswers] = useState<boolean[]>([]);
  const [quizFinished, setQuizFinished] = useState(false);
  const [diagnosticStarted, setDiagnosticStarted] = useState(false);
  const [leadName, setLeadName] = useState('');
  const [leadEmail, setLeadEmail] = useState('');
  const [leadWhatsapp, setLeadWhatsapp] = useState('');
  const [leadCompany, setLeadCompany] = useState('');
  const [contact, setContact] = useState<ContactForm>(emptyContact);
  const [diagnosticNotice, setDiagnosticNotice] = useState('');
  const [contactNotice, setContactNotice] = useState('');
  const [diagnosticBusy, setDiagnosticBusy] = useState(false);
  const [contactBusy, setContactBusy] = useState(false);
  const [contactNeedsRetry, setContactNeedsRetry] = useState(false);
  const diagnosticKey = useRef<string | null>(null);
  const contactKey = useRef<string | null>(null);
  const diagnosticInFlight = useRef(false);
  const contactInFlight = useRef(false);
  const answeredStep = useRef(-1);

  const diagnosticArea = getAdvisor(diagnosticAdvisorId) ?? advisors[0];
  const score = quizFinished ? Math.round((quizAnswers.filter(Boolean).length / diagnosticArea.questions.length) * 100) : 0;
  const scoreContext = useMemo(() => maturity(score), [score]);
  const diagnosticNeedsRetry = quizAnswers.length === diagnosticArea.questions.length && !quizFinished;
  const alertMessage = view === 'diagnostico' ? diagnosticNotice : view === 'contato' ? contactNotice : '';

  function navigate(nextView: ViewName) {
    if (nextView !== 'contato' && !contactKey.current && !contactInFlight.current) setReportFile(null);
    setView(nextView);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function startDiagnostic(id: string) {
    if (diagnosticInFlight.current || diagnosticNeedsRetry) {
      navigate('diagnostico');
      return;
    }
    diagnosticKey.current = null;
    answeredStep.current = -1;
    setDiagnosticNotice('');
    setDiagnosticAdvisorId(id);
    setQuizStep(0);
    setQuizAnswers([]);
    setQuizFinished(false);
    setDiagnosticStarted(false);
    navigate('diagnostico');
  }

  function submitDiagnostic(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = leadName.trim();
    const email = leadEmail.trim();
    if (!name || !isEmail(email)) {
      setDiagnosticNotice(!name ? 'Informe seu nome para iniciar o diagnóstico.' : 'Informe um e-mail válido para iniciar o diagnóstico.');
      return;
    }
    setLeadName(name);
    setLeadEmail(email);
    setDiagnosticNotice('');
    setDiagnosticStarted(true);
  }

  function answerQuestion(answer: boolean, event: React.MouseEvent<HTMLButtonElement>) {
    const pointerType = (event.nativeEvent as PointerEvent).pointerType;
    const mouseClick = pointerType ? pointerType === 'mouse' : !window.matchMedia('(pointer: coarse)').matches;
    if ((mouseClick && event.detail > 1) || answeredStep.current === quizStep) return;
    answeredStep.current = quizStep;
    const nextAnswers = [...quizAnswers, answer];
    setQuizAnswers(nextAnswers);
    if (nextAnswers.length < diagnosticArea.questions.length) {
      setQuizStep(nextAnswers.length);
      return;
    }
    void saveDiagnostic(nextAnswers);
  }

  async function saveDiagnostic(answers: boolean[]) {
    if (diagnosticInFlight.current) return;
    diagnosticInFlight.current = true;
    setDiagnosticBusy(true);
    setDiagnosticNotice('');
    try {
      diagnosticKey.current ??= crypto.randomUUID();
      const confirmation = await submitSiteLead('/api/leads', diagnosticKey.current, {
        name: leadName, email: leadEmail, whatsapp: leadWhatsapp, company: leadCompany,
        agentId: diagnosticArea.id, answers
      });
      setQuizFinished(true);
      if (!confirmation.emailSent) {
        setDiagnosticNotice('Diagnóstico registrado. A notificação por e-mail ainda não foi confirmada.');
      }
    } catch (error) {
      setDiagnosticNotice(error instanceof LeadSubmissionError ? error.message : 'Não foi possível confirmar o diagnóstico. Tente novamente.');
    } finally {
      diagnosticInFlight.current = false;
      setDiagnosticBusy(false);
    }
  }

  useEffect(() => {
    const destination = new URLSearchParams(window.location.search).get('contato');
    if (destination === 'estoque' || destination === 'geral') {
      setStockContact(destination === 'estoque');
      setView('contato');
    }
  }, []);

  function openContact(forStock: boolean) {
    if (!contactKey.current && !contactInFlight.current && forStock !== stockContact) {
      setContact((previous) => ({ ...emptyContact, name: previous.name, email: previous.email }));
      setContactNotice('');
      setStockContact(forStock);
    }
    navigate('contato');
  }

  function requestPersonalAnalysis() {
    if (contactKey.current || contactInFlight.current) {
      navigate('contato');
      return;
    }
    setContactNotice('');
    setStockContact(false);
    setContact({
      name: leadName, email: leadEmail, whatsapp: leadWhatsapp, company: leadCompany,
      subject: `Análise personalizada — ${diagnosticArea.title}`,
      message: `Fiz o diagnóstico inicial de ${diagnosticArea.title} e obtive ${score}% (${scoreContext.label}). Gostaria de conversar sobre os principais riscos e oportunidades da minha empresa.`
    });
    navigate('contato');
  }

  async function submitContact(event: React.FormEvent) {
    event.preventDefault();
    if (contactInFlight.current) return;
    if (!isEmail(contact.email.trim())) {
      setContactNotice('Informe um e-mail válido.');
      return;
    }
    contactInFlight.current = true;
    setContactBusy(true);
    setContactNotice('');
    try {
      let report;
      if (reportFile) {
        if (!/\.(xlsx|csv)$/i.test(reportFile.name) || reportFile.size > 2000000 || !reportFile.size) {
          setContactNotice('Escolha um XLSX ou CSV não vazio de até 2 MB.');
          return;
        }
        const data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result).split(',')[1]);
          reader.onerror = () => reject(new Error('Falha ao ler o anexo.'));
          reader.readAsDataURL(reportFile);
        });
        report = { format: reportFile.name.split('.').pop()?.toLowerCase(), content: data, consent: true };
      }
      contactKey.current ??= crypto.randomUUID();
      const payload = stockContact
        ? { ...contact, subject: stockSubject, message: contact.message.trim() || stockDefaultMessage }
        : contact;
      const confirmation = await submitSiteLead('/api/contact', contactKey.current, { ...payload, report });
      contactKey.current = null;
      setContactNeedsRetry(false);
      setReportFile(null);
      setContact(emptyContact);
      setContactNotice(confirmation.emailSent
        ? 'Mensagem enviada. A MCE entrará em contato pelo e-mail ou WhatsApp informado.'
        : 'Mensagem registrada. A notificação por e-mail ainda não foi confirmada.');
    } catch (error) {
      if (error instanceof LeadSubmissionError && error.validationError) contactKey.current = null;
      setContactNeedsRetry(Boolean(contactKey.current));
      setContactNotice(error instanceof LeadSubmissionError ? error.message : 'Não foi possível confirmar o registro. Tente novamente.');
    } finally {
      contactInFlight.current = false;
      setContactBusy(false);
    }
  }

  function renderIcon(iconName: string) {
    const Icon = iconMap[iconName as keyof typeof iconMap] || Sparkles;
    return <Icon className="h-5 w-5 stroke-[1.35] text-brand-gold" aria-hidden="true" />;
  }

  return (
    <main className="min-h-screen consulting-page bg-brand-night text-brand-ivory">
      <nav className="sticky top-0 z-40 border-b border-brand-ivory/[0.06] bg-brand-night/95 px-4 py-4 backdrop-blur md:px-10">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <button onClick={() => navigate('inicio')} className="flex items-center gap-2 text-left" aria-label="Ir para o início">
            <TrendingUp className="h-5 w-5 stroke-[2.8] text-[#F59E0B]" />
            <span className="mce-signature text-brand-ivory">Marques Consultoria Estratégica</span>
          </button>
          <div className="flex items-center gap-3 text-[10px] font-medium uppercase tracking-[0.16em] text-brand-muted sm:gap-6">
            <button onClick={() => navigate('areas')} className="hidden hover:text-brand-gold md:block">Áreas de atuação</button>
            <button onClick={() => startDiagnostic('ceo')} className="hover:text-brand-gold">Diagnóstico</button>
            <button onClick={() => openContact(false)} className={`${outlineButtonClass} px-3 py-2`}>Fale com a MCE</button>
          </div>
        </div>
      </nav>

      {alertMessage && <div role="status" className="mx-auto mt-4 max-w-4xl border border-brand-gold/20 bg-brand-gold/[0.07] px-4 py-3 text-sm font-light text-brand-ivory">{alertMessage}</div>}

      {view === 'inicio' && <>
        {radar}
        <section className="mx-auto max-w-7xl px-6 pb-8 pt-12 lg:px-10 lg:pt-16">
          <p className="text-[11px] uppercase tracking-[.2em] text-brand-gold">Ferramentas gratuitas</p>
          <h1 className="mt-4 text-4xl font-extralight text-brand-ivory md:text-5xl">O que você quer analisar?</h1>
          <p className="mt-4 max-w-3xl text-brand-muted">Escolha um tema e teste com exemplos ou com um relatório do seu sistema. Os dados ficam no navegador.</p>
          <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {freeTools.map(({slug,title,question,Icon}) => (
              <a key={slug} href={`/ferramentas.html?analise=${slug}`} className="group flex flex-col border border-brand-line bg-brand-panel/75 p-5 transition hover:border-brand-gold focus-visible:outline-brand-gold">
                <Icon aria-hidden="true" className="h-6 w-6 stroke-[1.4] text-brand-gold"/>
                <h2 className="mt-4 text-lg font-medium">{title}</h2>
                <p className="mb-5 mt-2 text-sm leading-relaxed text-brand-muted">{question}</p>
                <span className="mt-auto text-sm font-medium text-brand-gold group-hover:underline">Fazer análise gratuita ↗</span>
              </a>
            ))}
          </div>
        </section>
        <section id="raio-x-estoque" className="mx-auto grid max-w-7xl scroll-mt-28 items-center gap-10 px-6 py-14 lg:grid-cols-[1.15fr_0.85fr] lg:gap-14 lg:px-10 lg:py-24">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-[0.24em] text-brand-gold">Raio-X de Estoque para pequenos distribuidores</p>
            <h2 className="mt-6 max-w-4xl text-4xl font-extralight leading-[1.12] text-brand-ivory md:text-6xl">Descubra quanto dinheiro está parado no seu estoque <span className="font-light text-brand-gold">e o que comprar primeiro.</span></h2>
            <p className="mt-6 max-w-2xl text-base font-light leading-relaxed text-brand-muted md:text-lg">Envie uma planilha simples e receba uma análise em Excel com o valor do estoque parado, as prioridades de reposição e três ações para decidir o que fazer primeiro.</p>
            <p className="mt-4 text-sm font-light leading-relaxed text-brand-muted">Até 200 itens. Entrega em até 5 dias úteis após o recebimento da base completa.</p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <a href="/ferramentas.html" className={`${primaryButtonClass} px-6 py-4`}>Ver o painel e baixar Excel demo</a>
              <button onClick={() => openContact(true)} className={`${outlineButtonClass} px-6 py-4`}>Quero avaliar meu estoque</button>
              <button onClick={() => navigate('areas')} className={buttonClass}>Ver diagnósticos gratuitos</button>
            </div>
          </div>
          <aside aria-labelledby="stock-example-title" className="min-w-0 border border-brand-gold/25 bg-brand-panel/80 p-5 shadow-2xl shadow-black/10 sm:p-8">
            <p className="text-[11px] font-medium uppercase tracking-[0.20em] text-brand-gold">Exemplo fictício</p>
            <h2 id="stock-example-title" className="mt-3 text-2xl font-extralight text-brand-ivory">Veja como fica a análise</h2>
            <p className="mt-5 text-xl font-light text-brand-gold">R$ 1.920 em estoque sem venda recente</p>
            <ul className="mt-4 divide-y divide-brand-ivory/[0.08]">
              {stockExample.map(({ item, signal, action }) => <li key={item} className="grid gap-1 py-3 text-sm md:grid-cols-[0.75fr_1fr] md:gap-x-4">
                <span className="font-medium text-brand-ivory">{item}</span>
                <span className="text-brand-muted">{signal}</span>
                <span className="text-xs text-brand-gold md:col-start-2">{action}</span>
              </li>)}
            </ul>
            <p className="mt-4 text-xs font-light leading-relaxed text-brand-muted">Dados simulados para mostrar o formato da entrega, sem promessa de economia.</p>
          </aside>
        </section>

        <section className="border-y border-brand-ivory/[0.05] bg-brand-panel/40"><div className="mx-auto grid max-w-7xl gap-4 px-6 py-12 md:grid-cols-3 lg:px-10">
          {[[BarChart3, 'Visão clara', 'Indicadores e análises para enxergar onde o resultado é criado ou perdido.'], [CheckCircle2, 'Prioridades práticas', 'Planos de ação realistas, com responsáveis, prazos e impacto esperado.'], [BriefcaseBusiness, 'Atuação próxima', 'Consultoria conduzida diretamente por um profissional experiente, apoiado por tecnologia.']].map(([Icon, title, text]) => {
            const CardIcon = Icon as typeof BarChart3;
            return <article key={String(title)} className="border border-brand-ivory/[0.06] bg-brand-night/60 p-7"><CardIcon className="h-5 w-5 stroke-[1.35] text-brand-gold" /><h2 className="mt-5 text-sm font-medium uppercase tracking-[0.14em] text-brand-ivory">{String(title)}</h2><p className="mt-3 text-sm font-light leading-relaxed text-brand-muted">{String(text)}</p></article>;
          })}
        </div></section>

        <section className="mx-auto max-w-7xl px-6 py-16 lg:px-10">
          <div className="flex flex-col justify-between gap-5 md:flex-row md:items-end"><div><p className="text-[11px] font-medium uppercase tracking-[0.22em] text-brand-gold">Diagnósticos por área</p><h2 className="mt-4 text-3xl font-extralight text-brand-ivory">Comece pelo desafio mais importante da sua empresa</h2></div><button onClick={() => navigate('areas')} className="text-left text-[11px] font-medium uppercase tracking-[0.16em] text-brand-gold">Ver todas as áreas</button></div>
          <div className="mt-9 grid gap-4 md:grid-cols-2 lg:grid-cols-4">{advisors.slice(0, 8).map((area) => <button key={area.id} onClick={() => startDiagnostic(area.id)} className="group border border-brand-ivory/[0.06] bg-brand-panel/60 p-6 text-left transition hover:border-brand-rim hover:bg-brand-button">{renderIcon(area.icon)}<h3 className="mt-5 text-sm font-medium uppercase tracking-[0.12em] text-brand-ivory group-hover:text-brand-gold">{area.title}</h3><p className="mt-3 text-xs font-light leading-relaxed text-brand-muted/90">{area.desc}</p></button>)}</div>
        </section>
      </>}

      {view === 'areas' && <section className="mx-auto max-w-7xl px-6 py-14 lg:px-10">
        <p className="text-[11px] font-medium uppercase tracking-[0.22em] text-brand-gold">Áreas de atuação</p><h1 className="mt-4 text-3xl font-extralight text-brand-ivory md:text-4xl">Escolha uma área para fazer o diagnóstico inicial</h1><p className="mt-5 max-w-3xl text-sm font-light leading-relaxed text-brand-muted">Os diagnósticos são gratuitos, levam poucos minutos e ajudam a identificar o nível de estrutura da empresa. Não substituem uma análise aprofundada do negócio.</p>
        <div className="mt-10 grid gap-4 md:grid-cols-2 xl:grid-cols-3">{advisors.map((area) => <article key={area.id} className="flex flex-col justify-between border border-brand-ivory/[0.06] bg-brand-panel/60 p-7"><div><div className="flex items-start gap-4">{renderIcon(area.icon)}<div><h2 className="text-sm font-medium uppercase tracking-[0.12em] text-brand-ivory">{area.title}</h2><p className="mt-1 text-[10px] font-light uppercase tracking-[0.16em] text-brand-muted/90">{area.boardTitle}</p></div></div><p className="mt-6 text-sm font-light leading-relaxed text-brand-muted">{area.desc}</p></div><button onClick={() => startDiagnostic(area.id)} className={`mt-7 ${buttonClass}`}>Fazer diagnóstico</button></article>)}</div>
      </section>}

      {view === 'diagnostico' && <section className="mx-auto max-w-3xl px-6 py-14">
        <p className="text-[11px] font-medium uppercase tracking-[0.22em] text-brand-gold">Diagnóstico inicial gratuito</p><h1 className="mt-4 text-3xl font-extralight text-brand-ivory">{diagnosticArea.title}</h1><p className="mt-3 text-sm font-light text-brand-muted">{diagnosticArea.desc}</p>
        {!diagnosticStarted ? <form onSubmit={submitDiagnostic} className="mt-9 grid gap-4 border border-brand-ivory/[0.06] bg-brand-panel/60 p-7 sm:grid-cols-2"><div className="mb-2 sm:col-span-2"><h2 className="font-normal text-brand-ivory">Antes de começar</h2><p className="mt-2 text-sm font-light leading-relaxed text-brand-muted">Informe seus dados para relacionarmos o resultado ao contexto da sua empresa.</p></div><input required placeholder="Seu nome *" value={leadName} onChange={(e) => setLeadName(e.target.value)} className={fieldClass} /><input required type="email" maxLength={180} placeholder="Seu e-mail *" value={leadEmail} onChange={(e) => setLeadEmail(e.target.value)} className={fieldClass} /><input placeholder="WhatsApp" value={leadWhatsapp} onChange={(e) => setLeadWhatsapp(e.target.value)} className={fieldClass} /><input placeholder="Empresa ou negócio" value={leadCompany} onChange={(e) => setLeadCompany(e.target.value)} className={fieldClass} /><button type="submit" className={`${primaryButtonClass} py-3 sm:col-span-2`}>Iniciar diagnóstico</button></form>
        : quizFinished ? <div className="mt-9 border border-brand-ivory/[0.06] bg-brand-panel/60 p-8"><p className="text-[11px] font-medium uppercase tracking-[0.18em] text-brand-muted/90">Resultado inicial</p><div className="mt-5 flex flex-col gap-2 sm:flex-row sm:items-end sm:gap-5"><span className="text-6xl font-extralight text-brand-gold">{score}%</span><span className="pb-2 text-lg font-light text-brand-ivory">{scoreContext.label}</span></div><p className="mt-6 text-sm font-light leading-relaxed text-brand-ivory/85">{scoreContext.text}</p><div className="mt-7 border-l border-brand-gold/60 bg-brand-night/70 p-4 text-sm font-light leading-relaxed text-brand-muted">Este resultado é uma triagem inicial. Uma recomendação segura depende de contexto, dados e entendimento das prioridades do negócio.</div><div className="mt-8 flex flex-col gap-3 sm:flex-row"><button onClick={requestPersonalAnalysis} className={`${primaryButtonClass} px-6 py-3`}>Quero uma análise personalizada</button><button onClick={() => navigate('areas')} className={buttonClass}>Avaliar outra área</button></div></div>
        : <div className="mt-9 border border-brand-ivory/[0.06] bg-brand-panel/60 p-8"><div className="flex justify-between gap-4 text-[10px] font-medium uppercase tracking-[0.16em] text-brand-muted/90"><span>{diagnosticArea.title}</span><span>{quizStep + 1} de {diagnosticArea.questions.length}</span></div><div className="mt-6 h-px bg-brand-line"><div className="h-px bg-brand-gold transition-all" style={{ width: `${((quizStep + 1) / diagnosticArea.questions.length) * 100}%` }} /></div><p className="mt-8 min-h-20 text-xl font-extralight leading-relaxed text-brand-ivory">{diagnosticArea.questions[quizStep]}</p>{diagnosticNeedsRetry
          ? <button disabled={diagnosticBusy} onClick={() => void saveDiagnostic(quizAnswers)} className={`${primaryButtonClass} mt-8 px-6 py-3 disabled:opacity-60`}>{diagnosticBusy ? 'Registrando diagnóstico...' : 'Tentar novamente'}</button>
          : <div key={quizStep} className="mt-8 grid grid-cols-2 gap-4"><button onClick={(event) => answerQuestion(true, event)} className={`${primaryButtonClass} py-3`}>Sim</button><button onClick={(event) => answerQuestion(false, event)} className="border border-brand-ivory/10 py-3 text-[11px] font-medium uppercase tracking-[0.16em] text-brand-ivory hover:bg-brand-ivory/[0.04]">Não</button></div>}</div>}
      </section>}

      {view === 'contato' && <section className="mx-auto grid max-w-5xl gap-12 px-6 py-14 lg:grid-cols-[0.8fr_1.2fr]">
        <div><Mail className="h-7 w-7 stroke-[1.25] text-brand-gold" /><p className="mt-7 text-[11px] font-medium uppercase tracking-[0.22em] text-brand-gold">{stockContact ? 'Raio-X de Estoque' : 'Contato direto'}</p><h1 className="mt-4 text-3xl font-extralight text-brand-ivory">{stockContact ? 'Vamos avaliar seu estoque?' : 'Vamos conversar sobre a sua empresa?'}</h1><p className="mt-6 text-sm font-light leading-relaxed text-brand-muted">{stockContact ? 'Deixe seu nome e e-mail. A MCE entrará em contato para combinar o escopo e o valor antes de iniciar a análise. Se preferir, anexe um relatório sem dados pessoais.' : 'Descreva brevemente o desafio. A MCE responderá pelo e-mail ou WhatsApp informado.'}</p><details className="mt-8 text-sm text-brand-muted"><summary className="cursor-pointer text-brand-gold">Responsável técnico</summary><p className="mt-2">Mateus Chaves Marques · CRA-CE 10732</p></details></div>
        <form onSubmit={submitContact} className="grid gap-4 border border-brand-ivory/[0.06] bg-brand-panel/60 p-7 sm:grid-cols-2"><fieldset disabled={contactBusy || contactNeedsRetry} className="contents"><input required placeholder="Seu nome *" value={contact.name} onChange={(e) => setContact({ ...contact, name: e.target.value })} className={fieldClass} /><input required type="email" placeholder="Seu e-mail *" value={contact.email} onChange={(e) => setContact({ ...contact, email: e.target.value })} className={fieldClass} />{stockContact
          ? <textarea aria-label="Qual é o seu maior desafio com estoque? (opcional)" placeholder="Qual é o seu maior desafio com estoque? (opcional)" maxLength={1000} value={contact.message} onChange={(e) => setContact({ ...contact, message: e.target.value })} className={`${fieldClass} min-h-24 sm:col-span-2`} />
          : <><input placeholder="WhatsApp" value={contact.whatsapp} onChange={(e) => setContact({ ...contact, whatsapp: e.target.value })} className={fieldClass} /><input placeholder="Empresa ou negócio" value={contact.company} onChange={(e) => setContact({ ...contact, company: e.target.value })} className={fieldClass} /><input required placeholder="Assunto *" value={contact.subject} onChange={(e) => setContact({ ...contact, subject: e.target.value })} className={`${fieldClass} sm:col-span-2`} /><textarea required placeholder="Conte um pouco sobre o desafio da empresa *" value={contact.message} onChange={(e) => setContact({ ...contact, message: e.target.value })} className={`${fieldClass} min-h-36 sm:col-span-2`} /></>}
          <div className="sm:col-span-2 rounded border border-brand-gold/30 p-4 text-sm text-brand-muted">
            <label className="block text-brand-ivory">Relatório para análise (opcional)
              <input type="file" accept=".xlsx,.csv" key={reportFile ? 'selected' : 'empty'} className="mt-3 block w-full text-sm file:mr-3 file:rounded file:border-0 file:bg-brand-gold file:px-3 file:py-2 file:text-brand-night" hidden={!!reportFile} style={reportFile ? { display: 'none' } : undefined} onChange={e => {setReportFile(e.target.files?.[0] ?? null); setContactNotice('');}} />
            </label>
            <p className="mt-2">XLSX apenas com valores ou CSV UTF-8, até 2 MB. Remova fórmulas, links, macros, dados pessoais e abas desnecessárias.</p>
            {reportFile && <><p className="mt-3 break-all text-brand-ivory">{reportFile.name} · {Math.ceil(reportFile.size / 1000)} KB <button type="button" className="ml-2 text-brand-gold underline" onClick={() => setReportFile(null)}>Remover</button></p>
            <label className="mt-3 flex items-start gap-2"><input className="mt-1" type="checkbox" required />Autorizo o registro do arquivo junto à solicitação e seu envio por e-mail à Marques Consultoria Estratégica para análise.</label></>}
          </div>
          </fieldset><button disabled={contactBusy} className={`${primaryButtonClass} py-3 disabled:opacity-60 sm:col-span-2`}>{contactBusy ? 'Enviando...' : contactNeedsRetry ? 'Tentar novamente' : 'Enviar para a MCE'}</button></form>
      </section>}

      <section aria-labelledby="mce-whatsapp-title" className="mx-auto max-w-7xl px-6 pt-6 lg:px-10">
        <div className="relative overflow-hidden rounded-2xl border border-brand-gold/30 bg-gradient-to-br from-[#17283C] to-brand-night p-6 shadow-xl shadow-black/20 sm:p-9 lg:p-10">
          <div className="flex flex-col gap-7 sm:flex-row sm:items-center sm:justify-between lg:gap-14">
            <div className="min-w-0">
              <div className="mb-5 inline-flex items-center gap-2.5 text-brand-gold">
                <TrendingUp aria-hidden="true" className="h-6 w-6 stroke-[1.6]" />
                <span className="text-xl font-semibold tracking-[0.14em]">MCE</span>
                <span className="border-l border-brand-gold/35 pl-2.5 text-xs font-medium uppercase tracking-[0.12em]">Consultoria</span>
              </div>
              <h2 id="mce-whatsapp-title" className="text-2xl font-light leading-tight text-brand-ivory sm:text-3xl lg:text-4xl">Fale diretamente com um consultor</h2>
              <a href="https://wa.me/5585991366433?s=p" target="_blank" rel="noopener noreferrer" className="mt-6 inline-flex min-h-12 w-full items-center justify-center gap-2.5 rounded-lg border border-[#438A70] bg-[#17664E] px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-[#1C795B] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-gold sm:w-auto"><MessageCircle aria-hidden="true" className="h-5 w-5 stroke-[1.8]" />Conversar no WhatsApp</a>
            </div>
            <div className="hidden shrink-0 flex-col items-center gap-3 sm:flex">
              <a href="https://wa.me/5585991366433?s=p" target="_blank" rel="noopener noreferrer" aria-label="Abrir conversa com a MCE pelo WhatsApp" className="rounded-xl bg-white p-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-gold">
                <img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAASgAAAEoCAIAAABkZftOAAAFdElEQVR4nO3dS45sJxBAQZfl/W+5vQCLARb5DlRHjFv1udVHDFLA5+fn5y/gz/q7/gDwGwkPAsKDgPAgIDwICA8CwoOA8CAgPAgIDwLCg4DwICA8CAgPAsKDgPAgIDwICA8CwoOA8CAgPAgIDwLCg4DwICA8CAgPAsKDgPAgIDwICA8CwoPAP9Nv8Pl8pt/iiNU9gavPP/33u059nl3V9502fW+kFQ8CwoOA8CAgPAgIDwLCg4DwIDA+x1uZnpOs7M6RXplHVfPGU7/jK/8Pp1jxICA8CAgPAsKDgPAgIDwICA8C2RxvZXp/2im7865Tc7DpedptXvl/2GXFg4DwICA8CAgPAsKDgPAgIDwIXDfHu830fq3duVy1/63ap/etrHgQEB4EhAcB4UFAeBAQHgSEBwFzvMNO7a/ju1nxICA8CAgPAsKDgPAgIDwICA8C183xXtnH9cq8bvo+wOr80tdZ8SAgPAgIDwLCg4DwICA8CAgPAtkc71v3oe3Ou3afw6l52ql53fS9f9/KigcB4UFAeBAQHgSEBwHhQUB4EPh8636nU07Nl07N8U69zu7rc5YVDwLCg4DwICA8CAgPAsKDgPAgML4fb/o8xun9b684tf/ttrnirlPPYXqeacWDgPAgIDwICA8CwoOA8CAgPAhk+/GqfW7T37c6Z7J6Dt86RzXHgy8kPAgIDwLCg4DwICA8CAgPAtl+vF3Tc6dTTs3TqnnjyvTneX2evMuKBwHhQUB4EBAeBIQHAeFBQHgQGJ/jTav23a3szoVO7WfbnQeeem6vzBtv2wdoxYOA8CAgPAgIDwLCg4DwICA8CIyfq3nb/rdTr7/inMk73TbvteJBQHgQEB4EhAcB4UFAeBAQHgSy+/FWbjuHc6WaT97G3PL/seJBQHgQEB4EhAcB4UFAeBAQHgSuux/v1P63U39/6rzK3dd/ZZ65q5rv3TZXtOJBQHgQEB4EhAcB4UFAeBAQHgTG53i33VN32xzp1OusPv/0PLD6XtPz3mlWPAgIDwLCg4DwICA8CAgPAsKDwHX78VZOzYtOfZ7b5kuvz7VWpufA7seDX0R4EBAeBIQHAeFBQHgQEB4Exud406b3cZ1yan/gqde5bS46fU7pSvV/YsWDgPAgIDwICA8CwoOA8CAgPAg8f67m9PmZ0+dJ3jZvPOWVuZz78eAXER4EhAcB4UFAeBAQHgSEB4HPK/Oiat41PXfaVZ3neWq/X/U8b/sdrXgQEB4EhAcB4UFAeBAQHgSEB4HxOV6132l67vTKfXS37UOb5lxNYEl4EBAeBIQHAeFBQHgQEB4Enj9Xc1d1HuYr9/jdNge77fmcYsWDgPAgIDwICA8CwoOA8CAgPAiMz/Fe2fe1Oxea3o83/dyqfXq3nQtaseJBQHgQEB4EhAcB4UFAeBAQHgTG53gr1Vxl+l64XdW9c9VzOPW73/Y6u6x4EBAeBIQHAeFBQHgQEB4EhAeBbI63Mj0f2/XK/XjTc7bb9hNOzzndjwdfSHgQEB4EhAcB4UFAeBAQHgSum+PdppoLVfsAT7ntHMsV+/HgFxEeBIQHAeFBQHgQEB4EhAcBc7w/5LZzOKffd9qp951+bitWPAgIDwLCg4DwICA8CAgPAsKDwHVzvNf3cU2fYzk9v5pWnYdZfd8VKx4EhAcB4UFAeBAQHgSEBwHhQeAzPTe7bX6yctsc6bb790657fk4VxN+EeFBQHgQEB4EhAcB4UFAeBAYn+MB/2XFg4DwICA8CAgPAsKDgPAgIDwICA8CwoOA8CAgPAgIDwLCg4DwICA8CAgPAsKDgPAgIDwICA8CwoOA8CAgPAgIDwLCg4DwICA8CAgPAsKDgPAgIDwI/Au9ABhZ1qfJ7QAAAABJRU5ErkJggg==" alt="QR Code para conversar com a MCE pelo WhatsApp" width={156} height={156} className="block h-[156px] w-[156px] rounded-lg" />
              </a>
              <p className="text-xs text-brand-muted">Escaneie com a câmera do celular</p>
            </div>
          </div>
        </div>
      </section>

      <footer className="mt-10 border-t border-brand-ivory/[0.05] px-6 py-9 text-center text-xs font-light text-brand-muted/90"><p className="mce-signature text-brand-ivory/85">Marques Consultoria Estratégica</p><p className="mt-3">Gestão, finanças, operações e crescimento para pequenas e médias empresas.</p></footer>
    </main>
  );
}
