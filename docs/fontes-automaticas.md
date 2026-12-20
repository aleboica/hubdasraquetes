# Fontes de torneios — automação e limites

Objetivo do Hub: todos os torneios **públicos** (pro e amador, abertos a
qualquer atleta) de Beach Tennis, Tênis, Padel e Pickleball no Brasil.
Torneio fechado só para sócios/membros de clube **não entra**.
Coleta só de dados públicos, sem login e sem contornar bloqueios,
respeitando robots.txt e com ritmo razoável de requisições.

## Automáticas (cron diário na Vercel)

| Fonte | Como | Horário (BRT) |
| --- | --- | --- |
| Tênis Integrado (CBT/federações) | calendário público | 06:00 |
| TorneioJá | listagem pública | 06:00 |
| Pickleball Integrado (CBP) | calendário público | 06:00 |
| COBRAPA (Padel) | agenda pública | 06:00 |
| ITF Beach Tennis Tour | API pública do calendário ITF, filtro Brasil | 06:00 |
| OTicket Play | API pública de eventos | 06:00 |
| Ranking BT | listagem pública (link LetzPlay) | 06:00 |
| Sympla | busca pública por termos de raquete | 06:00 |
| LetzPlay | **coleta direta pausada em 20/12/2026** — Termos de Uso cláusulas 5.1/5.3 vedam robôs/scrapers, sincronização e produto derivado sem licença escrita; cron removido e nenhuma requisição é feita. Canal vigente: envio do organizador (link + dados mínimos + confirmação de aberto/prazo, entra como rascunho pendente de conferência) e descoberta indireta em páginas de terceiros que já sincronizamos, sem inventar cidade/categoria/prazo | — |

Fonte que retorna 0 ou falha gera log `parcial`/`erro` com ALERTA no painel
`/sincronizar` — nunca "ok" silencioso.

## Sem acesso público viável hoje (caminho: parceria/feed)

Pesquisa de 19/12/2026, sem login e sem contornar bloqueios:

- **Gripo** — descoberta só dentro do app; site é marketing para clubes,
  sitemap sem torneios, sem API pública. Pedir feed de torneios públicos
  com flag aberto x interno.
- **SportScore** — sem listagem pública enumerável; páginas retornaram 403
  ao leitor público. Parceiro estratégico de padel (Brasil Padel Tour/COBRAPA):
  pedir feed.
- **BoraProPlay** — descoberta dentro do app, risco alto de torneio interno
  de arena. Só com feed e flag de torneio aberto.
- **Ranking Brasil / Mundo do Atleta, Pró Torneios, Placar.app** — página
  pública por torneio, mas descoberta só no app, sem listagem enumerável.
  Pedir feed de torneios homologados/abertos.
- **Playtomic e RankedIn** — automatizáveis lá fora, mas sem massa crítica
  de torneios brasileiros hoje. Reavaliar se expandirem no Brasil.
- **Ticket Sports** — busca pública existe, mas sitemap quebrado, API só para
  parceiros e sem flag aberto/fechado (há torneio exclusivo para alunos).
  Parcial com curadoria ou parceria.
- **FIP (padel pro)** — calendário público por ano é liberado no robots;
  sem etapa brasileira identificada na pesquisa. Conector vale quando houver
  etapa no Brasil; inscrição é por ranking/licença.
- **Tournify** — Explore público com filtro de inscrições abertas, mas
  eventos europeus (muito futebol), sem torneios brasileiros de raquete.
- **Total Ticket** — vende ingresso de espectador, não inscrição de atleta.
- **CBBT/SPBT/federações** — calendário em PDF/Instagram; SPBT vive no
  LetzPlay (já coletado). Atenção: interclubes (CBI-BT) é restrito e fica fora.

## O que pedir numa parceria/feed

Título, esporte, datas de início/fim, prazo de inscrição, cidade/UF,
arena/endereço, categorias, link oficial de inscrição, status das
inscrições e **flag explícita de torneio público/aberto x interno de membros**.

## Matriz das 17 plataformas do diretório (19/12/2026)

