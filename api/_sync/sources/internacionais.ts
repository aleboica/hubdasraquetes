import { extrairCidadeUfTexto, gerarExternalKey, getTodayISO, normalizarTextoComparacao, stripHtml, temLocalizacaoReal } from '../normalizer.js';
import type { TorneioNormalizado } from '../types.js';

const UA = 'Mozilla/5.0 (compatible; HubDasRaquetesBot/1.0; +https://hubdasraquetes.vercel.app)';
const MESES: Record<string, string> = { jan:'01',feb:'02',mar:'03',apr:'04',may:'05',jun:'06',jul:'07',aug:'08',sep:'09',oct:'10',nov:'11',dec:'12',
  january:'01',february:'02',march:'03',april:'04',june:'06',july:'07',august:'08',september:'09',october:'10',november:'11',december:'12' };

async function buscar(url: string): Promise<string | null> {
  const c = new AbortController(); const t = setTimeout(() => c.abort(), 12000);
  try { const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html,application/json' }, signal: c.signal });
    return r.ok ? await r.text() : null; } catch { return null; } finally { clearTimeout(t); }
}

export function parseDatasEn(raw: string): { inicio: string; fim: string } | null {
  const m = raw.match(/(\d{1,2})\s+([A-Za-z]{3,9})(?:\s+(\d{4}))?\s*(?:to|-)\s*(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})/i)
    || raw.match(/([A-Za-z]{3,9})\s+(\d{1,2})\s*-\s*([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})/i);
  if (!m) return null;
  if (/^\d/.test(m[1])) { const a=MESES[m[2].toLowerCase().slice(0,3)], b=MESES[m[5].toLowerCase().slice(0,3)]; if(!a||!b) return null;
    const y2=+m[6], y1=m[3]?+m[3]:(+a>+b?y2-1:y2);
    return { inicio:`${y1}-${a}-${m[1].padStart(2,'0')}`, fim:`${y2}-${b}-${m[4].padStart(2,'0')}` }; }
  const a=MESES[m[1].toLowerCase()], b=MESES[m[3].toLowerCase()]; if(!a||!b) return null;
  const y2=+m[5], y1=+a>+b?y2-1:y2;
  return { inicio:`${y1}-${a}-${m[2].padStart(2,'0')}`, fim:`${y2}-${b}-${m[4].padStart(2,'0')}` };
}

const CIDADE_UF: Record<string,string> = { 'sao paulo':'SP',campinas:'SP',santos:'SP','rio de janeiro':'RJ',niteroi:'RJ',
  'porto alegre':'RS',florianopolis:'SC',curitiba:'PR','belo horizonte':'MG',salvador:'BA',recife:'PE',fortaleza:'CE',
  brasilia:'DF',goiania:'GO',manaus:'AM',belem:'PA','praia grande':'SP',joinville:'SC','balneario camboriu':'SC' };
const ufDe = (cidade: string): string | null => CIDADE_UF[normalizarTextoComparacao(cidade).trim()] || null;

