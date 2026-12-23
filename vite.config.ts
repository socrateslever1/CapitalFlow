import { collectBankIcons } from './scripts/bankIconCatalog';
import { BANK_CATALOG } from './utils/bankLogoRegistry';
import { resolveServerConfig } from './lib/serverConfig';
import path from 'path';
import fs from 'fs';
import { randomUUID } from 'node:crypto';
import { defineConfig, type Plugin, type UserConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';


/**
 * Every successful build publishes a unique, cache-independent release marker.
 * Both the frontend bundle and /version.json receive the SAME build identifier.
 * No database, Cloudflare API token or separate deployment process is needed.
 */
function publishedVersionPlugin(buildId: string): Plugin {
  return {
    name: 'capitalflow-published-version',
    apply: 'build',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify({ buildId }, null, 2) + '\n',
      });
    },
  };
}

/**
 * Assets públicos do módulo Carteira disponibilizados antecipadamente ao PWA.
 * Nunca inclui dados dos usuários: somente arquivos JS/CSS versionados por hash.
 */
function walletAssetsManifestPlugin(buildId: string): Plugin {
  return {
    name: 'capitalflow-wallet-asset-manifest',
    apply: 'build',
    generateBundle(_outputOptions, bundle) {
      const files = new Set<string>();
      const seen = new Set<string>();
      const visit = (name: string) => {
        if (seen.has(name)) return;
        seen.add(name);
        const entry = bundle[name];
        if (!entry || entry.type !== 'chunk') return;
        files.add('/' + entry.fileName);
        const css = (entry as typeof entry & {
          viteMetadata?: { importedCss?: Set<string> };
        }).viteMetadata?.importedCss;
        for (const stylesheet of css ?? []) files.add('/' + stylesheet);
        for (const dep of [...entry.imports, ...entry.dynamicImports]) visit(dep);
      };
      for (const [name, chunk] of Object.entries(bundle)) {
        if (chunk.type !== 'chunk') continue;
        const isWalletCode = Object.keys(chunk.modules).some(modulePath =>
          /[\\/]features[\\/]wallet[\\/]/.test(modulePath) ||
          /[\\/]components[\\/]wallet[\\/]/.test(modulePath) ||
          /[\\/]services[\\/]personalWallet\\.service\\.tsx?$/.test(modulePath)
        );
        if (isWalletCode) visit(name);
      }
      this.emitFile({
        type: 'asset',
        fileName: 'wallet-precache.json',
        source: JSON.stringify({ version: buildId, assets: [...files].sort() }) + '\n',
      });
      // Every emitted frontend chunk is downloaded once after the app starts.
      // The wallet-only manifest remains for backwards compatibility; the
      // full manifest includes lazy-loaded routes, images and fonts.
      const allStaticAssets = Object.values(bundle)
        .map(entry => entry.fileName)
        .filter(name => name.startsWith('assets/') &&
          /\.(?:m?js|css|png|jpe?g|webp|svg|woff2?|wasm)$/i.test(name))
        .map(name => '/' + name)
        .sort();
      // Public branding and local illustrations are also part of the
      // installable frontend. Never include HTML, application data or APIs.
      const publicStaticFiles: string[] = [];
      const visitStaticDirectory = (relative: string) => {
        const absolute = path.resolve('./public', relative);
        if (!fs.existsSync(absolute)) return;
        for (const item of fs.readdirSync(absolute, { withFileTypes: true })) {
          const child = path.posix.join(relative, item.name);
          if (item.isDirectory()) visitStaticDirectory(child);
          else if (item.isFile() && /\.(?:png|jpe?g|webp|svg|woff2?)$/i.test(item.name)) {
            publicStaticFiles.push('/' + child);
          }
        }
      };
      for (const directory of ['brand', 'brand-assets', 'images', 'assets/aistudio']) {
        visitStaticDirectory(directory);
      }
      this.emitFile({
        type: 'asset',
        fileName: 'app-precache.json',
        source: JSON.stringify({
          version: buildId,
          assets: [...new Set([...allStaticAssets, ...publicStaticFiles])].sort(),
        }) + '\n',
      });
    },
  };
}

function spaFallbackPlugin() {
  return {
    name: 'spa-fallback-404',
    closeBundle() {
      const distDir = path.resolve('./dist');
      const indexFile = path.join(distDir, 'index.html');
      const notFoundFile = path.join(distDir, '404.html');
      if (fs.existsSync(indexFile)) {
        fs.copyFileSync(indexFile, notFoundFile);
        console.log('Copied dist/index.html -> dist/404.html');
      }
    },
  };
}

export default defineConfig(async ({ mode, command }): Promise<UserConfig> => {
  const icons = command === 'build' ? await collectBankIcons(BANK_CATALOG) : [];
  const bankAssets: Plugin = {
    name: 'capitalflow-bank-icons',
    buildStart() {
      for (const icon of icons) {
        this.emitFile({ type: 'asset', fileName: icon.url.slice(1), source: icon.bytes });
      }
    },
  };
  if (mode === 'homedroid') {
    resolveServerConfig(process.env.VITE_SUPABASE_URL, process.env.VITE_SUPABASE_ANON_KEY);
  }
  const commit = (process.env.CF_PAGES_COMMIT_SHA || process.env.GITHUB_SHA || 'local')
    .replace(/[^a-zA-Z0-9]/g, '').slice(0, 12) || 'local';
  const buildId = `${commit}-${Date.now().toString(36)}-${randomUUID().slice(0, 8)}`;
  return {
    // Vite injects every matching env variable into the browser bundle.
    // Explicitly permit public settings only; provider secrets are never exposed.
    envPrefix: ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY', 'VITE_SUPPORT_PHONE', 'VITE_WEB_PUSH_PUBLIC_KEY', 'VITE_PUBLIC_APP_ORIGIN'],
    server: { port: 3005, host: '0.0.0.0', allowedHosts: true },
    plugins: [bankAssets, react(), tailwindcss(), publishedVersionPlugin(buildId), walletAssetsManifestPlugin(buildId), spaFallbackPlugin()],
    define: {
      '__BANK_ICONS__': JSON.stringify(icons.map(({ names, url }) => ({ names, url }))),
      'process.env.NODE_ENV': JSON.stringify(mode),
      '__CAPITALFLOW_BUILD_ID__': JSON.stringify(buildId),
    },
    resolve: {
      alias: { '@': path.resolve('./') },
      dedupe: ['react', 'react-dom'],
    },
    optimizeDeps: {
      include: ['react', 'react-dom', 'react/jsx-runtime'],
      force: true,
    },
    build: {
      outDir: 'dist',
      sourcemap: false,
      rollupOptions: {
        output: {
          manualChunks: {
            vendor: ['react', 'react-dom', 'lucide-react'],
            charts: ['recharts'],
            utils: ['exceljs'],
          },
        },
      },
    },
  };
});
