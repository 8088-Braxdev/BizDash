// Free WhatsApp deep links (wa.me). No paid API and no stored WhatsApp data.

// Turn a local phone number into digits wa.me accepts. Tanzania first:
// 0712345678 -> 255712345678, 712345678 -> 255712345678, +255... kept.
export function normalizePhone(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("255") && digits.length >= 12 && digits.length <= 15) {
    return digits;
  }
  if (digits.startsWith("0") && digits.length === 10) {
    return "255" + digits.slice(1);
  }
  if (digits.length === 9 && /^[67]/.test(digits)) {
    return "255" + digits;
  }
  if (digits.length >= 10 && digits.length <= 15) {
    return digits;
  }
  return "";
}

export function whatsappLink(phone, message) {
  const text = encodeURIComponent(String(message || ""));
  const number = normalizePhone(phone);
  return number
    ? "https://wa.me/" + number + "?text=" + text
    : "https://wa.me/?text=" + text;
}

export function openWhatsApp(phone, message) {
  window.open(whatsappLink(phone, message), "_blank", "noopener,noreferrer");
}