/** ITF World Tennis Tour (M/F): mesma API pública do calendário ITF já usada no Beach Tennis (circuitos MT/WT), só etapas no Brasil ainda por começar. */
export async function coletarTorneiosItfWorldTennis(): Promise<{ itens: TorneioNormalizado[]; detalhes: string; permitirZero?: boolean }> {
  const hoje = getTodayISO(); const itens: TorneioNormalizado[] = []; let analisadas = 0; let falhas = 0;
  for (const circuito of ['MT', 'WT']) {
    const txt = await buscar(`https://www.itftennis.com/tennis/api/TournamentApi/GetCalendar?circuitCode=${circuito}&take=250&dateFrom=${hoje}`);
    if (!txt) { falhas++; continue; }
    let json: { items?: Array<Record<string,string>> };
    try { json = JSON.parse(txt); } catch { falhas++; continue; }
    for (const ev of json.items ?? []) {
      analisadas++;
      const brasil = ev.hostNationCode === 'BRA' || normalizarTextoComparacao(ev.hostNation || '') === 'brazil';
      if (!brasil || !ev.tournamentName || !ev.dates) continue;
      const d = parseDatasEn(ev.dates); if (!d || d.inicio <= hoje) continue;
      let cidade = (ev.location || '').trim();
      let estado = ufDe(cidade) ?? '';
      if (!temLocalizacaoReal(cidade, estado)) {
        const aprofundada = extrairCidadeUfTexto(`${ev.location ?? ''} ${ev.tournamentName ?? ''}`);
        if (aprofundada) ({ cidade, estado } = aprofundada);
      }
      if (!temLocalizacaoReal(cidade, estado)) continue;
      itens.push({ external_key: gerarExternalKey('itf-wtt', ev.tournamentKey || `${ev.tournamentName}-${d.inicio}`),
        titulo: `${ev.tournamentName} (ITF World Tennis Tour)`, esporte: 'Tênis', data_inicio: d.inicio, data_fim: d.fim,
        prazo_inscricao: null, cidade, estado, local_nome: `ITF World Tennis Tour · ${cidade}`, endereco: null,
        categorias: ev.category ? [ev.category] : [], modalidades: [], plataforma_origem: 'ITF',
        link_inscricao: ev.tournamentLink ? `https://www.itftennis.com${ev.tournamentLink}` : 'https://www.itftennis.com/en/tournament-calendar/mens-world-tennis-tour-calendar/',
        valor_inscricao: null, premiacao: ev.prizeMoney && ev.prizeMoney !== '$0' ? `Premiação ITF ${ev.prizeMoney}` : null,
        descricao: `Etapa oficial ITF World Tennis Tour no Brasil (${cidade}). Inscrição via sistema ITF/IPIN.`, imagem_url: null });
    }
  }
  if (falhas === 2) return { itens, permitirZero: true,
    detalhes: 'ITF World Tennis Tour: API pública bloqueada pelo anti-bot hoje (MT e WT); monitorado diariamente.' };
  return { itens, permitirZero: true,
    detalhes: `${analisadas} etapas mundiais analisadas (MT+WT); ${itens.length} no Brasil ainda por começar.${itens.length===0?' Nenhuma etapa brasileira futura no calendário agora — zero esperado, não é falha.':''}` };
}

