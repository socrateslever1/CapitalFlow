#!/usr/bin/env python3
"""Apply narrowly scoped native Android customizations to disposable Capacitor CI output."""
import os
from pathlib import Path
import re
import shutil
from urllib.parse import urlparse

DEFAULT_PUBLIC_APP_ORIGIN = "https://capflow.pages.dev"
_DNS_HOST_RE = re.compile(
    r"^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$"
)
_BLOCKED_HOST_SUFFIXES = (".localhost", ".local", ".internal")


def resolve_public_app_origin(raw: str | None = None) -> str:
    configured = (os.environ.get("VITE_PUBLIC_APP_ORIGIN", "") if raw is None else raw).strip()
    if not configured:
        return DEFAULT_PUBLIC_APP_ORIGIN
    if any(ord(ch) < 0x20 or ord(ch) == 0x7F or ch in ' \t\r\n"\'\\;' for ch in configured):
        return DEFAULT_PUBLIC_APP_ORIGIN
    parsed = urlparse(configured)
    if (
        parsed.scheme != "https"
        or parsed.username is not None
        or parsed.password is not None
        or parsed.params
        or parsed.query
        or parsed.fragment
        or parsed.path not in ("", "/")
    ):
        return DEFAULT_PUBLIC_APP_ORIGIN
    host = (parsed.hostname or "").lower()
    if (
        not _DNS_HOST_RE.fullmatch(host)
        or host == "localhost"
        or host.endswith(_BLOCKED_HOST_SUFFIXES)
        or host.rsplit(".", 1)[-1].isdigit()
    ):
        return DEFAULT_PUBLIC_APP_ORIGIN
    try:
        port = parsed.port
    except ValueError:
        return DEFAULT_PUBLIC_APP_ORIGIN
    if port is not None and not (1 <= port <= 65535):
        return DEFAULT_PUBLIC_APP_ORIGIN
    return f"https://{host}" if port in (None, 443) else f"https://{host}:{port}"

