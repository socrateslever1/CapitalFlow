import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const PACKAGE = 'com.socrateslever.capitalflow';
export const RELEASE_IDENTITY = JSON.parse(readFileSync(new URL('./release-identity.json', import.meta.url), 'utf8'));
export const MANIFEST_ASSET = 'android-update.json';
export const OFFICIAL_APK_URL = 'https://github.com/socrateslever1/CapitalFlow/releases/download/android-signed-beta/CapitalFlow-Android.apk';

/** A failed GitHub request must never turn into permission to replace a release. */
export function lookupRelease(repository, tag, execute = spawnSync) {
  const result = execute('gh', ['api', `repos/${repository}/releases/tags/${encodeURIComponent(tag)}`, '--include'], { encoding: 'utf8' });
  const output = result.stdout || '';
  const status = Number(/^HTTP\/\S+\s+(\d{3})/m.exec(output)?.[1]);
  if (status === 404 && result.status !== 0 && !result.error) return null;
  if (result.error || result.status !== 0 || status !== 200) {
    throw new Error('Não foi possível consultar a release anterior; publicação bloqueada.');
  }
  let metadata;
  try { metadata = JSON.parse(output.split(/\r?\n\r?\n/).slice(1).join('\n\n')); }
  catch { throw new Error('Resposta inválida ao consultar a release anterior.'); }
  if (!metadata || !Number.isSafeInteger(metadata.id) || !Array.isArray(metadata.assets)) {
    throw new Error('Resposta incompleta ao consultar a release anterior.');
  }
  return metadata;
}

export function compareReleaseIdentity(next, previous) {
  for (const identity of [next, previous]) {
    if (identity.packageName !== PACKAGE) throw new Error('Pacote Android divergente.');
    if (!/^[a-f\d]{64}$/i.test(identity.certificate || '')) throw new Error('Certificado Android inválido.');
    if (!Number.isSafeInteger(identity.versionCode) || identity.versionCode < 1) throw new Error('versionCode Android inválido.');
    if (!/^[a-f\d]{64}$/i.test(identity.sha256 || '')) throw new Error('Resumo SHA-256 inválido.');
  }
  if (next.certificate.toLowerCase() !== previous.certificate.toLowerCase()) throw new Error('Certificado diferente da release anterior.');
  if (next.versionCode < previous.versionCode) throw new Error('versionCode não pode diminuir.');
  if (next.versionCode === previous.versionCode) {
    if (next.sha256.toLowerCase() !== previous.sha256.toLowerCase()) {
      throw new Error('Mesmo versionCode com bytes diferentes; publicação bloqueada.');
    }
    return 'identical';
  }
  return 'upgrade';
}

const HEX64 = /^[a-f\d]{64}$/i;

/**
 * Validate the complete update manifest before it is published or consumed.
 * Every field the installer relies on must be present and consistent with
 * the pinned public identity; anything missing blocks publication instead
 * of silently falling back to a debug/unknown package.
 */
export function validateUpdateManifest(manifest, expected = {}) {
  const fail = message => { throw new Error(`Manifesto de atualização inválido: ${message}`); };
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) fail('não é um objeto JSON.');
  if (manifest.applicationId !== RELEASE_IDENTITY.applicationId) fail('applicationId divergente.');
  if (manifest.channel !== RELEASE_IDENTITY.channel) fail('canal divergente.');
  if (!HEX64.test(manifest.certificateSha256 || '') ||
      manifest.certificateSha256.toLowerCase() !== RELEASE_IDENTITY.certificateSha256) {
    fail('certificado divergente da identidade permanente.');
  }
  if (!Number.isSafeInteger(manifest.versionCode) || manifest.versionCode < 100001) fail('versionCode inválido.');
  if (typeof manifest.versionName !== 'string' || !/^\d+\.\d+\.\d+$/.test(manifest.versionName)) fail('versionName inválido.');
  if (manifest.versionName !== `1.0.${manifest.versionCode - 100000}`) fail('versionName não corresponde ao versionCode.');
  if (manifest.url !== OFFICIAL_APK_URL) fail('URL do APK fora do canal oficial.');
  if (!Number.isSafeInteger(manifest.size) || manifest.size < 100000 || manifest.size > 150 * 1024 * 1024) fail('tamanho do APK inválido.');
  if (!HEX64.test(manifest.sha256 || '')) fail('SHA-256 do APK inválido.');
  if (!/^[a-f\d]{40}$/i.test(manifest.commit || '')) fail('commit de origem inválido.');
  if (typeof manifest.publishedAt !== 'string' || Number.isNaN(Date.parse(manifest.publishedAt))) fail('data de publicação inválida.');
  if (typeof manifest.changelog !== 'string' || !manifest.changelog.trim() || manifest.changelog.length > 2000) fail('changelog ausente ou longo demais.');
  for (const [key, value] of Object.entries(expected)) {
    if (value !== undefined && String(manifest[key]).toLowerCase() !== String(value).toLowerCase()) {
      fail(`${key} diverge do APK assinado.`);
    }
  }
  return manifest;
}

