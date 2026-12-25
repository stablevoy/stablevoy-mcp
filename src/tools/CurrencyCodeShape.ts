/**
 * A currency code as an assistant may type it, in either case: an ISO 4217 code, or the code a store gave its own currency.
 * Which codes a store can use is the API's to say.
 */
export const CURRENCY_CODE_SHAPE = /^[A-Za-z][A-Za-z0-9]{2,9}$/;