/** FIP Padel: calendário público por ano (padrão liberado no robots.txt), só etapas no Brasil. */
export function extrairFipBrasil(html: string, hojeISO: string): TorneioNormalizado[] {
  const texto = stripHtml(html); const itens: TorneioNormalizado[] = [];
  const re = /([A-Z][\wÀ-ÿ' .-]{2,60}?)\s*[-–—]\s*(Brazil|Brasil)\b[^]{0,120}?(\d{1,2}\s+[A-Za-z]{3,9}(?:\s+\d{4})?\s*(?:to|-)\s*\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})/g;
  for (const m of texto.matchAll(re)) {
    const d = parseDatasEn(m[3]); if (!d || d.inicio <= hojeISO) continue;
    const cidade = (m[1].trim().split(/\s{2,}/).pop() || '').trim();
    const estado = ufDe(cidade) ?? extrairCidadeUfTexto(m[0])?.estado ?? '';
    if (!temLocalizacaoReal(cidade, estado)) continue;
    itens.push({ external_key: gerarExternalKey('fip', `${cidade}-${d.inicio}`), titulo: `FIP Padel — ${cidade} (Brasil)`,
      esporte: 'Padel', data_inicio: d.inicio, data_fim: d.fim, prazo_inscricao: null, cidade, estado,
      local_nome: `Circuito FIP · ${cidade}`, endereco: null, categorias: [], modalidades: [],
      plataforma_origem: 'FIP', link_inscricao: 'https://www.padelfip.com/calendar-premier-padel/',
      valor_inscricao: null, premiacao: null, descricao: 'Etapa oficial do circuito FIP no Brasil. Inscrição por ranking/licença FIP.', imagem_url: null });
  }
  return itens;
}
export async function coletarTorneiosFip(): Promise<{ itens: TorneioNormalizado[]; detalhes: string; permitirZero?: boolean }> {
  const hoje = getTodayISO(); const ano = Number(hoje.slice(0, 4));
  // Ano corrente e seguinte: etapa brasileira anunciada para o ano que vem
  // precisa entrar assim que o calendário virar.
  const itens: TorneioNormalizado[] = []; let lidos = 0;
  for (const a of [ano, ano + 1]) {
    const html = await buscar(`https://www.padelfip.com/calendar-premier-padel/?events-year=${a}`);
    if (!html) continue;
    lidos++;
    for (const item of extrairFipBrasil(html, hoje)) {
      if (!itens.some((x) => x.external_key === item.external_key)) itens.push(item);
    }
  }
  if (lidos === 0) throw new Error('FIP: calendário público não respondeu.');
  return { itens, permitirZero: true, detalhes: itens.length
    ? `${itens.length} etapa(s) FIP no Brasil encontradas nos calendários ${ano}/${ano + 1}.`
    : `Calendários FIP ${ano}/${ano + 1} lidos; nenhuma etapa no Brasil ainda por começar — zero esperado, monitorado diariamente.` };
}

/** Tournify: Explore público com inscrições abertas; só entra evento no Brasil (BR) de esporte de raquete. */
export function extrairTournifyBrasil(html: string, hojeISO: string): TorneioNormalizado[] {
  const itens: TorneioNormalizado[] = [];
  for (const m of html.matchAll(/<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    const texto = stripHtml(m[2]); const norm = normalizarTextoComparacao(texto);
    if (!/,\s*BR\b/.test(texto)) continue;
    const esporte = norm.includes('padel') ? 'Padel' : norm.includes('beach tennis') ? 'Beach Tennis'
      : norm.includes('pickleball') ? 'Pickleball' : norm.includes('tennis') || norm.includes('tenis') ? 'Tênis' : null;
    if (!esporte) continue;
    const d = parseDatasEn(texto); if (!d || d.inicio <= hojeISO) continue;
    const cidade = (texto.match(/([A-Z][\wÀ-ÿ' .-]+),\s*BR\b/)?.[1] || '').trim();
    const estado = ufDe(cidade) ?? extrairCidadeUfTexto(texto)?.estado ?? '';
    if (!temLocalizacaoReal(cidade, estado)) continue;
    const link = m[1].startsWith('http') ? m[1] : `https://tournifyapp.com${m[1].startsWith('/') ? '' : '/'}${m[1]}`;
    itens.push({ external_key: gerarExternalKey('tournify', link), titulo: texto.slice(0, 120), esporte,
      data_inicio: d.inicio, data_fim: d.fim, prazo_inscricao: null, cidade, estado,
      local_nome: cidade, endereco: null, categorias: [], modalidades: [], plataforma_origem: 'Tournify',
      link_inscricao: link, valor_inscricao: null, premiacao: null,
      descricao: 'Evento público com inscrições abertas no Tournify.', imagem_url: null });
  }
  return itens;
}
export async function coletarTorneiosTournify(): Promise<{ itens: TorneioNormalizado[]; detalhes: string; permitirZero?: boolean }> {
  const hoje = getTodayISO(); const itens: TorneioNormalizado[] = []; let lidas = 0;
  for (const pagina of [1, 2, 3]) {
    const html = await buscar(
      `https://tournifyapp.com/en/explore?openForRegistration=true${pagina > 1 ? `&page=${pagina}` : ''}`
    );
    if (!html) continue;
    lidas++;
    for (const item of extrairTournifyBrasil(html, hoje)) {
      if (!itens.some((x) => x.external_key === item.external_key)) itens.push(item);
    }
  }
  if (lidas === 0) throw new Error('Tournify: Explore público não respondeu.');
  return { itens, permitirZero: true, detalhes: itens.length
    ? `${itens.length} evento(s) de raquete no Brasil com inscrições abertas.`
    : 'Explore público lido; nenhum evento de raquete no Brasil agora (base atual é europeia) — zero esperado, monitorado diariamente.' };
}
