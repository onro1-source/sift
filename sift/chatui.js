// The Claude chat section. The website version of Sift swaps this file for one without chat.
import * as E from './engine.js';
import { drawChart } from './charts.js';
import { createChat, checkKey, explain } from './ai.js';

export function setupChat($, el, current) {
  let apiKey = null, chat = null, spent = 0;
  // Keep the key away from scripts running inside web pages.
  chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
  chrome.storage.local.get('apiKey').then((s) => { apiKey = s.apiKey ?? null; showKeyState(); });

  function showKeyState() { $('keyform').hidden = !!apiKey; $('chatbox').hidden = !apiKey; }
  function resetChat() { chat?.stop(); chat = null; spent = 0; $('log').replaceChildren(); $('cost').textContent = 'Sends what Claude looks up to Anthropic.'; busy(false); }
  function busy(on) { $('send').textContent = on ? 'Stop' : 'Send'; }

  $('keyform').onsubmit = async (e) => {
    e.preventDefault();
    const key = $('key').value.trim();
    if (!key) return;
    $('savekey').disabled = true; $('keyerror').hidden = true;
    try {
      await checkKey(key);
      await chrome.storage.local.set({ apiKey: key });
      apiKey = key; $('key').value = ''; showKeyState(); $('say').focus();
    } catch (err) { $('keyerror').textContent = explain(err); $('keyerror').hidden = false; }
    $('savekey').disabled = false;
  };
  $('forget').onclick = async () => { await chrome.storage.local.remove('apiKey'); apiKey = null; resetChat(); showKeyState(); };
  $('say').onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!chat?.running) $('chatform').requestSubmit(); } };

  // Claude's text may echo words from a web page, so it is only ever added as text, never as HTML.
  function prose(text) {
    const inline = (line) => line.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((t) => (/^\*\*.+\*\*$/.test(t) ? el('b', { textContent: t.slice(2, -2) }) : /^`.+`$/.test(t) ? el('code', { textContent: t.slice(1, -1) }) : t));
    const out = []; let list = null;
    for (const line of text.split('\n')) {
      const item = line.match(/^\s*(?:[-*•]|(\d+)[.)])\s+(.*)$/);
      if (item) {
        const tag = item[1] ? 'OL' : 'UL';
        if (list?.tagName !== tag) { list = el(tag); out.push(list); }
        list.append(el('li', {}, ...inline(item[2])));
      } else if (line.trim()) { list = null; out.push(el('p', {}, ...inline(line.replace(/^#+\s*/, '')))); }
    }
    return out;
  }

  $('chatform').onsubmit = async (e) => {
    e.preventDefault();
    if (chat?.running) { chat.stop(); return; }
    const text = $('say').value.trim();
    if (!text) return;
    $('say').value = '';
    const { ds, found } = current();
    chat ??= createChat(ds, apiKey, E.summaryText(ds, found));
    const mine = chat, steps = el('ul', { className: 'steps' }), figures = el('div'), body = el('div'), status = el('p', { className: 'status', textContent: 'Thinking…' });
    $('log').append(el('div', { className: 'you', textContent: text }), el('div', { className: 'claude' }, steps, figures, body, status));
    status.scrollIntoView({ block: 'nearest' });
    busy(true);
    try {
      const { note } = await mine.send(text, {
        onText: (t) => { body.replaceChildren(...prose(t)); status.hidden = !!t; },
        onStep: (label) => { steps.append(el('li', { textContent: label })); },
        onChart: (r) => { const f = el('div', { className: 'figure' }); figures.append(f); drawChart(f, $('tip'), r, E.headline(r), ds); },
        onCost: (usd) => { if (mine === chat) { spent += usd; $('cost').textContent = `About $${spent < 0.01 ? spent.toFixed(4) : spent.toFixed(2)} so far in this chat.`; } },
      });
      status.textContent = note ?? ''; status.hidden = !note;
    } catch (err) { status.textContent = explain(err); status.hidden = false; }
    if (mine === chat) busy(false);
  };

  return {
    reset: resetChat,
    offer(text) { $('say').value = text; $('chat').scrollIntoView({ block: 'start' }); ($('chatbox').hidden ? $('key') : $('say')).focus(); },
  };
}
