// Índice público versionado. Só o processo de build acessa a rede.
const revision = '34fdb006dbd7c66aa1fbd195005579e37e7c3d60';
const root = 'https://raw.githubusercontent.com/rzmt/logos-bancos-br/' + revision + '/';
type Icon = { names: string[]; url: string; bytes: Uint8Array };
type Entry = { ispb?: string; displayName?: string; shortName?: string; name?: string; logo?: { png?: string } };

export async function collectBankIcons(local: readonly { ispb: string }[], request = fetch): Promise<Icon[]> {
  const deadline = AbortSignal.timeout(18000);
  async function read(path: string, limit: number) {
    const response = await request(root + path, {
      signal: AbortSignal.any([deadline, AbortSignal.timeout(5000)]),
      redirect: 'error', credentials: 'omit',
    });
    if (!response.ok || !response.body || Number(response.headers.get('content-length')) > limit) {
      throw new Error('Resposta inválida');
    }
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let length = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > limit) {
        await reader.cancel();
        throw new Error('Resposta grande demais');
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks);
  }

  const seen = new Set(local.map(item => item.ispb));
  const queue: { id: string; names: string[] }[] = [];
  try {
    const data = JSON.parse((await read('data/bancos.json', 1_000_000)).toString('utf8'));
    if (!Array.isArray(data.banks)) return [];
    for (const bank of data.banks as Entry[]) {
      const id = bank?.ispb;
      if (!id || !/^\d{8}$/.test(id) || seen.has(id) || bank.logo?.png !== 'logos/png/' + id + '.png') continue;
      const names = [bank.displayName, bank.shortName, bank.name, id]
        .filter((value): value is string => typeof value === 'string' && value.length >= 2 && value.length <= 160);
      queue.push({ id, names });
      seen.add(id);
      if (queue.length >= 256) break;
    }
  } catch {
    console.warn('Catálogo complementar indisponível. Mantidos os ícones locais.');
    return [];
  }

  const icons: Icon[] = [];
  const expected = queue.length;
  async function worker() {
    while (!deadline.aborted) {
      const item = queue.shift();
      if (!item) return;
      try {
        const bytes = await read('logos/png/' + item.id + '.png', 192 * 1024);
        if (bytes.length < 45 || bytes.toString('hex', 0, 16) !== '89504e470d0a1a0a0000000d49484452'
          || bytes.readUInt32BE(16) !== 256 || bytes.readUInt32BE(20) !== 256
          || bytes.toString('hex', bytes.length - 12) !== '0000000049454e44ae426082') continue;
        icons.push({ names: item.names, bytes, url: '/assets/banks/' + revision.slice(0, 12) + '-' + item.id + '.png' });
      } catch { /* Uma imagem ausente não impede o uso das demais. */ }
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker));
  console.log('Ícones bancários complementares: ' + icons.length + '/' + expected);
  return icons.sort((a, b) => a.url.localeCompare(b.url));
}
