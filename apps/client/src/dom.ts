export interface PromptOptions {
  title: string;
  message?: string;
  value?: string;
  placeholder?: string;
  maxLength?: number;
  uppercase?: boolean;
  inputMode?: 'text' | 'numeric';
  confirmLabel: string;
  cancelLabel: string;
  onSubmit: (value: string) => void;
}

/**
 * Phaser has no native text input, and a custom on-screen keyboard would be a
 * lot of code for a 6-character friend code. A small DOM overlay is simpler,
 * accessible, and works the same in the browser and inside Capacitor.
 */
export function domPrompt(options: PromptOptions): () => void {
  const overlay = document.createElement('div');
  overlay.className = 'bp-overlay';

  const card = document.createElement('form');
  card.className = 'bp-card';
  card.noValidate = true;

  const title = document.createElement('h2');
  title.className = 'bp-title';
  title.textContent = options.title;

  card.append(title);

  if (options.message) {
    const message = document.createElement('p');
    message.className = 'bp-message';
    message.textContent = options.message;
    card.append(message);
  }

  const input = document.createElement('input');
  input.className = 'bp-input';
  input.type = 'text';
  input.value = options.value ?? '';
  input.placeholder = options.placeholder ?? '';
  input.maxLength = options.maxLength ?? 32;
  input.autocomplete = 'off';
  input.autocapitalize = options.uppercase ? 'characters' : 'none';
  input.spellcheck = false;
  if (options.inputMode) input.inputMode = options.inputMode;
  if (options.uppercase) {
    input.addEventListener('input', () => {
      const start = input.selectionStart;
      input.value = input.value.toUpperCase();
      if (start !== null) input.setSelectionRange(start, start);
    });
  }
  card.append(input);

  const actions = document.createElement('div');
  actions.className = 'bp-actions';

  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.className = 'bp-btn bp-btn-ghost';
  cancel.textContent = options.cancelLabel;

  const confirm = document.createElement('button');
  confirm.type = 'submit';
  confirm.className = 'bp-btn bp-btn-primary';
  confirm.textContent = options.confirmLabel;

  actions.append(cancel, confirm);
  card.append(actions);
  overlay.append(card);
  document.body.append(overlay);

  const destroy = (): void => {
    overlay.remove();
    document.removeEventListener('keydown', onKeyDown, true);
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      destroy();
    }
  };

  cancel.addEventListener('click', destroy);
  overlay.addEventListener('pointerdown', (event) => {
    if (event.target === overlay) destroy();
  });

  card.addEventListener('submit', (event) => {
    event.preventDefault();
    const value = input.value.trim();
    destroy();
    options.onSubmit(value);
  });

  document.addEventListener('keydown', onKeyDown, true);

  requestAnimationFrame(() => {
    input.focus();
    input.select();
  });

  return destroy;
}
