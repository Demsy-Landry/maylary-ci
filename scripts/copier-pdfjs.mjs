/**
 * Pose à côté du site ce que le lecteur de PDF va chercher à l'exécution.
 *
 * Trois choses que le paquet principal ne contient pas, et dont l'absence ne se
 * voit que sur certaines factures :
 *   - les décodeurs JBIG2 et JPEG 2000 des documents SCANNÉS, sans quoi la page
 *     sort blanche. On prend les versions JavaScript : notre politique de
 *     sécurité interdit WebAssembly, et c'est bien ainsi ;
 *   - les tables de caractères des factures chinoises ou japonaises ;
 *   - les polices standard que les logiciels de facturation n'incorporent pas.
 *
 * Copié depuis node_modules à chaque construction plutôt que versé au dépôt :
 * ces fichiers doivent rester de la même version que le lecteur.
 */
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const source = dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));
const cible = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'pdfjs');

rmSync(cible, { recursive: true, force: true });
mkdirSync(join(cible, 'wasm'), { recursive: true });
for (const dossier of ['cmaps', 'standard_fonts']) cpSync(join(source, dossier), join(cible, dossier), { recursive: true });
for (const f of ['jbig2_nowasm_fallback.js', 'openjpeg_nowasm_fallback.js']) {
  cpSync(join(source, 'wasm', f), join(cible, 'wasm', f));
}
