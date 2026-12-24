import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { tablesWorkbook } from '../src/services/excelExport';
import { questionsDocument } from '../src/services/meetingDocument';
import { noteFromPlainText } from '../src/utils/notes';
import { fromDoc, linkedRuns, toDoc } from '../src/utils/questionFormat';
import { findLinks, linkAddress, linkedSpans, linkPlace, linksIn, ownLink, safeHref, settleLinks, withLink } from '../src/utils/textLinks';

const LOCAL = 'https://localhost:8080';

describe('addresses', () => {
  it('makes what you type into an address that opens', () => {
    expect(linkAddress(' onedesk.app/help ')).toBe('https://onedesk.app/help');
    expect(linkAddress(LOCAL)).toBe(LOCAL);
    expect(linkAddress('localhost:8080')).toBe(LOCAL);
    expect(linkAddress('http://server/files')).toBe('http://server/files');
    expect(linkAddress('sam@example.com')).toBe('mailto:sam@example.com');
    for (const bad of ['', 'two words', 'word', 'javascript:alert(1)', 'ftp://x.com', 'https://', 'data:text/html,x']) expect(linkAddress(bad), bad).toBeNull();
  });
  it('opens nothing but web and email addresses', () => {
    expect(safeHref('javascript:alert(1)')).toBeNull();
    expect(safeHref(undefined)).toBeNull();
    expect(safeHref('HTTPS://a.com')).toBe('HTTPS://a.com');
  });
  it('finds addresses in a text, without the punctuation after them', () => {
    const at = (t) => findLinks(t).map((l) => [t.slice(l.from, l.to), l.href]);
    expect(at('See https://a.com/x_(y), www.b.com. (https://c.com/d) and notes.md')).toEqual([
      ['https://a.com/x_(y)', 'https://a.com/x_(y)'],
      ['www.b.com', 'https://www.b.com'],
      ['https://c.com/d', 'https://c.com/d'],
    ]);
    expect(at('me@www.b.com or https://')).toEqual([]);
    expect(ownLink('https://a.com')).toBe('https://a.com');
    expect(ownLink('go https://a.com')).toBeNull();
  });
});

