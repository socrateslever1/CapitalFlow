import { Capacitor, registerPlugin } from '@capacitor/core';

export interface SystemCalendarEvent {
  title: string;
  description: string;
  /** Data local do evento no formato YYYY-MM-DD (fim do prazo extra). */
  date: string;
}

interface SystemCalendarPlugin {
  addEvent(options: {
    title: string;
    description: string;
    beginTime: number;
    endTime: number;
  }): Promise<{ opened: boolean }>;
}

const native = registerPlugin<SystemCalendarPlugin>('SystemCalendar');

/** Evento às 9h locais do dia, com 1h de duração — horário de cobrar. */
export function calendarEventTimes(date: string): { beginTime: number; endTime: number } {
  const [year, month, day] = date.split('-').map(Number);
  const begin = new Date(year, (month || 1) - 1, day || 1, 9, 0, 0, 0);
  return { beginTime: begin.getTime(), endTime: begin.getTime() + 60 * 60 * 1000 };
}

function icsEscape(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

function icsDateTime(timestamp: number): string {
  return new Date(timestamp).toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
}

/** Arquivo .ics com lembrete de 1 dia antes e outro na hora do evento. */
export function buildIcsEvent(event: SystemCalendarEvent): string {
  const { beginTime, endTime } = calendarEventTimes(event.date);
  const uid = `capitalflow-prazo-extra-${event.date}-${beginTime}@capitalflow`;
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//CapitalFlow//Prazo extra//PT-BR',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${icsDateTime(Date.now())}`,
    `DTSTART:${icsDateTime(beginTime)}`,
    `DTEND:${icsDateTime(endTime)}`,
    `SUMMARY:${icsEscape(event.title)}`,
    `DESCRIPTION:${icsEscape(event.description)}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${icsEscape(event.title)}`,
    'TRIGGER:-P1D',
    'END:VALARM',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${icsEscape(event.title)}`,
    'TRIGGER:PT0S',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

/**
 * Abre a agenda do sistema com o evento pré-preenchido para o operador
 * confirmar (Android, via Intent ACTION_INSERT, sem permissão de calendário).
 * Na web, baixa um .ics equivalente. Retorna como foi entregue.
 */
export async function addEventToSystemCalendar(
  event: SystemCalendarEvent,
): Promise<'native' | 'ics'> {
  const { beginTime, endTime } = calendarEventTimes(event.date);
  if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') {
    await native.addEvent({
      title: event.title,
      description: event.description,
      beginTime,
      endTime,
    });
    return 'native';
  }
  const blob = new Blob([buildIcsEvent(event)], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `capitalflow-prazo-extra-${event.date}.ics`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'ics';
}
