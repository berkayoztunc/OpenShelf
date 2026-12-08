// Verified against the Tosla İşim Geliştirici Merkezi (tosla.com/isim-icin/gelistirici-merkezi) on 2026-12.
// Every method is POST <base><method> with a JSON body; the hosted payment page is GET <base>threeDSecure/<ThreeDSessionId>.
export const HOSTS = {
  sandbox: "https://prepentegrasyon.tosla.com/api/Payment/",
  production: "https://entegrasyon.tosla.com/api/Payment/",
} as const;
export const ALLOWED_HOSTS: readonly string[] = ["prepentegrasyon.tosla.com", "entegrasyon.tosla.com"];

export const METHODS = {
  threeDPayment: "threeDPayment", // opens a 3D session -> ThreeDSessionId
  inquiry: "inquiry", // payment status by OrderId / TransactionId
  void: "void", // cancel before the bank's end of day
  refund: "refund", // full or partial refund after end of day
  installmentOptions: "GetInstallmentOptions", // used as credential health probe
} as const;

export const HOSTED_PAGE_PATH = "threeDSecure/";

/** ISO 4217 numeric codes. Tosla İşim takes TRY (949). */
export const CURRENCY_CODES: Record<string, number> = { TRY: 949 };
