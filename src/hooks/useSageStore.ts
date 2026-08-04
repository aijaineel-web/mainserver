import { useCallback, useEffect, useMemo, useState } from 'react';
import { v4 as uuid } from 'uuid';
import {
  classifyDocumentText,
  extractTasksFromTranscript,
  summarizeMeeting,
} from '../lib/nlp';
import {
  findOrCreateProject,
  loadState,
  projectForCategory,
  saveState,
  type SageState,
} from '../lib/storage';
import type {
  DocumentItem,
  Meeting,
  PendingApproval,
  Reminder,
} from '../types';

export function useSageStore() {
  const [state, setState] = useState<SageState>(() => loadState());

  useEffect(() => {
    saveState(state);
  }, [state]);

  const update = useCallback((updater: (prev: SageState) => SageState) => {
    setState((prev) => updater(prev));
  }, []);

  const setWakeWordEnabled = useCallback(
    (enabled: boolean) => {
      update((prev) => ({ ...prev, wakeWordEnabled: enabled }));
    },
    [update],
  );

  const createReminder = useCallback(
    (input: {
      title: string;
      description?: string;
      dueAt: string;
      projectName?: string;
      projectId?: string | null;
      source: Reminder['source'];
      category?: Reminder['category'];
      relatedDocumentId?: string;
      relatedMeetingId?: string;
      requiresApproval?: boolean;
    }): { reminder: Reminder; approval: PendingApproval | null } => {
      let projects = state.projects;
      let projectId = input.projectId ?? null;

      if (input.projectName) {
        const result = findOrCreateProject(projects, input.projectName);
        projects = result.projects;
        projectId = result.project.id;
      }

      const created: Reminder = {
        id: uuid(),
        title: input.title,
        description: input.description ?? '',
        dueAt: input.dueAt,
        projectId,
        status: input.requiresApproval === false ? 'approved' : 'pending',
        source: input.source,
        category: input.category,
        relatedDocumentId: input.relatedDocumentId,
        relatedMeetingId: input.relatedMeetingId,
        createdAt: new Date().toISOString(),
      };

      let approval: PendingApproval | null = null;
      if (created.status === 'pending') {
        approval = {
          id: uuid(),
          type: 'reminder',
          reminderIds: [created.id],
          message: `Approve reminder: ${created.title}`,
          createdAt: new Date().toISOString(),
        };
      }

      update((prev) => ({
        ...prev,
        projects,
        reminders: [created, ...prev.reminders],
        pendingApprovals: approval
          ? [approval, ...prev.pendingApprovals]
          : prev.pendingApprovals,
      }));

      return { reminder: created, approval };
    },
    [state.projects, update],
  );

  const updateReminderDueDate = useCallback(
    (id: string, dueAt: string) => {
      update((prev) => ({
        ...prev,
        reminders: prev.reminders.map((r) => (r.id === id ? { ...r, dueAt } : r)),
      }));
    },
    [update],
  );

  const updateReminder = useCallback(
    (id: string, patch: Partial<Reminder>) => {
      update((prev) => ({
        ...prev,
        reminders: prev.reminders.map((r) => (r.id === id ? { ...r, ...patch } : r)),
      }));
    },
    [update],
  );

  const approveReminders = useCallback(
    (reminderIds: string[], approvalId?: string) => {
      update((prev) => ({
        ...prev,
        reminders: prev.reminders.map((r) =>
          reminderIds.includes(r.id) ? { ...r, status: 'approved' } : r,
        ),
        pendingApprovals: prev.pendingApprovals.filter((a) =>
          approvalId ? a.id !== approvalId : !a.reminderIds.every((id) => reminderIds.includes(id)),
        ),
        meetings: prev.meetings.map((m) => {
          const overlap = m.proposedReminderIds.filter((id) => reminderIds.includes(id));
          if (!overlap.length) return m;
          return {
            ...m,
            approvedReminderIds: [...new Set([...m.approvedReminderIds, ...overlap])],
            status: 'completed',
          };
        }),
      }));
    },
    [update],
  );

  const dismissReminders = useCallback(
    (reminderIds: string[], approvalId?: string) => {
      update((prev) => ({
        ...prev,
        reminders: prev.reminders.map((r) =>
          reminderIds.includes(r.id) ? { ...r, status: 'dismissed' } : r,
        ),
        pendingApprovals: prev.pendingApprovals.filter((a) =>
          approvalId ? a.id !== approvalId : true,
        ),
      }));
    },
    [update],
  );

  const addDocument = useCallback(
    async (file: File, textOverride?: string) => {
      const contentText =
        textOverride ??
        (file.type.startsWith('text/') || file.name.endsWith('.txt') || file.name.endsWith('.md')
          ? await file.text()
          : await readFileAsTextFallback(file));

      const dataUrl = await readAsDataUrl(file);
      const classified = classifyDocumentText(file.name, contentText);

      const project = projectForCategory(state.projects, classified.category);
      const docId = uuid();
      const reminderId = uuid();
      const dueAt =
        classified.dueHint ??
        new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

      const reminder: Reminder = {
        id: reminderId,
        title: classified.title,
        description: classified.details,
        dueAt,
        projectId: project?.id ?? null,
        status: 'pending',
        source: 'document',
        category: classified.category,
        relatedDocumentId: docId,
        createdAt: new Date().toISOString(),
      };

      const documentItem: DocumentItem = {
        id: docId,
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        size: file.size,
        contentText,
        category: classified.category,
        projectId: project?.id ?? null,
        dataUrl,
        createdAt: new Date().toISOString(),
        reminderIds: [reminderId],
      };

      const approval: PendingApproval = {
        id: uuid(),
        type: 'reminder',
        reminderIds: [reminderId],
        message: `Document classified as ${classified.category.replace('_', ' ')}. Approve reminder?`,
        createdAt: new Date().toISOString(),
      };

      update((prev) => ({
        ...prev,
        documents: [documentItem, ...prev.documents],
        reminders: [reminder, ...prev.reminders],
        pendingApprovals: [approval, ...prev.pendingApprovals],
      }));

      return { document: documentItem, reminder, classified };
    },
    [state.projects, update],
  );

  const startMeeting = useCallback(
    (projectName?: string): Meeting => {
      let projects = state.projects;
      let projectId: string | null = null;
      if (projectName) {
        const result = findOrCreateProject(projects, projectName);
        projects = result.projects;
        projectId = result.project.id;
      } else {
        projectId = projects.find((p) => p.name === 'Work')?.id ?? null;
      }

      const meeting: Meeting = {
        id: uuid(),
        title: `Meeting — ${new Date().toLocaleString()}`,
        projectId,
        transcript: '',
        summary: '',
        durationSeconds: 0,
        status: 'recording',
        proposedReminderIds: [],
        approvedReminderIds: [],
        createdAt: new Date().toISOString(),
      };

      update((prev) => ({
        ...prev,
        projects,
        meetings: [meeting, ...prev.meetings],
      }));

      return meeting;
    },
    [state.projects, update],
  );

  const appendMeetingTranscript = useCallback(
    (meetingId: string, fullTranscript: string) => {
      update((prev) => ({
        ...prev,
        meetings: prev.meetings.map((m) =>
          m.id === meetingId ? { ...m, transcript: fullTranscript } : m,
        ),
      }));
    },
    [update],
  );

  const finishMeeting = useCallback(
    (meetingId: string, transcript: string, durationSeconds: number) => {
      const summary = summarizeMeeting(transcript);
      const extracted = extractTasksFromTranscript(transcript);
      let proposedIds: string[] = [];

      update((prev) => {
        const meeting = prev.meetings.find((m) => m.id === meetingId);
        if (!meeting) return prev;

        const newReminders: Reminder[] = extracted.map((task) => ({
          id: uuid(),
          title: task.title,
          description: task.description,
          dueAt: task.dueAt,
          projectId: meeting.projectId,
          status: 'pending' as const,
          source: 'meeting' as const,
          relatedMeetingId: meetingId,
          createdAt: new Date().toISOString(),
        }));

        proposedIds = newReminders.map((r) => r.id);

        const approval: PendingApproval = {
          id: uuid(),
          type: 'meeting_batch',
          reminderIds: proposedIds,
          meetingId,
          message: `Meeting finished. Review ${proposedIds.length} proposed task(s)/reminder(s).`,
          createdAt: new Date().toISOString(),
        };

        return {
          ...prev,
          reminders: [...newReminders, ...prev.reminders],
          pendingApprovals: [approval, ...prev.pendingApprovals],
          meetings: prev.meetings.map((m) =>
            m.id === meetingId
              ? {
                  ...m,
                  transcript,
                  summary,
                  durationSeconds,
                  status: 'review',
                  proposedReminderIds: proposedIds,
                  endedAt: new Date().toISOString(),
                }
              : m,
          ),
        };
      });

      return { summary, proposedIds };
    },
    [update],
  );

  const createProject = useCallback(
    (name: string, description = '') => {
      update((prev) => {
        const { projects } = findOrCreateProject(prev.projects, name);
        if (description) {
          return {
            ...prev,
            projects: projects.map((p) =>
              p.name.toLowerCase() === name.toLowerCase()
                ? { ...p, description: description || p.description }
                : p,
            ),
          };
        }
        return { ...prev, projects };
      });
    },
    [update],
  );

  const projectBundles = useMemo(() => {
    return state.projects.map((project) => ({
      project,
      reminders: state.reminders.filter(
        (r) => r.projectId === project.id && r.status !== 'dismissed',
      ),
      documents: state.documents.filter((d) => d.projectId === project.id),
      meetings: state.meetings.filter((m) => m.projectId === project.id),
    }));
  }, [state]);

  const activeMeeting = state.meetings.find((m) => m.status === 'recording') ?? null;

  return {
    state,
    projectBundles,
    activeMeeting,
    setWakeWordEnabled,
    createReminder,
    updateReminderDueDate,
    updateReminder,
    approveReminders,
    dismissReminders,
    addDocument,
    startMeeting,
    appendMeetingTranscript,
    finishMeeting,
    createProject,
  };
}

async function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

async function readFileAsTextFallback(file: File): Promise<string> {
  // Binary docs: use filename as signal; optional small text sniff
  try {
    const slice = file.slice(0, 64_000);
    const text = await slice.text();
    if (text.split('').some((ch) => ch.charCodeAt(0) < 9)) {
      return `File: ${file.name}\nType: ${file.type}\n(Binary document — classified from filename and metadata.)`;
    }
    return `File: ${file.name}\n${text}`;
  } catch {
    return `File: ${file.name}`;
  }
}
