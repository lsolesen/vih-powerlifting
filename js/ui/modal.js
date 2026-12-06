let modalRootEl = null;
let onCloseRenderCallback = null;

export function initModalSystem(rootElement, onCloseCallback) {
  modalRootEl = rootElement;
  onCloseRenderCallback = onCloseCallback;
}

export function openGlobalModal(htmlContent, onMount) {
  if (!modalRootEl) modalRootEl = document.getElementById('modal-root');
  if (!modalRootEl) return;

  modalRootEl.innerHTML = `<div class="modal-backdrop" id="global-modal-backdrop">${htmlContent}</div>`;
  const backdrop = document.getElementById('global-modal-backdrop');
  backdrop?.addEventListener('click', (e) => {
    if (e.target === backdrop) closeGlobalModal();
  });
  if (onMount) onMount(modalRootEl);
}

export function closeGlobalModal() {
  if (!modalRootEl) modalRootEl = document.getElementById('modal-root');
  if (modalRootEl) modalRootEl.innerHTML = '';
  if (onCloseRenderCallback) onCloseRenderCallback();
}

export function isModalOpen() {
  if (!modalRootEl) modalRootEl = document.getElementById('modal-root');
  return Boolean(modalRootEl && modalRootEl.children.length > 0);
}
