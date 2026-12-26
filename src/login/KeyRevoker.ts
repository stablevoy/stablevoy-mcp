import { AuthenticationError, Stablevoy, type ConnectionOptions } from 'stablevoy';

/** 'refused': the API does not accept the key, so nothing was revoked by this call. */
export type RevokeOutcome = 'revoked' | 'refused';

/** Revokes one store key with the key itself (DELETE /v1/store/api-keys/current). */
export type KeyRevoker = (apiKey: string) => Promise<RevokeOutcome>;

export function sdkKeyRevoker(connection: ConnectionOptions): KeyRevoker {
  return async (apiKey) => {
    try {
      await Stablevoy.create({ ...connection, apiKey }).stores.revokeCurrentKey();
      return 'revoked';
    } catch (error) {
      if (error instanceof AuthenticationError) return 'refused';
      throw error;
    }
  };
}
