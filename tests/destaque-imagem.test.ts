import assert from 'node:assert/strict';
import { extrairImagemOg, validarUrlPublica } from '../api/destaque-imagem.js';

// URLs públicas https são aceitas
assert.ok(validarUrlPublica('https://www.letzplay.com/torneios/123'));
assert.ok(validarUrlPublica('https://exemplo.com.br:443/inscricao'));

// SSRF: http, IP literal, localhost, rede interna, credenciais e porta custom
assert.equal(validarUrlPublica('http://exemplo.com.br/'), null);
assert.equal(validarUrlPublica('https://127.0.0.1/admin'), null);
assert.equal(validarUrlPublica('https://192.168.0.1/'), null);
assert.equal(validarUrlPublica('https://localhost/'), null);
assert.equal(validarUrlPublica('https://servidor.local/'), null);
assert.equal(validarUrlPublica('https://user:pass@exemplo.com.br/'), null);
assert.equal(validarUrlPublica('https://exemplo.com.br:8443/'), null);
assert.equal(validarUrlPublica('nao-e-url'), null);

// og:image absoluto, relativo e twitter:image
const base = new URL('https://exemplo.com.br/torneio/1');
assert.equal(
  extrairImagemOg('<meta property="og:image" content="https://cdn.exemplo.com.br/foto.jpg">', base),
  'https://cdn.exemplo.com.br/foto.jpg'
);
assert.equal(
  extrairImagemOg('<meta content="/img/capa.jpg" property="og:image">', base),
  'https://exemplo.com.br/img/capa.jpg'
);
assert.equal(
  extrairImagemOg('<meta name="twitter:image" content="https://cdn.exemplo.com.br/t.jpg">', base),
  'https://cdn.exemplo.com.br/t.jpg'
);
assert.equal(extrairImagemOg('<html><head><title>Sem imagem</title></head></html>', base), null);
assert.equal(
  extrairImagemOg('<meta property="og:image" content="https://127.0.0.1/x.jpg">', base),
  null
);

console.log('destaque-imagem: todos os testes passaram');
