import { v4 as uuid } from 'uuid';
import type {
  DocumentCategory,
  DocumentItem,
  Meeting,
  PendingApproval,
  Project,
  Reminder,
  SageState,
} from '../types';

const STORAGE_KEY = 'sage-assistant-v1';

const PROJECT_COLORS = ['#2D5A4A', '#3D6B5C', '#1E4A5C', '#4A5C2D', '#5C3D2D', '#2D3D5C'];

export function createDefaultProjects(): Project[] {
  const now = new Date().toISOString();
  return [
    {
      id: uuid(),
      name: 'Personal',
      description: 'Everyday life, birthdays, and personal plans',
      color: PROJECT_COLORS[0],
      createdAt: now,
    },
    {
      id: uuid(),
      name: 'Work',
      description: 'Meetings, deadlines, and professional tasks',
      color: PROJECT_COLORS[1],
      createdAt: now,
    },
    {
      id: uuid(),
      name: 'Travel',
      description: 'Flights, itineraries, and trip documents',
      color: PROJECT_COLORS[2],
      createdAt: now,
    },
    {
      id: uuid(),
      name: 'Finance',
      description: 'Bills, payments, and receipts',
      color: PROJECT_COLORS[3],
      createdAt: now,
    },
    {
      id: uuid(),
      name: 'Entertainment',
      description: 'Movies, shows, and leisure plans',
      color: PROJECT_COLORS[4],
      createdAt: now,
    },
  ];
}

export function createInitialState(): SageState {
  const projects = createDefaultProjects();
  return {
    projects,
    reminders: [],
    documents: [],
    meetings: [],
    pendingApprovals: [],
    wakeWordEnabled: true,
  };
}

export function loadState(): SageState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialState();
    const parsed = JSON.parse(raw) as SageState;
    if (!parsed.projects?.length) return createInitialState();
    return {
      ...createInitialState(),
      ...parsed,
      wakeWordEnabled: parsed.wakeWordEnabled ?? true,
    };
  } catch {
    return createInitialState();
  }
}

export function saveState(state: SageState): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export function findOrCreateProject(
  projects: Project[],
  name: string,
): { projects: Project[]; project: Project } {
  const normalized = name.trim().toLowerCase();
  const existing = projects.find((p) => p.name.toLowerCase() === normalized);
  if (existing) return { projects, project: existing };

  const project: Project = {
    id: uuid(),
    name: name.trim(),
    description: `Auto-created for ${name.trim()}`,
    color: PROJECT_COLORS[projects.length % PROJECT_COLORS.length],
    createdAt: new Date().toISOString(),
  };
  return { projects: [...projects, project], project };
}

export function projectForCategory(
  projects: Project[],
  category: DocumentCategory,
): Project | null {
  const map: Record<DocumentCategory, string> = {
    air_ticket: 'Travel',
    movie: 'Entertainment',
    bill_payment: 'Finance',
    birthday_party: 'Personal',
    meeting_notes: 'Work',
    general: 'Personal',
  };
  const target = map[category];
  return projects.find((p) => p.name === target) ?? projects[0] ?? null;
}

export type { Reminder, DocumentItem, Meeting, PendingApproval, Project, SageState };