| # | Plataforma | Status | Evidência / caminho |
| --- | --- | --- | --- |
| 1 | Tênis Integrado (CBT) | automática diária 06h | calendário público |
| 2 | TorneioJá | automática diária 06h | listagem pública |
| 3 | COBRAPA | automática diária 06h | agenda pública |
| 4 | ITF Beach Tennis Tour | automática diária 06h | API pública do calendário ITF |
| 5 | Pickleball Integrado (CBP) | automática diária 06h | calendário público |
| 6 | OTicket Play | automática diária 06h | API pública |
| 7 | Ranking BT | automática diária 06h | listagem pública |
| 8 | Sympla | automática diária 06h | busca pública |
| 9 | LetzPlay | coleta direta pausada (termos) | sem API/sitemap/embed oficial de torneios; Termos 5.1/5.3 exigem licença escrita. Envio do organizador + descoberta indireta; parceria/feed é a decisão restante |
| 10 | ITF World Tennis Tour (M/F) | automática diária 06h | mesma API ITF, circuitos MT/WT, só Brasil |
| 11 | FIP Padel | automática diária 06h (monitor) | calendário público por ano liberado no robots; entra quando houver etapa no Brasil |
| 12 | Tournify | automática diária 06h (monitor) | Explore público; só raquete no Brasil (hoje base europeia) |
| 13 | RankedIn | bloqueada p/ Brasil | calendário público existe, mas nenhum torneio brasileiro; bots de IA nomeados bloqueados no robots. Parceria/FIP se etapa brasileira usar RankedIn |
| 14 | CBBT / SPBT Tour | manual/parceria | calendário em PDF/Instagram; SPBT vive no LetzPlay (já coletado); interclubes CBI-BT é restrito e fica fora |
| 15 | Circuito OAB-CAASP | fora por regra | restrito à advocacia/dependentes (convidados pagam mais): não é aberto a qualquer atleta |
| 16 | Total Ticket | fora por natureza | vende ingresso de espectador, não inscrição de atleta |
| 17 | Gripo & Bora Pro Play | bloqueada | descoberta só no app, sem listagem pública/API; BoraProPlay com risco de torneio interno. Caminho: parceria/feed com flag aberto x interno |

Fora do diretório, também avaliadas: SportScore (403/sem listagem — parceria),
Ticket Sports (sitemap quebrado, API só parceiros, sem flag aberto/fechado),
Playtomic (sem massa no Brasil), Ranking Brasil/Mundo do Atleta, Pró Torneios
e Placar.app (descoberta só no app — parceria/feed).

## Diagnóstico de cobertura — 20/12/2026

Cards por origem naquele dia: Tênis Integrado 119, LetzPlay 114, TorneioJá 41,
COBRAPA 17, ITF/CBT 9, Sympla 5 (305 no total). Fontes monitoradas gerando
zero, com causa verificada ao vivo:

- **OTicket Play** — API pública viva, mas sem torneio de raquete futuro
  (só corrida de rua). Zero genuíno; entra sozinho quando publicar raquete.
- **Ranking BT** — gera (2 futuros), mas o link oficial é LetzPlay e o
  torneio é fundido ao card do LetzPlay (sem duplicar). Contado lá.
- **Pickleball Integrado/CBP** — calendário lido, só torneios finalizados
  de 2026; temporada 2027 ainda não publicada no sistema.
- **ITF Beach Tennis / World Tennis** — API pública bloqueada pelo anti-bot
  (Incapsula) nos domínios itftennis.com e world.tennis; etapas brasileiras
  seguem entrando via Tênis Integrado/CBT e LetzPlay (ex.: BT50 Uberaba
  29–31/jan/2027 já existe no calendário ITF).
- **FIP** — calendário 2026/2027 lido (robots permite `events-year`);
  nenhuma etapa no Brasil anunciada.
- **Tournify** — Explore lido (3 páginas); nenhum evento de raquete no
  Brasil (base europeia).
- **Pró Torneios** (fora do diretório) — tem página pública por torneio,
  mas sem sitemap/listagem: pedir `sitemap.xml` de `/torneio/*` ou feed.
  É a plataforma mais perto de destravar sem parceria pesada.
- **SportScore, Gripo, Placar.app, Ranking Brasil, BoraProPlay, Ticket
  Sports** — revalidados em 20/12/2026: sem listagem/API pública; parceria.
- **RankedIn e Playtomic** — sem massa de torneios no Brasil hoje.
- **CBBT/SPBT** — já coberto via LetzPlay (inscrições acontecem lá).

