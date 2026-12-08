import { useConfig } from "../store/ConfigContext";
import { IyzicoLogo } from "./IyzicoLogo";

/** Visa · Mastercard · Troy acceptance marks (public/cards), no payment-provider branding. */
export function CardMarks({ className = "h-6" }: { className?: string }) {
  const alt = "Visa · Mastercard · Troy";
  return (
    <span className="logo-has-dark inline-flex max-w-full">
      <img src="/cards/cards.svg" alt={alt} loading="lazy" className={`logo-light w-auto max-w-full ${className}`} />
      <img src="/cards/cards-white.svg" alt="" aria-hidden loading="lazy" className={`logo-dark w-auto max-w-full ${className}`} />
    </span>
  );
}

/**
 * Payment marks for the enabled provider: iyzico's own lockups when iyzico takes the payment, otherwise (Tosla, or none yet) only
 * the card scheme marks. Only one payment provider can be enabled at a time.
 */
export function PaymentMarks({ variant, className = "h-6" }: { variant: "band" | "pay"; className?: string }) {
  const { config } = useConfig();
  return config.paymentProvider === "iyzico" ? <IyzicoLogo variant={variant} className={className} /> : <CardMarks className={className} />;
}
