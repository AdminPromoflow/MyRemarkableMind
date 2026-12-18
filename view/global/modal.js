let previousFocus = null;
const modalStack = [];

function isModalSuspended(element) {
  return modalStack.some(saved => saved.content.contains(element));
}

// Detach, rather than serialize, the parent form so drafts and its listeners survive.
function suspendModal() {
  const d = $('#modal');
  if (!d.open) return;
  const content = document.createDocumentFragment();
  const saved = {content, className:d.className, label:d.getAttribute('aria-label'), scroll:d.scrollTop, focus:document.activeElement, previousFocus};
  while (d.firstChild) content.append(d.firstChild);
  modalStack.push(saved);
}

function openModal(title, html, wide = false) {
  previousFocus = document.activeElement;
  const d = $('#modal');
  d.className = wide ? 'wide' : '';
  d.innerHTML = `<div class="modal-header"><h2>${esc(t(title))}</h2><button class="icon-btn" data-action="close-modal" aria-label="${t('close')}">${icon('close')}</button></div><div class="modal-body">${html}</div>`;
  if (!d.open) d.showModal();
  d.scrollTop = 0;
  d.setAttribute('aria-label', t(title));
  setTimeout(() => $('input:not([type=hidden]),select,textarea', d)?.focus(), 30);
}

function closeModal() {
  const d = $('#modal');
  if (modalStack.length) {
    const saved = modalStack.pop();
    d.replaceChildren(saved.content);
    d.className = saved.className;
    d.setAttribute('aria-label',saved.label);
    previousFocus = saved.previousFocus;
    saved.focus?.focus({preventScroll:true});
    d.scrollTop = saved.scroll;
    return;
  }
  d.close();
  d.innerHTML = '';
  previousFocus?.focus();
}

function formFooter(label = 'save', other = '') {
  return `<div class="form-error" role="alert"></div><div class="form-footer">${other}<button type="button" class="btn ghost" data-action="close-modal">${t('cancel')}</button><button type="submit" class="btn primary">${t(label)}</button></div>`;
}

function confirmAction(message, fn, params = {}) {
  openModal(
    'confirm',
    `<p>${esc(t(message,params))}</p><div class="form-footer">${button('cancel', 'close-modal', 'ghost')}${button('confirm', 'confirm-action', 'primary')}</div>`
  );
  S.confirmAction = fn;
}
