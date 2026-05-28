import { findVpnSiteSettingsRecord } from "backend/settings/siteSettings";
import { FALLBACK_BRAND_NAME, FALLBACK_LOGO_URL } from "public/config";

$w.onReady(async function () {
  await loadGlobalHeader();
});

async function loadGlobalHeader() {
  try {
    const settings = await findVpnSiteSettingsRecord();
    renderHeader(settings);
  } catch (error) {
    console.error("loadGlobalHeader error:", error);
    renderHeader({
      brandName: "",
      logoUrl: "",
    });
  }
}

function renderHeader(settings) {
  const brandName = settings?.brandName || FALLBACK_BRAND_NAME;
  const logoUrl = settings?.logoUrl || FALLBACK_LOGO_URL;

  if ($w("#brandName")) {
    $w("#brandName").text = brandName;
    $w("#brandName").show();
  }

  if ($w("#logoImage")) {
    $w("#logoImage").src = logoUrl;
    $w("#logoImage").show();
  }
}
