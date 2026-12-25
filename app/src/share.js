// Share text with the device share sheet (WhatsApp, SMS, email, Telegram,
// files, copy and more). Fall back to copying when the browser cannot share.
export async function shareText({ title, text }) {
  const data = { title, text };

  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      const canShare =
        typeof navigator.canShare !== "function" || navigator.canShare(data);
      if (canShare) {
        await navigator.share(data);
        return "shared";
      }
    } catch (error) {
      if (error && error.name === "AbortError") return "cancelled";
      console.error("Could not share", error);
    }
  }

  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return "copied";
    }
  } catch (error) {
    console.error("Could not copy", error);
  }

  // Last resort copy for older browsers / insecure origins.
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "0";
    area.style.left = "0";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok ? "copied" : "failed";
  } catch (error) {
    console.error("Could not copy", error);
    return "failed";
  }
}
