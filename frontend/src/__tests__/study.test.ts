import { describe, it, expect, beforeEach } from 'vitest';
import { formatClock, getStudyName, parseRoomCode, setStudyName } from '../services/study';

describe('study helpers', () => {
  beforeEach(() => { localStorage.clear(); });

  it('parses 6-char room codes from raw input or full invite URLs', () => {
    expect(parseRoomCode('9je5hu')).toBe('9je5hu');
    expect(parseRoomCode('SHOB55')).toBe('shob55');
    expect(parseRoomCode('  sh-ob55 ')).toBe('shob55');
    expect(parseRoomCode('https://nerdstream.onrender.com/study/9je5hu?invite=1')).toBe('9je5hu');
    expect(parseRoomCode('/study/AbC234')).toBe('abc234');
    expect(parseRoomCode('abc')).toBeNull();
    expect(parseRoomCode('')).toBeNull();
  });

  it('formats elapsed and remaining video clocks', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(56)).toBe('0:56');
    expect(formatClock(1627)).toBe('27:07');
    expect(formatClock(3665)).toBe('1:01:05');
  });

  it('prefers profile name and falls back to saved guest nickname', () => {
    expect(getStudyName('Pinkman')).toBe('Pinkman');
    setStudyName('Alice');
    expect(getStudyName(null)).toBe('Alice');
    expect(getStudyName('Pinkman')).toBe('Pinkman');
  });
});
