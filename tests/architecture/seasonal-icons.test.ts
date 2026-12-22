import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { seasonalThemeAt } from '../../components/icons/seasonal.tsx';

// Manaus = UTC-4: 16:00Z = 12:00 em Manaus.
test('Natal: 01/12 até 26/12 às 12h de Manaus, depois volta ao normal', () => {
  assert.equal(seasonalThemeAt(new Date('2026-12-22T13:15:00Z')), 'natal');
  assert.equal(seasonalThemeAt(new Date('2026-12-01T04:00:00Z')), 'natal');
  assert.equal(seasonalThemeAt(new Date('2026-11-30T23:59:00Z')), null);
  assert.equal(seasonalThemeAt(new Date('2026-12-26T15:59:00Z')), 'natal');
  assert.equal(seasonalThemeAt(new Date('2026-12-26T16:00:00Z')), null);
  assert.equal(seasonalThemeAt(new Date('2026-12-27T16:00:00Z')), null);
});

test('Ano Novo: 28/12 até 02/01 às 12h de Manaus, depois volta ao normal', () => {
  assert.equal(seasonalThemeAt(new Date('2026-12-28T03:59:00Z')), null);
  assert.equal(seasonalThemeAt(new Date('2026-12-28T04:00:00Z')), 'ano-novo');
  assert.equal(seasonalThemeAt(new Date('2027-01-01T16:00:00Z')), 'ano-novo');
  assert.equal(seasonalThemeAt(new Date('2027-01-02T15:59:00Z')), 'ano-novo');
  assert.equal(seasonalThemeAt(new Date('2027-01-02T16:00:00Z')), null);
  assert.equal(seasonalThemeAt(new Date('2027-06-15T16:00:00Z')), null);
});

test('tema só no logo interno e no launcher — nunca nos ícones gerais', () => {
  const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
  const cat = read('../../components/icons/CategoryIcons.tsx');
  const app = read('../../components/icons/AppIcons.tsx');
  const seasonal = read('../../components/icons/seasonal.tsx');
  const logo = read('../../components/branding/LogoCF.tsx');
  // Correção de 22/12: gorro/estrela fora dos ícones de categoria e gerais.
  assert.doesNotMatch(cat, /Seasonal|seasonal/);
  assert.doesNotMatch(app, /Seasonal|seasonal/);
  // Logo interno CF (ao lado do nome CapitalFlow) com o mesmo tema/datas.
  assert.match(logo, /SeasonalLogoBadge/);
  assert.match(logo, /useSeasonalTheme/);
  assert.match(seasonal, /America\/Manaus/);
  assert.match(seasonal, /60000/);
});

test('launcher Android: aliases normal/Natal/Ano Novo trocados por data', () => {
  const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
  const shell = read('../../scripts/android/apply-native-shell.py');
  const java = read('../../native/android/SeasonalLauncherIcon.java');
  const main = read('../../native/android/MainActivity.java');
  const job = read('../../native/android/CapitalFlowUpdateJob.java');
  const generator = read('../../scripts/android/install_launcher_icon.py');
  // Alias padrão = normal enabled; sazonais nascem disabled.
  assert.match(shell, /MainActivityNormal[\s\S]*?android:enabled="true"[\s\S]*?@mipmap\/cf_launcher"/);
  assert.match(shell, /MainActivityNatal[\s\S]*?android:enabled="false"[\s\S]*?@mipmap\/cf_launcher_natal"/);
  assert.match(shell, /MainActivityAnoNovo[\s\S]*?android:enabled="false"[\s\S]*?@mipmap\/cf_launcher_ano_novo"/);
  assert.match(shell, /android:targetActivity="\.MainActivity"/);
  assert.match(shell, /SeasonalLauncherIcon\.java/);
  // Troca sem matar o app, mesmas fronteiras de Manaus do lado web.
  assert.match(java, /DONT_KILL_APP/);
  assert.match(java, /America\/Manaus/);
  assert.match(java, /day < 26 \|\| \(day == 26 && hour < 12\)/);
  assert.match(java, /day >= 28/);
  assert.match(java, /day < 2 \|\| \(day == 2 && hour < 12\)/);
  // Verificação na abertura, na retomada, periódica com app aberto e no job.
  assert.match(main, /SeasonalLauncherIcon\.apply/);
  assert.match(main, /onResume/);
  assert.match(main, /postDelayed\(seasonalIconCheck, 15 \* 60 \* 1000L\)/);
  assert.match(job, /SeasonalLauncherIcon\.apply/);
  // Recursos sazonais gerados (legacy/round/adaptive/monochrome).
  assert.match(generator, /'_natal'/);
  assert.match(generator, /'_ano_novo'/);
  assert.match(generator, /cf_launcher\{suffix\}_foreground\.png/);
});

test('desenho do gorro/estrela idêntico no logo interno e no launcher', () => {
  const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
  const paths = (src: string) => [...src.matchAll(/<path[^>]*\bd="([^"]+)"/g)].map((m) => m[1]);
  const seasonal = paths(read('../../components/icons/seasonal.tsx'));
  const generator = paths(read('../../scripts/android/install_launcher_icon.py'));
  assert.ok(seasonal.length >= 10, 'gorro + estrela desenhados');
  assert.deepEqual(generator, seasonal);
});
