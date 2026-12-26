package com.socrateslever.capitalflow;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Local-only bank notification queue. Raw notification text is NEVER persisted.
 * Opt-in, specific package allowlist, active authenticated profile and an Android
 * system access grant are all necessary before capture.
 */
final class WalletBankNotificationStore {
    // Catálogo de fontes financeiras reconhecíveis (item 37): pacotes
    // conferidos nas listagens oficiais da Play Store em 26/12/2026.
    // Estar no catálogo NÃO liga leitura nenhuma: captura exige
    // permissão do Android + captura ligada + fonte marcada por ele.
    // Fonte instalada e não marcada é sinalizada na tela (nunca lida
    // em silêncio); o <queries> do manifesto espelha esta lista para a
    // detecção de instalados funcionar no Android 11+.
    static final String[] PACKAGE_IDS = {
        "com.bradesco", "com.nu.production", "com.c6bank.app", "br.com.intermedium",
        "com.picpay", "com.mercadopago.wallet", "com.pay99.wallet",
        "io.cloudwalk.infinitepaydash", "com.recarga.recarga", "br.com.bradesco.cartoes",
        "com.samsung.android.spay", "com.samsung.android.spayfw", "com.ubercab", "com.taxis99",
        "com.itau", "br.com.bb.android", "br.com.gabba.Caixa", "br.gov.caixa.tem",
        "com.santander.app", "br.com.uol.ps.myaccount", "br.com.sicoobnet",
        "br.com.sicredimobi.smart", "br.com.banrisul", "br.com.neon",
        "br.com.bradesco.next", "br.com.digio", "br.livetouch.safra.net",
        "br.com.bancopan.cartoes", "br.com.bancobmg.bancodigital",
        "com.btg.pactual.digital.mobile", "br.com.xp.carteira",
        "co.stone.banking.mobile.flagship", "com.google.android.apps.walletnfcrel"
    };
    static final String[] PACKAGE_LABELS = {
        "Bradesco", "Nubank", "C6 Bank", "Inter", "PicPay", "Mercado Pago",
        "99Pay", "InfinitePay", "RecargaPay", "Bradesco Cartões", "Samsung Pay", "Samsung Pay", "Uber", "99 (corridas)",
        "Itaú", "Banco do Brasil", "CAIXA", "CAIXA Tem",
        "Santander", "PagBank", "Sicoob",
        "Sicredi", "Banrisul", "Neon",
        "next", "Digio", "Safra",
        "Banco PAN", "Banco BMG",
        "BTG Pactual", "XP",
        "Stone", "Google Carteira"
    };
    private static final String PREFS = "cf_bank_notification_settings";
    private static final String KEY_ALIAS = "capitalflow_bank_notice_v1";
    private static final String FIELD_QUEUE = "encrypted_pending_v1";
    // Histórico consultável por 90 dias (paridade SimpleCapital): ignorar
    // não apaga; pendente/confirmada/ignorada/vinculada ficam no aparelho.
    private static final long RETENTION = 90L * 24L * 60L * 60L * 1000L;
    private static final long MAX_AMOUNT_CENTS = 1_000_000_000_00L;
    private static final int MAX_ITEMS = 300;
    private static final Pattern AMOUNT = Pattern.compile("R\\$\\s*([0-9]{1,3}(?:\\.[0-9]{3})*(?:,[0-9]{2})?|[0-9]+(?:,[0-9]{2})?)(?![0-9])", Pattern.CASE_INSENSITIVE);
    private static final Pattern PURCHASE = Pattern.compile(
        "compra|comprou|transa[çc][aã]o (aprovada|conclu[ií]da|confirmada)|pagamento (efetuado|realizado|aprovado|conclu[ií]do|confirmado|via pix|no d[eé]bito|no cr[eé]dito)|pix (enviado|realizado)|transfer[eê]ncia (enviada|realizada)|d[eé]bito (realizado|efetuado|de|no cart[aã]o|autom[aá]tico)|voc[eê] pagou|pagou|transferiu|recibo (da|de) (viagem|corrida)|corrida (conclu[ií]da|finalizada|paga)|viagem (conclu[ií]da|finalizada)|total (da viagem|da corrida|pago)|saque (realizado|efetuado)|boleto (pago|quitado)|conta paga|tarifa (cobrada|de)|juros (cobrados|do rotativo)|iof (cobrado|de)|recarga (realizada|efetuada|de celular)|voc[eê] fez um pix|pix feito",
        Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
    private static final Pattern INCOME = Pattern.compile(
        "pix recebido|transfer[eê]ncia recebida|voc[eê] recebeu|recebimento (de|via|pix)|dep[oó]sito recebido|venda (aprovada|realizada)|pagamento recebido|recebeu (um )?(pix|pagamento|transfer[eê]ncia)|cr[eé]dito recebido|entrou (um )?pix|sal[aá]rio (creditado|depositado|recebido)|proventos (creditados|depositados)|benef[ií]cio (creditado|depositado|liberado)|estorno (recebido|realizado|de)|reembolso (recebido|realizado|de)|devolu[çc][aã]o (recebida|de)|caiu na (sua )?conta|cr[eé]dito em conta",
        Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
    // Aviso de fatura (fechou/vence/disponível) NÃO é gasto nem
    // pagamento: vira sugestão própria "aviso de fatura" para ele
    // conferir/pagar — nunca lança despesa sozinho (item 37).
    private static final Pattern INVOICE_NOTICE = Pattern.compile(
        "fatura (fechada|fechou|dispon[ií]vel|vence|vencendo|em aberto)|sua fatura|vencimento da fatura|pagamento m[ií]nimo|fatura do cart[aã]o (fecha|vence)",
        Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
    private static final Pattern BLOCKED = Pattern.compile(
        "c[oó]digo|autentica|token|senha|pin\\b|cvv|verifica|login|acesso|oferta|promo[cç][aã]o|pontos|rewards|cashback|cart[aã]o adicionado|pronto para uso|adicione|ative|a caminho|chegando|avalie|estimativa|pre[cç]o estimado|agendad[oa]|limite (aprovado|aumentou)|empr[eé]stimo (aprovado|pr[eé]-aprovado)",
        Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
    // Structured hints for cross-app duplicate detection. Only the card's
    // last four digits and a short merchant label are kept (encrypted queue);
    // the raw notification text is still never persisted.
    private static final Pattern CARD_LAST_FOUR = Pattern.compile(
        "(?:final|terminado em|termina em)\\s*:?\\s*(\\d{4})\\b|(?:\\*{2,}|•{2,}|x{2,})\\s*(\\d{4})\\b",
        Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
    private static final Pattern MERCHANT_LABEL = Pattern.compile(
        "estabelecimento\\s*:?\\s+([^.,;]{2,48})",
        Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
    private static final Pattern MERCHANT_AFTER_EM = Pattern.compile(
        "\\bem\\s+([A-ZÀ-ÖØ-Þ0-9][A-ZÀ-ÖØ-Þ0-9 .&'\\-]{2,47}?)(?:\\.|,|;| no cart| pelo| via|$)",
        Pattern.UNICODE_CASE);

    // Pagador curto do recebimento (pré-sugere cliente) e dica textual de
    // pagamento de fatura. Só o nome curto/flag ficam; texto bruto nunca.
    private static final Pattern PAYER_LABEL = Pattern.compile(
        "(?:pagador|remetente|origem|enviado por|transferido por|quem enviou)\\s*:?\\s+([^.,;0-9]{3,48})",
        Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
    private static final Pattern PAYER_AFTER_DE = Pattern.compile(
        "(?:recebeu|recebido|recebimento)[^.]{0,60}?\\bde\\s+([A-ZÀ-ÖØ-Þ][A-Za-zÀ-ÖØ-öø-ÿ' .-]{2,47}?)(?:\\.|,|;| via| pelo| no | na | em sua| -|$)",
        Pattern.UNICODE_CASE);
    // "Pix de NOME", "transferência de NOME" (item 39: o nome de quem
    // mandou já sugere o cliente; sem extrair, a folha abria em branco).
    private static final Pattern PAYER_PIX_DE = Pattern.compile(
        "(?:pix|transfer[eê]ncia|pagamento|recebimento)\\s+(?:recebid[oa]\\s+)?de\\s+([A-ZÀ-ÖØ-Þ][A-Za-zÀ-ÖØ-öø-ÿ' .-]{2,47}?)(?:\\.|,|;| via| pelo| no | na | em sua| -|$)",
        Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
    // "NOME enviou/transferiu/pagou ..." no começo do aviso.
    private static final Pattern PAYER_SENT = Pattern.compile(
        "^\\s*([A-ZÀ-ÖØ-Þ][A-Za-zÀ-ÖØ-öø-ÿ' .-]{2,47}?)\\s+(?:enviou|transferiu|pagou|mandou|fez um pix)\\b",
        Pattern.UNICODE_CASE);
    // Nome em minúsculas após "de" quando o resto da frase é recebimento
    // explícito ("você recebeu um pix de maria silva").
    private static final Pattern PAYER_AFTER_DE_LOWER = Pattern.compile(
        "(?:recebeu|recebido)[^.]{0,40}?\\bde\\s+([a-zà-öø-ÿ][a-zà-öø-ÿ' .-]{4,47}?)(?:\\.|,|;| via| pelo| no | na | em sua| -|$)",
        Pattern.UNICODE_CASE);
    // Compra parcelada reconhecida no texto (item 32): só número/total e
    // o sentido do valor ficam; texto bruto nunca é persistido. Padrão
    // explícito reconhece; padrão nu "2/10" ou "10x" solto sinaliza
    // ambíguo para a conferência corrigir — nunca chuta em silêncio.
    private static final Pattern INSTALLMENT_EXPLICIT = Pattern.compile(
        "parc(?:ela)?\\.?\\s*(\\d{1,2})\\s*(?:de|/)\\s*(\\d{1,2})\\b",
        Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
    private static final Pattern INSTALLMENT_PER = Pattern.compile(
        "\\b(\\d{1,2})\\s*(?:x|parcelas?)\\s+de\\s+R\\$",
        Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
    private static final Pattern INSTALLMENT_TOTAL = Pattern.compile(
        "\\b(?:parcelad[oa]\\s+)?em\\s+(\\d{1,2})\\s*(?:x|vezes|parcelas?)\\b(?!\\s+de\\s+R\\$)",
        Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
    private static final Pattern INSTALLMENT_BARE = Pattern.compile(
        "(?<![0-9/])(\\d{1,2})\\s*/\\s*(\\d{1,2})(?![0-9/])");
    private static final Pattern INSTALLMENT_LOOSE_X = Pattern.compile(
        "\\b(\\d{1,2})\\s*x\\b", Pattern.CASE_INSENSITIVE);
    // Quem recebeu o valor na saída (Pix/transferência): só o nome
    // curto fica, igual ao pagador da entrada. Texto bruto nunca.
    private static final Pattern RECIPIENT_LABEL = Pattern.compile(
        "(?:destinat[aá]rio|favorecido|recebedor|benefici[aá]rio)\\s*:?\\s+([^.,;0-9]{3,48})",
        Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
    private static final Pattern RECIPIENT_AFTER_PARA = Pattern.compile(
        "(?:pix|transfer[eê]ncia|pagamento|enviado|transferiu)[^.]{0,60}?\\bpara\\s+([A-ZÀ-ÖØ-Þ][A-Za-zÀ-ÖØ-öø-ÿ' .-]{2,47}?)(?:\\.|,|;| via| pelo| no |$)",
        Pattern.UNICODE_CASE);
    // Conta × cartão explícito no texto; sem pista, o modo é chute
    // sinalizado (modeKnown=false), nunca certeza silenciosa.
    private static final Pattern CARD_EXPLICIT = Pattern.compile(
        "cart[aã]o de cr[eé]dito|no cr[eé]dito|compra no cart[aã]o|final\\s*:?\\s*\\d{4}",
        Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
    private static final Pattern ACCOUNT_EXPLICIT = Pattern.compile(
        "pix|transfer[eê]ncia|d[eé]bito|conta corrente|conta digital|boleto|saque|tarifa|sal[aá]rio|benef[ií]cio",
        Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
    private static final Pattern INVOICE_HINT = Pattern.compile(
        "pagamento de fatura|fatura (do cart[aã]o )?(paga|pago|quitada)|pagou a fatura|quitou a fatura|baixa de fatura",
        Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    private WalletBankNotificationStore() {}

    /** Short merchant label only; anything amount-like or generic is dropped. */
    private static String cleanMerchant(String value) {
        if (value == null) return null;
        String clean = value.replaceAll("\\s+", " ").trim();
        if (clean.length() > 48) clean = clean.substring(0, 48).trim();
        if (clean.length() < 3 || clean.matches("[0-9 .\\-]+")) return null;
        String lower = clean.toLowerCase(Locale.ROOT);
        if (lower.contains("r$") || lower.equals("pix") || lower.equals("conta")
            || lower.startsWith("cartão") || lower.startsWith("cartao")) return null;
        return clean;
    }

    /**
     * Nome curto de quem mandou: corta sufixos do aviso (via Pix, banco,
     * CPF mascarado) e recusa genérico ("sua conta", "pix", instituição)
     * para a folha não sugerir cliente errado. Só o nome fica.
     */
    private static String cleanPayer(String value) {
        String clean = cleanMerchant(value);
        if (clean == null) return null;
        clean = clean.replaceAll("(?i)\\s+(via|pelo|por)\\s+(pix|transferência|transferencia).*$", "")
            .replaceAll("\\s*[-–]\\s*(banco|pix).*$", "")
            .replaceAll("[*•xX]{2,}.*$", "")
            .replaceAll("\\s+", " ").trim();
        if (clean.length() < 3) return null;
        String lower = clean.toLowerCase(Locale.ROOT);
        if (lower.startsWith("você") || lower.startsWith("voce")
            || lower.startsWith("sua conta") || lower.startsWith("conta")
            || lower.startsWith("pix") || lower.startsWith("transfer")
            || lower.startsWith("pagamento") || lower.startsWith("recebimento")
            || lower.contains("r$")) return null;
        return clean;
    }

    static String label(String pkg) {
        for (int i = 0; i < PACKAGE_IDS.length; i++) if (PACKAGE_IDS[i].equals(pkg)) return PACKAGE_LABELS[i];
        return null;
    }

    static String hash(String input) throws Exception {
        byte[] digest = MessageDigest.getInstance("SHA-256").digest(input.getBytes(StandardCharsets.UTF_8));
        StringBuilder result = new StringBuilder(digest.length * 2);
        for (byte b : digest) result.append(String.format(Locale.ROOT, "%02x", b & 0xff));
        return result.toString();
    }

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static synchronized void setProfile(Context context, String profile) throws Exception {
        String next = profile == null || profile.isEmpty() ? "" : hash(profile);
        SharedPreferences settings = prefs(context);
        String current = settings.getString("profile", "");
        if (next.equals(current)) return;
        SharedPreferences.Editor editor = settings.edit().putString("profile", next);
        if (next.isEmpty()) {
            // Sair do app/logout não apaga a fila nem o histórico: ficam
            // cifrados e só o mesmo perfil lê de volta (pending/history
            // conferem o hash). Captura para sem perfil ativo.
            if (!current.isEmpty()) editor.putString("last_profile", current);
        } else if (!next.equals(current)
            && !next.equals(settings.getString("last_profile", ""))) {
            // Outro usuário: nada atravessa, captura nasce desligada.
            editor.remove(FIELD_QUEUE)
                .putBoolean("enabled", false).putString("last_profile", next);
        }
        editor.apply();
    }

    static synchronized boolean enabled(Context context) {
        SharedPreferences p = prefs(context);
        return p.getBoolean("enabled", false) && !p.getString("profile", "").isEmpty()
            && !p.getStringSet("packages", java.util.Collections.emptySet()).isEmpty();
    }

    static synchronized void setEnabled(Context context, boolean value) {
        SharedPreferences p = prefs(context);
        boolean allowed = value && !p.getString("profile", "").isEmpty();
        p.edit().putBoolean("enabled", allowed).apply();
    }

    static synchronized void setPackages(Context context, java.util.Set<String> packages) {
        java.util.Set<String> safe = new java.util.HashSet<>();
        for (String pkg : packages) if (label(pkg) != null) safe.add(pkg);
        markSourcesSeen(context, safe);
        SharedPreferences.Editor editor = prefs(context).edit().putStringSet("packages", safe);
        if (safe.isEmpty()) editor.putBoolean("enabled", false);
        editor.apply();
    }

    static synchronized java.util.Set<String> packages(Context context) {
        return new java.util.HashSet<>(prefs(context).getStringSet("packages", java.util.Collections.emptySet()));
    }

    /**
     * Fontes já apresentadas a ele (marcadas ou dispensadas no aviso de
     * fonte nova). Instalada fora desta lista e não marcada = fonte
     * nova sinalizada na tela; nunca entra na leitura em silêncio.
     */
    static synchronized java.util.Set<String> seenSources(Context context) {
        return new java.util.HashSet<>(prefs(context)
            .getStringSet("seen_sources", java.util.Collections.emptySet()));
    }

    static synchronized void markSourcesSeen(Context context, java.util.Set<String> packages) {
        java.util.Set<String> seen = seenSources(context);
        for (String pkg : packages) if (label(pkg) != null) seen.add(pkg);
        prefs(context).edit().putStringSet("seen_sources", seen).apply();
    }

    private static SecretKey key() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if (ks.containsAlias(KEY_ALIAS)) return ((KeyStore.SecretKeyEntry) ks.getEntry(KEY_ALIAS, null)).getSecretKey();
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256).build());
        return generator.generateKey();
    }

    private static JSONObject read(Context context) throws Exception {
        String value = prefs(context).getString(FIELD_QUEUE, "");
        if (value == null || value.isEmpty()) return new JSONObject().put("queue", new JSONArray()).put("seen", new JSONArray());
        byte[] all = Base64.decode(value, Base64.NO_WRAP);
        if (all.length < 13) throw new IllegalStateException("Encrypted payload corrupt");
        byte[] iv = java.util.Arrays.copyOfRange(all, 0, 12);
        byte[] ciphertext = java.util.Arrays.copyOfRange(all, 12, all.length);
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, iv));
        cipher.updateAAD("capitalflow-bank-notifications-v1".getBytes(StandardCharsets.UTF_8));
        return new JSONObject(new String(cipher.doFinal(ciphertext), StandardCharsets.UTF_8));
    }

    private static void write(Context context, JSONObject data) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, key());
        cipher.updateAAD("capitalflow-bank-notifications-v1".getBytes(StandardCharsets.UTF_8));
        byte[] iv = cipher.getIV();
        byte[] encrypted = cipher.doFinal(data.toString().getBytes(StandardCharsets.UTF_8));
        byte[] all = new byte[iv.length + encrypted.length];
        System.arraycopy(iv, 0, all, 0, iv.length);
        System.arraycopy(encrypted, 0, all, iv.length, encrypted.length);
        prefs(context).edit().putString(FIELD_QUEUE, Base64.encodeToString(all, Base64.NO_WRAP)).apply();
    }

    static String statusOf(JSONObject event) {
        String status = event == null ? "" : event.optString("status", "PENDING");
        return "CONFIRMED".equals(status) || "IGNORED".equals(status) || "LINKED".equals(status)
            ? status : "PENDING";
    }

    private static JSONObject compact(JSONObject state, long now) throws Exception {
        JSONArray oldQueue = state.optJSONArray("queue");
        JSONArray oldSeen = state.optJSONArray("seen");
        java.util.List<JSONObject> kept = new java.util.ArrayList<>();
        if (oldQueue != null) for (int i = 0; i < oldQueue.length(); i++) {
            JSONObject event = oldQueue.optJSONObject(i);
            if (event == null) continue;
            long at = event.optLong("at", 0);
            long handledAt = event.optLong("handledAt", at);
            // Pendente vale pela data da notificação; tratada, pela data
            // em que foi tratada — histórico consultável por 90 dias.
            long reference = "PENDING".equals(statusOf(event)) ? at : Math.max(at, handledAt);
            if (now - reference < RETENTION && now >= at - 60_000) {
                if (!event.has("status")) event.put("status", "PENDING");
                kept.add(event);
            }
        }
        // Teto sem derrubar pendente por causa de histórico: tratadas
        // antigas saem primeiro.
        while (kept.size() > MAX_ITEMS) {
            int drop = -1;
            for (int i = 0; i < kept.size(); i++) {
                if (!"PENDING".equals(statusOf(kept.get(i)))) { drop = i; break; }
            }
            kept.remove(drop >= 0 ? drop : 0);
        }
        JSONArray queue = new JSONArray();
        for (JSONObject event : kept) queue.put(event);
        JSONArray seen = new JSONArray();
        if (oldSeen != null) for (int i = Math.max(0, oldSeen.length() - 600); i < oldSeen.length(); i++) {
            JSONObject item = oldSeen.optJSONObject(i);
            if (item != null && now - item.optLong("at", 0) < RETENTION) seen.put(item);
        }
        return new JSONObject().put("queue", queue).put("seen", seen);
    }

    /**
     * Tipo determinístico do aviso (item 37): separa gasto, recebimento,
     * pagamento de fatura e aviso de fatura, e nomeia Pix/boleto/saque/
     * tarifa/salário/estorno/corrida/venda quando o texto diz. Sem
     * pista, cai em compra/pagamento ou recebimento genérico — a
     * conferência sempre deixa corrigir, nada lança sozinho.
     */
    private static String noticeKind(String raw, String pkg, boolean income,
                                     boolean invoiceHint, boolean invoiceNotice,
                                     boolean wallet, String mode) {
        String lower = raw.toLowerCase(Locale.ROOT);
        if (invoiceNotice) return "INVOICE_NOTICE";
        if (invoiceHint) return "INVOICE_PAYMENT";
        if ("com.ubercab".equals(pkg) || "com.taxis99".equals(pkg)) return "RIDE";
        if (income) {
            if (lower.matches(".*(sal[aá]rio|proventos|benef[ií]cio).*")) return "SALARY";
            if (lower.matches(".*(estorno|reembolso|devolu[çc][aã]o).*")) return "REFUND";
            if (lower.contains("venda")) return "SALE";
            if (lower.contains("pix")) return "PIX_IN";
            if (lower.contains("transfer")) return "TRANSFER_IN";
            return "OTHER_IN";
        }
        if (lower.contains("boleto")) return "BOLETO";
        if (lower.contains("saque")) return "WITHDRAWAL";
        if (lower.matches(".*(tarifa|juros|iof).*")) return "FEE";
        if (lower.contains("recarga")) return "TOP_UP";
        if (lower.contains("pix")) return "PIX_OUT";
        if (lower.contains("transfer")) return "TRANSFER_OUT";
        if (wallet || "CARD".equals(mode)) return "CARD_PURCHASE";
        return "ACCOUNT_PAYMENT";
    }

    static synchronized boolean capture(Context context, String pkg, String keyId,
                                        long timestamp, String title, String message) {
        try {
            if (!enabled(context) || label(pkg) == null || !packages(context).contains(pkg)) return false;
            if (timestamp <= 0 || System.currentTimeMillis() - timestamp > RETENTION || timestamp - System.currentTimeMillis() > 60_000L) return false;
            if (title == null && message == null) return false;
            String raw = ((title == null ? "" : title) + " " + (message == null ? "" : message));
            if (raw.length() > 800) raw = raw.substring(0, 800);
            boolean income = INCOME.matcher(raw).find();
            // Carteira (Samsung Pay/Wallet): a notificação de compra costuma
            // ser curta — estabelecimento + valor, sem verbo de compra.
            // Com valor presente e nada bloqueado, vira sugestão de cartão.
            boolean wallet = "com.samsung.android.spay".equals(pkg)
                || "com.samsung.android.spayfw".equals(pkg)
                || "com.google.android.apps.walletnfcrel".equals(pkg);
            boolean invoiceHint = !income && INVOICE_HINT.matcher(raw).find();
            // Aviso de fatura só quando não é pagamento nem recebimento:
            // "fatura fechada de R$ X, vence dia Y" entra como aviso,
            // nunca como gasto (item 37).
            boolean invoiceNotice = !income && !invoiceHint
                && INVOICE_NOTICE.matcher(raw).find()
                && !PURCHASE.matcher(raw).find();
            if (BLOCKED.matcher(raw).find()
                || (!income && !wallet && !invoiceHint && !invoiceNotice
                    && !PURCHASE.matcher(raw).find())) return false;
            Matcher match = AMOUNT.matcher(raw);
            if (!match.find()) return false;
            String amount = match.group(1);
            long cents = amount.contains(",")
                ? Long.parseLong(amount.replace(".", "").replace(",", ""))
                : Long.parseLong(amount.replace(".", "")) * 100L;
            if (cents <= 0 || cents > MAX_AMOUNT_CENTS) return false;
            // Conta × cartão: pista explícita vence; carteira é cartão
            // de banco desconhecido; sem pista, chute sinalizado.
            boolean cardExplicit = CARD_EXPLICIT.matcher(raw).find();
            boolean accountExplicit = ACCOUNT_EXPLICIT.matcher(raw).find();
            String mode;
            boolean modeKnown;
            if (wallet) { mode = "CARD"; modeKnown = false; }
            else if (cardExplicit && !accountExplicit) { mode = "CARD"; modeKnown = true; }
            else if (accountExplicit && !cardExplicit) { mode = "ACCOUNT"; modeKnown = true; }
            else if (income || invoiceHint || invoiceNotice) {
                mode = "ACCOUNT";
                // Estorno sem pista pode voltar p/ conta ou p/ limite do
                // cartão: sinaliza em vez de afirmar conta.
                modeKnown = !invoiceNotice
                    && !raw.toLowerCase(Locale.ROOT).matches(".*(estorno|reembolso|devolu[çc][aã]o).*");
            }
            else { mode = "CARD"; modeKnown = false; }
            if (invoiceNotice) mode = "CARD";
            String kind = noticeKind(raw, pkg, income, invoiceHint, invoiceNotice, wallet, mode);
            String cardLastFour = null;
            Matcher lastFour = CARD_LAST_FOUR.matcher(raw);
            if (lastFour.find()) cardLastFour = lastFour.group(1) != null ? lastFour.group(1) : lastFour.group(2);
            String merchant = null;
            Matcher labeled = MERCHANT_LABEL.matcher(raw);
            Matcher afterEm = MERCHANT_AFTER_EM.matcher(raw);
            if (labeled.find()) merchant = cleanMerchant(labeled.group(1));
            else if (afterEm.find()) merchant = cleanMerchant(afterEm.group(1));
            String payer = null;
            if (income) {
                // Quem mandou (item 39): rótulo, "recebeu ... de NOME",
                // "Pix de NOME", "NOME enviou ..." e nome em minúsculas,
                // nesta ordem; o primeiro nome limpo vence.
                Matcher payerLabeled = PAYER_LABEL.matcher(raw);
                Matcher payerAfterDe = PAYER_AFTER_DE.matcher(raw);
                Matcher payerPixDe = PAYER_PIX_DE.matcher(raw);
                Matcher payerSent = PAYER_SENT.matcher(raw);
                Matcher payerLower = PAYER_AFTER_DE_LOWER.matcher(raw);
                if (payerLabeled.find()) payer = cleanPayer(payerLabeled.group(1));
                if (payer == null && payerAfterDe.find()) payer = cleanPayer(payerAfterDe.group(1));
                if (payer == null && payerPixDe.find()) payer = cleanPayer(payerPixDe.group(1));
                if (payer == null && payerSent.find()) payer = cleanPayer(payerSent.group(1));
                if (payer == null && payerLower.find()) payer = cleanPayer(payerLower.group(1));
            }
            String counterparty = payer;
            if (!income && counterparty == null) {
                Matcher recipientLabeled = RECIPIENT_LABEL.matcher(raw);
                Matcher recipientPara = RECIPIENT_AFTER_PARA.matcher(raw);
                if (recipientLabeled.find()) counterparty = cleanMerchant(recipientLabeled.group(1));
                else if (recipientPara.find()) counterparty = cleanMerchant(recipientPara.group(1));
                // "para você/sua conta" não é pessoa.
                if (counterparty != null) {
                    String lower = counterparty.toLowerCase(Locale.ROOT);
                    if (lower.startsWith("você") || lower.startsWith("voce")
                        || lower.startsWith("sua conta") || lower.startsWith("conta")) {
                        counterparty = null;
                    }
                }
            }
            int installmentNumber = 0;
            int installmentTotal = 0;
            String installmentAmountKind = null;
            boolean installmentAmbiguous = false;
            if (!income && !invoiceHint && !invoiceNotice) {
                // Todos os padrões explícitos são coletados: dois padrões
                // distintos no mesmo texto = ambíguo (mesma regra do
                // parser TypeScript), nunca o primeiro vence em silêncio.
                java.util.Set<String> candidates = new java.util.LinkedHashSet<>();
                Matcher explicit = INSTALLMENT_EXPLICIT.matcher(raw);
                while (explicit.find()) {
                    int n = Integer.parseInt(explicit.group(1));
                    int t = Integer.parseInt(explicit.group(2));
                    if (n >= 1 && t >= 2 && t <= 48 && n <= t) {
                        candidates.add(n + "/" + t + "/PER_INSTALLMENT");
                    }
                }
                Matcher per = INSTALLMENT_PER.matcher(raw);
                while (per.find()) {
                    int t = Integer.parseInt(per.group(1));
                    if (t >= 2 && t <= 48) candidates.add("1/" + t + "/PER_INSTALLMENT");
                }
                Matcher totalKind = INSTALLMENT_TOTAL.matcher(raw);
                while (totalKind.find()) {
                    int t = Integer.parseInt(totalKind.group(1));
                    if (t >= 2 && t <= 48) candidates.add("1/" + t + "/TOTAL");
                }
                // Padrão nu distinto do explícito também é conflito.
                if (!candidates.isEmpty()) {
                    Matcher bareConflict = INSTALLMENT_BARE.matcher(raw);
                    while (bareConflict.find()) {
                        int n = Integer.parseInt(bareConflict.group(1));
                        int t = Integer.parseInt(bareConflict.group(2));
                        if (n < 1 || t < 2 || t > 48 || n > t) continue;
                        boolean samePair = false;
                        for (String candidate : candidates) {
                            if (candidate.startsWith(n + "/" + t + "/")) samePair = true;
                        }
                        if (!samePair) candidates.add(n + "/" + t + "/AMBIGUOUS");
                    }
                    Matcher looseConflict = INSTALLMENT_LOOSE_X.matcher(raw);
                    while (looseConflict.find()) {
                        int t = Integer.parseInt(looseConflict.group(1));
                        if (t < 2 || t > 48) continue;
                        boolean sameTotal = false;
                        for (String candidate : candidates) {
                            String[] parts = candidate.split("/");
                            // "10x" só confirma total de compra nova (1/10);
                            // com parcela atual > 1 ou total diverso, conflita.
                            if ("1".equals(parts[0]) && String.valueOf(t).equals(parts[1])) {
                                sameTotal = true;
                            }
                        }
                        if (!sameTotal) candidates.add("1/" + t + "/AMBIGUOUS");
                    }
                }
                if (candidates.size() == 1) {
                    String[] parts = candidates.iterator().next().split("/");
                    installmentNumber = Integer.parseInt(parts[0]);
                    installmentTotal = Integer.parseInt(parts[1]);
                    installmentAmountKind = parts[2];
                    // "compra de R$ 1.000 em 10x de R$ 100": o valor
                    // capturado é o total; o da parcela também está no texto.
                    if ("PER_INSTALLMENT".equals(installmentAmountKind)
                            && installmentTotal > 1) {
                        Matcher amounts = AMOUNT.matcher(raw);
                        while (amounts.find()) {
                            String other = amounts.group(1);
                            long otherCents = other.contains(",")
                                ? Long.parseLong(other.replace(".", "").replace(",", ""))
                                : Long.parseLong(other.replace(".", "")) * 100L;
                            if (otherCents > 0 && otherCents != cents
                                    && Math.abs(otherCents * installmentTotal - cents) <= installmentTotal) {
                                installmentAmountKind = "TOTAL";
                                break;
                            }
                        }
                    }
                } else if (candidates.size() > 1) {
                    String[] parts = candidates.iterator().next().split("/");
                    installmentNumber = Integer.parseInt(parts[0]);
                    installmentTotal = Integer.parseInt(parts[1]);
                    installmentAmountKind = "AMBIGUOUS";
                    installmentAmbiguous = true;
                } else {
                    Matcher bare = INSTALLMENT_BARE.matcher(raw);
                    boolean bareFound = false;
                    while (bare.find()) {
                        int n = Integer.parseInt(bare.group(1));
                        int t = Integer.parseInt(bare.group(2));
                        if (n >= 1 && t >= 2 && t <= 48 && n <= t) {
                            installmentNumber = n; installmentTotal = t;
                            installmentAmountKind = "AMBIGUOUS";
                            installmentAmbiguous = true;
                            bareFound = true;
                            break;
                        }
                    }
                    if (!bareFound) {
                        Matcher loose = INSTALLMENT_LOOSE_X.matcher(raw);
                        if (loose.find()) {
                            int t = Integer.parseInt(loose.group(1));
                            if (t >= 2 && t <= 48) {
                                installmentNumber = 1; installmentTotal = t;
                                installmentAmountKind = "AMBIGUOUS";
                                installmentAmbiguous = true;
                            }
                        }
                    }
                }
            }
            String id = hash(pkg + "|" + keyId + "|" + timestamp + "|" + cents);
            JSONObject state = compact(read(context), System.currentTimeMillis());
            JSONArray seen = state.getJSONArray("seen");
            for (int i = 0; i < seen.length(); i++) {
                if (id.equals(seen.optJSONObject(i).optString("id"))) return false;
            }
            JSONArray queue = state.getJSONArray("queue");
            for (int i = 0; i < queue.length(); i++) {
                if (id.equals(queue.optJSONObject(i).optString("id"))) return false;
            }
            JSONObject notice = new JSONObject().put("id", id).put("packageName", pkg)
                .put("institution", label(pkg)).put("cents", cents).put("mode", mode)
                .put("direction", income ? "IN" : "OUT")
                .put("status", "PENDING")
                .put("at", timestamp);
            notice.put("kind", kind).put("modeKnown", modeKnown);
            if (cardLastFour != null) notice.put("cardLastFour", cardLastFour);
            if (merchant != null) notice.put("merchant", merchant);
            if (payer != null) notice.put("payer", payer);
            if (counterparty != null) notice.put("counterparty", counterparty);
            if (invoiceHint) notice.put("invoiceHint", true);
            if (invoiceNotice) notice.put("invoiceNotice", true);
            if (installmentTotal >= 2) {
                notice.put("installmentNumber", installmentNumber)
                    .put("installmentTotal", installmentTotal)
                    .put("installmentAmountKind", installmentAmountKind);
                if (installmentAmbiguous) notice.put("installmentAmbiguous", true);
            }
            queue.put(notice);
            seen.put(new JSONObject().put("id", id).put("at", timestamp));
            state = compact(state, System.currentTimeMillis());
            write(context, state);
            return true;
        } catch (Exception ignored) { return false; } // fail closed, never log bank content
    }

    private static void requireProfile(Context context, String profile) throws Exception {
        if (profile == null || profile.isEmpty() ||
            !hash(profile).equals(prefs(context).getString("profile", ""))) {
            throw new SecurityException("Profile mismatch");
        }
    }

    /** Só pendentes, inclusive de fonte desmarcada depois da captura. */
    static synchronized JSONArray pending(Context context, String profile) throws Exception {
        if (profile == null || profile.isEmpty() ||
            !hash(profile).equals(prefs(context).getString("profile", ""))) return new JSONArray();
        JSONObject state = compact(read(context), System.currentTimeMillis());
        write(context, state);
        JSONArray queue = state.getJSONArray("queue");
        JSONArray result = new JSONArray();
        for (int i = 0; i < queue.length(); i++) {
            JSONObject row = queue.optJSONObject(i);
            if (row != null && "PENDING".equals(statusOf(row))) result.put(row);
        }
        return result;
    }

    /** Histórico completo (todos os estados), mais recente primeiro. */
    static synchronized JSONArray history(Context context, String profile) throws Exception {
        if (profile == null || profile.isEmpty() ||
            !hash(profile).equals(prefs(context).getString("profile", ""))) return new JSONArray();
        JSONObject state = compact(read(context), System.currentTimeMillis());
        write(context, state);
        JSONArray queue = state.getJSONArray("queue");
        JSONArray result = new JSONArray();
        for (int i = queue.length() - 1; i >= 0; i--) result.put(queue.getJSONObject(i));
        return result;
    }

    /**
     * Registra o desfecho sem apagar: confirmada/ignorada/vinculada saem
     * da fila de pendentes e ficam no histórico. Confirmada/vinculada
     * nunca volta a pendente (idempotência); ignorada pode ser tratada
     * depois e mudar de estado.
     */
    static synchronized void resolve(Context context, String profile, String id, String status)
            throws Exception {
        requireProfile(context, profile);
        if (!"CONFIRMED".equals(status) && !"IGNORED".equals(status) && !"LINKED".equals(status)) {
            throw new IllegalArgumentException("Invalid status");
        }
        JSONObject state = compact(read(context), System.currentTimeMillis());
        JSONArray queue = state.getJSONArray("queue");
        for (int i = 0; i < queue.length(); i++) {
            JSONObject row = queue.optJSONObject(i);
            if (row == null || !id.equals(row.optString("id"))) continue;
            String current = statusOf(row);
            if (("CONFIRMED".equals(current) || "LINKED".equals(current))
                && !current.equals(status)) return;
            row.put("status", status).put("handledAt", System.currentTimeMillis());
            break;
        }
        write(context, state);
    }

    static synchronized void dismiss(Context context, String profile, String id) throws Exception {
        resolve(context, profile, id, "IGNORED");
    }

    /**
     * Descartar remove só o registro do histórico; não falsifica o estado
     * de nada (confirmada descartada não vira ignorada) e o "seen" fica,
     * para a mesma notificação não ser recapturada.
     */
    static synchronized void discard(Context context, String profile, String id) throws Exception {
        requireProfile(context, profile);
        JSONObject state = compact(read(context), System.currentTimeMillis());
        JSONArray old = state.getJSONArray("queue");
        JSONArray next = new JSONArray();
        for (int i = 0; i < old.length(); i++) {
            JSONObject row = old.optJSONObject(i);
            if (row != null && !id.equals(row.optString("id"))) next.put(row);
        }
        state.put("queue", next);
        write(context, state);
    }

    /** Limpar sugestões = ignorar todas as pendentes; histórico fica. */
    static synchronized void clear(Context context, String profile) throws Exception {
        requireProfile(context, profile);
        JSONObject state = compact(read(context), System.currentTimeMillis());
        JSONArray queue = state.getJSONArray("queue");
        long now = System.currentTimeMillis();
        for (int i = 0; i < queue.length(); i++) {
            JSONObject row = queue.optJSONObject(i);
            if (row != null && "PENDING".equals(statusOf(row))) {
                row.put("status", "IGNORED").put("handledAt", now);
            }
        }
        write(context, state);
    }
}
