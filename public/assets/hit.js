// Anonymous visit counter: tells the server "a page was opened" (and a few landing page actions).
// No cookies, nothing stored in the browser. Admins are not counted.
(function () {
  const params = new URLSearchParams(location.search);
  const send = (e) => {
    const body = JSON.stringify({ e, p: location.pathname, r: document.referrer, u: params.get('utm_source') || params.get('ref') || '' });
    try {
      if (navigator.sendBeacon && navigator.sendBeacon('/api/hit', new Blob([body], { type: 'application/json' }))) return;
    } catch (err) {}
    fetch('/api/hit', { method: 'POST', body, headers: { 'Content-Type': 'application/json' }, keepalive: true, credentials: 'same-origin' }).catch(() => {});
  };
  window.lamsaHit = send;
  send('view');
})();
