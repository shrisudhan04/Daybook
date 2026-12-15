// The toolbar pop-up: pairing with Onedesk, then the logins for the page that is open.
const $ = (id) => document.getElementById(id);
const ask = (msg) => new Promise((resolve) => chrome.runtime.sendMessage(msg, (out) => resolve(out || { status: 'error' })));

const SAY = {
  offline: 'Onedesk isn’t running on this computer. Open it, then try again.',
  unpaired: 'Pair this add-on again.',
  locked: 'Unlock Passwords in Onedesk, then open this again.',
  none: 'No login is saved in Onedesk for this site.',
};

async function showPair() {
  $('fill').hidden = true;
  $('pair').hidden = false;
  $('code').focus();
}

async function showFill() {
  $('pair').hidden = true;
  $('fill').hidden = false;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const url = tab?.url || '';
  if (!/^https?:/i.test(url)) {
    $('site').textContent = 'Open a website to fill a login on it.';
    return;
  }
  $('site').textContent = new URL(url).hostname;
  $('fill-msg').textContent = 'Asking Onedesk… If Passwords are locked, unlock them in Onedesk.';
  const out = await ask({ type: 'logins', url });
  if (out.status === 'unpaired') return showPair();
  if (out.status !== 'ok') return ($('fill-msg').textContent = SAY[out.status] || out.error || 'Onedesk couldn’t fill this.');
  if (!out.logins?.length) return ($('fill-msg').textContent = SAY.none);
  $('fill-msg').textContent = '';
  $('list').replaceChildren(
    ...out.logins.map((login) => {
      const row = document.createElement('div');
      row.className = 'row';
      row.setAttribute('role', 'listitem');
      const who = document.createElement('div');
      who.className = 'who';
      who.append(Object.assign(document.createElement('b'), { textContent: login.name }), Object.assign(document.createElement('span'), { textContent: login.username || 'No username' }));
      const fill = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Fill' });
      fill.addEventListener('click', () => {
        chrome.tabs.sendMessage(tab.id, { type: 'fill', login }, { frameId: 0 }, (res) => {
          if (chrome.runtime.lastError || !res?.filled) $('fill-msg').textContent = 'No login box found on this page.';
          else window.close();
        });
      });
      row.append(who, fill);
      return row;
    }),
  );
}

$('pair-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const button = e.submitter;
  button.disabled = true;
  $('pair-msg').textContent = '';
  const out = await ask({ type: 'pair', code: $('code').value });
  button.disabled = false;
  if (out.status === 'ok') return showFill();
  $('pair-msg').textContent = SAY[out.status] || out.error || 'That didn’t work.';
});

$('unpair').addEventListener('click', async () => {
  await ask({ type: 'unpair' });
  $('list').replaceChildren();
  showPair();
});

ask({ type: 'status' }).then((s) => (s.paired ? showFill() : showPair()));
