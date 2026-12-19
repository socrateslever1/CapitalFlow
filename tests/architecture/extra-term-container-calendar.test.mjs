import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

const groupCard = read('components/cards/ClientGroupCard.tsx');
const modal = read('components/cards/components/ExtraTermModal.tsx');
const bridge = read('utils/systemCalendar.ts');
const plugin = read('native/android/SystemCalendarPlugin.java');
const mainActivity = read('native/android/MainActivity.java');
const nativeShell = read('scripts/android/apply-native-shell.py');

test('contêiner do cliente: botão/filtro inútil "Prazo" removido por completo', () => {
  assert.doesNotMatch(groupCard, /Vencendo \(3d\)/);
  assert.doesNotMatch(groupCard, />\s*Prazo\{/);
  assert.doesNotMatch(groupCard, /billFilter === 'DUE_SOON'/);
  assert.doesNotMatch(groupCard, /dueSoonLoans/);
  assert.doesNotMatch(groupCard, /Nenhum contrato vencendo nos próximos 3 dias/);
});

test('contêiner do cliente tem ação Prazo extra que abre o ExtraTermModal', () => {
  assert.match(groupCard, /Prazo extra/);
  assert.match(groupCard, /import \{ ExtraTermModal \} from '\.\/components\/ExtraTermModal'/);
  assert.match(groupCard, /<ExtraTermModal/);
  // Mais de um contrato ativo: escolhe o contrato antes de abrir.
  assert.match(groupCard, /Dar prazo extra em qual contrato\?/);
  assert.match(groupCard, /activeLoans\.length === 1/);
});

test('salvar prazo extra oferece agenda do sistema; cancelar avisa do evento', () => {
  assert.match(modal, /addEventToSystemCalendar/);
  assert.match(modal, /Adicionar à agenda do celular/);
  assert.match(modal, /CapitalFlow: prazo extra vence/);
  assert.match(modal, /ele continua lá/);
});

test('plugin de agenda usa ACTION_INSERT sem permissão de calendário', () => {
  assert.match(plugin, /@CapacitorPlugin\(name = "SystemCalendar"\)/);
  assert.match(plugin, /Intent\.ACTION_INSERT/);
  assert.match(plugin, /CalendarContract\.Events\.CONTENT_URI/);
  assert.doesNotMatch(plugin, /READ_CALENDAR|WRITE_CALENDAR/);
  assert.match(mainActivity, /registerPlugin\(SystemCalendarPlugin\.class\)/);
  assert.match(nativeShell, /SystemCalendarPlugin\.java/);
});

test('ponte TS: nativo Android com fallback .ics na web', () => {
  assert.match(bridge, /registerPlugin<SystemCalendarPlugin>\('SystemCalendar'\)/);
  assert.match(bridge, /Capacitor\.isNativePlatform\(\) && Capacitor\.getPlatform\(\) === 'android'/);
  assert.match(bridge, /buildIcsEvent/);
  assert.match(bridge, /BEGIN:VALARM/);
});
