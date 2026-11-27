export type Replies = Record<string, string>;

export interface ConsoleOptions {
  replies: Replies;
  /** Optional dynamic replies computed when a command runs. */
  dynamicReplies?: Record<string, () => string>;
  /** Commands that navigate instead of (or after) printing a reply. */
  actions?: Record<string, () => void>;
}

/**
 * A REPL-style DevTools console easter egg. Each submitted command echoes as an
 * input line followed by its reply; `clear` removes history. Supports ArrowUp /
 * ArrowDown command history, Tab completion, and optional quick-command buttons.
 */
export function createConsole(
  form: HTMLFormElement,
  { replies, dynamicReplies = {}, actions = {} }: ConsoleOptions,
): void {
  const input = form.querySelector('input');
  const container = form.parentElement;
  const log = container?.querySelector<HTMLElement>('[data-console-log]');
  if (!input || !log) return;

  const history: string[] = [];
  let historyIndex = 0;

  const allCommands = () => [
    ...new Set([...Object.keys(replies), ...Object.keys(dynamicReplies), 'clear']),
  ];

  const execute = (raw: string) => {
    const command = raw.trim();
    input.value = '';
    if (!command) return;

    history.push(command);
    historyIndex = history.length;

    if (command === 'clear') {
      log.replaceChildren();
      return;
    }

    const line = document.createElement('div');
    line.className = 'console-in';
    line.textContent = command;

    const reply = document.createElement('div');
    reply.className = 'console-out';

    const hasDynamic = Object.hasOwn(dynamicReplies, command) && typeof dynamicReplies[command] === 'function';
    const hasStatic = Object.hasOwn(replies, command);

    if (hasDynamic) {
      reply.textContent = dynamicReplies[command]();
    } else if (hasStatic) {
      reply.textContent = replies[command];
    } else {
      reply.textContent = `Uncaught ReferenceError: ${command} is not defined. Try "help".`;
      reply.classList.add('is-error');
    }

    log.append(line, reply);
    const action = Object.hasOwn(actions, command) ? actions[command] : undefined;
    if (typeof action === 'function') action();
  };

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    execute(input.value);
  });

  input.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowUp') {
      if (history.length === 0) return;
      event.preventDefault();
      historyIndex = Math.max(0, historyIndex - 1);
      input.value = history[historyIndex] ?? '';
    } else if (event.key === 'ArrowDown') {
      if (history.length === 0) return;
      event.preventDefault();
      historyIndex = Math.min(history.length, historyIndex + 1);
      input.value = history[historyIndex] ?? '';
    } else if (event.key === 'Tab') {
      const prefix = input.value.trim();
      if (!prefix) return;
      const match = allCommands().find((cmd) => cmd.startsWith(prefix));
      if (match) {
        event.preventDefault();
        input.value = match;
      }
    }
  });

  container?.querySelectorAll<HTMLButtonElement>('[data-console-cmd]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cmd = btn.dataset.consoleCmd;
      if (cmd) execute(cmd);
      input.focus();
    });
  });
}
