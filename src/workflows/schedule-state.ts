// What the settings page shows about scheduled shortcuts, shared with the
// background scheduler.
import { storage } from 'wxt/utils/storage';
import type { AssistantStatus } from '../agent/conversation.ts';

/** Runtime message from the settings page: run a shortcut now, unattended. */
export const RUN_SHORTCUT = 'eves.runShortcut';

export interface ScheduleState {
  lastRunAt?: number;
  lastStatus?: AssistantStatus;
  lastConversationId?: string;
  running?: boolean;
}

export const scheduleStateItem = storage.defineItem<Record<string, ScheduleState>>(
  'local:scheduleState',
  { fallback: {} },
);
