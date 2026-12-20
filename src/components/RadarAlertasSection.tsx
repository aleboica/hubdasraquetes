import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, ChevronDown, Loader2, MessageCircle, Send, ShieldCheck } from 'lucide-react';
import { ESPORTES, ESTADOS_BRASIL } from '@/lib/constants';
import { Button } from '@/components/ui/button';

const DESTINO_EMAIL = 'ale.boica@outlook.com.br';

const NIVEIS = ['Pro', 'A', 'B', 'C', 'D', 'Iniciante', '40+', '50+', 'Sub-14', 'Sub-18'];
const QUEM_JOGA = ['Feminino', 'Masculino', 'Mista'];
const FORMATOS = ['Duplas', 'Simples'];
const REGIOES_SP = [
  'Capital — Zona Norte',
  'Capital — Zona Sul',
  'Capital — Zona Leste',
  'Capital — Zona Oeste',
  'Capital — Centro',
  'Litoral Norte',
  'Litoral Sul',
  'Interior',
];
const RAIOS = ['Só minha cidade', 'Até 30 km', 'Até 60 km', 'Até 120 km', 'Estado inteiro'];
const FREQUENCIAS = ['Assim que abrir', 'Resumo semanal', 'Resumo quinzenal'];

function Chips({
  rotulo,
  opcoes,
  selecionados,
  onToggle,
  disabled,
}: {
  rotulo: string;
  opcoes: string[];
  selecionados: string[];
  onToggle: (opcao: string) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset className="space-y-2 sm:col-span-2">
      <legend className="text-xs font-medium text-[#A1A1AA]">{rotulo}</legend>
      <div className="flex flex-wrap gap-1.5 pt-1">
        {opcoes.map((opcao) => {
          const ativo = selecionados.includes(opcao);
          return (
            <button
              key={opcao}
              type="button"
              aria-pressed={ativo}
              disabled={disabled}
              onClick={() => onToggle(opcao)}
              className={`min-h-[38px] rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                ativo
                  ? 'border-[#A3E635] bg-[#A3E635] text-[#0A0A0A]'
                  : 'border-white/18 bg-white/5 text-[#D4D4D8] hover:border-[#A3E635]/60 hover:text-[#F8F7F4]'
              }`}
            >
              {opcao}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

function alternar(lista: string[], item: string) {
  return lista.includes(item) ? lista.filter((i) => i !== item) : [...lista, item];
}

const inputCls =
  'h-12 w-full rounded-xl border border-white/15 bg-[#18181B]/85 px-4 text-base text-[#F8F7F4] placeholder:text-white/35 backdrop-blur-xs focus:border-[#A3E635] focus:outline-none sm:text-sm';
const selectCls =
  'h-12 w-full appearance-none rounded-xl border border-white/15 bg-[#18181B]/85 pr-9 pl-4 text-base text-[#F8F7F4] backdrop-blur-xs focus:border-[#A3E635] focus:outline-none sm:text-sm cursor-pointer [&>option]:bg-[#18181B]';
const labelCls = 'block text-xs font-medium text-[#A1A1AA]';

export function RadarAlertasSection() {
  const [modo, setModo] = useState<'alerta' | 'sugerir'>('alerta');
  const [nome, setNome] = useState('');
  const [contato, setContato] = useState('');
  const [esporte, setEsporte] = useState<string>('Beach Tennis');
  const [estado, setEstado] = useState('SP');
  const [cidade, setCidade] = useState('');
  const [niveis, setNiveis] = useState<string[]>(['C']);
  const [quemJoga, setQuemJoga] = useState<string[]>(['Feminino']);
  const [formatos, setFormatos] = useState<string[]>(['Duplas']);
  const [regioes, setRegioes] = useState<string[]>([]);
  const [raio, setRaio] = useState('Até 60 km');
  const [frequencia, setFrequencia] = useState('Assim que abrir');
  const [detalhes, setDetalhes] = useState('');
  const [honey, setHoney] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);

  // "Enviar etapa encontrada" (diretório de plataformas) abre direto na aba certa.
  useEffect(() => {
    const abrirSugerir = () => {
      setModo('sugerir');
      setStatusMsg(null);
    };
    window.addEventListener('hub:abrir-sugerir', abrirSugerir);
    return () => window.removeEventListener('hub:abrir-sugerir', abrirSugerir);
  }, []);

  const localResumo =
    estado === 'SP' && regioes.length > 0
      ? `${regioes.join(', ')}${cidade.trim() ? ` · ${cidade.trim()}` : ''} (SP)`
      : cidade.trim()
        ? `${cidade.trim()}/${estado}`
        : estado;
  const categoriaResumo = [
    niveis.length ? niveis.join(', ') : 'qualquer nível',
    quemJoga.length ? quemJoga.join(', ') : 'qualquer chave',
    formatos.length ? formatos.join(' e ') : 'qualquer formato',
  ].join(' · ');
  const resumo = `${esporte} · ${categoriaResumo} · ${localResumo} · ${raio.toLowerCase()} · ${frequencia.toLowerCase()}`;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (honey) return;
    setStatusMsg(null);

    if (nome.trim().length < 2) {
      setStatusMsg({ tipo: 'erro', texto: 'Informe seu nome para ativar o radar.' });
      return;
    }
    if (contato.trim().length < 5) {
      setStatusMsg({ tipo: 'erro', texto: 'Informe um e-mail ou WhatsApp válido para receber os avisos.' });
      return;
    }
    if (modo === 'alerta' && !cidade.trim() && regioes.length === 0) {
      setStatusMsg({ tipo: 'erro', texto: 'Informe sua cidade ou escolha uma região para filtrar as etapas certas.' });
      return;
    }
    if (modo === 'sugerir' && !detalhes.trim()) {
      setStatusMsg({ tipo: 'erro', texto: 'Informe o nome, cidade ou link do torneio que não encontrou.' });
      return;
    }

    setEnviando(true);
    try {
      const payload =
        modo === 'alerta'
          ? {
              _subject: `Radar de Alertas (${esporte} · ${localResumo}) — Hub das Raquetes`,
              _template: 'table',
              _captcha: 'false',
              Tipo: 'Alerta de novos torneios para atleta',
              Nome: nome.trim(),
              Contato: contato.trim(),
              Esporte: esporte,
              Estado: estado,
              Cidade: cidade.trim() || 'Não informada',
              Regioes_SP: estado === 'SP' && regioes.length ? regioes.join(', ') : 'Não se aplica',
              Raio: raio,
              Niveis: niveis.length ? niveis.join(', ') : 'Qualquer nível',
              Quem_Joga: quemJoga.length ? quemJoga.join(', ') : 'Qualquer chave',
              Formatos: formatos.length ? formatos.join(', ') : 'Qualquer formato',
              Frequencia: frequencia,
              Resumo_Do_Alerta: resumo,
            }
          : {
              _subject: 'Torneio não encontrado / Sugestão — Hub das Raquetes',
              _template: 'table',
              _captcha: 'false',
              Tipo: 'Aviso de torneio não encontrado',
              Nome: nome.trim(),
              Contato: contato.trim(),
              Esporte: esporte,
              Local: cidade.trim() ? `${cidade.trim()} - ${estado}` : estado,
              Detalhes_ou_Link: detalhes.trim(),
            };

      const response = await fetch(`https://formsubmit.co/ajax/${DESTINO_EMAIL}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.success === false || data.success === 'false') {
        throw new Error(data.message || String(response.status));
      }

      setStatusMsg({
        tipo: 'ok',
        texto:
          modo === 'alerta'
            ? `Pedido registrado: ${resumo}. Avisaremos neste contato quando abrir torneio dentro desse perfil. Para cancelar, responda SAIR ou peça pelo e-mail ${DESTINO_EMAIL}.`
            : 'Recebido. Vamos conferir esse campeonato e publicar no calendário.',
      });
      setNome('');
      setContato('');
      setDetalhes('');
    } catch {
      setStatusMsg({
        tipo: 'erro',
        texto: 'Não foi possível enviar agora. Se preferir, fale direto pelo WhatsApp.',
      });
    } finally {
      setEnviando(false);
    }
  }

  return (
    <section
      id="alertas"
      className="relative z-10 isolate flex min-h-[82vh] items-center overflow-hidden border-t border-white/10 bg-[#0A0A0A] px-4 py-20 text-[#F8F7F4] sm:px-6 sm:py-28 lg:px-8"
      aria-labelledby="alertas-titulo"
    >
      <img src="/assets/img/radar-alertas.webp" alt="" aria-hidden="true" loading="lazy" className="arte arte--fundo" />

      <div className="relative z-10 mx-auto w-full max-w-3xl">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">

          <div className="inline-flex w-fit rounded-full border border-white/15 bg-[#0A0A0A]/80 p-1">
            <button type="button" onClick={() => { setModo('alerta'); setStatusMsg(null); }} className={`rounded-full px-3.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${modo === 'alerta' ? 'bg-[#A3E635] text-[#0A0A0A]' : 'text-[#A1A1AA] hover:text-[#F8F7F4]'}`}>
              Receber alertas
            </button>
            <button type="button" onClick={() => { setModo('sugerir'); setStatusMsg(null); }} className={`rounded-full px-3.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${modo === 'sugerir' ? 'bg-[#A3E635] text-[#0A0A0A]' : 'text-[#A1A1AA] hover:text-[#F8F7F4]'}`}>
              Não encontrou?
            </button>
          </div>
        </div>

        <h2 id="alertas-titulo" className="mt-4 text-3xl font-bold leading-tight tracking-[-0.025em] text-[#F8F7F4] sm:text-5xl">
          {modo === 'alerta' ? 'Saiba antes quando abrir chave na sua cidade.' : 'Avise qual torneio ficou fora do calendário.'}
        </h2>

        <p className="mt-3 max-w-xl text-sm leading-relaxed text-[#D4D4D8] sm:text-base">
          {modo === 'alerta'
            ? 'Alerta bem específico: modalidade, categoria, quem joga, formato e localização. Só avisamos quando surgir torneio dentro do seu perfil — nada de spam genérico.'
            : 'Envie o nome do campeonato, arena ou link de inscrição para incluirmos a etapa no Hub das Raquetes.'}
        </p>

        <form onSubmit={handleSubmit} className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2" noValidate>
          <input type="text" name="_honey" tabIndex={-1} autoComplete="off" value={honey} onChange={(e) => setHoney(e.target.value)} className="pointer-events-none absolute -left-[9999px] opacity-0" aria-hidden="true" />

          <div className="space-y-1.5">
            <label htmlFor="alerta-esporte" className={labelCls}>Esporte</label>
            <div className="relative">
              <select id="alerta-esporte" value={esporte} onChange={(e) => setEsporte(e.target.value)} disabled={enviando} className={selectCls}>
                <option value="Todos os esportes">Todos os esportes</option>
                {ESPORTES.map((esp) => (
                  <option key={esp} value={esp}>{esp}</option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-[#A3E635]" />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="alerta-uf" className={labelCls}>Estado (UF)</label>
            <div className="relative">
              <select id="alerta-uf" value={estado} onChange={(e) => setEstado(e.target.value)} disabled={enviando} className={selectCls}>
                {ESTADOS_BRASIL.map((est) => (
                  <option key={est.uf} value={est.uf}>{est.uf} — {est.nome}</option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-[#A3E635]" />
            </div>
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <label htmlFor="alerta-cidade" className={labelCls}>Sua cidade {modo === 'alerta' && estado === 'SP' ? '(ou escolha a região abaixo)' : '*'}</label>
            <input id="alerta-cidade" type="text" placeholder="Ex: São Paulo, Campinas, Florianópolis" value={cidade} onChange={(e) => setCidade(e.target.value)} disabled={enviando} className={inputCls} />
          </div>

          {modo === 'alerta' && (
            <>
              {estado === 'SP' && (
                <div className="space-y-1.5 sm:col-span-2">
                  <Chips rotulo="Região de São Paulo (pode marcar mais de uma)" opcoes={REGIOES_SP} selecionados={regioes} onToggle={(o) => setRegioes((l) => alternar(l, o))} disabled={enviando} />
                  <p className="text-[11px] leading-relaxed text-[#A1A1AA]">
                    Cotia entra em Capital — Zona Oeste.
                  </p>
                </div>
              )}
              <Chips rotulo="Distância que você topa viajar" opcoes={RAIOS} selecionados={[raio]} onToggle={setRaio} disabled={enviando} />
              <Chips rotulo="Nível / categoria (pode marcar mais de um)" opcoes={NIVEIS} selecionados={niveis} onToggle={(o) => setNiveis((l) => alternar(l, o))} disabled={enviando} />
              <Chips rotulo="Quem joga" opcoes={QUEM_JOGA} selecionados={quemJoga} onToggle={(o) => setQuemJoga((l) => alternar(l, o))} disabled={enviando} />
              <Chips rotulo="Formato" opcoes={FORMATOS} selecionados={formatos} onToggle={(o) => setFormatos((l) => alternar(l, o))} disabled={enviando} />
              <Chips rotulo="Com que frequência você quer receber" opcoes={FREQUENCIAS} selecionados={[frequencia]} onToggle={setFrequencia} disabled={enviando} />

              <div className="rounded-2xl border border-[#A3E635]/35 bg-[#A3E635]/10 p-4 sm:col-span-2" aria-live="polite">
                <p className="font-mono text-[10px] font-semibold tracking-[0.2em] text-[#A3E635] uppercase">Seu alerta fica assim</p>
                <p className="mt-1.5 text-sm font-semibold text-[#F8F7F4]">{resumo}</p>
                <div className="mt-3 flex items-start gap-2">
                  <MessageCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#A3E635]" />
                  <p className="rounded-2xl rounded-tl-sm bg-[#18181B]/90 px-3.5 py-2.5 text-xs leading-relaxed text-[#D4D4D8]">
                    🎾 <strong className="text-[#F8F7F4]">Hub das Raquetes:</strong> abriu torneio de {esporte} ({categoriaResumo}) em {localResumo}. Inscrições pelo link oficial no site. Responda SAIR para cancelar.
                  </p>
                </div>
              </div>
            </>
          )}

          <div className="space-y-1.5">
            <label htmlFor="alerta-nome" className={labelCls}>Seu nome *</label>
            <input id="alerta-nome" type="text" required placeholder="Ex: Rafael Costa" value={nome} onChange={(e) => setNome(e.target.value)} disabled={enviando} className={inputCls} />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="alerta-contato" className={labelCls}>E-mail ou WhatsApp *</label>
            <input id="alerta-contato" type="text" required placeholder="voce@email.com.br ou (11) 99999-0000" value={contato} onChange={(e) => setContato(e.target.value)} disabled={enviando} className={inputCls} />
          </div>

          {modo === 'sugerir' && (
            <div className="space-y-1.5 sm:col-span-2">
              <label htmlFor="alerta-detalhes" className={labelCls}>Nome do torneio, arena ou link de inscrição *</label>
              <textarea id="alerta-detalhes" rows={3} required placeholder="Informe cidade, data aproximada, nome da etapa e link oficial" value={detalhes} onChange={(e) => setDetalhes(e.target.value)} disabled={enviando} className="w-full resize-y rounded-xl border border-white/15 bg-[#18181B]/85 px-4 py-3 text-base text-[#F8F7F4] placeholder:text-white/35 backdrop-blur-xs focus:border-[#A3E635] focus:outline-none sm:text-sm" />
            </div>
          )}

          {statusMsg && (
            <div role="status" className={`flex items-start gap-2 rounded-xl border px-4 py-3 text-sm font-medium sm:col-span-2 ${statusMsg.tipo === 'ok' ? 'border-[#A3E635]/40 bg-[#A3E635]/12 text-[#d9f99d]' : 'border-red-400/35 bg-red-500/15 text-red-200'}`}>
              {statusMsg.tipo === 'ok' && <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />}
              <span>{statusMsg.texto}</span>
            </div>
          )}

          <div className="pt-2 sm:col-span-2">
            <Button type="submit" variant="lime" size="lg" disabled={enviando} className="h-12 w-full rounded-full bg-[#A3E635] font-bold text-[#0A0A0A] hover:bg-[#84CC16] sm:w-auto sm:px-8">
              {enviando ? <><Loader2 className="h-4 w-4 animate-spin" /> Enviando...</> : <><Send className="h-4 w-4" /> {modo === 'alerta' ? 'Ativar alerta de vagas' : 'Enviar torneio para o radar'}</>}
            </Button>
            {modo === 'alerta' && (
              <p className="mt-3 flex items-start gap-1.5 text-[11px] leading-relaxed text-[#A1A1AA]">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#A3E635]" />
                <span>
                  Usamos seu contato só para estes alertas, conforme a LGPD — nada de vender ou compartilhar seus dados.
                  Cancele quando quiser respondendo <strong className="text-[#F8F7F4]">SAIR</strong> ou pedindo pelo e-mail {DESTINO_EMAIL}.
                </span>
              </p>
            )}
          </div>
        </form>
      </div>
    </section>
  );
}
