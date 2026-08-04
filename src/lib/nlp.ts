import { addDays, addHours, nextDay, setHours, setMinutes, startOfDay } from 'date-fns';
import type { DocumentCategory, ParsedVoiceCommand } from '../types';

const WEEKDAYS: Record<string, number> = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
};

function parseRelativeDate(text: string, now = new Date()): Date | null {
  const lower = text.toLowerCase();

  if (/\btomorrow\b/.test(lower)) {
    return addDays(startOfDay(now), 1);
  }
  if (/\btoday\b/.test(lower)) {
    return startOfDay(now);
  }
  if (/\bnext week\b/.test(lower)) {
    return addDays(startOfDay(now), 7);
  }

  for (const [day, index] of Object.entries(WEEKDAYS)) {
    if (new RegExp(`\\b(next\\s+)?${day}\\b`).test(lower)) {
      return startOfDay(nextDay(now, index as 0 | 1 | 2 | 3 | 4 | 5 | 6));
    }
  }

  const iso = lower.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (iso) {
    return new Date(`${iso[1]}-${iso[2]}-${iso[3]}T09:00:00`);
  }

  const slash = lower.match(/\b(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?\b/);
  if (slash) {
    const month = Number(slash[1]);
    const day = Number(slash[2]);
    let year = slash[3] ? Number(slash[3]) : now.getFullYear();
    if (year < 100) year += 2000;
    return new Date(year, month - 1, day, 9, 0, 0);
  }

  const monthNames =
    /(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?/i;
  const monthMatch = lower.match(monthNames);
  if (monthMatch) {
    const months = [
      'january',
      'february',
      'march',
      'april',
      'may',
      'june',
      'july',
      'august',
      'september',
      'october',
      'november',
      'december',
    ];
    const m = months.indexOf(monthMatch[1]);
    const d = Number(monthMatch[2]);
    const y = monthMatch[3] ? Number(monthMatch[3]) : now.getFullYear();
    return new Date(y, m, d, 9, 0, 0);
  }

  return null;
}

function parseTime(text: string, base: Date): Date {
  const lower = text.toLowerCase();
  const ampm = lower.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/);
  if (ampm) {
    let hours = Number(ampm[1]);
    const minutes = ampm[2] ? Number(ampm[2]) : 0;
    const period = ampm[3];
    if (period === 'pm' && hours < 12) hours += 12;
    if (period === 'am' && hours === 12) hours = 0;
    return setMinutes(setHours(base, hours), minutes);
  }

  const twentyFour = lower.match(/\bat\s+(\d{1,2}):(\d{2})\b/);
  if (twentyFour) {
    return setMinutes(setHours(base, Number(twentyFour[1])), Number(twentyFour[2]));
  }

  if (/\bmorning\b/.test(lower)) return setMinutes(setHours(base, 9), 0);
  if (/\bafternoon\b/.test(lower)) return setMinutes(setHours(base, 14), 0);
  if (/\bevening\b/.test(lower)) return setMinutes(setHours(base, 18), 0);
  if (/\bnight\b/.test(lower)) return setMinutes(setHours(base, 20), 0);

  return setMinutes(setHours(base, 9), 0);
}

export function extractDueDate(text: string, now = new Date()): string {
  const datePart = parseRelativeDate(text, now) ?? addDays(startOfDay(now), 1);
  return parseTime(text, datePart).toISOString();
}

export function extractProjectName(text: string): string | undefined {
  const lower = text.toLowerCase();
  const patterns = [
    /(?:in|to|for|under)\s+(?:the\s+)?([a-z][a-z0-9\s]{1,30}?)\s+(?:project|folder)/i,
    /(?:project|folder)\s+([a-z][a-z0-9\s]{1,30})/i,
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match?.[1]) return match[1].trim();
  }

  const known = ['personal', 'work', 'travel', 'finance', 'entertainment'];
  for (const name of known) {
    if (lower.includes(name)) return name.charAt(0).toUpperCase() + name.slice(1);
  }
  return undefined;
}

