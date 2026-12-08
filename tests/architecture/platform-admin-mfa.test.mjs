import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
const migration=readFileSync('supabase/migrations/20261128205004_p0_stage_platform_admin_mfa_activation.sql','utf8');
const credentials=readFileSync('supabase/migrations/20261128204920_p0_hash_legacy_profile_credentials.sql','utf8');
const ui=readFileSync('features/auth/PlatformAdminMfa.tsx','utf8');
test('MFA activation requires authenticated platform admin, verified TOTP and AAL2',()=>{
 assert.match(migration,/a\.user_id=v_uid and a\.role='SUPER_ADMIN'/);
 assert.match(migration,/coalesce\(auth\.jwt\(\)->>'aal','aal1'\)<>'aal2'/);
 assert.match(migration,/f\.status='verified' and f\.factor_type='totp'/);
 assert.match(migration,/revoke all on function public\.platform_admin_mfa_status_v1\(\),public\.activate_platform_admin_mfa_v1\(\) from public,anon/);
 assert.match(ui,/await verify\(pending\.id,code\)/);
 assert.match(ui,/s\.is_admin && s\.required && !s\.aal2/);
 assert.match(readFileSync('main.tsx','utf8'),/<PlatformAdminMfaGate>/);
});
test('legacy credential material is private and cannot reappear in profile rows',()=>{
 assert.match(credentials,/revoke all on private\.profile_legacy_credentials from public,anon,authenticated/);
 assert.match(credentials,/extensions\.gen_salt\('bf',10\)/);
 assert.match(credentials,/check \(senha_acesso is null and access_code is null\)/);
 assert.match(credentials,/not public\.is_platform_super_admin\(\)/);
});