Ampliações aplicadas em 20/12/2026: LetzPlay com filtro de inscrições
abertas, página 2 nos hubs prioritários, rotação de 2 dias (115 hubs) e
mais páginas de detalhe por rodada; Sympla com mais termos e cidades;
FIP lendo ano corrente e seguinte; Tournify lendo 3 páginas do Explore;
zeros genuínos deixaram de gerar falso ALERTA no painel.


## LetzPlay — rota lícita (20/12/2026)

Evidência: rodada corrigida leu 10/61 hubs, 51 sem resposta, 75 bloqueios
403/429 e 0 candidatos — bloqueio por IP de datacenter, não por ritmo.
Os Termos de Uso oficiais (letzplay.me/about/tos), cláusulas 5.1 e 5.3,
vedam agentes automatizados/scrapers, sincronização e exploração em
produto derivado sem autorização prévia expressa por escrito. Não há API
pública documentada, sitemap de torneios nem embed oficial de listagem;
`embed.letzplay.me` serve páginas individuais já conhecidas, o que não
autoriza coleta em massa. Espalhar hubs/horários não resolve IP nem termos.

Rota vigente: (1) organizador envia link + nome, esporte, arena,
cidade/UF, datas, prazo, categorias, formatos, contato e confirmação de
torneio aberto com inscrições abertas — entra `rascunho`/`pending_review`,
fora do site até conferência; (2) descoberta indireta (ex.: Ranking BT)
só publica campos afirmados pela página de terceiro, sem padrões
inventados. Cards já existentes não são apagados por esta mudança;
sem coleta direta eles envelhecem e saem pela regra D+1.

## Matriz dos 21 — atualização 20/12/2026 (noite)

Pesquisa técnica profunda por fonte (sem login, sem contornar bloqueio):

- **Gripo — IMPORTADOR LIGADO**: API pública que o próprio gripo.app usa
  sem login (`POST api.gripo.com.br/app/v1/stage/available` + detalhe).
  45 com inscrição aberta, 44 futuros em 20/12. Filtros: D+1, prazo aberto
  e coerente, nome sem interno/filiação, cidade/UF reais; categorias e
  clube do detalhe. Para em 403/429 sem insistir.
- **Placar.app — IMPORTADOR LIGADO**: página pública por torneio
  (`play.placar.app/share/t/<id>`), monitor incremental de ids recentes.
  Sem prazo na fonte (fica null). Status exigido: "Inscrições abertas".
- **Playtomic — MONITOR**: lista pública por clube permitida no robots;
  único clube BR confirmado sem torneios; sem enumeração de clubes do
  Brasil. Novos clubes entram por link compartilhado.
- **SportScore — MONITOR**: central 403 Cloudflare inclusive no robots;
  tenant COBRAPA já é fonte própria. Destrava com feed/parceria ou link
  de inscrição vindo do aparelho da usuária.
- **BoraProPlay — MONITOR LIGADO (0 torneios hoje)**: versão web existe
  (boraproplay.me -> boraproplay.com, Flutter/Firebase), mas a consulta
  de descoberta do próprio app (`visivel == "Todos"`, jogos futuros) e o
  documento do torneio são 403 sem login nas regras do Firestore.
  Públicos: resolução de link compartilhado (`redirect`: id ->
  urlPagina/torneioRef), arenas (182 em 20/12/2026, leitura só com
  máscara de campos) e contagem de arenas. O monitor diário
  (`api/_sync/sources/boraProPlay.ts`) importa automaticamente se a
  consulta pública abrir, só com visivel Todos + futuro D+1 + prazo
  aberto + cidade/UF reais; links novos entram por
  `BORA_PRO_PLAY_LINKS`. Sem conta falsa nem login contornado.
- **Ranking Brasil/Mundo do Atleta — FORA por ora**: endpoint público
  existe, mas Termos vedam robôs sem autorização escrita; dados duplicam
  Gripo/Placar/COBRAPA e não trazem esporte/categoria.
- **Pró Torneios, Ticket Sports, RankedIn, CBBT/SPBT**: coletores já no
  runner (páginas públicas/calendário). CBBT oficial aponta inscrições
  para a LetzPlay; SPBT Tour entra pelo monitor CBBT; interclubes fora.
