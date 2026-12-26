# Plano de reconhecimento com IA nas notificações — para aprovação do proprietário

Estado em 26/12/2026 (item 37): **nada de IA foi implementado e nenhum dado
financeiro sai do aparelho.** O leitor atual é 100% determinístico (regras
locais). Este documento é o desenho concreto para o proprietário aprovar,
ajustar ou recusar antes de qualquer código de IA existir.

## O que as regras já reconhecem hoje (sem IA)

- **Tipo do aviso**: compra no cartão, pagamento em conta, Pix enviado/recebido,
  transferência enviada/recebida, pagamento de fatura, **aviso de fatura**
  (fechou/vence — não é gasto nem pagamento), estorno/reembolso,
  salário/benefício, boleto pago, saque, tarifa/encargo, recarga, corrida,
  venda recebida e compra parcelada (parcela N de M, valor da parcela × total,
  ambíguo sinalizado).
- **Instituição onde entrou/saiu**: o app de origem (catálogo detectável de
  33 pacotes de bancos/financeiras/carteiras) + conta/cartão correspondente
  pré-selecionado só quando o casamento é único.
- **Conta × cartão**: explícito no texto ("no crédito", "final 1234", Pix,
  débito, boleto) ou **chute sinalizado** "conta ou cartão a conferir" —
  carteira (Samsung Pay/Google Carteira) avisa que o banco não veio no aviso.
- **Quem mandou/recebeu**: pagador na entrada, destinatário/favorecido na
  saída, quando o texto traz o nome curto.
- **Do que é (categoria provável)**: pelo tipo (salário, reembolso, tarifa,
  corrida) ou pelo estabelecimento (supermercado, farmácia, combustível,
  delivery, assinaturas…), sempre com o motivo escrito e trocável.
- Tudo vira **sugestão para confirmar**; nada lança, baixa ou vincula sozinho.
  Texto bruto da notificação nunca é persistido (só campos curtos cifrados,
  90 dias, no aparelho).

## Onde as regras falham (o que a IA resolveria)

1. Redação nova de banco fora dos padrões (verbo/ordem diferentes) → aviso
   descartado ou tipo genérico.
2. Estabelecimento abreviado/críptico ("PGTO *XYZ 123") → categoria "Outros".
3. Contraparte embutida sem rótulo ("Pix de R$ 50 JOAO S") → nome não extraído.
4. Conta × cartão sem pista nenhuma → chute sinalizado para ele conferir.

## Opções

### A. Só regras (atual) — custo zero
Continuar ampliando padrões quando um aviso real escapar. Nenhum dado sai,
nenhum custo, nenhum peso no APK. Limite: cada redação nova exige ajuste nosso.

### B. IA local no aparelho (recomendada para piloto)
- **O que ele verá**: só nos avisos que as regras marcaram ambíguos/genéricos,
  a folha mostra "Sugerido pela IA do aparelho" campo a campo (tipo,
  categoria, contraparte, conta × cartão) com nível de confiança; ele aceita,
  corrige ou ignora — igual a hoje, nada lança sozinho. Interruptor nas
  configurações da seção, desligado por padrão até ele ligar.
- **O que sai do aparelho**: nada. O texto da notificação é processado em
  memória no próprio celular e descartado; persiste só o campo curto já
  existente, cifrado.
- **Como**: primeiro verificar suporte a modelo no aparelho via ML Kit GenAI /
  Gemini Nano no S25+ dele (sem download grande, se suportado); se não houver,
  modelo aberto pequeno (1–3B quantizado) embarcado sob demanda — download de
  ~0,8–2 GB uma vez, uso de RAM/bateria só no instante do aviso ambíguo,
  resposta em segundos. Sem suporte nem espaço → volta às regras, sem erro.
- **Custo**: R$ 0 por uso. Custo é tamanho do download e bateria pontual.
- **Risco**: modelo pequeno erra — por isso só sugere, com confiança visível,
  e só onde a regra já declarou ambiguidade.

### C. IA na nuvem (só com aprovação expressa separada)
- **O que sairia do aparelho**: para funcionar de verdade, o texto bruto da
  notificação (valor, estabelecimento, nome de quem mandou/recebeu, banco,
  final do cartão) iria para o provedor de IA a cada aviso ambíguo — hoje
  esse texto nem é guardado. Alternativa mascarada (só campos estruturados,
  sem nome) perde justamente a parte que a IA ajudaria a ler.
- **O que ele verá**: igual à opção B, com selo "sugerido por IA na nuvem" e
  registro do que foi enviado, quando e para quem, consultável e apagável.
- **Custo**: por chamada, ordem de centavos por aviso ambíguo em modelos
  pequenos — pouco em reais/mês no volume dele, mas é custo recorrente e
  dependência de rede/chave.
- **Risco**: dado financeiro e nome de terceiros fora do aparelho (LGPD,
  retenção do provedor, vazamento), mesmo com contrato. **Não implementar
  sem ele aprovar este desenho nomeando provedor e o que sai.**

## Recomendação e fases (se ele aprovar a B)

1. **Medição local primeiro**: contador no aparelho de quantos avisos caem em
   ambíguo/genérico por mês (sem texto, só contagem). Se for raro, regras
   bastam e a IA não se paga.
2. **Piloto local desligado por padrão**: IA só no ambíguo, sugestão com
   confiança, correção dele vira rótulo local para medir acerto (no aparelho).
3. **Critério para manter**: acerto medido acima das regras no ambíguo e zero
   lançamento sem confirmação; senão, desliga e volta ao A.
4. Nuvem (C) só volta à mesa se o local não rodar no aparelho dele e ele
   aprovar o envio nomeando provedor, campos e retenção.

## Decisão pedida ao proprietário

- [ ] Manter só regras (A) e ampliar padrões conforme avisos reais.
- [ ] Aprovar piloto de IA local (B) nos termos acima.
- [ ] Quero discutir IA na nuvem (C) — nada sai antes de eu aprovar provedor e campos.
