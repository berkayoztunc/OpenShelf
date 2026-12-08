const enc = new TextEncoder();

/** base64(SHA-512(utf8(s))): the hash Tosla uses for requests and for the 3D callback. */
export async function sha512Base64(s: string): Promise<string> {
  const buf = new Uint8Array(await crypto.subtle.digest("SHA-512", enc.encode(s)));
  let bin = "";
  for (const b of buf) bin += String.fromCharCode(b);
  return btoa(bin);
}

/** Tosla wants the request time as yyyyMMddHHmmss in Turkey time (GMT+3, no DST), within 1 hour of its own clock. */
export function timeSpan(now: Date): string {
  const t = new Date(now.getTime() + 3 * 3600_000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${t.getUTCFullYear()}${p(t.getUTCMonth() + 1)}${p(t.getUTCDate())}${p(t.getUTCHours())}${p(t.getUTCMinutes())}${p(t.getUTCSeconds())}`;
}

/** Request hash: base64(SHA512(apiPass + clientId + apiUser + rnd + timeSpan)). One hash per request. */
export function requestHash(apiPass: string, clientId: string, apiUser: string, rnd: string, ts: string): Promise<string> {
  return sha512Base64(apiPass + clientId + apiUser + rnd + ts);
}

export interface CallbackFields {
  ClientId?: string; ApiUser?: string; OrderId?: string; MdStatus?: string; BankResponseCode?: string;
  BankResponseMessage?: string; RequestStatus?: string; ThreeDSessionId?: string; Hash?: string;
}

/** 3D callback hash: base64(SHA512(apiPass + ClientId + ApiUser + OrderId + MdStatus + BankResponseCode + BankResponseMessage + RequestStatus)). */
export function callbackHash(apiPass: string, f: CallbackFields): Promise<string> {
  return sha512Base64(apiPass + (f.ClientId ?? "") + (f.ApiUser ?? "") + (f.OrderId ?? "") + (f.MdStatus ?? "") + (f.BankResponseCode ?? "") + (f.BankResponseMessage ?? "") + (f.RequestStatus ?? ""));
}

/** Constant-time string compare. */
export function safeEqual(a: string, b: string): boolean {
  const ab = enc.encode(a), bb = enc.encode(b);
  let diff = ab.length ^ bb.length;
  const n = Math.max(ab.length, bb.length);
  for (let i = 0; i < n; i++) diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
  return diff === 0;
}
