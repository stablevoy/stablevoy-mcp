/** One store key a login received. */
export interface StoredKey {
  readonly storeId: string;
  readonly storeName: string;
  readonly apiKey: string;
}

/** What a profile file holds. */
export interface ProfileCredentials {
  readonly label: string;
  /** The wallet the merchant signs in with; null in a file of 0.14.1 or earlier. */
  readonly loginAddress: string | null;
  readonly keys: readonly StoredKey[];
}
