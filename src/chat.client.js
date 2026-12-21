// Question chat. Inlined into the page by scripts/build.mjs when Settings → chat_enabled is not "no".
// Answers come from /api/chat (api/chat.js). Replies are shown as plain text; only the contact
// email address is turned into a link.
(function () {
  var root = document.getElementById('tso-chat');
  if (!root) return;
  var email = root.getAttribute('data-email') || '';
  var toggle = root.querySelector('.chat-toggle');
  var panel = root.querySelector('.chat-panel');
  var closeBtn = root.querySelector('.chat-close');
  var log = root.querySelector('.chat-log');
  var form = root.querySelector('.chat-form');
  var input = form.querySelector('input');
  var send = form.querySelector('button');
  var history = [];
  var FALLBACK = "Sorry, I can't answer that right now. Please email " + email + ' and the committee will help.';

  function addMessage(text, who) {
    var el = document.createElement('div');
    el.className = 'chat-msg chat-msg-' + who;
    var parts = email ? String(text).split(email) : [String(text)];
    parts.forEach(function (part, i) {
      if (i > 0) {
        var a = document.createElement('a');
        a.href = 'mailto:' + email;
        a.textContent = email;
        el.appendChild(a);
      }
      el.appendChild(document.createTextNode(part));
    });
    log.appendChild(el);
    log.scrollTop = log.scrollHeight;
  }

  function setOpen(open) {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (open) input.focus(); else toggle.focus();
  }

  toggle.addEventListener('click', function () { setOpen(panel.hidden); });
  closeBtn.addEventListener('click', function () { setOpen(false); });
  panel.addEventListener('keydown', function (e) { if (e.key === 'Escape') setOpen(false); });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var question = input.value.trim();
    if (!question || send.disabled) return;
    addMessage(question, 'user');
    input.value = '';
    send.disabled = true;
    send.textContent = '…';
    fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: question, history: history.slice(-6) }),
    })
      .then(function (r) { return r.json().catch(function () { return {}; }); })
      .then(function (data) {
        var reply = data && typeof data.reply === 'string' && data.reply ? data.reply : FALLBACK;
        addMessage(reply, 'bot');
        history.push({ role: 'user', content: question }, { role: 'assistant', content: reply });
      })
      .catch(function () { addMessage(FALLBACK, 'bot'); })
      .then(function () { send.disabled = false; send.textContent = 'Ask'; input.focus(); });
  });
})();