def apply() -> None:
    root = Path(__file__).resolve().parents[2]
    manifest = root / "android/app/src/main/AndroidManifest.xml"
    target = root / "android/app/src/main/java/com/socrateslever/capitalflow/MainActivity.java"
    source = root / "native/android/MainActivity.java"

    if not manifest.is_file() or not source.is_file():
        raise SystemExit("Missing generated Android manifest or controlled MainActivity template")

    text = manifest.read_text(encoding="utf-8")
    if text.count("<application") != 1:
        raise SystemExit("Unexpected AndroidManifest: application tag is missing or duplicated")
    if 'android:enableOnBackInvokedCallback' in text:
        text = re.sub(
            r'android:enableOnBackInvokedCallback="[^"]+"',
            'android:enableOnBackInvokedCallback="false"',
            text,
        )
    else:
        text = text.replace(
            "<application",
            '<application android:enableOnBackInvokedCallback="false"',
            1,
        )
    manifest.write_text(text, encoding="utf-8")
    target.parent.mkdir(parents=True, exist_ok=True)
    # Add Android intent targets only to the activity; avoid granting file access to other components.
    activity_tag = "<activity"
    if text.count(activity_tag) != 1:
        raise SystemExit("Expected exactly one Capacitor activity")
    intent_filters = """
        <!-- User-controlled bank statements opened from Gmail/file managers. -->
        <intent-filter android:label="Abrir fatura no CapitalFlow">
            <action android:name="android.intent.action.VIEW" />
            <category android:name="android.intent.category.DEFAULT" />
            <category android:name="android.intent.category.BROWSABLE" />
            <data android:scheme="content" />
            <data android:mimeType="application/pdf" />
            <data android:mimeType="application/x-ofx" />
            <data android:mimeType="application/ofx" />
            <data android:mimeType="application/vnd.intu.qfx" />
            <data android:mimeType="application/octet-stream" />
        </intent-filter>
        <intent-filter android:label="Compartilhar fatura com CapitalFlow">
            <action android:name="android.intent.action.SEND" />
            <category android:name="android.intent.category.DEFAULT" />
            <data android:mimeType="application/pdf" />
            <data android:mimeType="application/x-ofx" />
            <data android:mimeType="application/ofx" />
            <data android:mimeType="application/vnd.intu.qfx" />
            <data android:mimeType="application/octet-stream" />
        </intent-filter>
"""
    end = text.find("</activity>")
    if end < 0:
        raise SystemExit("Missing closing activity tag")
    if 'Abrir fatura no CapitalFlow' not in text:
        text = text[:end] + intent_filters + text[end:]
    manifest.write_text(text, encoding="utf-8")
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(source, target)
    shutil.copyfile(root / "native/android/WalletFileInboxPlugin.java", target.with_name("WalletFileInboxPlugin.java"))
    shutil.copyfile(root / "native/android/ContactPickerPlugin.java", target.with_name("ContactPickerPlugin.java"))
    installer_target = target.with_name("CapitalFlowApkInstallerPlugin.java")
    shutil.copyfile(root / "native/android/CapitalFlowApkInstallerPlugin.java", installer_target)
    public_origin = resolve_public_app_origin()
    if public_origin != DEFAULT_PUBLIC_APP_ORIGIN:
        installer_source = installer_target.read_text(encoding="utf-8")
        default_endpoint = f'"{DEFAULT_PUBLIC_APP_ORIGIN}/api/android/version"'
        if default_endpoint not in installer_source:
            raise SystemExit("Missing default PUBLIC_VERSION_ENDPOINT in CapitalFlowApkInstallerPlugin.java")
        installer_target.write_text(
            installer_source.replace(default_endpoint, f'"{public_origin}/api/android/version"', 1),
            encoding="utf-8",
        )
    shutil.copyfile(root / "native/android/CapitalFlowUpdateJob.java", target.with_name("CapitalFlowUpdateJob.java"))
    shutil.copyfile(root / "native/android/CapitalFlowInstallStatusReceiver.java", target.with_name("CapitalFlowInstallStatusReceiver.java"))
    shutil.copyfile(root / "native/android/WalletBankNotificationStore.java", target.with_name("WalletBankNotificationStore.java"))
    shutil.copyfile(root / "native/android/WalletBankNotificationListenerService.java", target.with_name("WalletBankNotificationListenerService.java"))
    shutil.copyfile(root / "native/android/WalletBankNotificationsPlugin.java", target.with_name("WalletBankNotificationsPlugin.java"))
    shutil.copyfile(root / "native/android/WalletQuickAccessPlugin.java", target.with_name("WalletQuickAccessPlugin.java"))
    shutil.copyfile(root / "native/android/SystemCalendarPlugin.java", target.with_name("SystemCalendarPlugin.java"))
    shutil.copyfile(root / "native/android/SeasonalLauncherIcon.java", target.with_name("SeasonalLauncherIcon.java"))

    # Ícone de lançamento sazonal: a MainActivity perde o filtro MAIN/LAUNCHER
    # e três activity-alias (normal padrão enabled, Natal/Ano Novo disabled)
    # apontam para ela. A troca por data (America/Manaus) é feita em runtime
    # por SeasonalLauncherIcon com DONT_KILL_APP; instalação/atualização por
    # cima sempre nascem no alias normal, sem quebrar atalho/assinatura.
    if 'android:name=".MainActivityNormal"' not in text:
        launcher_filters = [
            match for match in re.finditer(r"<intent-filter\b.*?</intent-filter>", text, re.DOTALL)
            if "android.intent.action.MAIN" in match.group(0)
            and "android.intent.category.LAUNCHER" in match.group(0)
        ]
        if len(launcher_filters) != 1:
            raise SystemExit("Expected exactly one MAIN/LAUNCHER intent-filter to move to aliases")
        match = launcher_filters[0]
        text = text[:match.start()] + text[match.end():]
        alias_block = """
        <activity-alias
            android:name=".MainActivityNormal"
            android:targetActivity=".MainActivity"
            android:exported="true"
            android:enabled="true"
            android:icon="@mipmap/cf_launcher"
            android:roundIcon="@mipmap/cf_launcher_round"
            android:label="CapitalFlow">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity-alias>
        <activity-alias
            android:name=".MainActivityNatal"
            android:targetActivity=".MainActivity"
            android:exported="true"
            android:enabled="false"
            android:icon="@mipmap/cf_launcher_natal"
            android:roundIcon="@mipmap/cf_launcher_natal_round"
            android:label="CapitalFlow">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity-alias>
        <activity-alias
            android:name=".MainActivityAnoNovo"
            android:targetActivity=".MainActivity"
            android:exported="true"
            android:enabled="false"
            android:icon="@mipmap/cf_launcher_ano_novo"
            android:roundIcon="@mipmap/cf_launcher_ano_novo_round"
            android:label="CapitalFlow">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity-alias>
"""
        end = text.find("</activity>")
        if end < 0:
            raise SystemExit("Missing closing activity tag for seasonal aliases")
        text = text[:end + len("</activity>")] + alias_block + text[end + len("</activity>"):]
        manifest.write_text(text, encoding="utf-8")

    # Retain the old constrained FileProvider for compatibility with previous
    # native shells. The updater now stages through PackageInstaller.Session.
    application_close = "</application>"
    if text.count(application_close) != 1:
        raise SystemExit("Unexpected AndroidManifest: application close tag missing")
    provider = '''
        <provider
            android:name="androidx.core.content.FileProvider"
            android:authorities="${applicationId}.capitalflowapk"
            android:exported="false"
            android:grantUriPermissions="true">
            <meta-data
                android:name="android.support.FILE_PROVIDER_PATHS"
                android:resource="@xml/capitalflow_apk_file_paths"/>
        </provider>
'''
    if 'android:authorities="${applicationId}.capitalflowapk"' not in text:
        text = text.replace(application_close, provider + application_close, 1)
    # Explicit system-install callback. Not exported to other Android apps.
    receiver = '''
        <receiver
            android:name=".CapitalFlowInstallStatusReceiver"
            android:enabled="true"
            android:exported="false"/>
'''
    if 'android:name=".CapitalFlowInstallStatusReceiver"' not in text:
        text = text.replace(application_close, receiver + application_close, 1)
    update_job = '''
        <service
            android:name=".CapitalFlowUpdateJob"
            android:permission="android.permission.BIND_JOB_SERVICE"
            android:exported="false"/>
'''
    if 'android:name=".CapitalFlowUpdateJob"' not in text:
        text = text.replace(application_close, update_job + application_close, 1)
    # Android system binds only after the user manually approves notification access.
    bank_listener = '''
        <service
            android:name=".WalletBankNotificationListenerService"
            android:label="Importação de notificações financeiras"
            android:permission="android.permission.BIND_NOTIFICATION_LISTENER_SERVICE"
            android:enabled="true"
            android:exported="true">
            <intent-filter>
                <action android:name="android.service.notification.NotificationListenerService"/>
            </intent-filter>
        </service>
'''
    if 'android:name=".WalletBankNotificationListenerService"' not in text:
        text = text.replace(application_close, bank_listener + application_close, 1)
    if 'android.permission.REQUEST_INSTALL_PACKAGES' not in text:
        text = text.replace('<application',
            '<uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES"/>\n    <application', 1)
    if 'android.permission.POST_NOTIFICATIONS' not in text:
        text = text.replace('<application',
            '<uses-permission android:name="android.permission.POST_NOTIFICATIONS"/>\n    <application', 1)
    if 'android.permission.UPDATE_PACKAGES_WITHOUT_USER_ACTION' not in text:
        text = text.replace('<application',
            '<uses-permission android:name="android.permission.UPDATE_PACKAGES_WITHOUT_USER_ACTION"/>\n    <application', 1)

    # Visibilidade de pacotes (Android 11+): sem <queries>, o
    # PackageManager não enxerga os apps financeiros instalados e a
    # detecção automática de fontes (item 37) falha em silêncio. A
    # lista espelha PACKAGE_IDS de WalletBankNotificationStore.java —
    # teste de arquitetura trava a sincronia. Declarar visibilidade
    # NÃO lê notificação de ninguém: captura segue opt-in por fonte.
    bank_packages = [
        "com.bradesco",
        "com.nu.production",
        "com.c6bank.app",
        "br.com.intermedium",
        "com.picpay",
        "com.mercadopago.wallet",
        "com.pay99.wallet",
        "io.cloudwalk.infinitepaydash",
        "com.recarga.recarga",
        "br.com.bradesco.cartoes",
        "com.samsung.android.spay",
        "com.samsung.android.spayfw",
        "com.ubercab",
        "com.taxis99",
        "com.itau",
        "br.com.bb.android",
        "br.com.gabba.Caixa",
        "br.gov.caixa.tem",
        "com.santander.app",
        "br.com.uol.ps.myaccount",
        "br.com.sicoobnet",
        "br.com.sicredimobi.smart",
        "br.com.banrisul",
        "br.com.neon",
        "br.com.bradesco.next",
        "br.com.digio",
        "br.livetouch.safra.net",
        "br.com.bancopan.cartoes",
        "br.com.bancobmg.bancodigital",
        "com.btg.pactual.digital.mobile",
        "br.com.xp.carteira",
        "co.stone.banking.mobile.flagship",
        "com.google.android.apps.walletnfcrel",
    ]
    if "<queries>" not in text:
        queries_block = "    <queries>\n" + "".join(
            f'        <package android:name="{pkg}"/>\n' for pkg in bank_packages
        ) + "    </queries>\n"
        text = text.replace("<application", queries_block + "    <application", 1)
    manifest.write_text(text, encoding="utf-8")
    xml_directory = root / "android/app/src/main/res/xml"
    xml_directory.mkdir(parents=True, exist_ok=True)
    (xml_directory / "capitalflow_apk_file_paths.xml").write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<paths xmlns:android="http://schemas.android.com/apk/res/android">'
        '<cache-path name="verified_signed_apks" path="capitalflow-apk/"/>'
        '</paths>\n', encoding="utf-8")

    print("Native wallet inbox, session installer, private status receiver and system-bar insets installed")


if __name__ == "__main__":
    apply()
