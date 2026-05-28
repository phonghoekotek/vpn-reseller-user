import { getTermsPageSettings } from "backend/settings/siteSettings";

$w.onReady(async function () {
  console.log("[Terms Page] onReady");

  setupRepeater();

  await loadTermsPage();
});

function setupRepeater() {
  $w("#termsRepeater").onItemReady(($item, itemData) => {
    console.log("[Terms Page] repeater item:", itemData);

    $item("#sectionTitle").text = itemData.title || "";
    $item("#sectionContent").text = itemData.content || "";
  });
}

async function loadTermsPage() {
  try {
    console.log("[Terms Page] loading settings...");

    const settings = await getTermsPageSettings();

    console.log("[Terms Page] settings loaded:", settings);

    const pageTitle = settings.termsPageTitle || "Terms & Conditions";
    const sections = Array.isArray(settings.termsSections)
      ? settings.termsSections
      : [];

    $w("#termsPageTitle").text = pageTitle;

    const repeaterData = sections.map((section, index) => ({
      _id: String(index),
      title: String(section.title || ""),
      content: String(section.content || ""),
    }));

    console.log("[Terms Page] repeaterData:", repeaterData);

    $w("#termsRepeater").data = repeaterData;

    renderFooterLink(settings);
  } catch (error) {
    console.error("[Terms Page] load failed:", {
      message: error?.message || String(error),
      stack: error?.stack,
    });

    $w("#termsPageTitle").text = "Terms & Conditions";
  }
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function normalizeLinkUrl(url) {
  const value = String(url || "").trim();

  if (!value) return "";

  if (value.startsWith("/")) {
    return value;
  }

  if (value.startsWith("https://") || value.startsWith("http://")) {
    return value;
  }

  return `/${value.replace(/^\/+/, "")}`;
}

function renderFooterLink(settings) {
  const footerText = escapeHtml(settings.termsFooterText || "");
  const linkText = escapeHtml(settings.termsFooterLinkText || "");
  const linkUrl = normalizeLinkUrl(settings.termsFooterLinkUrl || "");

  console.log("[Terms Page] footer:", {
    footerText,
    linkText,
    linkUrl,
  });

  if (!footerText && !linkText) {
    $w("#termsFooterHtml").collapse();
    return;
  }

  const linkHtml =
    linkText && linkUrl
      ? ` <a href="${linkUrl}" target="_self" style="color:#111; text-decoration:underline;">${linkText}</a>.`
      : "";

  $w("#termsFooterHtml").html = `
    <p style="font-size:14px; line-height:1.7; color:#111; margin:0;">
      ${footerText}${linkHtml}
    </p>
  `;

  $w("#termsFooterHtml").expand();
}