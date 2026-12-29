// Whether a task joins its chat's tab group or makes a new one.
import { describe, expect, it } from 'vitest';
import { groupToJoin } from '../../../src/browser/agent-tabs.ts';

const NO_GROUP = -1;
const saved = { groupId: 7, title: 'Book it', color: 'blue' as const };
const live = { id: 7, windowId: 1 };

describe('the tab group a task works in', () => {
  it('is the one its chat has', () => {
    expect(groupToJoin(saved, live, { windowId: 1, groupId: NO_GROUP })).toEqual({
      groupId: 7,
      moveTab: true,
    });
  });

  it('is a new one when the chat has none, or the task belongs to no chat', () => {
    expect(groupToJoin(null, undefined, { windowId: 1, groupId: NO_GROUP })).toBeNull();
  });

  it('is a new one when Chrome no longer has the group', () => {
    expect(groupToJoin(saved, undefined, { windowId: 1, groupId: NO_GROUP })).toBeNull();
  });

  it('is a new one when the group is in another window than the tab', () => {
    expect(groupToJoin(saved, live, { windowId: 2, groupId: NO_GROUP })).toBeNull();
  });

  it('is left as it is when the tab is already in it', () => {
    expect(groupToJoin(saved, live, { windowId: 1, groupId: 7 })).toEqual({
      groupId: 7,
      moveTab: false,
    });
  });

  it('takes the tab out of any other group', () => {
    expect(groupToJoin(saved, live, { windowId: 1, groupId: 9 })).toEqual({
      groupId: 7,
      moveTab: true,
    });
    expect(groupToJoin(null, undefined, { windowId: 1, groupId: 9 })).toBeNull();
  });
});
