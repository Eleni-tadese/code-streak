import { describe, expect, it } from 'vitest';
import { dueSlot, reminderFor, sendPush } from './push';
import type { TodayView } from './today';
import { readReminderTimes, validPushToken } from './users';

// 20:10 in Addis Ababa (UTC+3) on 14 December 2026.
const AT = new Date('2026-12-14T17:10:00Z');
const user = { timeZone: 'Africa/Addis_Ababa', reminderTimes: ['09:00', '20:00', '22:00'], lastReminder: '' };

describe('phone reminders', () => {
  it('finds the reminder whose time just came, once', () => {
    expect(dueSlot(user, AT)).toBe('2026-12-14 20:00');
    expect(dueSlot({ ...user, lastReminder: '2026-12-14 20:00' }, AT)).toBeNull();
    // 09:00 is long past, 22:00 has not come.
    expect(dueSlot({ ...user, reminderTimes: ['09:00', '22:00'] }, AT)).toBeNull();
  });

  it('reminds only while the goal is open', () => {
    const view = (state: TodayView['state']) => ({ state, message: { title: 't', body: 'b' } }) as TodayView;
    expect(reminderFor(view('open'))).toEqual({ title: 't', body: 'b' });
    expect(reminderFor(view('urgent'))).not.toBeNull();
    expect(reminderFor(view('done'))).toBeNull();
    expect(reminderFor(view('rest'))).toBeNull();
  });

  it('reads the push service answer', async () => {
    const answer = (body: unknown) => (async () => Response.json(body)) as unknown as typeof fetch;
    const token = 'ExponentPushToken[abcdefghijklmnop]';
    expect(await sendPush(token, { title: 't', body: 'b' }, answer({ data: { status: 'ok', id: '1' } }))).toBe('sent');
    expect(
      await sendPush(token, { title: 't', body: 'b' }, answer({ data: { status: 'error', details: { error: 'DeviceNotRegistered' } } })),
    ).toBe('gone');
    const offline = (async () => {
      throw new TypeError('offline');
    }) as unknown as typeof fetch;
    expect(await sendPush(token, { title: 't', body: 'b' }, offline)).toBe('failed');
  });

  it('accepts only clean reminder times and push addresses', () => {
    expect(readReminderTimes(['21:30', '08:00', '21:30'])).toEqual(['08:00', '21:30']);
    expect(readReminderTimes(['25:00'])).toBeNull();
    expect(readReminderTimes(['8:00'])).toBeNull();
    expect(readReminderTimes(Array(7).fill('08:00'))).toBeNull();
    expect(validPushToken('ExponentPushToken[abcdefghijklmnop]')).toBe(true);
    expect(validPushToken('https://evil.example')).toBe(false);
  });
});
