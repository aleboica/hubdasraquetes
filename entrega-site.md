# Entrega do Site · Hub das Raquetes

## Resumo do Ambiente e Repositório
- **Projeto:** Hub das Raquetes
- **Repositório GitHub:** https://github.com/aleboica/hubdasraquetes
- **Conta:** `aleboica`
- **Branch publicada no GitHub:** `main`
- **Commit principal:** `223d21d` (`feat: Hub das Raquetes cinematografico com Google Flow e calendario Neon`)
- **Ambiente publicado:** Somente repositório GitHub (produção/hospedagem externa ainda não publicada por opção do cliente)
- **Prévia local verificada:** `http://localhost:5174/`
- **Stack:** React 19 + TypeScript + Vite 7 + Tailwind CSS v4 + Neon Postgres / Neon Auth & Data API

## Verificações Executadas
- `npm run lint` — passou com 0 erros e 0 avisos
- `npm run build` (`tsc -b && vite build`) — passou com exit code 0 (`dist/` gerado)
- Varredura de segredos e `.gitignore` — `.env`, `fonte/` e `prompts/` fora do versionamento
- Inspeção visual em navegador (desktop `1440×900` e mobile `390×844`) — 160 frames desktop + 160 frames mobile (`5,46 MB`), 3 artes editoriais dissolvidas em `#0A0A0A`, 19 torneios reais carregados do Neon, zero erros de console
- Disparo de ativação do formulário FormSubmit para `ale.boica@outlook.com.br` — HTTP 200 (e-mail com link `Activate Form` enviado)

## Variáveis de Ambiente (para futuro deploy na Vercel / Netlify)
Nenhuma credencial privada foi enviada ao GitHub. Ao conectar este repositório na Vercel ou Netlify, cadastre apenas as variáveis públicas de cliente (ver `.env.example`):

| Variável | Escopo | Finalidade |
|---|---|---|
| `VITE_NEON_AUTH_URL` | Cliente (pública) | Endpoint do Neon Auth (Better Auth) para emissão de token anônimo de leitura pública |
| `VITE_NEON_DATA_API_URL` | Cliente (pública) | Endpoint REST da Neon Data API (tabelas públicas com RLS) |

> Nunca exponha `DATABASE_URL` ou chaves privadas em variáveis `VITE_*`.

## Pendências do Lado do Responsável
1. **Ativar o formulário uma única vez:** abrir `ale.boica@outlook.com.br` e clicar em **"Activate Form"** no e-mail do FormSubmit (conferir também Lixo Eletrônico/Spam).
2. **Quando decidir publicar online (Vercel / Netlify):**
   - Importar `aleboica/hubdasraquetes` (branch `main`, Build Command `npm run build`, Output Directory `dist`, SPA rewrite já configurado em `vercel.json` e `public/_redirects`).
   - Configurar `VITE_NEON_AUTH_URL` e `VITE_NEON_DATA_API_URL` no painel da hospedagem.
   - Adicionar o domínio publicado em **Neon Auth → Trusted Domains**.
   - Testar um envio real no formulário `#alertas` no domínio final publicado (HTTP 200 sozinho não substitui a confirmação de entrega na caixa de entrada).

## Manutenção Rápida
- **Rodar localmente:** `npm install` (ou `npm ci`) → `npm run dev`
- **Validar antes de subir alterações:** `npm run lint` e `npm run build`
- **Trocar o logo tipográfico por arquivo SVG/PNG:** colocar o arquivo em `public/assets/logo.svg` (ou `.png`) e passar `logoSrc="/assets/logo.svg"` no componente `src/components/Logo.tsx`.
- **Trocar o vídeo de abertura:** gerar novo vídeo 16:9 no **Google Flow (Veo)**, salvar em `fonte/abertura.mp4` (ignorado pelo Git) e refatiar os 160 frames WebP para `public/assets/frames/desktop/` e `public/assets/frames/mobile/`.

## Responsáveis
- **Proprietário / Conteúdo / Conta GitHub / Domínio:** Alessandra Boica (`aleboica`, `ale.boica@outlook.com.br`, WhatsApp `(11) 93091-1488`)

## Recuperação para Versão Anterior (Rollback)
- **No GitHub (reverter último commit sem reescrever histórico):**
  ```powershell
  git revert HEAD
  git push origin main
  ```
- **Voltar localmente para o commit inicial estável (`223d21d`):**
  ```powershell
  git checkout 223d21d
  ```
- **Na Vercel (quando publicada):** aba **Deployments** → escolher o deployment anterior saudável → **Promote to Production**.
