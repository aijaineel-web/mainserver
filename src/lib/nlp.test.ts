import { describe, expect, it } from 'vitest';
import {
  classifyDocumentText,
  containsWakeWord,
  extractTasksFromTranscript,
  parseVoiceCommand,
  stripWakeWord,
} from './nlp';

describe('wake word', () => {
  it('detects hi sage', () => {
    expect(containsWakeWord('Hi Sage remind me')).toBe(true);
    expect(containsWakeWord('hello there')).toBe(false);
  });

  it('strips wake word', () => {
    expect(stripWakeWord('Hi Sage, remind me to call mom')).toBe(
      'remind me to call mom',
    );
  });
});

describe('parseVoiceCommand', () => {
  it('parses reminder with date and project', () => {
    const cmd = parseVoiceCommand(
      'remind me to submit the report tomorrow at 3pm in the Work project',
    );
    expect(cmd.intent).toBe('create_reminder');
    expect(cmd.title?.toLowerCase()).toContain('submit');
    expect(cmd.dueAt).toBeTruthy();
    expect(cmd.projectName).toBe('Work');
  });

  it('parses meeting start', () => {
    const cmd = parseVoiceCommand('Hi Sage, record a meeting');
    expect(cmd.intent).toBe('record_meeting');
  });

  it('parses stop recording', () => {
    expect(parseVoiceCommand('stop the recording').intent).toBe('stop_recording');
  });
});

describe('classifyDocumentText', () => {
  it('classifies air tickets', () => {
    const result = classifyDocumentText(
      'boarding-pass.pdf',
      'Flight AA123 departure Gate B4 boarding pass',
    );
    expect(result.category).toBe('air_ticket');
  });

  it('classifies bills', () => {
    const result = classifyDocumentText(
      'invoice.txt',
      'Electricity bill payment due amount due $120.00',
    );
    expect(result.category).toBe('bill_payment');
  });

  it('classifies birthday parties', () => {
    const result = classifyDocumentText(
      'invite.pdf',
      'You are invited to a birthday party on March 12',
    );
    expect(result.category).toBe('birthday_party');
  });

  it('classifies movies', () => {
    const result = classifyDocumentText(
      'ticket.png',
      'Movie cinema screening IMAX ticket stub',
    );
    expect(result.category).toBe('movie');
  });
});

describe('extractTasksFromTranscript', () => {
  it('finds action items', () => {
    const tasks = extractTasksFromTranscript(
      'We need to finish the deck by Friday. I will follow up with the client tomorrow.',
    );
    expect(tasks.length).toBeGreaterThan(0);
  });
});
