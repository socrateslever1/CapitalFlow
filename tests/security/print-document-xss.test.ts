import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { escapeHtml, escapeTemplateData, sanitizePrintableDocument } from '../../utils/safeDocument';
import { generateNotaPromissoriaHTML } from '../../features/legal/templates/NotaPromissoriaTemplate';
import { generateConfissaoDividaV2HTML } from '../../features/legal/templates/ConfissaoDividaV2Template';
import { generateMutuoPreDesembolsoHTML } from '../../features/legal/templates/MutuoPreDesembolsoTemplate';
import { DocumentTemplates } from '../../features/legal/templates/DocumentTemplates';

// Dados fictícios: um cadastro malicioso tentando rodar código ao imprimir.
const ATTACK = '<img src=x onerror="alert(document.cookie)"><script>steal()</script>';
const base = {
  debtorName: ATTACK, debtorDoc: '000.000.000-00" onmouseover="x', debtorAddress: ATTACK, debtorPhone: ATTACK,
  creditorName: 'Credor <b>Teste</b>', creditorDoc: '00.000.000/0001-00', creditorAddress: ATTACK, city: ATTACK,
  loanId: '00000000-0000-0000-0000-000000000000', amount: 1000, principalAmount: 1000, totalDebt: 1100,
  installments: [{ number: 1, amount: 1100, dueDate: '2027-01-10' }], originDescription: ATTACK,
  witness1Name: ATTACK, avalistaNome: ATTACK, descricaoGarantia: ATTACK,
} as any;

const assertNoExecutable = (html: string, label: string) => {
  assert.ok(!/<img\b/i.test(html.replace(/&lt;img/gi, '')), label + ': imagem injetada virou tag');
  assert.ok(!/<script\b/i.test(html), label + ': script injetado');
  // Só conta evento dentro de uma tag de verdade; o texto tratado (&lt;img ... onerror) é inofensivo.
  assert.ok(!/<[^>]*\son(error|mouseover)\s*=/i.test(html), label + ': evento injetado numa tag');
};

test('escapeHtml trata os cinco caracteres especiais e valores vazios', () => {
  assert.equal(escapeHtml(`<a href="x">'&'</a>`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
  assert.equal(escapeHtml(null), '');
  assert.equal(escapeHtml(12.5), '12.5');
});

test('escapeTemplateData trata textos em objetos e listas sem mexer em números, datas e o original', () => {
  const date = new Date('2026-01-01T00:00:00Z');
  const input = { name: '<b>', n: 3, when: date, list: [{ a: '"x"' }], nested: { b: "'" } };
  const out = escapeTemplateData(input);
  assert.deepEqual(out, { name: '&lt;b&gt;', n: 3, when: date, list: [{ a: '&quot;x&quot;' }], nested: { b: '&#39;' } });
  assert.equal(input.name, '<b>', 'não altera os dados originais (o hash do documento usa os dados originais)');
});

test('nota promissória, confissão, mútuo, notificação e quitação imprimem o nome malicioso como texto', () => {
  const docs: Array<[string, string]> = [
    ['nota promissória', generateNotaPromissoriaHTML(base, '<x>', '<y>')],
    ['confissão', generateConfissaoDividaV2HTML(base, 'id', 'hash', [{ role: 'DEVEDOR', signer_name: ATTACK, nome: ATTACK, ip: ATTACK }])],
    ['mútuo', generateMutuoPreDesembolsoHTML(base, 'id', 'hash')],
    ['notificação', DocumentTemplates.notificacao({ ...base, dueDate: '2027-01-10', totalDue: 10 })],
    ['quitação', DocumentTemplates.quitacao({ ...base, totalPaid: 10 })],
  ];
  for (const [label, html] of docs) {
    assertNoExecutable(html, label);
    assert.ok(/&lt;(img|IMG)/.test(html), label + ': o texto aparece tratado');
  }
});

test('limpeza do documento final remove scripts, eventos e javascript: mesmo em HTML antigo salvo', () => {
  const stored = '<!doctype html><html><head><style>.a{color:red}</style><script>x()</script></head>'
    + '<body><button onclick="steal()" data-cf-print>Imprimir</button><a href="javascript:steal()">x</a>'
    + '<iframe src="https://example.invalid"></iframe><p class="a">ok</p></body></html>';
  const clean = sanitizePrintableDocument(stored);
  assert.ok(!/<script/i.test(clean) && !/onclick/i.test(clean) && !/javascript:/i.test(clean) && !/<iframe/i.test(clean));
  assert.ok(clean.includes('.a{color:red}') && clean.includes('<p class="a">ok</p>') && clean.includes('data-cf-print'));
  assert.equal(sanitizePrintableDocument(undefined), '');
});

const walk = (dir: string): string[] => readdirSync(dir).flatMap(name => {
  const path = join(dir, name);
  if (name === 'node_modules' || name.startsWith('.')) return [];
  return statSync(path).isDirectory() ? walk(path) : /\.(ts|tsx)$/.test(name) && !/\.test\./.test(name) ? [path] : [];
});

test('toda janela de impressão e prévia de documento passa pela limpeza', () => {
  const files = ['features', 'pages', 'components', 'utils'].flatMap(walk);
  const offenders: string[] = [];
  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    source.split(/\r?\n/).forEach((line, index) => {
      if (/\.document\.write\(/.test(line) && !/sanitizePrintableDocument\(/.test(line) && !file.endsWith('safeDocument.ts')) offenders.push(`${file}:${index + 1}`);
      if (/<script\b/i.test(line) && /`|'|"/.test(line) && !file.endsWith('safeDocument.ts')) offenders.push(`${file}:${index + 1} (script em HTML gerado)`);
      if (/\sonclick="/i.test(line)) offenders.push(`${file}:${index + 1} (onclick em HTML gerado)`);
      // HTML montado dentro da própria tela: só com texto tratado ou conteúdo limpo.
      if (/\.innerHTML\s*=(?!=)/.test(line) && !/sanitize(Editable|Printable)Document\(|sanitizeRichHtml\(/.test(line)) {
        const rest = source.split(/\r?\n/).slice(index).join('\n'); const block = rest.slice(0, Math.max(rest.indexOf('`;'), 0) || rest.length);
        const raw = [...block.matchAll(/\$\{([^}]+)\}/g)].map(match => match[1].trim())
          .filter(expr => /(name|client|debtor|address|period|business|description|doc)/i.test(expr) && !/^escapeHtml\(/.test(expr) && !/^fmt/.test(expr));
        if (raw.length) offenders.push(`${file}:${index + 1} (innerHTML com ${raw.join(', ')})`);
      }
    });
  }
  assert.deepEqual(offenders, []);
});
