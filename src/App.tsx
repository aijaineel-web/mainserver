import {
  CalendarClock,
  Check,
  FileText,
  FolderKanban,
  Mic,
  MicOff,
  Pencil,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { format, formatDistanceToNow } from 'date-fns';
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { useSageStore } from './hooks/useSageStore';
import { useVoiceAssistant } from './hooks/useVoiceAssistant';
import { categoryLabel } from './lib/nlp';
import type { AppView, ParsedVoiceCommand, Reminder } from './types';
import './index.css';

function BrandMark() {
  return (
    <div className="brand-mark" aria-hidden>
      <svg viewBox="0 0 24 24" fill="none">
        <path
          d="M12 2c-1 5-5 9-10 10 5 1 9 5 10 10 1-5 5-9 10-10-5-1-9-5-10-10z"
          fill="#8FB9A8"
        />
      </svg>
    </div>
  );
}

function formatDue(iso: string) {
  try {
    return format(new Date(iso), "EEE, MMM d · h:mm a");
  } catch {
    return iso;
  }
}

function toLocalInputValue(iso: string) {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function App() {
  const store = useSageStore();
  const [view, setView] = useState<AppView>('home');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState('Say “Hi Sage” or tap the mic.');
  const [toast, setToast] = useState<string | null>(null);
  const [editingReminder, setEditingReminder] = useState<Reminder | null>(null);
  const [editDue, setEditDue] = useState('');
  const [reminderFilter, setReminderFilter] = useState<'all' | 'pending' | 'approved'>('all');
  const meetingStartedAt = useRef<number | null>(null);
  const [meetingTick, setMeetingTick] = useState(0);
  const voiceApiRef = useRef<{
    startMeetingListening: () => void;
    stopMeetingListening: () => string;
    startPushToTalk: () => void;
  } | null>(null);

  const activeMeeting = store.activeMeeting;
  const activeMeetingIdRef = useRef<string | null>(null);
  useEffect(() => {
    activeMeetingIdRef.current = activeMeeting?.id ?? null;
  }, [activeMeeting?.id]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 4200);
  }, []);

  const stopMeeting = useCallback(() => {
    const meetingId = activeMeetingIdRef.current;
    if (!meetingId) return;
    const transcript = voiceApiRef.current?.stopMeetingListening() ?? '';
    const duration = meetingStartedAt.current
      ? Math.floor((Date.now() - meetingStartedAt.current) / 1000)
      : 0;
    meetingStartedAt.current = null;
    const result = store.finishMeeting(meetingId, transcript, duration);
    setView('meetings');
    showToast(
      `Meeting transcribed. ${result.proposedIds.length} item(s) need your approval.`,
    );
  }, [showToast, store]);

  const handleCommand = useCallback(
    (command: ParsedVoiceCommand, transcript: string) => {
      setStatusMessage(`Heard: “${transcript}”`);

      if (command.intent === 'record_meeting') {
        if (activeMeetingIdRef.current) {
          showToast('A meeting is already being recorded.');
          return;
        }
        store.startMeeting(command.projectName);
        meetingStartedAt.current = Date.now();
        voiceApiRef.current?.startMeetingListening();
        setView('meetings');
        showToast('Meeting started. Tap Stop when finished.');
        return;
      }

      if (command.intent === 'stop_recording') {
        if (!activeMeetingIdRef.current) {
          showToast('No meeting is recording.');
          return;
        }
        stopMeeting();
        return;
      }

      if (command.intent === 'list_reminders') {
        setView('reminders');
        showToast(
          `You have ${store.state.reminders.filter((r) => r.status !== 'dismissed').length} reminders.`,
        );
        return;
      }

      if (command.intent === 'create_reminder' || command.intent === 'create_task') {
        const { reminder } = store.createReminder({
          title: command.title || 'New reminder',
          description: `From voice: “${transcript}”`,
          dueAt: command.dueAt || new Date(Date.now() + 86400000).toISOString(),
          projectName: command.projectName,
          source: 'voice',
          requiresApproval: true,
        });
        setView('reminders');
        showToast(
          `Draft ${command.intent === 'create_task' ? 'task' : 'reminder'} created — approve to confirm.`,
        );
        if (reminder) setStatusMessage(`Created “${reminder.title}”`);
        return;
      }

      showToast('I could not understand that. Try: “remind me to call Mom tomorrow at 5pm”.');
    },
    [showToast, stopMeeting, store],
  );

  const voice = useVoiceAssistant({
    enabled: store.state.wakeWordEnabled && !activeMeeting,
    meetingActive: Boolean(activeMeeting),
    onCommand: handleCommand,
    onMeetingTranscript: (chunk, full) => {
      const id = activeMeetingIdRef.current;
      if (id) store.appendMeetingTranscript(id, full);
      setStatusMessage(`Transcribing: ${chunk.slice(0, 80)}`);
    },
    onWake: () => setStatusMessage('Hi — I am listening.'),
    onStatus: setStatusMessage,
  });

  useEffect(() => {
    voiceApiRef.current = {
      startMeetingListening: voice.startMeetingListening,
      stopMeetingListening: voice.stopMeetingListening,
      startPushToTalk: voice.startPushToTalk,
    };
  }, [voice.startMeetingListening, voice.stopMeetingListening, voice.startPushToTalk]);

  useEffect(() => {
    if (!activeMeeting) return;
    const id = window.setInterval(() => setMeetingTick((t) => t + 1), 1000);
    return () => window.clearInterval(id);
  }, [activeMeeting]);

  const meetingElapsed = useMemo(() => {
    if (!activeMeeting || !meetingStartedAt.current) return '00:00';
    void meetingTick;
    const secs = Math.floor((Date.now() - meetingStartedAt.current) / 1000);
    const m = String(Math.floor(secs / 60)).padStart(2, '0');
    const s = String(secs % 60).padStart(2, '0');
    return `${m}:${s}`;
  }, [activeMeeting, meetingTick]);

  const startMeetingManual = () => {
    if (activeMeeting) return;
    store.startMeeting('Work');
    meetingStartedAt.current = Date.now();
    voice.startMeetingListening();
    setView('meetings');
    showToast('Meeting recording started. Stop when you are done.');
  };
  const openProject = (id: string) => {
    setSelectedProjectId(id);
    setView('project');
  };

  const selectedBundle = store.projectBundles.find(
    (b) => b.project.id === selectedProjectId,
  );

  const reminders = store.state.reminders.filter((r) => {
    if (r.status === 'dismissed') return false;
    if (reminderFilter === 'all') return true;
    return r.status === reminderFilter;
  });

  const pendingCount = store.state.pendingApprovals.length;
  const projectName = (id: string | null) =>
    store.state.projects.find((p) => p.id === id)?.name ?? 'Unassigned';

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <BrandMark />
          <div className="brand-text">
            <span className="brand-name">Sage</span>
            <span className="brand-tag">Voice-first assistant</span>
          </div>
        </div>

        <nav className="nav">
          {(
            [
              ['home', 'Home', CalendarClock],
              ['reminders', 'Reminders', Check],
              ['documents', 'Documents', FileText],
              ['meetings', 'Meetings', Mic],
              ['projects', 'Projects', FolderKanban],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              className={`nav-btn ${view === id || (view === 'project' && id === 'projects') ? 'active' : ''}`}
              onClick={() => setView(id)}
            >
              <Icon />
              {label}
              {id === 'reminders' && pendingCount > 0 ? (
                <span className="badge pending" style={{ marginLeft: 'auto' }}>
                  {pendingCount}
                </span>
              ) : null}
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="toggle-row">
            <span>Wake word “Hi Sage”</span>
            <button
              type="button"
              className={`switch ${store.state.wakeWordEnabled ? 'on' : ''}`}
              aria-pressed={store.state.wakeWordEnabled}
              onClick={() => store.setWakeWordEnabled(!store.state.wakeWordEnabled)}
            >
              <span className="switch-knob" />
            </button>
          </div>
          <div className="status-chip">
            <span
              className={`status-dot ${voice.isMicActive || activeMeeting ? 'live' : ''}`}
            />
            {activeMeeting
              ? 'Recording meeting'
              : voice.mode === 'wake'
                ? 'Listening for wake word'
                : voice.mode === 'command'
                  ? 'Listening for command'
                  : voice.supported
                    ? 'Mic idle'
                    : 'Speech unsupported'}
          </div>
        </div>
      </aside>

      <main className="main">
        <div className="topbar">
          <div>
            <h1 className="page-title">
              {view === 'home' && 'Today with Sage'}
              {view === 'reminders' && 'Reminders & tasks'}
              {view === 'documents' && 'Documents'}
              {view === 'meetings' && 'Meetings'}
              {view === 'projects' && 'Project folders'}
              {view === 'project' && (selectedBundle?.project.name ?? 'Project')}
            </h1>
            <p className="page-sub">{statusMessage}</p>
            {voice.lastHeard ? (
              <p className="heard">Last heard: “{voice.lastHeard}”</p>
            ) : null}
          </div>

          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            {activeMeeting ? (
              <button type="button" className="mic-fab stop" onClick={stopMeeting} title="Stop recording">
                <Square size={22} fill="currentColor" />
              </button>
            ) : (
              <button
                type="button"
                className={`mic-fab ${voice.mode === 'command' ? 'listening' : ''}`}
                onClick={() => voice.startPushToTalk()}
                title="Tap to speak"
              >
                {voice.supported ? <Mic size={22} /> : <MicOff size={22} />}
              </button>
            )}
          </div>
        </div>

        {activeMeeting ? (
          <div className="meeting-banner">
            <div>
              <strong>Recording meeting</strong>
              <div className="item-meta">
                {meetingElapsed} · Stop when finished — Sage will transcribe and propose tasks
              </div>
            </div>
            <button type="button" className="btn btn-danger" onClick={stopMeeting}>
              <Square size={16} /> Stop recording
            </button>
          </div>
        ) : null}

        {view === 'home' && (
          <>
            <section className="hero-panel">
              <h2 className="hero-brand">Sage</h2>
              <p className="hero-line">
                Speak naturally. Sage captures reminders, files documents into projects, and
                turns meetings into approved tasks.
              </p>
              <div className="hero-actions">
                <button type="button" className="btn btn-primary" onClick={() => voice.startPushToTalk()}>
                  <Mic size={18} /> Talk to Sage
                </button>
                <button type="button" className="btn btn-secondary" onClick={startMeetingManual}>
                  Record a meeting
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => setView('documents')}>
                  <Upload size={18} /> Upload document
                </button>
              </div>
            </section>

            <div className="grid-stats">
              <div className="stat">
                <div className="stat-label">Reminders</div>
                <div className="stat-value">
                  {store.state.reminders.filter((r) => r.status !== 'dismissed').length}
                </div>
              </div>
              <div className="stat">
                <div className="stat-label">Awaiting approval</div>
                <div className="stat-value">{pendingCount}</div>
              </div>
              <div className="stat">
                <div className="stat-label">Documents</div>
                <div className="stat-value">{store.state.documents.length}</div>
              </div>
              <div className="stat">
                <div className="stat-label">Meetings</div>
                <div className="stat-value">{store.state.meetings.length}</div>
              </div>
            </div>

            <ApprovalsPanel
              store={store}
              projectName={projectName}
              onEdit={(r) => {
                setEditingReminder(r);
                setEditDue(toLocalInputValue(r.dueAt));
              }}
            />

            <section className="section">
              <div className="section-head">
                <h2 className="section-title">Upcoming</h2>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setView('reminders')}>
                  View all
                </button>
              </div>
              <ReminderList
                reminders={store.state.reminders
                  .filter((r) => r.status === 'approved' || r.status === 'pending')
                  .slice(0, 5)}
                projectName={projectName}
                onEdit={(r) => {
                  setEditingReminder(r);
                  setEditDue(toLocalInputValue(r.dueAt));
                }}
                onApprove={(id) => store.approveReminders([id])}
                onDismiss={(id) => store.dismissReminders([id])}
              />
            </section>
          </>
        )}

        {view === 'reminders' && (
          <section className="section">
            <div className="tabs">
              {(['all', 'pending', 'approved'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  className={`tab ${reminderFilter === tab ? 'active' : ''}`}
                  onClick={() => setReminderFilter(tab)}
                >
                  {tab}
                </button>
              ))}
            </div>
            <ApprovalsPanel
              store={store}
              projectName={projectName}
              onEdit={(r) => {
                setEditingReminder(r);
                setEditDue(toLocalInputValue(r.dueAt));
              }}
            />
            <ReminderList
              reminders={reminders}
              projectName={projectName}
              onEdit={(r) => {
                setEditingReminder(r);
                setEditDue(toLocalInputValue(r.dueAt));
              }}
              onApprove={(id) => store.approveReminders([id])}
              onDismiss={(id) => store.dismissReminders([id])}
            />
          </section>
        )}

        {view === 'documents' && (
          <DocumentsView
            documents={store.state.documents}
            projectName={projectName}
            onUpload={async (file, text) => {
              const result = await store.addDocument(file, text);
              showToast(
          `Stored as ${categoryLabel(result.classified.category)} → ${projectName(result.document.projectId)}`,
        );
              setView('reminders');
            }}
          />
        )}

        {view === 'meetings' && (
          <MeetingsView
            meetings={store.state.meetings}
            reminders={store.state.reminders}
            projectName={projectName}
            onStart={startMeetingManual}
            onApprove={(ids, approvalId) => store.approveReminders(ids, approvalId)}
            onDismiss={(ids, approvalId) => store.dismissReminders(ids, approvalId)}
            onEdit={(r) => {
              setEditingReminder(r);
              setEditDue(toLocalInputValue(r.dueAt));
            }}
            approvals={store.state.pendingApprovals}
          />
        )}

        {view === 'projects' && (
          <section className="section">
            <div className="section-head">
              <h2 className="section-title">Your folders</h2>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  const name = window.prompt('New project name');
                  if (name?.trim()) store.createProject(name.trim());
                }}
              >
                New project
              </button>
            </div>
            <div className="projects-grid">
              {store.projectBundles.map(({ project, reminders: rs, documents, meetings }) => (
                <button
                  key={project.id}
                  type="button"
                  className="project-tile"
                  onClick={() => openProject(project.id)}
                >
                  <div className="project-swatch" style={{ background: project.color }} />
                  <h3 className="project-name">{project.name}</h3>
                  <p className="project-desc">{project.description}</p>
                  <div className="project-counts">
                    <span>{rs.length} tasks</span>
                    <span>·</span>
                    <span>{documents.length} docs</span>
                    <span>·</span>
                    <span>{meetings.length} meetings</span>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {view === 'project' && selectedBundle && (
          <ProjectDetail
            bundle={selectedBundle}
            onEdit={(r) => {
              setEditingReminder(r);
              setEditDue(toLocalInputValue(r.dueAt));
            }}
            onApprove={(id) => store.approveReminders([id])}
            onDismiss={(id) => store.dismissReminders([id])}
            onBack={() => setView('projects')}
          />
        )}
      </main>

      {editingReminder && (
        <div className="modal-backdrop" onClick={() => setEditingReminder(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>Change due date</h2>
            <p>{editingReminder.title}</p>
            <div className="field">
              <label htmlFor="due">Due date & time</label>
              <input
                id="due"
                type="datetime-local"
                value={editDue}
                onChange={(e) => setEditDue(e.target.value)}
              />
            </div>
            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setEditingReminder(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  store.updateReminderDueDate(editingReminder.id, new Date(editDue).toISOString());
                  setEditingReminder(null);
                  showToast('Due date updated.');
                }}
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {toast ? (
        <div className="toast">
          <strong>Sage</strong>
          {toast}
        </div>
      ) : null}
    </div>
  );
}

function ApprovalsPanel({
  store,
  projectName,
  onEdit,
}: {
  store: ReturnType<typeof useSageStore>;
  projectName: (id: string | null) => string;
  onEdit: (r: Reminder) => void;
}) {
  if (!store.state.pendingApprovals.length) return null;
  return (
    <section className="section">
      <div className="section-head">
        <h2 className="section-title">Needs your approval</h2>
      </div>
      <div className="list">
        {store.state.pendingApprovals.map((approval) => {
          const items = store.state.reminders.filter((r) =>
            approval.reminderIds.includes(r.id),
          );
          return (
            <div key={approval.id} className="item-row">
              <div>
                <p className="item-title">{approval.message}</p>
                {items.map((r) => (
                  <p key={r.id} className="item-meta">
                    {r.title} · {formatDue(r.dueAt)} · {projectName(r.projectId)}
                  </p>
                ))}
              </div>
              <div className="row-actions">
                {items.length === 1 ? (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => onEdit(items[0])}>
                    <Pencil size={14} /> Due date
                  </button>
                ) : null}
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => store.dismissReminders(approval.reminderIds, approval.id)}
                >
                  <X size={14} /> Dismiss
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => store.approveReminders(approval.reminderIds, approval.id)}
                >
                  <Check size={14} /> Approve
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function ReminderList({
  reminders,
  projectName,
  onEdit,
  onApprove,
  onDismiss,
}: {
  reminders: Reminder[];
  projectName: (id: string | null) => string;
  onEdit: (r: Reminder) => void;
  onApprove: (id: string) => void;
  onDismiss: (id: string) => void;
}) {
  if (!reminders.length) {
    return (
      <div className="empty">
        No reminders yet. Say “Hi Sage, remind me to submit the report tomorrow at 3pm in the Work
        project.”
      </div>
    );
  }

  return (
    <div className="list">
      {reminders.map((r) => (
        <div key={r.id} className="item-row">
          <div>
            <p className="item-title">{r.title}</p>
            <p className="item-meta">
              {formatDue(r.dueAt)} · {projectName(r.projectId)} · {r.source}
              {r.category ? ` · ${categoryLabel(r.category)}` : ''}
            </p>
            {r.description ? <p className="item-meta">{r.description}</p> : null}
            <div style={{ marginTop: 8 }}>
              <span className={`badge ${r.status}`}>{r.status}</span>
            </div>
          </div>
          <div className="row-actions">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onEdit(r)}>
              <Pencil size={14} /> Due date
            </button>
            {r.status === 'pending' ? (
              <>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => onDismiss(r.id)}>
                  <Trash2 size={14} />
                </button>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => onApprove(r.id)}>
                  <Check size={14} /> Approve
                </button>
              </>
            ) : null}
          </div>
        </div>
      ))}
    </div>
  );
}

function DocumentsView({
  documents,
  projectName,
  onUpload,
}: {
  documents: ReturnType<typeof useSageStore>['state']['documents'];
  projectName: (id: string | null) => string;
  onUpload: (file: File, text?: string) => Promise<void>;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [previewText, setPreviewText] = useState('');
  const [busy, setBusy] = useState(false);

  const handleFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    try {
      await onUpload(files[0], previewText.trim() || undefined);
      setPreviewText('');
    } finally {
      setBusy(false);
    }
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDrag(false);
    void handleFiles(e.dataTransfer.files);
  };

  return (
    <section className="section">
      <div
        className={`upload-zone ${drag ? 'drag' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={onDrop}
        onClick={() => inputRef.current?.click()}
      >
        <Upload size={28} />
        <div>
          <strong>Drop a document</strong> or click to upload
        </div>
        <div style={{ fontSize: '0.85rem' }}>
          Sage classifies air tickets, movies, bills, and birthday invites — then files them into
          the right project.
        </div>
        <input
          ref={inputRef}
          type="file"
          hidden
          onChange={(e) => void handleFiles(e.target.files)}
        />
      </div>

      <div className="field" style={{ marginTop: 16 }}>
        <label htmlFor="doc-text">Optional document text (helps classification for PDFs/images)</label>
        <textarea
          id="doc-text"
          rows={4}
          placeholder="Paste ticket text, invoice details, or invitation wording…"
          value={previewText}
          onChange={(e) => setPreviewText(e.target.value)}
          onClick={(e) => e.stopPropagation()}
        />
      </div>

      {busy ? <p className="item-meta">Classifying and filing…</p> : null}

      <div className="section-head" style={{ marginTop: 24 }}>
        <h2 className="section-title">Stored documents</h2>
      </div>
      {!documents.length ? (
        <div className="empty">No documents yet.</div>
      ) : (
        <div className="list">
          {documents.map((doc) => (
            <div key={doc.id} className="item-row">
              <div>
                <p className="item-title">{doc.name}</p>
                <p className="item-meta">
                  {categoryLabel(doc.category)} · {projectName(doc.projectId)} ·{' '}
                  {formatDistanceToNow(new Date(doc.createdAt), { addSuffix: true })}
                </p>
              </div>
              <span className="badge">{categoryLabel(doc.category)}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function MeetingsView({
  meetings,
  reminders,
  projectName,
  onStart,
  onApprove,
  onDismiss,
  onEdit,
  approvals,
}: {
  meetings: ReturnType<typeof useSageStore>['state']['meetings'];
  reminders: Reminder[];
  projectName: (id: string | null) => string;
  onStart: () => void;
  onApprove: (ids: string[], approvalId?: string) => void;
  onDismiss: (ids: string[], approvalId?: string) => void;
  onEdit: (r: Reminder) => void;
  approvals: ReturnType<typeof useSageStore>['state']['pendingApprovals'];
}) {
  return (
    <section className="section">
      <div className="section-head">
        <h2 className="section-title">Meeting recordings</h2>
        <button type="button" className="btn btn-primary btn-sm" onClick={onStart}>
          <Mic size={14} /> Record meeting
        </button>
      </div>

      {!meetings.length ? (
        <div className="empty">
          Say “Hi Sage, record a meeting” or tap Record. A Stop button appears while recording.
        </div>
      ) : (
        <div className="list">
          {meetings.map((m) => {
            const proposed = reminders.filter((r) => m.proposedReminderIds.includes(r.id));
            const approval = approvals.find((a) => a.meetingId === m.id);
            return (
              <div key={m.id} className="detail-block" style={{ marginBottom: 12 }}>
                <div className="section-head">
                  <div>
                    <h3 style={{ margin: 0 }}>{m.title}</h3>
                    <p className="item-meta">
                      {projectName(m.projectId)} · {m.status}
                      {m.durationSeconds
                        ? ` · ${Math.floor(m.durationSeconds / 60)}m ${m.durationSeconds % 60}s`
                        : ''}
                    </p>
                  </div>
                  <span className={`badge ${m.status === 'review' ? 'pending' : 'approved'}`}>
                    {m.status}
                  </span>
                </div>

                {m.summary ? (
                  <div style={{ marginBottom: 12 }}>
                    <strong>Summary</strong>
                    <div className="transcript-box" style={{ marginTop: 8 }}>
                      {m.summary}
                    </div>
                  </div>
                ) : null}

                {m.transcript ? (
                  <div style={{ marginBottom: 12 }}>
                    <strong>Transcript</strong>
                    <div className="transcript-box" style={{ marginTop: 8 }}>
                      {m.transcript}
                    </div>
                  </div>
                ) : null}

                {proposed.length ? (
                  <div>
                    <strong>Proposed tasks & reminders</strong>
                    <div className="list" style={{ marginTop: 10 }}>
                      {proposed.map((r) => (
                        <div key={r.id} className="item-row">
                          <div>
                            <p className="item-title">{r.title}</p>
                            <p className="item-meta">{formatDue(r.dueAt)}</p>
                          </div>
                          <div className="row-actions">
                            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onEdit(r)}>
                              <Pencil size={14} /> Due date
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                    {approval ? (
                      <div className="row-actions" style={{ marginTop: 12 }}>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => onDismiss(approval.reminderIds, approval.id)}
                        >
                          Dismiss all
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => onApprove(approval.reminderIds, approval.id)}
                        >
                          Approve all
                        </button>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

function ProjectDetail({
  bundle,
  onEdit,
  onApprove,
  onDismiss,
  onBack,
}: {
  bundle: ReturnType<typeof useSageStore>['projectBundles'][number];
  onEdit: (r: Reminder) => void;
  onApprove: (id: string) => void;
  onDismiss: (id: string) => void;
  onBack: () => void;
}) {
  const { project, reminders, documents, meetings } = bundle;
  return (
    <div>
      <button type="button" className="btn btn-ghost btn-sm" onClick={onBack} style={{ marginBottom: 16 }}>
        ← All projects
      </button>
      <div className="detail-block" style={{ marginBottom: 20 }}>
        <div className="project-swatch" style={{ background: project.color, width: 48 }} />
        <h2 className="page-title" style={{ fontSize: '2rem' }}>
          {project.name}
        </h2>
        <p className="page-sub">{project.description}</p>
      </div>

      <div className="split-two">
        <section className="section">
          <h2 className="section-title">Tasks & reminders</h2>
          <ReminderList
            reminders={reminders}
            projectName={() => project.name}
            onEdit={onEdit}
            onApprove={onApprove}
            onDismiss={onDismiss}
          />
        </section>
        <div>
          <section className="section">
            <h2 className="section-title">Documents</h2>
            {!documents.length ? (
              <div className="empty">No documents in this folder.</div>
            ) : (
              <div className="list">
                {documents.map((d) => (
                  <div key={d.id} className="item-row">
                    <div>
                      <p className="item-title">{d.name}</p>
                      <p className="item-meta">{categoryLabel(d.category)}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
          <section className="section">
            <h2 className="section-title">Meetings & summaries</h2>
            {!meetings.length ? (
              <div className="empty">No meetings yet.</div>
            ) : (
              <div className="list">
                {meetings.map((m) => (
                  <div key={m.id} className="detail-block">
                    <h3>{m.title}</h3>
                    <div className="transcript-box">{m.summary || 'No summary yet.'}</div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
