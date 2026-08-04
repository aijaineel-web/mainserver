export type DocumentCategory =
  | 'air_ticket'
  | 'movie'
  | 'bill_payment'
  | 'birthday_party'
  | 'meeting_notes'
  | 'general';

export type ReminderStatus = 'pending' | 'approved' | 'completed' | 'dismissed';
export type ReminderSource = 'voice' | 'document' | 'meeting' | 'manual';

export interface Project {
  id: string;
  name: string;
  description: string;
  color: string;
  createdAt: string;
}

export interface Reminder {
  id: string;
  title: string;
  description: string;
  dueAt: string;
  projectId: string | null;
  status: ReminderStatus;
  source: ReminderSource;
  category?: DocumentCategory;
  relatedDocumentId?: string;
  relatedMeetingId?: string;
  createdAt: string;
}

export interface DocumentItem {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  contentText: string;
  category: DocumentCategory;
  projectId: string | null;
  dataUrl?: string;
  createdAt: string;
  reminderIds: string[];
}

export interface Meeting {
  id: string;
  title: string;
  projectId: string | null;
  transcript: string;
  summary: string;
  durationSeconds: number;
  status: 'recording' | 'processing' | 'review' | 'completed';
  proposedReminderIds: string[];
  approvedReminderIds: string[];
  createdAt: string;
  endedAt?: string;
}

export interface PendingApproval {
  id: string;
  type: 'reminder' | 'meeting_batch';
  reminderIds: string[];
  meetingId?: string;
  message: string;
  createdAt: string;
}

export interface SageState {
  projects: Project[];
  reminders: Reminder[];
  documents: DocumentItem[];
  meetings: Meeting[];
  pendingApprovals: PendingApproval[];
  wakeWordEnabled: boolean;
}

export type AppView =
  | 'home'
  | 'reminders'
  | 'documents'
  | 'meetings'
  | 'projects'
  | 'project';

export interface ParsedVoiceCommand {
  intent:
    | 'create_reminder'
    | 'create_task'
    | 'record_meeting'
    | 'stop_recording'
    | 'upload_hint'
    | 'list_reminders'
    | 'unknown';
  title?: string;
  dueAt?: string;
  projectName?: string;
  raw: string;
}
