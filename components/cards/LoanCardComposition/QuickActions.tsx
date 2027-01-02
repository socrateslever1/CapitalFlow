import { AppIcon } from '../../../components/icons/AppIcons';
import React from 'react';
import { MessageSquare, FileEdit, Link as LinkIcon, Upload, FileText } from 'lucide-react';

interface QuickActionsProps {
    hasNotes: boolean;
    onMessage: (e: React.MouseEvent) => void;
    onNote: (e: React.MouseEvent) => void;
    onPortalLink: (e: React.MouseEvent) => void;
    onViewDoc: (e: React.MouseEvent, url: string) => void;
    onUploadPromissoria?: (e: React.MouseEvent) => void;
    onUploadDoc: (e: React.MouseEvent) => void;
    onEdit: (e: React.MouseEvent) => void;
    canEdit?: boolean;
    onNavigate: (e: React.MouseEvent) => void;
}

export const QuickActions: React.FC<QuickActionsProps> = ({
    hasNotes,
    onMessage,
    onNote,
    onPortalLink,
    onViewDoc,
    onUploadPromissoria,
    onUploadDoc,
    onEdit,
    canEdit = true,
    onNavigate,
}) => {
    void onViewDoc;
    void onNavigate;

    const buttonClass =
        'min-h-[64px] min-w-0 flex-1 basis-[calc(50%-0.25rem)] sm:basis-[calc(33.333%-0.375rem)] overflow-hidden rounded-lg px-[8px] py-[10px] transition-all flex flex-col items-center justify-center gap-[6px]';
    const labelClass = 'w-full break-words text-center text-[10px] font-black uppercase leading-tight';

    // flex-wrap + flex-1: a última linha cresce e fecha a largura, sem botão órfão com vão ao lado
    return (
        <div className="flex flex-wrap gap-2">
            {canEdit && <button
                onClick={(e) => {
                    e.stopPropagation();
                    onEdit(e);
                }}
                className={`${buttonClass} bg-slate-800 text-slate-400 hover:bg-slate-700 hover:text-white`}
            >
                <AppIcon name="edit" size={22} />
                <span className={labelClass}>Editar</span>
            </button>}

            <button
                onClick={(e) => {
                    e.stopPropagation();
                    onMessage(e);
                }}
                className={`${buttonClass} bg-emerald-600/10 text-emerald-500 hover:bg-emerald-600 hover:text-white`}
            >
                <AppIcon name="whatsapp" size={22} />
                <span className={labelClass}>WhatsApp · Opções</span>
            </button>

            <button
                onClick={(e) => {
                    e.stopPropagation();
                    onPortalLink(e);
                }}
                className={`${buttonClass} bg-blue-600/10 text-blue-500 hover:bg-blue-600 hover:text-white`}
            >
                <AppIcon name="portal" size={22} />
                <span className={labelClass}>Portal</span>
            </button>

            {onUploadPromissoria && (
                <button
                    onClick={(e) => {
                        e.stopPropagation();
                        onUploadPromissoria(e);
                    }}
                    className={`${buttonClass} bg-purple-600/10 text-purple-500 hover:bg-purple-600 hover:text-white`}
                >
                    <AppIcon name="promissory" size={22} />
                    <span className={labelClass}>Promissória</span>
                </button>
            )}

            <button
                onClick={(e) => {
                    e.stopPropagation();
                    onUploadDoc(e);
                }}
                className={`${buttonClass} bg-slate-800 text-slate-400 hover:bg-indigo-600 hover:text-white`}
            >
                <AppIcon name="attach" size={22} />
                <span className={labelClass}>Anexar</span>
            </button>

            <button
                onClick={(e) => {
                    e.stopPropagation();
                    onNote(e);
                }}
                className={`${buttonClass} ${hasNotes
                        ? 'bg-amber-600/20 text-amber-500 hover:bg-amber-600 hover:text-white'
                        : 'bg-slate-800 text-slate-400 hover:bg-slate-700 hover:text-white'
                    }`}
            >
                <AppIcon name="notes" size={22} />
                <span className={labelClass}>Notas {hasNotes && '(1)'}</span>
            </button>
        </div>
    );
};
