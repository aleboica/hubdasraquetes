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
| LetzPlay | hubs públicos `letzplay.me/<hub>/tourneys` em rotação diária (107 hubs conhecidos, federações/circuitos todo dia), detalhe só de torneio com inscrição aberta; descarta já começado, prazo vencido e fechado para membros | 06:20 |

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
