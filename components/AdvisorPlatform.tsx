'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  BadgeDollarSign, BarChart3, Boxes, BriefcaseBusiness, Calculator, CheckCircle2,
  ClipboardList, Cpu, CreditCard, Crown, Mail, Megaphone, Scale, ShieldCheck, Sparkles, Target,
  TrendingUp, Truck, UsersRound, Workflow
} from 'lucide-react';
import { advisors, getAdvisor } from '@/lib/advisors';

type ViewName = 'inicio' | 'areas' | 'diagnostico' | 'contato';
type ContactForm = { name: string; email: string; whatsapp: string; company: string; subject: string; message: string };

const iconMap = { BadgeDollarSign, Boxes, BriefcaseBusiness, Calculator, ClipboardList, Cpu, CreditCard, Crown, Megaphone, Scale, ShieldCheck, Target, Truck, UsersRound, Workflow };
const emptyContact: ContactForm = { name: '', email: '', whatsapp: '', company: '', subject: '', message: '' };
const fieldClass = 'border border-white/[0.08] bg-slate-950/70 p-3 text-sm font-light text-white outline-none transition focus:border-amber-500/60';
const buttonClass = 'border border-amber-500/50 px-6 py-3 text-[11px] font-medium uppercase tracking-[0.16em] text-amber-300 transition hover:bg-amber-500 hover:text-slate-950';

const heroPhrases = [
  'Sua empresa cresceu, mas a gestão ainda depende demais do improviso?',
  'A margem está apertada e ninguém consegue mostrar exatamente onde o resultado se perde?',
  'Falta tempo, método ou indicadores para transformar problemas em decisões?',
  'Um olhar externo pode revelar riscos e oportunidades que a rotina deixou invisíveis.'
];

function maturity(score: number) {
  if (score < 40) return { label: 'Nível crítico', text: 'Há fragilidades importantes que podem afetar caixa, margem ou continuidade. A prioridade é organizar controles básicos e atacar os riscos mais urgentes.' };
  if (score < 70) return { label: 'Nível de atenção', text: 'A empresa já possui algumas práticas, mas ainda há lacunas relevantes. Um plano de ação focado pode gerar ganhos rápidos e reduzir exposição.' };
  if (score < 85) return { label: 'Nível estruturado', text: 'A gestão apresenta boa base. O próximo passo é aumentar consistência, integração entre áreas e qualidade dos indicadores.' };
  return { label: 'Nível avançado', text: 'A área demonstra maturidade elevada. As oportunidades estão em refinamento, inovação, produtividade e criação de vantagem competitiva.' };
}

