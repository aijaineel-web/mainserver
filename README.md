# Sage — Personal Assistant

Voice-first personal assistant that turns speech and documents into organized reminders, tasks, meetings, and project folders.

## Features

- **Wake word “Hi Sage”** — continuous listening (Web Speech API) starts command capture when you say the wake phrase
- **Mic push-to-talk** — tap the mic to dictate reminders and tasks with date/time and project
- **Smart filing** — reminders land in project folders (Personal, Work, Travel, Finance, Entertainment, or auto-created)
- **Document vault** — upload files; Sage classifies air tickets, movies, bill payments, and birthday parties, then files them and drafts reminders for your approval
- **Meeting mode** — start/stop recording; live transcription, summary, extracted tasks/reminders with approval
- **Due date editing** — change due dates on any task or reminder
- **Project folders** — each project shows related documents, events/tasks, meetings, and summaries

## Quick start

```bash
npm install
npm run dev
```

Open the local URL (default `http://localhost:5173`). Allow microphone access for voice features.

```bash
npm test      # NLP / classification unit tests
npm run build # production build
```

## Voice examples

- “Hi Sage, remind me to call Mom tomorrow at 5pm in the Personal project”
- “Hi Sage, record a meeting”
- “Stop the recording”
- “Show my reminders”

## Notes

- Data persists in browser `localStorage`
- Speech recognition works best in Chromium-based browsers (Chrome/Edge)
- For PDFs/images, paste extracted text in the optional field to improve classification
- Document routing: air tickets → Travel, movies → Entertainment, bills → Finance, birthdays → Personal, meetings → Work
