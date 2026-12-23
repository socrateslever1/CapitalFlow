# Ícones bancários no CapitalFlow

As imagens personalizadas têm prioridade. O registro local trata as marcas conhecidas e o 99Pay, inclusive offline. A imagem do 99Pay foi reduzida a 144 × 144 a partir do PNG incorporado ao SVG 24313102 do Open Finance. A marca da carteira digital não é atribuída ao serviço de corridas.

## Catálogo complementar

Em cada compilação de produção o Vite chama `scripts/bankIconCatalog.ts`. A rotina consulta o [catálogo versionado](https://github.com/rzmt/logos-bancos-br/tree/34fdb006dbd7c66aa1fbd195005579e37e7c3d60) e busca somente PNGs de instituições ausentes, sem credenciais ou dados do cliente. Os ícones aceitos são emitidos em `assets/banks` e entram na lista de recursos offline. O prazo total é de 18 segundos e há seis leituras simultâneas no máximo. Na indisponibilidade da fonte, o build mantém a base interna.

O índice compara nomes normalizados, razões sociais e ISPB por igualdade. Homônimos ficam sem correspondência automática. O componente BankLogo preserva as iniciais quando faltar imagem. Essa busca é visual e não define identidade, destino ou titularidade.

Para incluir dados de uma revisão posterior, conferir procedência, licença e estrutura dos arquivos, atualizar a revisão no script e executar os testes de ícones e o build. A contagem obtida fica no log da compilação. Marcas pertencem a seus titulares. Licença em `assets/BANK_LOGOS_LICENSE.txt`.