/** Require the workflow conclusion, rather than one successful job or an older commit. */
export function qualityRunState(runs, sha) {
  if (!Array.isArray(runs)) throw new Error('Resposta inválida do Quality Gates.');
  const latest = runs.filter(run => run.headSha === sha).sort((a, b) => b.databaseId - a.databaseId)[0];
  if (!latest || latest.status !== 'completed') return 'pending';
  if (latest.conclusion !== 'success') throw new Error('Quality Gates do commit exato não foi aprovado.');
  return 'success';
}

async function main([command, ...args]) {
  if (command === 'lookup') {
    const [repository, tag, output] = args;
    const metadata = lookupRelease(repository, tag);
    if (metadata) writeFileSync(output, JSON.stringify(metadata));
    console.log(metadata ? 'present' : 'absent');
  } else if (command === 'has-apk') {
    const metadata = JSON.parse(readFileSync(args[0], 'utf8'));
    console.log(metadata.assets.some(asset => asset.name === 'CapitalFlow-Android.apk') ? 'present' : 'absent');
  } else if (command === 'compare') {
    const [packageName, certificate, code, sha256, priorPackage, priorCertificate, priorCode, priorSha] = args;
    console.log(compareReleaseIdentity(
      { packageName, certificate, versionCode: Number(code), sha256 },
      { packageName: priorPackage, certificate: priorCertificate, versionCode: Number(priorCode), sha256: priorSha },
    ));
  } else if (command === 'manifest') {
    const [file, sha256, code, size, commit] = args;
    const manifest = validateUpdateManifest(JSON.parse(readFileSync(file, 'utf8')), {
      sha256, versionCode: Number(code), size: Number(size), commit,
    });
    console.log(`manifest ok ${manifest.versionName} (${manifest.versionCode})`);
  } else if (command === 'identity') {
    const [packageName, certificate] = args;
    if (packageName !== RELEASE_IDENTITY.applicationId) throw new Error('Pacote Android divergente da identidade permanente.');
    if ((certificate || '').toLowerCase() !== RELEASE_IDENTITY.certificateSha256) {
      throw new Error('Certificado diferente da identidade permanente; publicação bloqueada (debug nunca é oficial).');
    }
    console.log('identity ok');
  } else if (command === 'quality') {
    const [repository, sha] = args;
    if (!/^[a-f\d]{40}$/i.test(sha || '')) throw new Error('Commit inválido para Quality Gates.');
    // A fila do runner e os testes completos podem levar mais de cinco minutos.
    // Nunca aceitar um SHA diferente, nem publicar após falha ou cancelamento.
    const deadline = Date.now() + 30 * 60_000;
    while (Date.now() < deadline) {
      const result = spawnSync('gh', ['run', 'list', '--repo', repository, '--workflow', 'quality-gates.yml', '--commit', sha,
        '--branch', 'main', '--event', 'push', '--limit', '20', '--json', 'databaseId,headSha,status,conclusion'], { encoding: 'utf8', timeout: 30_000 });
      if (result.error || result.status !== 0) {
        console.warn('Consulta temporariamente indisponível; a publicação continua bloqueada.');
      } else if (qualityRunState(JSON.parse(result.stdout), sha) === 'success') {
        return;
      }
      await new Promise(resolve => setTimeout(resolve, 15_000));
    }
    throw new Error('Quality Gates do commit exato ainda não foi concluído; publicação bloqueada.');
  } else {
    throw new Error('Comando de segurança de release inválido.');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
