import { describe, expect, it } from 'vitest';
import { viewKind } from '../src/components/documents/FileViewer';

describe('viewKind', () => {
  it('shows what the viewer can draw, and leaves the rest to other apps', () => {
    expect(viewKind({ title: 'Made-up picture.png', fileType: 'image/png' })).toBe('image');
    expect(viewKind({ title: 'Made-up report.pdf', fileType: '' })).toBe('pdf');
    expect(viewKind({ title: 'Made-up letter.docx', fileType: '' })).toBe('word');
    expect(viewKind({ title: 'Old letter.doc', fileType: 'application/msword' })).toBe(null);
    expect(viewKind({ title: 'Made-up sheet.xlsx', fileType: '' })).toBe('sheet');
    expect(viewKind({ title: 'Made-up list.csv', fileType: 'text/csv' })).toBe('csv');
    expect(viewKind({ title: 'Made-up notes.txt', fileType: 'text/plain' })).toBe('text');
    expect(viewKind({ title: 'Clip.mp4', fileType: 'video/mp4' })).toBe('video');
    expect(viewKind({ title: 'Deck.pptx', fileType: '' })).toBe(null);
    expect(viewKind({ title: 'Archive.zip', fileType: 'application/zip' })).toBe(null);
  });
});
