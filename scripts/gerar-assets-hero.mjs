// Assets binários do hero (vídeos dos jogadores, posters e bolinha)
// ficam no repositório como texto base64 em assets-hero/ e são
// gerados em public/assets/hero/ a cada build — mesma rota dos
// ícones do PWA, porque a publicação pelo GitHub aceita só texto.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const origem = join(raiz, 'assets-hero');
const destino = join(raiz, 'public', 'assets', 'hero');
mkdirSync(destino, { recursive: true });

const gerados = [];
for (const nome of readdirSync(origem).sort()) {
  if (!nome.endsWith('.b64')) continue;
  const base64 = readFileSync(join(origem, nome), 'utf8').replace(/\s+/g, '');
  const arquivo = nome.slice(0, -'.b64'.length);
  writeFileSync(join(destino, arquivo), Buffer.from(base64, 'base64'));
  gerados.push(arquivo);
}
console.log(`Assets do hero gerados: ${gerados.join(', ')}`);
