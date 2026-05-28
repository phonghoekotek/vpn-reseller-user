import {
  FALLBACK_COMPANY_ADDRESS,
  FALLBACK_SUPPORT_EMAIL,
  FALLBACK_SUPPORT_PHONE,
  FALLBACK_FOOTER_CONTENT,
} from "./config";

export async function loadCompanyInfo(settings) {
  setTextIfExists(
    "#companyAddress",
    settings?.companyAddress || FALLBACK_COMPANY_ADDRESS
  );
  setTextIfExists(
    "#supportEmail",
    settings?.supportEmail || FALLBACK_SUPPORT_EMAIL
  );
  setTextIfExists(
    "#supportPhone",
    settings?.supportPhone || FALLBACK_SUPPORT_PHONE
  );
  setTextIfExists(
    "#footerContent",
    settings?.footerContent || FALLBACK_FOOTER_CONTENT
  );
}

function setTextIfExists(selector, value) {
  try {
    const element = $w(selector);

    if (!element) {
      console.warn(`${selector} not found`);
      return;
    }

    element.text = value || "";
    element.expand();
    element.show();
  } catch (error) {
    console.warn(`${selector} not available on this page`, error);
  }
}