describe('links in a cell', () => {
  it('shows other words for an address, and still opens it', () => {
    const { text, spans } = withLink(LOCAL, [], { from: 0, to: LOCAL.length }, 'student-local', LOCAL);
    expect(text).toBe('student-local');
    expect(spans).toEqual([{ from: 0, to: 13, link: LOCAL }]);
    expect(linksIn(text, spans)).toEqual([{ from: 0, to: 13, href: LOCAL }]);
  });
  it('links some words only, keeps styles, and takes the link off again', () => {
    const bold = [{ from: 0, to: 4, b: true }];
    const on = withLink('Open the app now', bold, { from: 5, to: 12 }, 'Student', LOCAL);
    expect(on.text).toBe('Open Student now');
    expect(linksIn(on.text, on.spans)).toEqual([{ from: 5, to: 12, href: LOCAL }]);
    expect(on.spans[0]).toEqual(bold[0]);
    expect(withLink(on.text, on.spans, { from: 5, to: 12 }, 'Student', null).spans).toEqual(bold);
  });
  it('saves nothing for an address that is its own text', () => {
    expect(withLink('', [], { from: 0, to: 0 }, LOCAL, LOCAL).spans).toEqual([]);
    expect(linkedSpans(LOCAL, [])).toEqual([{ from: 0, to: LOCAL.length, link: LOCAL }]);
  });
  it('leaves what is typed straight after a link out of it', () => {
    const old = [{ from: 0, to: 13, link: LOCAL }];
    expect(settleLinks('student-local is up', [{ from: 0, to: 19, link: LOCAL }], 'student-local', old)).toEqual(old);
    expect(settleLinks('student-lokal', [{ from: 0, to: 13, link: LOCAL }], 'student-local', old)).toEqual(old);
  });
  it('keeps comments typed next to a link out of it', () => {
    const old = [{ from: 0, to: 5, link: LOCAL }];
    const all = (n) => [{ from: 0, to: n, link: LOCAL }]; // what the browser made of it
    expect(settleLinks('68425\njgk;h', all(11), '68425', old)).toEqual(old);
    expect(settleLinks('68425\n', all(6), '68425', old, 6)).toEqual(old);
    expect(settleLinks('684255', all(6), '68425', old, 6)).toEqual(old);
    expect(settleLinks('see 68425', all(9), '68425', old, 4)).toEqual([{ from: 4, to: 9, link: LOCAL }]);
    expect(settleLinks('68x425', all(6), '68425', old, 3)).toEqual(all(6)); // inside it: part of its words
    expect(settleLinks('other', all(5), '68425', old, 5)).toEqual([]); // typed over: no link left
    expect(settleLinks('68425b', [{ from: 0, to: 6, link: LOCAL, b: true }], '68425', old)).toEqual([{ from: 0, to: 5, b: true, link: LOCAL }, { from: 5, to: 6, b: true }]);
    expect(settleLinks('6842', all(4), '68425', old, 4)).toEqual(all(4));
  });
  it('links a word or a line, never the whole cell', () => {
    const at = (text, spans, caret) => { const p = linkPlace(text, spans, caret); return text.slice(p.from, p.to); };
    expect(at('68425\njgk;h', [])).toBe('68425');
    expect(at('Student app', [])).toBe('Student app');
    expect(at('see 68425', [], 9)).toBe('68425');
    expect(linkPlace('see ', [], 4)).toEqual({ from: 4, to: 4 });
    expect(withLink('see ', [], { from: 4, to: 4 }, 'app', LOCAL)).toEqual({ text: 'see app', spans: [{ from: 4, to: 7, link: LOCAL }] });
    expect(at('my app is up', [{ from: 3, to: 6, link: LOCAL }], 6)).toBe('app');
    expect(at('my app is up', [{ from: 3, to: 6, link: LOCAL }])).toBe('app');
  });
  it('goes to Excel as a real link', () => {
    const table = {
      columns: [{ id: 'a', name: 'App', type: 'text' }],
      rows: [
        { id: '1', cells: { a: 'student-local' }, runs: { a: { text: 'student-local', spans: [{ from: 0, to: 13, link: `${LOCAL}/?a=1&b=2` }] } } },
        { id: '2', cells: { a: 'plain' } },
      ],
    };
    const files = unzipSync(tablesWorkbook([{ title: 'T', table }]));
    expect(strFromU8(files['xl/worksheets/sheet1.xml'])).toContain('<hyperlinks><hyperlink ref="A3" r:id="rId1"/></hyperlinks></worksheet>');
    expect(strFromU8(files['xl/worksheets/_rels/sheet1.xml.rels'])).toContain(`Target="${LOCAL}/?a=1&amp;b=2" TargetMode="External"`);
  });
});

describe('links in questions and notes', () => {
  it('keeps a link through the editor', () => {
    const value = { text: 'Open student-local', format: [{ t: 'Open ' }, { t: 'student-local', link: LOCAL }] };
    expect(fromDoc(toDoc(value))).toEqual(value);
    expect(fromDoc(toDoc({ text: 'x', format: [{ t: 'x', link: 'javascript:alert(1)' }] }))).toEqual({ text: 'x', format: null });
  });
  it('links addresses in plain text without saving anything', () => {
    const value = { text: `Is ${LOCAL} up?`, format: null };
    expect(linkedRuns(value)).toEqual([{ t: 'Is ' }, { t: LOCAL, link: LOCAL }, { t: ' up?' }]);
    expect(fromDoc(toDoc(value))).toEqual(value);
  });
  it('writes them in the Word file', async () => {
    const m = { title: 'M', meeting: { questions: [{ id: 'q', order: 0, text: 'student-local', format: [{ t: 'student-local', link: LOCAL }] }] } };
    const files = unzipSync(new Uint8Array(await (await questionsDocument(m)).arrayBuffer()));
    expect(strFromU8(files['word/document.xml'])).toMatch(/<w:hyperlink [^>]*>.*student-local/);
    expect(strFromU8(files['word/_rels/document.xml.rels'])).toContain(LOCAL);
  });
  it('makes a quick note with links', () => {
    expect(noteFromPlainText(`T\n- see ${LOCAL} & <b>`).content).toBe(`<ul><li><p>see <a href="${LOCAL}">${LOCAL}</a> &amp; &lt;b&gt;</p></li></ul>`);
  });
});
