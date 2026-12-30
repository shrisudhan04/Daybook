import { describe, expect, it } from 'vitest';
import { linkStatus } from '../src/utils/linkStatus';

describe('linkStatus', () => {
  it('says up to date only on the device that keeps the file', () => {
    expect(linkStatus({ here: true, matched: '2 min ago' }).text).toBe('Up to date');
    expect(linkStatus({ here: false, matched: '2 min ago' }).text).toBe('Last matched 2 min ago');
    expect(linkStatus({ here: null, matched: '2 min ago' }).text).toBe('');
  });
  it('offers to find a missing file, or says where to when it can’t be found here', () => {
    // The first wording was saved on tables by Onedesk up to 1.30.32.
    const problem = "The Excel file isn't where it was. Use Find on this PC above to link it again.";
    expect(linkStatus({ problem, here: true, canFind: true })).toMatchObject({ text: 'File not found', fix: 'find', more: '' });
    expect(linkStatus({ problem, here: false, canFind: false }).more).toMatch(/on the PC/);
    expect(linkStatus({ fileGone: true, here: true, canFind: true }).fix).toBe('find');
  });
  it('asks to choose a file again that may not be read', () => {
    expect(linkStatus({ problem: 'Choose the Excel file again on the PC to keep it linked.', here: true, canFind: true }).fix).toBe('find');
  });
  it('waits while the file is open in Excel', () => {
    expect(linkStatus({ problem: 'The Excel file is open in Excel on the PC, so changes from Onedesk wait until it is closed.', here: true }).text).toBe('Waiting: close it in Excel');
  });
  it('asks for a Microsoft sign-in where it is needed, not where another device keeps the file', () => {
    expect(linkStatus({ here: true, signedOut: true }).fix).toBe('sign-in');
    expect(linkStatus({ here: false, signedOut: true, matched: 'just now' }).tone).toBe('quiet');
  });
  it('shows any other problem in full', () => {
    expect(linkStatus({ problem: 'The file is locked.', here: true })).toMatchObject({ text: 'Needs attention', more: 'The file is locked.' });
  });
});
