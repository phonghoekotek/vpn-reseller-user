import wixLocation from "wix-location";
import { findVpnSiteSettingsRecord } from "backend/settings/siteSettings";
import { loadCompanyInfo } from "public/companyInfo";
import {
  FALLBACK_SPECIAL_OFFER_TITLE,
  FALLBACK_SPECIAL_OFFER_SUB_TITLE,
  FALLBACK_SPECIAL_OFFER_IMAGE,
} from "public/config";

$w.onReady(async function () {
  $w("#button11").onClick(() => {
    wixLocation.to("/pricing-plans/plans-pricing");
  });

  await loadSettings();
});

async function loadSettings() {
  try {
    const settings = await findVpnSiteSettingsRecord();
    await loadCompanyInfo(settings);
    renderSpecialOffer(settings);
  } catch (error) {
    console.error("loadSettings error:", error);
  }
}

function renderSpecialOffer(settings) {
  const offer = settings?.specialOffer || {};

  if (!offer.enabled) {
    $w("#specialOfferSection").collapse();
    return;
  }

  $w("#specialOfferSection").expand();
  $w("#specialOfferSection").show();

  const specialOfferTitle = offer.title || FALLBACK_SPECIAL_OFFER_TITLE;
  const specialOfferSubTitle =
    offer.subtitle || FALLBACK_SPECIAL_OFFER_SUB_TITLE;
  const offerImageUrl = offer.imageUrl || FALLBACK_SPECIAL_OFFER_IMAGE;

  setText("#specialOfferTitle", specialOfferTitle);
  setText("#specialOfferSubtitle", specialOfferSubTitle);

  $w("#specialOfferImage").src = offerImageUrl;
  $w("#specialOfferImage").expand();
  $w("#specialOfferImage").show();

  const contactOfferUrl = offer.contactOfferUrl || "/contact";

  $w("#contactOfferButton").expand();
  $w("#contactOfferButton").show();

  $w("#contactOfferButton").onClick(() => {
    wixLocation.to(contactOfferUrl);
  });
}

function setText(selector, value) {
  const text = value || "";

  if (text) {
    $w(selector).text = text;
    $w(selector).expand();
    $w(selector).show();
  } else {
    $w(selector).collapse();
    $w(selector).hide();
  }
}