function cleanTitle(text: string): string {
  return text
    .replace(/^(hi\s+sage[,!]?\s*)/i, '')
    .replace(/^(please\s+)?(remind me to|remind me|set a reminder to|set a reminder|create a task to|create a task|add a task to|add a task|schedule|set)\s+/i, '')
    .replace(/\b(tomorrow|today|next week|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/gi, '')
    .replace(/\bat\s+\d{1,2}(?::\d{2})?\s*(am|pm)?\b/gi, '')
    .replace(/\bin\s+the\s+\w+\s+(project|folder)\b/gi, '')
    .replace(/\b(project|folder)\s+\w+/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^to\s+/i, '')
    .replace(/^[,.\s]+|[,.\s]+$/g, '');
}

export function parseVoiceCommand(transcript: string): ParsedVoiceCommand {
  const raw = transcript.trim();
  const lower = raw.toLowerCase().replace(/^hi\s+sage[,!]?\s*/, '');

  if (/\b(record|start)\s+(a\s+)?meeting\b/.test(lower) || /\bstart\s+recording\b/.test(lower)) {
    return {
      intent: 'record_meeting',
      projectName: extractProjectName(raw),
      raw,
    };
  }

  if (/\bstop\s+(the\s+)?(recording|meeting)\b/.test(lower) || lower === 'stop') {
    return { intent: 'stop_recording', raw };
  }

  if (/\b(show|list|what are)\s+(my\s+)?(reminders|tasks)\b/.test(lower)) {
    return { intent: 'list_reminders', raw };
  }

  if (/\b(remind|reminder|task|schedule)\b/.test(lower)) {
    const title = cleanTitle(raw) || 'New reminder';
    return {
      intent: /\btask\b/.test(lower) ? 'create_task' : 'create_reminder',
      title: title.charAt(0).toUpperCase() + title.slice(1),
      dueAt: extractDueDate(raw),
      projectName: extractProjectName(raw),
      raw,
    };
  }

  if (lower.length > 8) {
    return {
      intent: 'create_reminder',
      title: cleanTitle(raw) || raw,
      dueAt: extractDueDate(raw),
      projectName: extractProjectName(raw),
      raw,
    };
  }

  return { intent: 'unknown', raw };
}

export function classifyDocumentText(
  name: string,
  content: string,
): { category: DocumentCategory; title: string; dueHint?: string; details: string } {
  const blob = `${name}\n${content}`.toLowerCase();

  if (
    /\b(boarding\s*pass|flight|airline|air\s*ticket|e-?ticket|departure|arrival|pnr|gate)\b/.test(
      blob,
    )
  ) {
    const flight = content.match(/flight\s*([A-Z]{1,3}\s?\d{1,4})/i)?.[1];
    return {
      category: 'air_ticket',
      title: flight ? `Flight ${flight}` : `Flight — ${name.replace(/\.[^.]+$/, '')}`,
      dueHint: extractDueFromDoc(content) ?? undefined,
      details: 'Air ticket detected. Reminder set for departure.',
    };
  }

  if (/\b(movie|cinema|theatre|theater|showtimes?|ticket\s*stub|imax|screening)\b/.test(blob)) {
    const movie = content.match(/(?:movie|film|title)[:\s]+([^\n,.]+)/i)?.[1];
    return {
      category: 'movie',
      title: movie ? `Movie: ${movie.trim()}` : `Movie night — ${name.replace(/\.[^.]+$/, '')}`,
      dueHint: extractDueFromDoc(content) ?? undefined,
      details: 'Movie ticket detected.',
    };
  }

  if (
    /\b(bill|invoice|payment\s*due|amount\s*due|utility|electricity|water\s*bill|credit\s*card|statement)\b/.test(
      blob,
    )
  ) {
    const amount = content.match(/(?:\$|USD|INR|€|£)\s?\d+(?:[.,]\d{2})?/)?.[0];
    return {
      category: 'bill_payment',
      title: amount
        ? `Pay bill ${amount}`
        : `Bill payment — ${name.replace(/\.[^.]+$/, '')}`,
      dueHint: extractDueFromDoc(content) ?? undefined,
      details: 'Bill payment document detected.',
    };
  }

  if (
    /\b(birthday|bday|party\s*invite|invitation|celebrate|turning\s+\d+)\b/.test(blob)
  ) {
    const who = content.match(/(?:for|invite(?:s|d)?)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/)?.[1];
    return {
      category: 'birthday_party',
      title: who ? `${who}'s birthday party` : `Birthday party — ${name.replace(/\.[^.]+$/, '')}`,
      dueHint: extractDueFromDoc(content) ?? undefined,
      details: 'Birthday / party invitation detected.',
    };
  }

  if (/\b(meeting|agenda|minutes|standup|sync)\b/.test(blob)) {
    return {
      category: 'meeting_notes',
      title: `Meeting notes — ${name.replace(/\.[^.]+$/, '')}`,
      details: 'Meeting-related document.',
    };
  }

  return {
    category: 'general',
    title: name.replace(/\.[^.]+$/, ''),
    details: 'General document stored.',
  };
}

function extractDueFromDoc(content: string): string | null {
  try {
    return extractDueDate(content);
  } catch {
    return null;
  }
}

export function summarizeMeeting(transcript: string): string {
  const lines = transcript
    .split(/[.?!]\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 12);

  if (!lines.length) {
    return 'No spoken content was captured during this meeting.';
  }

  const bullets = lines.slice(0, 5).map((l) => `• ${l.endsWith('.') ? l : `${l}.`}`);
  return `Meeting summary:\n${bullets.join('\n')}`;
}

export function extractTasksFromTranscript(transcript: string): Array<{
  title: string;
  dueAt: string;
  description: string;
}> {
  const sentences = transcript
    .split(/(?<=[.?!])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const tasks: Array<{ title: string; dueAt: string; description: string }> = [];
  const action =
    /\b(need to|have to|should|must|remind|follow up|action item|todo|to-do|assign|please|let'?s|we will|i will|i'll)\b/i;

  for (const sentence of sentences) {
    if (!action.test(sentence) && !/\bby\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow)\b/i.test(sentence)) {
      continue;
    }
    const cleaned = sentence
      .replace(/^(okay|so|um|uh|alright|all right)[,.\s]+/i, '')
      .trim();
    if (cleaned.length < 8) continue;
    tasks.push({
      title: cleaned.charAt(0).toUpperCase() + cleaned.slice(1).replace(/[.?!]$/, ''),
      dueAt: extractDueDate(sentence),
      description: `Extracted from meeting: "${sentence}"`,
    });
  }

  if (!tasks.length && transcript.trim().length > 20) {
    tasks.push({
      title: 'Follow up on meeting discussion',
      dueAt: addHours(new Date(), 24).toISOString(),
      description: 'Auto-generated follow-up from meeting transcript.',
    });
  }

  return tasks.slice(0, 8);
}

export function categoryLabel(category: DocumentCategory): string {
  const labels: Record<DocumentCategory, string> = {
    air_ticket: 'Air ticket',
    movie: 'Movie',
    bill_payment: 'Bill payment',
    birthday_party: 'Birthday party',
    meeting_notes: 'Meeting notes',
    general: 'General',
  };
  return labels[category];
}

export function containsWakeWord(text: string): boolean {
  return /\bhi\s+sage\b/i.test(text);
}

export function stripWakeWord(text: string): string {
  return text.replace(/^.*?\bhi\s+sage[,!]?\s*/i, '').trim();
}
