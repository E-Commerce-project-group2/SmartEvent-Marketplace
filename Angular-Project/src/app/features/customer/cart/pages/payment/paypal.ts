// PAY-02: PayPal Sandbox for the payment page. Sandbox means TEST money only: no real money is ever taken.
// The client id is the public Sandbox id the coach shared. It is not a secret (PayPal puts it in every page that shows the button).
// To use your own, create a Sandbox app on developer.paypal.com (Apps & Credentials > Sandbox). Never put a Live client id here.
export const PAYPAL_SANDBOX_CLIENT_ID = 'Adtb6XkpqqndM80PndrUC19_b7NqNe4BDiNI5b3beOJWq1bUyoPk4QQABWoxFInvtrj3PPuvcU0X24p8';

/** PayPal does not support JOD, so the page charges the USD amount. */
export const PAYPAL_CURRENCY = 'USD';

/** What PayPal returns after it captured (took) the payment. */
export interface PayPalCapture {
  id: string;
  status: string;
}

/** The parts of the PayPal SDK the payment page uses. */
export interface PayPalButtonsOptions {
  style?: Record<string, string>;
  createOrder: (data: unknown, actions: { order: { create(order: object): Promise<string> } }) => Promise<string>;
  onApprove: (data: unknown, actions: { order: { capture(): Promise<PayPalCapture> } }) => Promise<void>;
  onCancel?: () => void;
  onError?: (error: unknown) => void;
}

interface PayPalSdk {
  Buttons(options: PayPalButtonsOptions): { render(container: HTMLElement): Promise<void> };
}

let loading: Promise<PayPalSdk> | null = null;

/** Adds the PayPal script to the page once and returns the `paypal` object it creates. */
export function loadPayPal(): Promise<PayPalSdk> {
  loading ??= new Promise<PayPalSdk>((resolve, reject) => {
    const script = document.createElement('script');
    const fail = () => {
      loading = null; // the next visit of the page tries again
      script.remove();
      reject(new Error('Could not load PayPal. Check your connection and try again.'));
    };
    script.src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(PAYPAL_SANDBOX_CLIENT_ID)}` +
      `&currency=${PAYPAL_CURRENCY}&intent=capture`;
    script.onload = () => {
      const paypal = (window as unknown as { paypal?: PayPalSdk }).paypal;
      if (paypal) resolve(paypal);
      else fail();
    };
    script.onerror = fail;
    document.head.appendChild(script);
  });
  return loading;
}