export function AdvisorPlatform() {
  const [view, setView] = useState<ViewName>('inicio');
  const [phraseIndex, setPhraseIndex] = useState(0);
  const [diagnosticAdvisorId, setDiagnosticAdvisorId] = useState('ceo');
  const [quizStep, setQuizStep] = useState(0);
  const [quizAnswers, setQuizAnswers] = useState<boolean[]>([]);
  const [quizFinished, setQuizFinished] = useState(false);
  const [leadName, setLeadName] = useState('');
  const [leadEmail, setLeadEmail] = useState('');
  const [leadWhatsapp, setLeadWhatsapp] = useState('');
  const [leadCompany, setLeadCompany] = useState('');
  const [contact, setContact] = useState<ContactForm>(emptyContact);
  const [alertMessage, setAlertMessage] = useState('');
  const [isBusy, setIsBusy] = useState(false);

  const diagnosticArea = getAdvisor(diagnosticAdvisorId) ?? advisors[0];
  const score = quizFinished ? Math.round((quizAnswers.filter(Boolean).length / diagnosticArea.questions.length) * 100) : 0;
  const scoreContext = useMemo(() => maturity(score), [score]);

  useEffect(() => {
    const timer = window.setInterval(() => setPhraseIndex((current) => (current + 1) % heroPhrases.length), 12000);
    return () => window.clearInterval(timer);
  }, []);

  function navigate(nextView: ViewName) {
    setView(nextView);
    setAlertMessage('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function startDiagnostic(id: string) {
    setDiagnosticAdvisorId(id);
    setQuizStep(0);
    setQuizAnswers([]);
    setQuizFinished(false);
    navigate('diagnostico');
  }

  async function answerQuestion(answer: boolean) {
    const nextAnswers = [...quizAnswers, answer];
    setQuizAnswers(nextAnswers);
    if (quizStep + 1 < diagnosticArea.questions.length) {
      setQuizStep((current) => current + 1);
      return;
    }
    setQuizFinished(true);
    const finalScore = Math.round((nextAnswers.filter(Boolean).length / diagnosticArea.questions.length) * 100);
    await fetch('/api/leads', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: leadName, email: leadEmail, whatsapp: leadWhatsapp, company: leadCompany, agentId: diagnosticArea.id, score: finalScore, answers: nextAnswers, source: 'diagnostico_consultoria' })
    }).catch(() => null);
  }

  function requestPersonalAnalysis() {
    setContact({
      name: leadName, email: leadEmail, whatsapp: leadWhatsapp, company: leadCompany,
      subject: `Análise personalizada — ${diagnosticArea.title}`,
      message: `Fiz o diagnóstico inicial de ${diagnosticArea.title} e obtive ${score}% (${scoreContext.label}). Gostaria de conversar sobre os principais riscos e oportunidades da minha empresa.`
    });
    navigate('contato');
  }

  async function submitContact(event: React.FormEvent) {
    event.preventDefault();
    if (isBusy) return;
    setIsBusy(true);
    setAlertMessage('');
    try {
      const response = await fetch('/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(contact) });
      const json = await response.json().catch(() => null);
      if (!response.ok || !json?.ok) throw new Error(json?.error || 'Não foi possível enviar sua mensagem.');
      setContact(emptyContact);
      setAlertMessage('Mensagem enviada. Vou analisar seu contexto e retornar pelo e-mail ou WhatsApp informado.');
    } catch (error) {
      setAlertMessage(error instanceof Error ? error.message : 'Não foi possível enviar sua mensagem.');
    } finally {
      setIsBusy(false);
    }
  }

  function renderIcon(iconName: string) {
    const Icon = iconMap[iconName as keyof typeof iconMap] || Sparkles;
    return <Icon className="h-5 w-5 stroke-[1.35] text-amber-400" aria-hidden="true" />;
  }

  return (
    <main className="min-h-screen bg-slate-950 text-slate-200">
      <nav className="sticky top-0 z-40 border-b border-white/[0.06] bg-slate-950/95 px-4 py-4 backdrop-blur md:px-10">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4">
          <button onClick={() => navigate('inicio')} className="flex items-center gap-2 text-left" aria-label="Ir para o início">
            <TrendingUp className="h-5 w-5 stroke-[1.35] text-amber-400" />
            <span className="text-[11px] font-medium uppercase tracking-[0.19em] text-white sm:text-xs">Marques Consultoria Estratégica</span>
          </button>
          <div className="flex items-center gap-3 text-[10px] font-medium uppercase tracking-[0.16em] text-slate-400 sm:gap-6">
            <button onClick={() => navigate('areas')} className="hidden hover:text-amber-300 sm:block">Áreas de atuação</button>
            <button onClick={() => startDiagnostic('ceo')} className="hover:text-amber-300">Diagnóstico</button>
            <button onClick={() => navigate('contato')} className="border border-amber-500/40 px-3 py-2 text-amber-300 hover:bg-amber-500 hover:text-slate-950">Fale comigo</button>
          </div>
        </div>
      </nav>

      {alertMessage && <div className="mx-auto mt-4 max-w-4xl border border-amber-500/20 bg-amber-500/[0.07] px-4 py-3 text-sm font-light text-amber-100">{alertMessage}</div>}

      {view === 'inicio' && <>
        <section className="mx-auto grid max-w-7xl items-center gap-14 px-6 py-16 lg:grid-cols-[1.15fr_0.85fr] lg:px-10 lg:py-24">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-[0.24em] text-amber-400">Consultoria para pequenas e médias empresas</p>
            <h1 className="mt-6 max-w-4xl text-4xl font-extralight leading-[1.12] text-white md:text-6xl">Decisões melhores para uma empresa mais <span className="font-light text-amber-400">rentável, organizada e preparada.</span></h1>
            <p className="mt-7 min-h-14 max-w-2xl text-base font-light leading-relaxed text-slate-400 md:text-lg">{heroPhrases[phraseIndex]}</p>
            <div className="mt-10 flex flex-col gap-3 sm:flex-row">
              <button onClick={() => startDiagnostic('ceo')} className="bg-amber-500 px-7 py-4 text-[11px] font-medium uppercase tracking-[0.16em] text-slate-950 hover:bg-amber-400">Fazer diagnóstico gratuito</button>
              <button onClick={() => navigate('contato')} className="border border-white/10 px-7 py-4 text-[11px] font-medium uppercase tracking-[0.16em] text-white hover:bg-white/[0.04]">Conversar sobre minha empresa</button>
            </div>
          </div>
          <div className="border border-white/[0.06] bg-slate-900/70 p-8 shadow-2xl shadow-black/10">
            <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-amber-400">Como funciona</p>
            <div className="mt-7 space-y-7">
              {[
                ['01', 'Diagnóstico inicial', 'Responda perguntas objetivas sobre uma área da empresa e veja uma leitura imediata do nível de maturidade.'],
                ['02', 'Análise do contexto', 'Se quiser aprofundar, envie a situação da empresa para uma avaliação profissional e confidencial.'],
                ['03', 'Plano de ação', 'Estruturamos prioridades, indicadores e ações práticas de acordo com a realidade do negócio.']
              ].map(([number, title, text]) => <div key={number} className="grid grid-cols-[36px_1fr] gap-4 border-b border-white/[0.05] pb-6 last:border-0 last:pb-0">
                <span className="font-light text-amber-400">{number}</span><div><h2 className="font-normal text-white">{title}</h2><p className="mt-2 text-sm font-light leading-relaxed text-slate-400">{text}</p></div>
              </div>)}
            </div>
          </div>
        </section>

        <section className="border-y border-white/[0.05] bg-slate-900/40"><div className="mx-auto grid max-w-7xl gap-4 px-6 py-12 md:grid-cols-3 lg:px-10">
          {[[BarChart3, 'Visão clara', 'Indicadores e análises para enxergar onde o resultado é criado ou perdido.'], [CheckCircle2, 'Prioridades práticas', 'Planos de ação realistas, com responsáveis, prazos e impacto esperado.'], [BriefcaseBusiness, 'Atuação próxima', 'Consultoria conduzida diretamente por um profissional experiente, apoiado por tecnologia.']].map(([Icon, title, text]) => {
            const CardIcon = Icon as typeof BarChart3;
            return <article key={String(title)} className="border border-white/[0.06] bg-slate-950/60 p-7"><CardIcon className="h-5 w-5 stroke-[1.35] text-amber-400" /><h2 className="mt-5 text-sm font-medium uppercase tracking-[0.14em] text-white">{String(title)}</h2><p className="mt-3 text-sm font-light leading-relaxed text-slate-400">{String(text)}</p></article>;
          })}
        </div></section>

        <section className="mx-auto max-w-7xl px-6 py-16 lg:px-10">
          <div className="flex flex-col justify-between gap-5 md:flex-row md:items-end"><div><p className="text-[11px] font-medium uppercase tracking-[0.22em] text-amber-400">Diagnósticos por área</p><h2 className="mt-4 text-3xl font-extralight text-white">Comece pelo desafio mais importante da sua empresa</h2></div><button onClick={() => navigate('areas')} className="text-left text-[11px] font-medium uppercase tracking-[0.16em] text-amber-300">Ver todas as áreas</button></div>
          <div className="mt-9 grid gap-4 md:grid-cols-2 lg:grid-cols-4">{advisors.slice(0, 8).map((area) => <button key={area.id} onClick={() => startDiagnostic(area.id)} className="group border border-white/[0.06] bg-slate-900/60 p-6 text-left transition hover:border-amber-500/35 hover:bg-amber-500/[0.03]">{renderIcon(area.icon)}<h3 className="mt-5 text-sm font-medium uppercase tracking-[0.12em] text-white group-hover:text-amber-300">{area.title}</h3><p className="mt-3 text-xs font-light leading-relaxed text-slate-500">{area.desc}</p></button>)}</div>
        </section>
      </>}

      {view === 'areas' && <section className="mx-auto max-w-7xl px-6 py-14 lg:px-10">
        <p className="text-[11px] font-medium uppercase tracking-[0.22em] text-amber-400">Áreas de atuação</p><h1 className="mt-4 text-3xl font-extralight text-white md:text-4xl">Escolha uma área para fazer o diagnóstico inicial</h1><p className="mt-5 max-w-3xl text-sm font-light leading-relaxed text-slate-400">Os diagnósticos são gratuitos, levam poucos minutos e ajudam a identificar o nível de estrutura da empresa. Não substituem uma análise aprofundada do negócio.</p>
        <div className="mt-10 grid gap-4 md:grid-cols-2 xl:grid-cols-3">{advisors.map((area) => <article key={area.id} className="flex flex-col justify-between border border-white/[0.06] bg-slate-900/60 p-7"><div><div className="flex items-start gap-4">{renderIcon(area.icon)}<div><h2 className="text-sm font-medium uppercase tracking-[0.12em] text-white">{area.title}</h2><p className="mt-1 text-[10px] font-light uppercase tracking-[0.16em] text-slate-500">{area.boardTitle}</p></div></div><p className="mt-6 text-sm font-light leading-relaxed text-slate-400">{area.desc}</p></div><button onClick={() => startDiagnostic(area.id)} className={`mt-7 ${buttonClass}`}>Fazer diagnóstico</button></article>)}</div>
      </section>}

      {view === 'diagnostico' && <section className="mx-auto max-w-3xl px-6 py-14">
        <p className="text-[11px] font-medium uppercase tracking-[0.22em] text-amber-400">Diagnóstico inicial gratuito</p><h1 className="mt-4 text-3xl font-extralight text-white">{diagnosticArea.title}</h1><p className="mt-3 text-sm font-light text-slate-400">{diagnosticArea.desc}</p>
        {!leadName || !leadEmail ? <form onSubmit={(event) => { event.preventDefault(); setAlertMessage(''); }} className="mt-9 grid gap-4 border border-white/[0.06] bg-slate-900/60 p-7 sm:grid-cols-2"><div className="mb-2 sm:col-span-2"><h2 className="font-normal text-white">Antes de começar</h2><p className="mt-2 text-sm font-light leading-relaxed text-slate-400">Informe seus dados para relacionarmos o resultado ao contexto da sua empresa.</p></div><input required placeholder="Seu nome *" value={leadName} onChange={(e) => setLeadName(e.target.value)} className={fieldClass} /><input required type="email" placeholder="Seu e-mail *" value={leadEmail} onChange={(e) => setLeadEmail(e.target.value)} className={fieldClass} /><input placeholder="WhatsApp" value={leadWhatsapp} onChange={(e) => setLeadWhatsapp(e.target.value)} className={fieldClass} /><input placeholder="Empresa ou negócio" value={leadCompany} onChange={(e) => setLeadCompany(e.target.value)} className={fieldClass} /><button className="bg-amber-500 py-3 text-[11px] font-medium uppercase tracking-[0.16em] text-slate-950 hover:bg-amber-400 sm:col-span-2">Iniciar diagnóstico</button></form>
        : quizFinished ? <div className="mt-9 border border-white/[0.06] bg-slate-900/60 p-8"><p className="text-[11px] font-medium uppercase tracking-[0.18em] text-slate-500">Resultado inicial</p><div className="mt-5 flex flex-col gap-2 sm:flex-row sm:items-end sm:gap-5"><span className="text-6xl font-extralight text-amber-400">{score}%</span><span className="pb-2 text-lg font-light text-white">{scoreContext.label}</span></div><p className="mt-6 text-sm font-light leading-relaxed text-slate-300">{scoreContext.text}</p><div className="mt-7 border-l border-amber-500/60 bg-slate-950/70 p-4 text-sm font-light leading-relaxed text-slate-400">Este resultado é uma triagem inicial. Uma recomendação segura depende de contexto, dados e entendimento das prioridades do negócio.</div><div className="mt-8 flex flex-col gap-3 sm:flex-row"><button onClick={requestPersonalAnalysis} className="bg-amber-500 px-6 py-3 text-[11px] font-medium uppercase tracking-[0.16em] text-slate-950 hover:bg-amber-400">Quero uma análise personalizada</button><button onClick={() => navigate('areas')} className={buttonClass}>Avaliar outra área</button></div></div>
        : <div className="mt-9 border border-white/[0.06] bg-slate-900/60 p-8"><div className="flex justify-between gap-4 text-[10px] font-medium uppercase tracking-[0.16em] text-slate-500"><span>{diagnosticArea.title}</span><span>{quizStep + 1} de {diagnosticArea.questions.length}</span></div><div className="mt-6 h-px bg-slate-800"><div className="h-px bg-amber-400 transition-all" style={{ width: `${((quizStep + 1) / diagnosticArea.questions.length) * 100}%` }} /></div><p className="mt-8 min-h-20 text-xl font-extralight leading-relaxed text-white">{diagnosticArea.questions[quizStep]}</p><div className="mt-8 grid grid-cols-2 gap-4"><button onClick={() => answerQuestion(true)} className="bg-amber-500 py-3 text-[11px] font-medium uppercase tracking-[0.16em] text-slate-950 hover:bg-amber-400">Sim</button><button onClick={() => answerQuestion(false)} className="border border-white/10 py-3 text-[11px] font-medium uppercase tracking-[0.16em] text-white hover:bg-white/[0.04]">Não</button></div></div>}
      </section>}

      {view === 'contato' && <section className="mx-auto grid max-w-5xl gap-12 px-6 py-14 lg:grid-cols-[0.8fr_1.2fr]">
        <div><Mail className="h-7 w-7 stroke-[1.25] text-amber-400" /><p className="mt-7 text-[11px] font-medium uppercase tracking-[0.22em] text-amber-400">Contato direto</p><h1 className="mt-4 text-3xl font-extralight text-white">Vamos conversar sobre a sua empresa?</h1><p className="mt-6 text-sm font-light leading-relaxed text-slate-400">Descreva brevemente o desafio. A mensagem será encaminhada diretamente para mim e eu retornarei pelos dados informados.</p><p className="mt-8 text-sm font-normal text-white">Mateus Chaves Marques</p><p className="mt-2 text-sm font-light text-slate-400">Consultor em gestão, suprimentos e logística</p><p className="mt-1 text-sm font-light text-slate-400">CRA-CE 10732</p></div>
        <form onSubmit={submitContact} className="grid gap-4 border border-white/[0.06] bg-slate-900/60 p-7 sm:grid-cols-2"><input required placeholder="Seu nome *" value={contact.name} onChange={(e) => setContact({ ...contact, name: e.target.value })} className={fieldClass} /><input required type="email" placeholder="Seu e-mail *" value={contact.email} onChange={(e) => setContact({ ...contact, email: e.target.value })} className={fieldClass} /><input placeholder="WhatsApp" value={contact.whatsapp} onChange={(e) => setContact({ ...contact, whatsapp: e.target.value })} className={fieldClass} /><input placeholder="Empresa ou negócio" value={contact.company} onChange={(e) => setContact({ ...contact, company: e.target.value })} className={fieldClass} /><input required placeholder="Assunto *" value={contact.subject} onChange={(e) => setContact({ ...contact, subject: e.target.value })} className={`${fieldClass} sm:col-span-2`} /><textarea required placeholder="Conte um pouco sobre o desafio da empresa *" value={contact.message} onChange={(e) => setContact({ ...contact, message: e.target.value })} className={`${fieldClass} min-h-36 sm:col-span-2`} /><button disabled={isBusy} className="bg-amber-500 py-3 text-[11px] font-medium uppercase tracking-[0.16em] text-slate-950 hover:bg-amber-400 disabled:opacity-60 sm:col-span-2">{isBusy ? 'Enviando...' : 'Enviar para Mateus'}</button></form>
      </section>}

      <footer className="mt-10 border-t border-white/[0.05] px-6 py-9 text-center text-xs font-light text-slate-500"><p className="font-medium uppercase tracking-[0.16em] text-slate-300">Marques Consultoria Estratégica</p><p className="mt-3">Gestão, finanças, operações e crescimento para pequenas e médias empresas.</p></footer>
    </main>
  );
}
