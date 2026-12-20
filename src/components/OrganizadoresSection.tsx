<<<<<<< HEAD
import { ArrowUpRight, Mail, MessageCircle, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface OrganizadoresSectionProps {
  onEnviarTorneio?: () => void;
}
=======
import { useState, type FormEvent } from 'react';
import { ArrowUpRight, CheckCircle2, ChevronDown, Loader2, Mail, MessageCircle, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';

const DESTINO_EMAIL = 'ale.boica@outlook.com.br';
>>>>>>> 5cffb14d13fac125349c9f243421eb68ef1571f6

const WHATSAPP_ORGANIZADOR = `https://wa.me/5511930911488?text=${encodeURIComponent(
  'Olá! Sou organizador/arena e quero divulgar gratuitamente um torneio no Hub das Raquetes.'
)}`;

const EMAIL_ORGANIZADOR = `mailto:${DESTINO_EMAIL}?subject=${encodeURIComponent(
  'Divulgar torneio no Hub das Raquetes'
)}&body=${encodeURIComponent(
  [
    'Olá! Sou organizador/arena e quero divulgar gratuitamente uma etapa no Hub das Raquetes.',
    '',
    'Nome do torneio:',
    'Modalidade:',
    'Cidade/UF:',
    'Arena/local:',
    'Datas:',
    'Categorias:',
    'Link oficial de inscrição:',
    '',
    'Obrigado(a)!',
  ].join('\n')
)}`;

const BENEFICIOS_ARENA = [
  'Publicação gratuita no calendário nacional sem comissão sobre inscrições.',
  'Redirecionamento direto para o seu link oficial de inscrição.',
  'Card padronizado com botão Chamar Dupla pronto para compartilhamento no WhatsApp.',
];

<<<<<<< HEAD
export function OrganizadoresSection({ onEnviarTorneio }: OrganizadoresSectionProps) {
=======
const inputCls =
  'h-12 w-full rounded-xl border border-white/15 bg-[#18181B]/85 px-4 text-base text-[#F8F7F4] placeholder:text-white/35 focus:border-[#A3E635] focus:outline-none sm:text-sm';
const labelCls = 'block text-xs font-medium text-[#A1A1AA]';

export function OrganizadoresSection() {
  const [formAberto, setFormAberto] = useState(false);
  const [nome, setNome] = useState('');
  const [contato, setContato] = useState('');
  const [torneio, setTorneio] = useState('');
  const [cidadeData, setCidadeData] = useState('');
  const [link, setLink] = useState('');
  const [detalhes, setDetalhes] = useState('');
  const [honey, setHoney] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (honey) return;
    setStatusMsg(null);
    if (nome.trim().length < 2 || contato.trim().length < 5) {
      setStatusMsg({ tipo: 'erro', texto: 'Informe seu nome/arena e um e-mail ou WhatsApp para retorno.' });
      return;
    }
    if (!torneio.trim() && !link.trim()) {
      setStatusMsg({ tipo: 'erro', texto: 'Informe o nome do torneio ou o link oficial de inscrição.' });
      return;
    }
    setEnviando(true);
    try {
      const response = await fetch(`https://formsubmit.co/ajax/${DESTINO_EMAIL}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          _subject: `Organizador: divulgar/corrigir etapa — ${torneio.trim() || 'sem nome'} — Hub das Raquetes`,
          _template: 'table',
          _captcha: 'false',
          Tipo: 'Envio/correção de etapa por organizador ou arena',
          Nome_ou_Arena: nome.trim(),
          Contato: contato.trim(),
          Torneio: torneio.trim() || 'Não informado',
          Cidade_e_Data: cidadeData.trim() || 'Não informado',
          Link_Oficial: link.trim() || 'Não informado',
          Detalhes: detalhes.trim() || 'Sem detalhes adicionais',
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.success === false || data.success === 'false') {
        throw new Error(data.message || String(response.status));
      }
      const referencia = `HR-${new Date().toISOString().slice(0, 10).replaceAll('-', '')}-${Math.floor(1000 + Math.random() * 9000)}`;
      setNome('');
      setContato('');
      setTorneio('');
      setCidadeData('');
      setLink('');
      setDetalhes('');
      setStatusMsg({
        tipo: 'ok',
        texto: `Recebido! Vamos conferir as informações antes de publicar. Guarde a referência ${referencia} para falar com a gente sobre este envio.`,
      });
    } catch {
      setStatusMsg({
        tipo: 'erro',
        texto: 'Não foi possível enviar agora. Use o botão de e-mail ou WhatsApp ao lado, que chegam no mesmo lugar.',
      });
    } finally {
      setEnviando(false);
    }
  }

>>>>>>> 5cffb14d13fac125349c9f243421eb68ef1571f6
  return (
    <section
      id="organizadores"
      className="relative z-10 isolate flex min-h-[82vh] items-center overflow-hidden border-t border-white/10 bg-[#0A0A0A] px-4 py-20 text-[#F8F7F4] sm:px-6 sm:py-28 lg:px-8"
      aria-labelledby="organizadores-titulo"
    >
      <img src="/assets/img/organizadores.webp" alt="" aria-hidden="true" loading="lazy" className="arte arte--esquerda" />

      <div className="relative z-10 mx-auto flex w-full max-w-7xl justify-end">
        <div className="w-full max-w-xl">

          <h2 id="organizadores-titulo" className="mt-3 text-3xl font-bold leading-[1.06] tracking-[-0.025em] text-[#F8F7F4] sm:text-5xl">
            Cadastre sua etapa gratuitamente e lote as chaves.
          </h2>

          <p className="mt-4 text-sm leading-relaxed text-[#D4D4D8] sm:text-base">
            Donos de arenas, produtores de circuitos e federações colocam seus torneios na frente
            de atletas que já estão procurando onde jogar no próximo fim de semana — mantendo a
            gestão das inscrições no sistema que você já usa.
          </p>

          <ul className="mt-7 space-y-3.5 border-t border-white/10 pt-6 text-sm text-[#D4D4D8]">
            {BENEFICIOS_ARENA.map((texto) => (
              <li key={texto} className="flex items-start gap-2.5">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#A3E635]" />
                <span>{texto}</span>
              </li>
            ))}
          </ul>

          <div className="mt-8 flex flex-wrap items-center gap-3">
<<<<<<< HEAD
            {onEnviarTorneio && (
              <Button
                type="button"
                variant="lime"
                size="lg"
                onClick={onEnviarTorneio}
                className="h-12 rounded-full bg-[#A3E635] px-6 font-bold text-[#0A0A0A] hover:bg-[#84CC16]"
              >
                <Plus className="h-4 w-4" />
                Enviar torneio (30s)
              </Button>
            )}

            <a href={WHATSAPP_ORGANIZADOR} target="_blank" rel="noopener noreferrer">
              <Button
                variant="outline"
                size="lg"
                className="h-12 rounded-full border-white/20 bg-white/5 px-6 font-bold text-[#F8F7F4] hover:bg-white/12 hover:text-[#F8F7F4]"
              >
                <MessageCircle className="h-4 w-4 text-[#A3E635]" />
                Enviar pelo WhatsApp
                <ArrowUpRight className="h-4 w-4" />
              </Button>
            </a>
=======
            <Button
              type="button"
              variant="lime"
              size="lg"
              aria-expanded={formAberto}
              onClick={() => setFormAberto((v) => !v)}
              className="h-12 rounded-full bg-[#A3E635] px-6 font-bold text-[#0A0A0A] hover:bg-[#84CC16]"
            >
              <Send className="h-4 w-4" />
              Enviar ou corrigir uma etapa
              <ChevronDown className={`h-4 w-4 transition-transform ${formAberto ? 'rotate-180' : ''}`} />
            </Button>
>>>>>>> 5cffb14d13fac125349c9f243421eb68ef1571f6

            <a
              href={EMAIL_ORGANIZADOR}
              className="inline-flex h-12 items-center gap-2 rounded-full border border-white/18 bg-white/5 px-5 text-xs font-semibold text-[#F8F7F4] transition-colors hover:border-white/35 hover:bg-white/10"
            >
              <Mail className="h-4 w-4 text-[#A3E635]" />
              Enviar por e-mail
            </a>

            <a
              href={WHATSAPP_ORGANIZADOR}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-12 items-center gap-2 rounded-full border border-white/18 bg-white/5 px-5 text-xs font-semibold text-[#F8F7F4] transition-colors hover:border-white/35 hover:bg-white/10"
            >
              <MessageCircle className="h-4 w-4 text-[#A3E635]" />
              WhatsApp
              <ArrowUpRight className="h-4 w-4" />
            </a>
          </div>

          {formAberto && (
            <form onSubmit={handleSubmit} className="mt-6 grid grid-cols-1 gap-4 rounded-3xl border border-white/12 bg-[#18181B]/85 p-5 sm:grid-cols-2" noValidate>
              <input type="text" name="_honey" tabIndex={-1} autoComplete="off" value={honey} onChange={(e) => setHoney(e.target.value)} className="pointer-events-none absolute -left-[9999px] opacity-0" aria-hidden="true" />
              <div className="space-y-1.5">
                <label htmlFor="org-nome" className={labelCls}>Seu nome ou arena *</label>
                <input id="org-nome" value={nome} onChange={(e) => setNome(e.target.value)} disabled={enviando} placeholder="Ex: Arena Moema" className={inputCls} />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="org-contato" className={labelCls}>E-mail ou WhatsApp *</label>
                <input id="org-contato" value={contato} onChange={(e) => setContato(e.target.value)} disabled={enviando} placeholder="voce@email.com.br ou (11) 99999-0000" className={inputCls} />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="org-torneio" className={labelCls}>Nome do torneio</label>
                <input id="org-torneio" value={torneio} onChange={(e) => setTorneio(e.target.value)} disabled={enviando} placeholder="Ex: 3ª Etapa Circuito Verão" className={inputCls} />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="org-cidade" className={labelCls}>Cidade/UF e datas</label>
                <input id="org-cidade" value={cidadeData} onChange={(e) => setCidadeData(e.target.value)} disabled={enviando} placeholder="Ex: Campinas/SP · 20 a 22/03" className={inputCls} />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <label htmlFor="org-link" className={labelCls}>Link oficial de inscrição</label>
                <input id="org-link" value={link} onChange={(e) => setLink(e.target.value)} disabled={enviando} placeholder="Cole o link oficial de inscrição…" className={inputCls} />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <label htmlFor="org-detalhes" className={labelCls}>Categorias ou correção necessária</label>
                <textarea id="org-detalhes" rows={3} value={detalhes} onChange={(e) => setDetalhes(e.target.value)} disabled={enviando} placeholder="Ex: Feminino C e Mista B; ou: corrigir a data da etapa já publicada" className="w-full resize-y rounded-xl border border-white/15 bg-[#18181B]/85 px-4 py-3 text-base text-[#F8F7F4] placeholder:text-white/35 focus:border-[#A3E635] focus:outline-none sm:text-sm" />
              </div>
              {statusMsg && (
                <div role="status" className={`flex items-start gap-2 rounded-xl border px-4 py-3 text-sm font-medium sm:col-span-2 ${statusMsg.tipo === 'ok' ? 'border-[#A3E635]/40 bg-[#A3E635]/12 text-[#d9f99d]' : 'border-red-400/35 bg-red-500/15 text-red-200'}`}>
                  {statusMsg.tipo === 'ok' && <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />}
                  <span>{statusMsg.texto}</span>
                </div>
              )}
              <div className="sm:col-span-2">
                <Button type="submit" variant="lime" size="lg" disabled={enviando} className="h-12 w-full rounded-full bg-[#A3E635] font-bold text-[#0A0A0A] hover:bg-[#84CC16] sm:w-auto sm:px-8">
                  {enviando ? <><Loader2 className="h-4 w-4 animate-spin" /> Enviando...</> : <><Send className="h-4 w-4" /> Enviar etapa para conferência</>}
                </Button>
                <p className="mt-3 text-[11px] leading-relaxed text-[#A1A1AA]">
                  As informações são conferidas antes de publicar. Seus dados de contato são usados só para retorno sobre este envio.
                </p>
              </div>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
