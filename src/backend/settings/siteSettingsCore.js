import wixData from "wix-data";
import { VPN_SITE_SETTINGS, DEFAULT_TERMS_SECTIONS } from "../../public/config";

export async function getTermsPageSettings() {
  const res = await wixData
    .query(VPN_SITE_SETTINGS)
    .limit(1)
    .find({ suppressAuth: true });

  const settings = res.items?.[0] || {};

  const sections = parseSections(settings.termsSections);

  return {
    termsPageTitle: settings.termsPageTitle || "Terms & Conditions",

    termsSections: sections.length ? sections : DEFAULT_TERMS_SECTIONS,

    termsFooterText:
      settings.termsFooterText ||
      "To learn more about this, check out our article",

    termsFooterLinkText:
      settings.termsFooterLinkText || "Creating a Terms and Conditions Policy",

    termsFooterLinkUrl: settings.termsFooterLinkUrl || "/terms-and-conditions",
  };
}

export async function findVpnSiteSettingsRecord() {
  const res = await wixData
    .query(VPN_SITE_SETTINGS)
    .limit(1)
    .find({ suppressAuth: true });

  const settings = res.items?.[0];

  return {
    brandName: settings.brandName || "",
    logoUrl: settings.logoUrl || "",
    companyAddress: settings.companyAddress || "",
    supportEmail: settings.supportEmail || "",
    supportPhone: settings.supportPhone || "",
    footerContent: settings.footerContent || "",
    contactSupportUrl: settings.contactSupportUrl || "/contact",
    setupGuideUrl: settings.setupGuideUrl || "/contact",
    specialOffer: parseJsonSafe(settings.specialOfferJson, {
      enabled: false,
      title: "",
      subtitle: "",
      description: "",
      imageUrl: "",
      contactOfferUrl: "",
    }),
  };
}

function parseJsonSafe(raw, fallback = {}) {
  try {
    return raw ? JSON.parse(raw) : fallback;
  } catch (error) {
    console.error("Invalid JSON:", error);
    return fallback;
  }
}

function parseSections(value) {
  if (Array.isArray(value)) {
    return value;
  }

  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
      return [];
    }
  }

  return [];
}
