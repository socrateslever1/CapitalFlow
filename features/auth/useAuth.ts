// feature/auth/useAuth.ts
import { useEffect, useState, useRef, useCallback } from 'react';
import { dropStaleDemoSession, endDemoTab } from './demoSession';
import { Capacitor } from '@capacitor/core';
import { supabase, getSynchronizedSession, isSupabaseAuthLockError } from '../../lib/supabase';
import { requestBrowserNotificationPermission } from '../../utils/notifications';
import { asString } from '../../utils/safe';
import { playNotificationSound } from '../../utils/notificationSound';
import { onlyDigits } from '../../utils/formatters';
import { isDev } from '../../utils/isDev';
import { getPublicAppOrigin } from '../../utils/publicAppUrl';
import { isUUID, safeUUID } from '../../utils/uuid';
import { clearWalletVaultSession } from '../wallet/domain/walletVaultSession';
import { nativeRemindersService } from '../../services/nativeReminders.service';
import { translate, translateServerMessage } from '../../i18n';
import {
  isDefinitiveAuthSessionError as isDefinitiveAuthError,
  isTransientAuthInfrastructureError as isTransientAuthError,
} from './authResilience';

type SavedProfile = {
  id: string;
  name: string;
  email: string;
  contato_whatsapp?: string;
};

const resolveSmartName = (p: any): string => {
  if (!p) return 'Gestor';

  const isGeneric = (s: string) => {
    if (!s) return true;
    const clean = s.toLowerCase().trim();
    return ['usuário','usuario','user','operador','admin','gestor','undefined','null','']
      .includes(clean);
  };

  const display = asString(p.nome_exibicao || p.display_name);
  if (display && !isGeneric(display)) return display;

  const operator = asString(p.nome_operador || p.name || p.nome);
  if (operator && !isGeneric(operator)) return operator;

  const business = asString(p.nome_empresa || p.business_name);
  if (business && !isGeneric(business)) return business;

  const full = asString(p.nome_completo || p.full_name);
  if (full && !isGeneric(full)) return full.split(' ')[0];

  const email = asString(p.usuario_email || p.email || p.auth_email);
  if (email && email.includes('@')) {
    const prefix = email.split('@')[0];
    return prefix.charAt(0).toUpperCase() + prefix.slice(1);
  }

  return 'Gestor';
};

const mapLoginError = (err: any) => {
  let raw = String(err?.message || err || '');
  const l = raw.toLowerCase();

  // Queda de rede/Wi-Fi deve ser informada como falha de conexão, mesmo quando ocorre em /auth/v1/token ou /rest/v1/.
  if (
    l.includes('network') ||
    l.includes('failed to fetch') ||
    l.includes('fetch failed') ||
    l.includes('load failed') ||
    l.includes('connection error') ||
    l.includes('err_connection') ||
    l.includes('err_internet') ||
    l.includes('timeout') ||
    l.includes('timed out')
  ) {
    return translate('auth.err.connection');
  }

  // Tratamento específico para falhas críticas de serviço (Supabase)
  if (raw.includes('/auth/v1/token')) {
    return translate('auth.err.authServer');
  }
  
  if (raw.includes('/rest/v1/perfis') || raw.includes('/rest/v1/rpc/check_')) {
    return translate('auth.err.dataServer');
  }

  if (raw.startsWith('AUTH_SIGNIN_FAILED:')) {
    try {
      const jsonPart = raw.replace('AUTH_SIGNIN_FAILED: ', '');
      const details = JSON.parse(jsonPart);
      if (details.message) raw = details.message;
    } catch {}
  }

  const l2 = raw.toLowerCase();

  if (l2.includes('invalid login')) return translate('auth.err.invalidCredentials');
  if (l2.includes('invalid_credentials')) return translate('auth.err.invalidCredentials');
  // Não revelar se o endereço existe: conta inexistente e conta não confirmada
  // recebem a mesma orientação neutra no fluxo de login.
  if (l2.includes('email not confirmed')) return translate('auth.err.invalidCredentials');
  if (l2.includes('refresh token not found') || l2.includes('invalid refresh token')) {
    return translate('auth.err.sessionExpired');
  }

  if (l2.includes('lock') && l2.includes('stole')) {
    return translate('auth.err.sessionConflict');
  }

  // Mensagens desconhecidas (geralmente em inglês) passam pelo tradutor de erros técnicos.
  return raw ? translateServerMessage(raw) : translate('auth.err.unknown');
};

