# Marca CapitalFlow — monograma CF

Construção em grade 240 × 240, quatro caminhos vetoriais ajustados à imagem final de referência, incluindo terminal superior côncavo do C (Bézier cúbica), duas camadas de gradiente verde-esmeralda e fundo opcional #060D1A. O componente React LogoCF usa identificadores exclusivos de gradiente para cada instância. As variantes clara e monocromática preservam a geometria.

- `capitalflow-mark-dark.svg`: símbolo sobre fundo escuro; `capitalflow-mark-light.svg`: contraste para fundo claro.
- `capitalflow-app-icon.svg`: ícone com fundo arredondado; `capitalflow-monochrome.svg`: silhueta para temas.
- `capitalflow-loader.svg`: versão de movimento reduzido disponível; `capitalflow-splash.svg`: geometria reduzida a 78% para área segura do Android.
- `/icon-192.png` e `/icon-512.png`: RGB opaco, fundo #060D1A e símbolo a 82%, rasterizado da geometria vetorial. Android gera todas as densidades via `scripts/android/install_launcher_icon.py`.

A splash nativa usa o vetor estático; a tela LoadingScreen existente usa a sequência de nome para monograma. Sem vídeo, modal ou espera adicional. Nunca alterar certificado ou identificador do pacote por mudanças de identidade.
