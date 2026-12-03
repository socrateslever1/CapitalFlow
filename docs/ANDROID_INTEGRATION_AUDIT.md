# Android integration audit — 02/12/2026

## Scope
Android notification scheduling, profile isolation, release discovery, reconnect, file inbox, diagnostic reporting and signed-device smoke. No financial ledger, balance, contract, payment, settlement or RLS change.

## Verified evidence
- Prior signed release 100793, source 275365d1. Previous exact-SHA Quality Gates and signing successful.
- Remote database catalog: 0 public ordinary tables without RLS; 40 SECURITY DEFINER signatures executable by anon, 209 authenticated-only, none without configured search_path. These are inventory counts, not authorization tests or evidence of exploitation. Public portal, document and invitation functions require individual negative tests; do not revoke blindly. Advisor warnings include leaked-password protection, public extension and privileged RPC grants.
- Current notification RPC checks authenticated profile ownership and wallet access; anon cannot execute it. Push reminder RPC is not executable by anon or authenticated. Remote function still excludes CLOSE from the paid-cycle guard and can recreate acknowledged events; repository migration and live definition differ. Attempt to apply a notification-only reconciliation migration failed in the connector; catalog and migration history rechecked, no change applied. Do not assume server fix.
- Exact endpoint blob 14e7fc74268ce27c540fe65cf616415728f588ed copied locally and verified by git hash; six Node tests passed (valid, draft, absent checksum, wrong URL, bad version, upstream failure). Clone unavailable due DNS. Full suite and visual tests not executed locally; independent review unavailable.
- Android smoke workflow installs exact signed artifact in an emulator and tests launch/resume/native crash; this is post-publication smoke, not a gate and not a physical-device or authenticated end-to-end test.
- Profile-scoped native schedule and receipt synchronization are best effort; no FCM infrastructure added. Remote changes while APK is closed may leave old alarms until reconnect. Delivered Android data is platform-dependent; manual/device tests required. Native snapshot deletion on explicit logout is local only and not encrypted at rest by this patch. File import still uses bounded Base64 across the bridge.
- Update endpoint fallback to GitHub preserves old releases until Pages deploy; installer retains certificate, package, version and checksum verification. No automatic install without Android permission.
- Rollback: revert this commit; no database migration was applied. Signed APK rollback must use a higher versionCode with restored code, never a downgrade.