const readLocalProfileId = () => {
  dropStaleDemoSession();
  try {
    const parsed = JSON.parse(localStorage.getItem('cm_session') || 'null');
    const profileId = parsed?.profileId;
    return profileId && profileId !== 'undefined' && profileId !== 'null' ? profileId : null;
  } catch {
    return null;
  }
};

const isDefinitiveAuthSessionError = (error: unknown): boolean => isDefinitiveAuthError(error);

const isTransientAuthInfrastructureError = (error: unknown): boolean => isTransientAuthError(error);

export const useAuth = () => {
  if (isDev) console.log('[useAuth] Hook execution started');
  const [activeProfileId, setActiveProfileId] = useState<string | null>(null);
  const [loginUser, setLoginUser] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [savedProfiles, setSavedProfiles] = useState<SavedProfile[]>([]);
  const [bootFinished, setBootFinished] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const bootInProgress = useRef(false);
  const explicitLoginInProgress = useRef(false);
  const authRecoveryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const authRecoveryAttemptRef = useRef(0);

  const trackAccess = async (profileId: string) => {
    const safeId = safeUUID(profileId);
    if (!safeId || safeId === 'DEMO') return;
    try {
      await supabase.rpc('increment_profile_access', { p_profile_id: safeId });
    } catch (e) {
      if (isDev) console.warn('[AUTH] Falha ao registrar acesso', e);
    }
  };

  const ensureAuthSession = async (email: string, pass: string) => {
    const cleanEmail = String(email || '').toLowerCase().trim();
    const cleanPass = String(pass || '');

    // An explicit password login must authenticate those credentials, not reuse
    // a possibly stale cached session or revoke sessions on other devices.
    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password: cleanPass,
    });

    if (error) {
      throw new Error(
        // i18n-ignore: código interno; humanizado em português na tradução de erros de login acima.
        `AUTH_SIGNIN_FAILED:${JSON.stringify({
          message: error.message,
          status: (error as any).status,
          code: (error as any).code,
        })}`
      );
    }

    if (!data.session?.access_token || !data.user?.id) throw new Error(translate('auth.invalidSession'));
    if (isDev) console.log('[AUTH_SYNC] sessão criada:', !!data.session);
    return data.session;
  };

  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const resolveAndSetProfile = useCallback(async (user: any) => {
    if (!mountedRef.current) return;
    if (isDev) console.log('[AUTH_BOOT] Resolvendo perfil para:', user.id);
    
    let profile = null;
    let attempts = 0;
    
    // Tenta buscar perfil vinculado ao user_id (Polling para aguardar Trigger)
    while (attempts < 5 && !profile && mountedRef.current) {
      const { data, error } = await supabase.from('perfis').select('*').eq('user_id', user.id).maybeSingle();
      if (error) throw error;
      profile = data;
      if (!profile) {
        if (isDev) console.log(`[AUTH_BOOT] Perfil não encontrado por user_id (tentativa ${attempts + 1}/5)...`);
        await new Promise(r => setTimeout(r, 2000));
        attempts++;
      }
    }

    if (profile && profile.id && mountedRef.current) {
      if (isDev) console.log('[AUTH_BOOT] Sucesso ao definir activeProfileId:', profile.id);
      setActiveProfileId(profile.id);
      trackAccess(profile.id);
      localStorage.setItem('cm_session', JSON.stringify({ profileId: profile.id, ts: Date.now() }));
      
      const profileName = resolveSmartName(profile);
      const profileEmail = asString(profile.usuario_email || profile.email || profile.auth_email) || user.email || '';
      const contato_whatsapp = asString(profile.contato_whatsapp || profile.support_phone || profile.supportPhone);
      
      const savedList = JSON.parse(localStorage.getItem('cm_saved_profiles') || '[]');
      const updated = [
        { id: profile.id, name: profileName, email: profileEmail, contato_whatsapp },
        ...savedList.filter((p: any) => p.id !== profile.id),
      ].slice(0, 5);
      setSavedProfiles(updated);
      localStorage.setItem('cm_saved_profiles', JSON.stringify(updated));
    } else if (mountedRef.current) {
      // 🚨 AUTO-CRIAÇÃO DE EMERGÊNCIA: Se autenticou mas não tem perfil, cria um agora.
      if (isDev) console.warn('[AUTH_BOOT] Perfil não encontrado. Iniciando criação de emergência...');
      
      try {
        const { data: profileId, error: provisionError } = await supabase.rpc('ensure_profile_for_auth_user');
        if (provisionError) throw provisionError;
        const { data: newProfile, error: createError } = await supabase.from('perfis')
          .select('id').eq('id', profileId).eq('user_id', user.id).single();

        if (createError) throw createError;

        if (newProfile && mountedRef.current) {
          if (isDev) console.log('[AUTH_BOOT] Perfil de emergência criado com sucesso:', newProfile.id);
          setActiveProfileId(newProfile.id);
          localStorage.setItem('cm_session', JSON.stringify({ profileId: newProfile.id, ts: Date.now() }));
          return;
        }
      } catch (err) {
        if (isDev) console.error('[AUTH_BOOT] Falha na auto-criação de perfil:', err);
      }

      if (isDev) console.error('[AUTH_BOOT] Falha na resolução do perfil: Identidade não encontrada ou aguardando Trigger.');
      setActiveProfileId(null);
    }
  }, [isDev]);

  const boot = useCallback(async (force = false) => {
    if (!mountedRef.current) return;
    if (bootInProgress.current && !force) {
      if (isDev) console.log('[AUTH_BOOT] Boot já em progresso, ignorando...');
      return;
    }
    
    bootInProgress.current = true;
    setLoadError(null);
    
    try {
      if (isDev) console.log(`[AUTH_BOOT] Iniciando boot (force=${force})...`);

      const params = new URLSearchParams(window.location.search);
      const isPortalAccess = params.has('portal');
      const hasOAuthCode = params.has('code') && !isPortalAccess;
      
      if (window.location.hash.includes('access_token=') || hasOAuthCode) {
        if (isDev) console.log('[AUTH_BOOT] Detectado token/code na URL, aguardando processamento do Supabase...');
        await new Promise(r => setTimeout(r, 1200));
      }

      if (isDev) console.log('[AUTH_BOOT] Verificando perfis salvos...');
      const saved = localStorage.getItem('cm_saved_profiles');
      if (saved && mountedRef.current) {
        try {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            const valid = parsed.filter((p: any) => p.email?.includes('@'));
            setSavedProfiles(valid);
            if (valid.length > 0 && !localStorage.getItem('cm_session')) {
              setLoginUser(valid[0].email);
            }
          }
        } catch (e) {
          if (isDev) console.warn('[AUTH_BOOT] Erro ao carregar perfis salvos:', e);
        }
      }

      if (isDev) console.log('[AUTH_BOOT] Obtendo sessão sincronizada...');
      const { data: { session }, error: sessionError } = await getSynchronizedSession();

      if (sessionError) {
        if (isDev) console.warn('[AUTH_BOOT] Erro ao obter sessão:', sessionError.message);
        const localProfileId = readLocalProfileId();
        const networkAvailable = typeof navigator === 'undefined' || navigator.onLine;
        if (isDefinitiveAuthSessionError(sessionError) && networkAvailable) {
          await handleLogout();
          return;
        }
        if (localProfileId) {
          setActiveProfileId(localProfileId);
          setLoadError(mapLoginError(sessionError));
          window.dispatchEvent(new Event('cm_auth_paused'));
        }
      }

      const localSession = localStorage.getItem('cm_session');
      const hasSupabaseUser = !!session?.user;

      if (isDev) console.log('[AUTH_BOOT] Status Atual:', { 
        hasSupabaseUser, 
        localSession: !!localSession, 
        userId: session?.user?.id,
        email: session?.user?.email
      });

      if (localSession && hasSupabaseUser && mountedRef.current) {
        try {
          const parsed = JSON.parse(localSession);
          const cachedProfileId = parsed?.profileId;
          const { data: sessionProfile, error: sessionProfileError } = await supabase
            .from('perfis')
            .select('id')
            .eq('user_id', session!.user.id)
            .maybeSingle();

          if (sessionProfileError) throw sessionProfileError;

          if (cachedProfileId && cachedProfileId === sessionProfile?.id) {
            if (isDev) console.log('[AUTH_BOOT] Restaurando sessão local validada:', cachedProfileId);
            setLoadError(null);
            setActiveProfileId(cachedProfileId);
            trackAccess(cachedProfileId);
          } else {
            if (isDev) console.log('[AUTH_BOOT] Sessão local divergente, removendo e resolvendo perfil');
            localStorage.removeItem('cm_session');
            await resolveAndSetProfile(session!.user);
          }
        } catch (error) {
          if (isTransientAuthInfrastructureError(error)) {
            const cachedProfileId = readLocalProfileId();
            if (cachedProfileId) {
              if (isDev) console.warn('[AUTH_BOOT] Rede indisponível. Preservando sessão local:', cachedProfileId);
              setActiveProfileId(cachedProfileId);
              window.dispatchEvent(new Event('cm_auth_paused'));
            }
            setLoadError(mapLoginError(error));
            return;
          }
          const cachedProfileId = readLocalProfileId();
          if (cachedProfileId) {
            // Perfil local continua válido para leitura mesmo quando a consulta
            // de validação falha por uma resposta incompleta do Auth/API.
            setActiveProfileId(cachedProfileId);
            setLoadError(mapLoginError(error));
            window.dispatchEvent(new Event('cm_auth_paused'));
            return;
          }
          await resolveAndSetProfile(session!.user);
        }
      } else if (hasSupabaseUser && mountedRef.current) {
        if (isDev) console.log('[AUTH_BOOT] Usuário autenticado sem sessão local, resolvendo perfil...');
        await resolveAndSetProfile(session!.user);
      } else if (!hasSupabaseUser && mountedRef.current) {
        if (isDev) console.log('[AUTH_BOOT] Nenhum usuário logado no Supabase');
        const localProfileId = readLocalProfileId();
        if (localProfileId) {
          if (isDev) console.log('[AUTH_BOOT] Mantendo sessao local em modo offline/auth pausada:', localProfileId);
          setActiveProfileId(localProfileId);
          window.dispatchEvent(new Event('cm_auth_paused'));
        } else if (localSession) {
          if (isDev) console.log('[AUTH_BOOT] Removendo cm_session órfã');
          localStorage.removeItem('cm_session');
          setActiveProfileId(null);
        } else {
          setActiveProfileId(null);
        }
      }
    } catch (e: any) {
      if (isSupabaseAuthLockError(e) && mountedRef.current) {
        if (isDev) console.warn('[AUTH_BOOT] Outra aba concluiu a sincronização da sessão. Revalidando...');
        setTimeout(() => boot(), 500);
        return;
      }

      console.error('[AUTH_BOOT] Erro crítico no boot:', e);
      if (mountedRef.current) setLoadError(mapLoginError(e));
    } finally {
      if (mountedRef.current) {
        if (isDev) console.log('[AUTH_BOOT] Finalizando estado de boot');
        setBootFinished(true);
      }
      bootInProgress.current = false;
    }
  }, [isDev, resolveAndSetProfile]);

  const scheduleAuthRecovery = useCallback((immediate = false) => {
    if (immediate && authRecoveryTimerRef.current) {
      clearTimeout(authRecoveryTimerRef.current);
      authRecoveryTimerRef.current = null;
    }
    if (authRecoveryTimerRef.current || !mountedRef.current) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    const delays = [0, 1000, 3000, 10000, 30000];
    const delay = immediate ? 0 : delays[Math.min(authRecoveryAttemptRef.current, delays.length - 1)];
    if (!immediate) authRecoveryAttemptRef.current += 1;
    authRecoveryTimerRef.current = setTimeout(() => {
      authRecoveryTimerRef.current = null;
      void boot().catch(() => {
        scheduleAuthRecovery(false);
      });
    }, delay);
  }, [boot]);

  useEffect(() => {
    const retry = () => scheduleAuthRecovery(true);
    const retryWithBackoff = () => scheduleAuthRecovery(false);
    const resetRecovery = () => { authRecoveryAttemptRef.current = 0; };
    window.addEventListener('online', retry);
    window.addEventListener('focus', retryWithBackoff);
    document.addEventListener('visibilitychange', retryWithBackoff);
    window.addEventListener('cm_auth_paused', retryWithBackoff);
    window.addEventListener('cm_auth_restored', resetRecovery);
    return () => {
      window.removeEventListener('online', retry);
      window.removeEventListener('focus', retryWithBackoff);
      document.removeEventListener('visibilitychange', retryWithBackoff);
      window.removeEventListener('cm_auth_paused', retryWithBackoff);
      window.removeEventListener('cm_auth_restored', resetRecovery);
    };
  }, [scheduleAuthRecovery]);

  // Safety Timeout for Boot
  useEffect(() => {
    if (!bootFinished) {
      const timer = setTimeout(() => {
        if (!bootFinished && mountedRef.current) {
          if (isDev) console.warn('[AUTH_BOOT] Timeout de segurança atingido. Forçando bootFinished=true');
          setBootFinished(true);
        }
      }, 15000); // 15 segundos para dar tempo ao boot real
      return () => clearTimeout(timer);
    }
  }, [bootFinished]);

  useEffect(() => {
    if (isDev) console.log('[AUTH] Boot effect running');
    boot();

    const authEventTimers = new Set<ReturnType<typeof setTimeout>>();
    const { data: { subscription } } =
      supabase.auth.onAuthStateChange((event, session) => {
        // Supabase may hold its auth lock while notifying subscribers. Neither
        // boot nor custom DOM event listeners may re-enter it synchronously.
        const explicitLogin = explicitLoginInProgress.current;
        const timer = setTimeout(() => {
        authEventTimers.delete(timer);
        if (!mountedRef.current) return;

        const ev = String(event);

        if (isDev) console.log('[AUTH EVENT]', ev, 'session?', !!session);

        if (ev === 'TOKEN_REFRESH_FAILED') {
          clearWalletVaultSession();
          const localProfileId = readLocalProfileId();
          if (localProfileId) {
            setActiveProfileId(localProfileId);
            window.dispatchEvent(new Event('cm_auth_paused'));
            scheduleAuthRecovery(false);
            return;
          }
          setActiveProfileId(null);
          window.dispatchEvent(new Event('cm_auth_lost'));
          return;
        }

        if (ev === 'SIGNED_OUT') {
          clearWalletVaultSession();
          const localProfileId = readLocalProfileId();
          if (localProfileId) {
            setActiveProfileId(localProfileId);
            window.dispatchEvent(new Event('cm_auth_paused'));
            return;
          }
          setActiveProfileId(null);
          window.dispatchEvent(new Event('cm_auth_lost'));
          return;
        }

        // A renovação do token não reinicializa o aplicativo.
        // SIGNED_IN também ocorre ao refocar a aba: só refazer o boot se
        // ainda não houver um perfil salvo. O login explícito trata trocas de conta.
        if (ev === 'SIGNED_IN' || ev === 'TOKEN_REFRESHED') {
          setLoadError(null);
          if (explicitLogin || explicitLoginInProgress.current) return;
          if (ev === 'SIGNED_IN' && session?.user && !readLocalProfileId()) {
            if (isDev) console.log('[AUTH] Sessão nova; resolvendo perfil...');
            void boot();
          }
          window.dispatchEvent(new Event('cm_auth_restored'));
        }
        }, 0);
        authEventTimers.add(timer);
      });

    return () => {
      subscription.unsubscribe();
      authEventTimers.forEach(timer => clearTimeout(timer));
      authEventTimers.clear();
    };
  }, [boot, isDev, scheduleAuthRecovery]);

  const handleLoginSuccess = (profile: any, showToast: any) => {
    setLoadError(null);
    const profileId = profile.id;
    const profileName = resolveSmartName(profile);
    const profileEmail =
      asString(profile.usuario_email || profile.email || profile.auth_email);
    const contato_whatsapp = asString(profile.contato_whatsapp || profile.support_phone || profile.supportPhone);

    if (!profileEmail || !profileEmail.includes('@')) {
      if (isDev) console.warn('[AUTH] Perfil sem e-mail válido para persistência', profile.id);
      setActiveProfileId(profileId);
      trackAccess(profileId);
      localStorage.setItem('cm_session', JSON.stringify({ profileId, ts: Date.now() }));
      showToast(translate('auth.welcome', { name: profileName }), 'success');
      playNotificationSound();
      window.dispatchEvent(new Event('cm_auth_restored'));
      return;
    }

    setActiveProfileId(profileId);
    trackAccess(profileId);
    
    const updated = [
      { id: profileId, name: profileName, email: profileEmail, contato_whatsapp },
      ...savedProfiles.filter((p) => p.id !== profileId && p.email?.includes('@')),
    ].slice(0, 5);

    setSavedProfiles(updated);

    localStorage.setItem('cm_saved_profiles', JSON.stringify(updated));
    localStorage.setItem('cm_session', JSON.stringify({ profileId, ts: Date.now() }));

    showToast(translate('auth.welcome', { name: profileName }), 'success');
    playNotificationSound();

    window.dispatchEvent(new Event('cm_auth_restored'));
  };

  const submitLogin = async (
    showToast: (msg: string, type?: 'error' | 'success' | 'warning') => void
  ) => {
    if (explicitLoginInProgress.current) return;
    explicitLoginInProgress.current = true;
    setIsLoading(true);
    try {
      const userInput = loginUser.trim();
      const pass = loginPassword.trim();
      
      if (!userInput || !pass) throw new Error(translate('auth.fillEmailPassword'));

      requestBrowserNotificationPermission();

      let emailToLogin = userInput;
      let authPass = pass.length < 6 ? pass.padEnd(6, '0') : pass;

      if (!userInput.includes('@')) {
        throw new Error(translate('auth.loginWithEmail'));
      }

      let authenticatedSession;
      try {
        authenticatedSession = await ensureAuthSession(emailToLogin, authPass);
      } catch (err: any) {
        if (pass !== authPass) {
          try {
            authenticatedSession = await ensureAuthSession(emailToLogin, pass);
            authPass = pass;
          } catch {
            throw err;
          }
        } else {
          throw err;
        }
      }

      const { data: u, error: userError } = await supabase.auth.getUser(authenticatedSession.access_token);
      const uid = u.user?.id;
      if (userError) throw userError;
      if (!uid || uid !== authenticatedSession.user.id) throw new Error(translate('auth.invalidSession'));

      const { data: profile, error: profileError } = await supabase
        .from('perfis')
        .select('*')
        .eq('user_id', uid)
        .maybeSingle();

      if (profileError) throw profileError;
      if (!profile) {
        if (isDev) console.log('[AUTH] Perfil não encontrado no login direto, resolvendo identidade autenticada...');
        await resolveAndSetProfile(u.user);
        return;
      }

      handleLoginSuccess(profile, showToast);
    } catch (err: any) {
      showToast(mapLoginError(err), 'error');
    } finally {
      explicitLoginInProgress.current = false;
      setIsLoading(false);
    }
  };

  const submitTeamLogin = async (
    params: { document: string; phone: string; code: string },
    showToast: (msg: string, type?: 'error' | 'success' | 'warning') => void
  ) => {
    if (explicitLoginInProgress.current) return;
    explicitLoginInProgress.current = true;
    setIsLoading(true);
    try {
      const cleanDoc = onlyDigits(params.document);
      const cleanCode = params.code.trim();
      if (!cleanDoc || !cleanCode) throw new Error(translate('auth.fillAll'));

      const { data: loginData, error: loginError } = await supabase.rpc('resolve_team_login', {
        p_document: cleanDoc,
        p_pin: cleanCode,
      });

      if (loginError) throw loginError;
      if (!loginData) throw new Error(translate('auth.teamInvalid'));

      const authEmail = loginData.auth_email;
      if (!authEmail) throw new Error(translate('auth.noLinkedEmail'));
      const authPass = cleanCode.length < 6 ? cleanCode.padEnd(6, '0') : cleanCode;

      // A senha e a identidade são verificadas pelo Auth, nunca alteradas por uma RPC.
      const { data: signed, error: signError } = await supabase.auth.signInWithPassword({
        email: authEmail, password: authPass,
      });
      if (signError || !signed.user) throw new Error(translate('auth.teamInvalid'));
      const { data: profile, error: profileError } = await supabase.from('perfis')
        .select('*').eq('user_id', signed.user.id).single();
      if (profileError || !profile) throw new Error(translate('auth.invalidSession'));
      handleLoginSuccess(profile, showToast);
    } catch (err: any) {
      showToast(mapLoginError(err), 'error');
      window.dispatchEvent(new Event('cm_auth_lost'));
    } finally {
      explicitLoginInProgress.current = false;
      setIsLoading(false);
    }
  };

  const handleSelectSavedProfile = async (p: SavedProfile, showToast: any) => {
    const { data: s } = await getSynchronizedSession();
    if (s.session && s.session.user.email?.toLowerCase() === p.email.toLowerCase()) {
      setActiveProfileId(p.id);
      trackAccess(p.id);
      localStorage.setItem('cm_session', JSON.stringify({ profileId: p.id, ts: Date.now() }));
      showToast(translate('auth.welcomeBack', { name: p.name }), 'success');
      playNotificationSound();
      window.dispatchEvent(new Event('cm_auth_restored'));
    } else {
      showToast(translate('auth.securitySessionExpired'), 'warning');
      setLoginUser(p.email);
      window.dispatchEvent(new Event('cm_auth_lost'));
    }
  };

  const handleRemoveSavedProfile = (id: string) => {
    const updated = savedProfiles.filter((p) => p.id !== id);
    setSavedProfiles(updated);
    localStorage.setItem('cm_saved_profiles', JSON.stringify(updated));
  };

  const handleGoogleLogin = async () => {
    if (isDev) console.log('[AUTH] Iniciando login Google...');
    localStorage.removeItem('cm_session');
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin,
        queryParams: {
          access_type: 'offline',
          prompt: 'consent',
        },
      },
    });
    if (error) throw error;
  };

  const handlePasswordRecovery = async (email: string) => {
    const redirectOrigin = Capacitor.isNativePlatform() ? getPublicAppOrigin() : window.location.origin;
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${redirectOrigin}/reset-password`,
    });
    if (error) throw error;
  };

  const handlePasswordReset = async (newPassword: string) => {
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) throw error;
  };

  const handleLogout = useCallback(async () => {
    clearWalletVaultSession();
    void nativeRemindersService.setProfile(null);
    window.dispatchEvent(new Event('capitalflow:explicit-logout'));
    void import('../wallet/services/walletOfflineStore').then(store => store.clearWalletOfflineSnapshots()).catch(() => undefined);
    if (isDev) console.log('[AUTH] Executando logout...');
    setLoadError(null);
    setActiveProfileId(null);
    setLoadError(null);
    setBootFinished(true);

    localStorage.removeItem('cm_session');
    endDemoTab();
    localStorage.removeItem('cm_supabase_auth');

    Object.keys(localStorage).forEach((key) => {
      const isSupabaseToken = key.startsWith('sb-') && key.endsWith('-auth-token');
      const isFinancialSnapshot =
        key.startsWith('cm_cache_') ||
        key.startsWith('cm_deleted_contracts_') ||
        key === 'cm_agenda_events' ||
        key === 'cm_sync_state' ||
        key === 'cm_selected_loan_id';

      if (isSupabaseToken || isFinancialSnapshot) {
        localStorage.removeItem(key);
      }
    });

    await supabase.auth.signOut().catch(() => {});
    window.dispatchEvent(new Event('cm_auth_lost'));
    if (isDev) console.log('[AUTH] Logout concluído');
  }, []);

  const reauthenticate = async (password: string) => {
    if (!activeProfileId) throw new Error(translate('auth.noActiveProfile'));

    const profile = savedProfiles.find((p) => p.id === activeProfileId);
    if (!profile?.email) throw new Error(translate('auth.profileEmailMissing'));

    await supabase.auth.signOut().catch(() => {});
    await ensureAuthSession(profile.email, password);
    setLoadError(null);
    window.dispatchEvent(new Event('cm_auth_restored'));
  };

  const clearLoadError = useCallback(() => setLoadError(null), []);

  return {
    activeProfileId,
    setActiveProfileId,
    loginUser,
    setLoginUser,
    loginPassword,
    setLoginPassword,
    savedProfiles,
    submitLogin,
    submitTeamLogin,
    handleLogout,
    handleGoogleLogin,
    handlePasswordRecovery,
    handlePasswordReset,
    reauthenticate,
    handleSelectSavedProfile,
    handleRemoveSavedProfile,
    bootFinished,
    isLoading,
    loadError,
    clearLoadError,
    boot
  };
};

