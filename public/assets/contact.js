// Lamsa Studio contact details, used by the footer and the Terms and Privacy pages.
// Fill these in once. A field left empty is hidden everywhere.
//   whatsapp: the number with the country code and digits only, e.g. "213555123456"
//   email:    the address customers write to
window.LAMSA_CONTACT = {
  whatsapp: '213559935601',
  email: 'samirsaadi610@gmail.com',
};

(function () {
  const c = window.LAMSA_CONTACT;
  function fill() {
    document.querySelectorAll('[data-contact]').forEach((el) => {
      const kind = el.dataset.contact;
      const value = (c[kind] || '').trim();
      if (!value) { el.hidden = true; return; }
      el.hidden = false;
      if (kind === 'whatsapp') {
        const digits = value.replace(/\D/g, '');
        el.href = 'https://wa.me/' + digits;
        const out = el.querySelector('[data-contact-value]');
        if (out) out.textContent = '+' + digits;
      } else if (kind === 'email') {
        el.href = 'mailto:' + value;
        const out = el.querySelector('[data-contact-value]');
        if (out) out.textContent = value;
      }
    });
    // Hide a contact group when nothing in it is filled in.
    document.querySelectorAll('[data-contact-group]').forEach((g) => {
      g.hidden = !g.querySelector('[data-contact]:not([hidden])');
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fill);
  else fill();
})();
