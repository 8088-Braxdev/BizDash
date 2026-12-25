// Same list as the `debt_payments.method` check constraint and the
// `transactions.payment_method` check constraint in the migrations.
export const PAYMENT_METHODS = [
  { id: "cash", label: "Cash" },
  { id: "mpesa", label: "M-Pesa" },
  { id: "mixx", label: "Mixx by Yas" },
  { id: "airtel", label: "Airtel Money" },
  { id: "halopesa", label: "HaloPesa" },
  { id: "bank", label: "Bank transfer" },
  { id: "other", label: "Other" },
];

export function paymentMethodLabel(id) {
  const found = PAYMENT_METHODS.find((m) => m.id === id);
  return found ? found.label : "Not recorded";
}
