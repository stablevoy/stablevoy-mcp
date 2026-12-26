import { readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { McpConfigError } from '../config/McpConfigError.js';
import { preparePrivateFolder } from './PrivateFolder.js';

/**
 * One command at a time changes a profile: two logins side by side would each save their keys, and those of the first
 * would stay active with nobody holding them. The lock is a file with the process id; a lock whose process is gone
 * (a login stopped with Ctrl+C) is taken over.
 */
export class ProfileLock {
  constructor(private readonly dir: string) {}

  async hold<T>(profile: string, work: () => Promise<T>): Promise<T> {
    const file = path.join(this.dir, `${profile}.lock`);
    await preparePrivateFolder(this.dir);
    if (!(await ProfileLock.take(file))) {
      const holder = await ProfileLock.holderOf(file);
      if (holder === null || ProfileLock.isRunning(holder)) throw ProfileLock.busy(profile, file);
      await rm(file, { force: true });
      if (!(await ProfileLock.take(file))) throw ProfileLock.busy(profile, file);
    }
    try {
      return await work();
    } finally {
      await rm(file, { force: true });
    }
  }

  private static busy(profile: string, file: string): McpConfigError {
    return new McpConfigError(`Another stablevoy-mcp command is working on profile ${profile}. Finish it first. If none is running, delete ${file}.`);
  }

  /** False when the file is there already. */
  private static async take(file: string): Promise<boolean> {
    try {
      await writeFile(file, String(process.pid), { flag: 'wx', mode: 0o600 });
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') return false;
      throw error;
    }
  }

  /** The process id in the lock, or null when it cannot be read as one. */
  private static async holderOf(file: string): Promise<number | null> {
    const pid = Number(await readFile(file, 'utf8'));
    return Number.isSafeInteger(pid) && pid > 0 ? pid : null;
  }

  private static isRunning(pid: number): boolean {
    try {
      process.kill(pid, 0);
      return true;
    } catch (error) {
      // Any other answer, such as EPERM, means that the process exists.
      return (error as NodeJS.ErrnoException).code !== 'ESRCH';
    }
  }
}
