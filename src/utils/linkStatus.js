/**
 * What the bar above a linked table says, in a few words: { tone: 'ok' | 'warn' | 'quiet', text, fix, more }.
 * `fix` is what puts it right ('find' the file, 'sign-in'), and `more` the whole problem when the short text can't
 * carry it. "Up to date" is only said on the device that keeps the two the same (`here`): elsewhere all that is known
 * is when they last matched.
 */
export function linkStatus({ problem, here, signedOut, fileGone, canFind, matched }) {
  const p = problem || '';
  if (fileGone || /isn't where it was/.test(p))
    return { tone: 'warn', text: 'File not found', fix: 'find', more: canFind ? '' : 'Find it in Onedesk on the PC it is linked on.' };
  if (/Choose the Excel file again/.test(p))
    return { tone: 'warn', text: 'Choose the file again', fix: 'find', more: canFind ? '' : 'Choose it in Onedesk on the PC it is linked on.' };
  if (/is open in Excel on the PC/.test(p)) return { tone: 'warn', text: 'Waiting: close it in Excel', fix: null, more: '' };
  if (/Sign in with Microsoft/.test(p) || (here && signedOut)) return { tone: 'warn', text: 'Sign in needed', fix: 'sign-in', more: '' };
  if (/Sign in with the account/.test(p)) return { tone: 'warn', text: 'No access to the file', fix: 'sign-in', more: p };
  if (p) return { tone: 'warn', text: 'Needs attention', fix: null, more: p };
  if (here === null || here === undefined) return { tone: 'quiet', text: '', fix: null, more: '' };
  if (here) return { tone: 'ok', text: 'Up to date', fix: null, more: '' };
  return { tone: 'quiet', text: matched ? `Last matched ${matched}` : 'Not matched yet', fix: null, more: '' };
}
