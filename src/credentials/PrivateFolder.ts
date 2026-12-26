import { chmod, mkdir } from 'node:fs/promises';

/** The folder of the login, for the user only: created when missing, and an existing one loses the rights of others each time. */
export async function preparePrivateFolder(dir: string): Promise<void> {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await chmod(dir, 0o700);
}
