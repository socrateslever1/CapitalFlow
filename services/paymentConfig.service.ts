
import { supabase } from '../lib/supabase';

export const paymentConfigService = {
  /**
   * Busca as configurações do Mercado Pago para um perfil específico
   */
  async getConfig(profileId: string) {
    if (!profileId) return null;
    const { data, error } = await supabase
      .from('perfis_config_mp')
      .select('*')
      .eq('profile_id', profileId)
      .maybeSingle();
    
    if (error) {
      console.error('Erro ao buscar config MP:', error);
      return null;
    }
    return data;
  },

  /**
   * Salva ou atualiza as configurações do Mercado Pago
   */
  async saveConfig(
    profileId: string, 
    accessToken: string, 
    publicKey: string = '', 
    clientId: string = '', 
    clientSecret: string = ''
  ) {
    if (!profileId) throw new Error('ID do perfil não informado.');

    const { error } = await supabase
      .from('perfis_config_mp')
      .upsert({
        profile_id: profileId,
        mp_access_token: accessToken.trim(),
        mp_public_key: publicKey.trim(),
        mp_client_id: clientId.trim(),
        mp_client_secret: clientSecret.trim(),
        updated_at: new Date().toISOString()
      }, { onConflict: 'profile_id' });

    if (error) throw error;
    return true;
  },

  /**
   * Busca configuração Asaas do perfil
   */
  async getAsaasConfig(profileId: string) {
    if (!profileId) return null;
    const { data, error } = await supabase
      .from('perfis_config_asaas')
      .select('*')
      .eq('profile_id', profileId)
      .maybeSingle();
    
    if (error) {
      console.error('Erro ao buscar config Asaas:', error);
      return null;
    }
    return data;
  },

  /**
   * Salva configuração Asaas
   */
  async saveAsaasConfig(profileId: string, apiKey: string) {
    if (!profileId) throw new Error('ID do perfil não informado.');

    const { error } = await supabase
      .from('perfis_config_asaas')
      .upsert({
        profile_id: profileId,
        asaas_api_key: apiKey.trim(),
        updated_at: new Date().toISOString()
      }, { onConflict: 'profile_id' });
    
    if (error) throw error;
    return true;
  },

  async getInfinitePayConfig(profileId: string) {
    if (!profileId) throw new Error('Perfil não informado.');
    const { data, error } = await supabase
      .from('perfis_config_infinitepay')
      .select('*')
      .eq('profile_id', profileId)
      .maybeSingle();

    if (error) throw error;
    return data;
  },

  async disconnectInfinitePayConfig(profileId: string) {
    if (!profileId) throw new Error('Perfil não informado.');
    // A persisted empty tag explicitly disables new checkout; deleting a row would revive the legacy fallback.
    const { data, error } = await supabase.from('perfis_config_infinitepay')
      .upsert({ profile_id: profileId, infinitepay_handle: '', updated_at: new Date().toISOString() }, { onConflict: 'profile_id' })
      .select('infinitepay_handle').single();
    if (error) throw error;
    if (data?.infinitepay_handle !== '') throw new Error('Desconexão não confirmada.');
    return true;
  },

  async saveInfinitePayConfig(profileId: string, handle: string) {
    if (!profileId) throw new Error('ID do perfil nao informado.');
    const normalizedHandle = handle.trim().replace(/^[@$]+/, '');
    if (!normalizedHandle || normalizedHandle.length > 120) throw new Error('InfiniteTag inválida.');

    const { error } = await supabase
      .from('perfis_config_infinitepay')
      .upsert({
        profile_id: profileId,
        infinitepay_handle: normalizedHandle,
        updated_at: new Date().toISOString()
      }, { onConflict: 'profile_id' });

    if (error) throw error;
    return true;
  }
};
