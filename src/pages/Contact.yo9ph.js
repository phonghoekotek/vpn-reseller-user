import { findVpnSiteSettingsRecord } from "backend/settings/siteSettings";

import { loadCompanyInfo } from "public/companyInfo";
$w.onReady(async function () {
  try {
    const settings = await findVpnSiteSettingsRecord();
    console.log("contact settings:", settings);

    await loadCompanyInfo(settings);
  } catch (error) {
    console.error("contact loadCompanyInfo error:", error);
  }
});