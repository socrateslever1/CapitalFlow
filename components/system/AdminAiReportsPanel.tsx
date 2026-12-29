import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, RefreshCw } from 'lucide-react';
import {
  chatIntegrationService,
  type IntegrationAdminReport,
  type IntegrationAdminReportStatus,
} from '../../services/chatIntegration.service';
import { serverErrorMessage } from '../../i18n';

const STATUS_LABEL: Record<IntegrationAdminReportStatus, string> = {
  OPEN: 'Aberta',
  ACKNOWLEDGED: 'Em análise',
  RESOLVED: 'Resolvida',
  DISMISSED: 'Descartada',
};

const SEVERITY_DOT: Record<IntegrationAdminReport['severity'], string> = {
  CRITICA: 'bg-rose-400',
  ALTA: 'bg-amber-400',
  MEDIA: 'bg-blue-400',
  BAIXA: 'bg-slate-400',
};

export const AdminAiReportsPanel: React.FC = () => {
  const [reports, setReports] = useState<IntegrationAdminReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setReports(await chatIntegrationService.listAdminReports(40));
    } catch (cause) {
      setError(serverErrorMessage(cause, 'Não foi possível carregar ocorrências da IA.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const setStatus = async (reportId: string, status: IntegrationAdminReportStatus) => {
    if (busyId) return;
    setBusyId(reportId);
    setError('');
    try {
      await chatIntegrationService.updateAdminReport(reportId, status);
      await load();
    } catch (cause) {
      setError(serverErrorMessage(cause, 'Não foi possível atualizar a ocorrência.'));
    } finally {
      setBusyId(null);
    }
  };

  const openCount = reports.filter(r => r.status === 'OPEN' || r.status === 'ACKNOWLEDGED').length;

  return (
    <section aria-label="Ocorrências reportadas pela IA" className="rounded-xl border border-slate-800 bg-slate-900 p-4 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-white">Ocorrências reportadas pela IA</h3>
          <p className="text-xs text-slate-400">
            {openCount > 0 ? `${openCount} em aberto para triagem` : 'Nenhuma inconsistência pendente'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
          Atualizar
        </button>
      </div>

      {error && (
        <div role="alert" className="flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-950/20 px-3 py-2 text-xs text-rose-200">
          <AlertTriangle size={14} className="shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {!loading && reports.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-800 px-3 py-4 text-center text-xs text-slate-500">
          Nenhum erro ou inconsistência reportada pelas IAs conectadas até agora.
        </p>
      ) : (
        <div className="divide-y divide-slate-800/80 rounded-lg border border-slate-800 bg-slate-950/50">
          {reports.map(report => (
            <div key={report.id} className="px-3.5 py-3 space-y-2">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`h-1.5 w-1.5 rounded-full ${SEVERITY_DOT[report.severity]}`} aria-hidden="true" />
                    <span className="text-sm font-medium text-slate-100">{report.title}</span>
                    <span className="text-[11px] font-mono text-slate-500">{report.category}</span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-400">{report.description}</p>
                </div>
                <span className="shrink-0 text-[11px] text-slate-400">
                  {STATUS_LABEL[report.status]} · {new Date(report.created_at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
              {report.status !== 'RESOLVED' && report.status !== 'DISMISSED' && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  {report.status === 'OPEN' && (
                    <button
                      type="button"
                      disabled={busyId === report.id}
                      onClick={() => void setStatus(report.id, 'ACKNOWLEDGED')}
                      className="h-7 rounded-md border border-slate-700 bg-slate-900 px-2.5 text-[11px] font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
                    >
                      Assumir análise
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busyId === report.id}
                    onClick={() => void setStatus(report.id, 'RESOLVED')}
                    className="inline-flex h-7 items-center gap-1 rounded-md border border-emerald-700/60 bg-emerald-950/30 px-2.5 text-[11px] font-medium text-emerald-300 hover:bg-emerald-950/60 disabled:opacity-50"
                  >
                    <CheckCircle2 size={12} aria-hidden="true" /> Resolver
                  </button>
                  <button
                    type="button"
                    disabled={busyId === report.id}
                    onClick={() => void setStatus(report.id, 'DISMISSED')}
                    className="h-7 rounded-md px-2.5 text-[11px] font-medium text-slate-400 hover:bg-slate-800 hover:text-slate-200 disabled:opacity-50"
                  >
                    Descartar
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
