import { describe, expect, it } from 'vitest';
import { reminderDate } from './reminders';

describe('reminder date', () => {
  it('schedules at 9am on the previous local calendar day, including month boundaries', () => {
    const reminder = reminderDate('2026-03-01');
    expect([
      reminder.getFullYear(),
      reminder.getMonth() + 1,
      reminder.getDate(),
      reminder.getHours(),
    ]).toEqual([2026, 2, 28, 9]);
  });
});
