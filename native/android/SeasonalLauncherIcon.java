package com.socrateslever.capitalflow;

import android.content.ComponentName;
import android.content.Context;
import android.content.pm.PackageManager;
import android.util.Log;
import java.time.ZoneId;
import java.time.ZonedDateTime;

/**
 * Ícone de lançamento sazonal (correção de 22/12/2026): três activity-alias
 * (normal/Natal/Ano Novo) apontando para a mesma MainActivity, trocados por
 * data no fuso America/Manaus — Natal de 01/12 até 26/12 às 12h, normal,
 * Ano Novo de 28/12 até 02/01 às 12h, retorno automático fora das janelas.
 *
 * O alias padrão no manifesto é o normal (enabled=true; os sazonais nascem
 * disabled), para instalação/atualização por cima nunca quebrarem o atalho
 * existente: a troca só acontece com o app aberto (onCreate/onResume +
 * verificação periódica) ou pelo job periódico já existente, sempre com
 * DONT_KILL_APP para não matar o processo em uso. Habilita o desejado antes
 * de desabilitar os outros, para nunca ficar sem ícone no launcher. Se já
 * estiver no tema certo, não toca em nada (sem piscar o launcher a cada
 * abertura). Assinatura/pacote/versionCode não mudam: atualização por cima
 * continua a mesma de sempre.
 */
final class SeasonalLauncherIcon {
    private static final String TAG = "CapitalFlowSeasonal";
    private static final String[] ALIASES = {
        ".MainActivityNormal", ".MainActivityNatal", ".MainActivityAnoNovo"
    };

    private SeasonalLauncherIcon() {}

    /** 0 = normal, 1 = Natal, 2 = Ano Novo. Espelha seasonalThemeAt (web). */
    static int themeIndexAt(ZonedDateTime now) {
        int month = now.getMonthValue();
        int day = now.getDayOfMonth();
        int hour = now.getHour();
        if (month == 12 && day >= 1 && (day < 26 || (day == 26 && hour < 12))) return 1;
        if ((month == 12 && day >= 28) || (month == 1 && (day < 2 || (day == 2 && hour < 12)))) return 2;
        return 0;
    }

    static void apply(Context context) {
        try {
            Context app = context.getApplicationContext();
            PackageManager pm = app.getPackageManager();
            String pkg = app.getPackageName();
            int desired = themeIndexAt(ZonedDateTime.now(ZoneId.of("America/Manaus")));
            ComponentName desiredComponent = new ComponentName(pkg, pkg + ALIASES[desired]);
            if (pm.getComponentEnabledSetting(desiredComponent)
                    != PackageManager.COMPONENT_ENABLED_STATE_ENABLED) {
                pm.setComponentEnabledSetting(
                    desiredComponent,
                    PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
                    PackageManager.DONT_KILL_APP);
            }
            for (int i = 0; i < ALIASES.length; i++) {
                if (i == desired) continue;
                ComponentName other = new ComponentName(pkg, pkg + ALIASES[i]);
                if (pm.getComponentEnabledSetting(other)
                        != PackageManager.COMPONENT_ENABLED_STATE_DISABLED) {
                    pm.setComponentEnabledSetting(
                        other,
                        PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                        PackageManager.DONT_KILL_APP);
                }
            }
        } catch (RuntimeException e) {
            // Ícone sazonal nunca pode derrubar a abertura do app: se o
            // PackageManager recusar, fica o ícone atual e tenta de novo na
            // próxima abertura/verificação periódica.
            Log.w(TAG, "Seasonal launcher icon switch unavailable", e);
        }
    }
}
