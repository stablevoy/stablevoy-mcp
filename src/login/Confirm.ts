import { createInterface } from 'node:readline';
import type { Readable, Writable } from 'node:stream';

/** Asks the person at the terminal a yes or no question; anything but yes, and no terminal at all, is no. */
export type Confirm = (question: string) => Promise<boolean>;

export function terminalConfirm(input: Readable, output: Writable): Confirm {
  return (question) =>
    new Promise<boolean>((resolve) => {
      const terminal = createInterface({ input, output });
      // Ctrl+C or the end of the input, for example when a script runs the login.
      terminal.once('close', () => {
        resolve(false);
      });
      terminal.question(`${question} [y/N] `, (answer) => {
        resolve(/^\s*y(es)?\s*$/i.test(answer));
        terminal.close();
      });
    });
}
