export const VPN_ACCOUNTS_COLLECTION =
  "@contact255552/preview-test/vpn-accounts";
export const VPN_SITE_SETTINGS =
  "@contact255552/preview-test/vpn-site-settings";

export const BASE_URL = "https://api.vpnresellers.com/v4_1";
export const VPN_SITE_SETTINGS_COLLECTION =
  "@contact255552/preview-test/vpn-site-settings";

export const DEFAULT_FILE_NAME_PATTERNS = {
  openVpnFileNamePattern: "{{brandName}}-openvpn-{{vpnUsername}}.ovpn",
  wireguardFileNamePattern: "{{brandName}}-wireguard-{{vpnUsername}}.conf",
};

export const DEFAULT_DELETE_AFTER_DAYS = 30;
export const DEFAULT_WARNING_BEFORE_DAYS = 7;
export const PAGE_SIZE = 100;

export const VPN_STATUS = Object.freeze({
  ACTIVE: "Active",
  EXPIRED: "Expired",
  SUSPENDED: "Suspended",
  PENDING: "Pending",
});

export const ORDER_STATUS = Object.freeze({
  ACTIVE: "ACTIVE",
});

//Company Info Fallback
export const FALLBACK_COMPANY_ADDRESS = "Your company address";
export const FALLBACK_SUPPORT_EMAIL = "Your support email";
export const FALLBACK_SUPPORT_PHONE = "Your support phone";
export const FALLBACK_FOOTER_CONTENT =
  "© 2035 by Business Name. Made with Wix Studio";

export const DEFAULT_TERMS_SECTIONS = [
  {
    title: "A Legal Disclaimer",
    content:
      "The explanations and information provided on this page are only general and high-level explanations and information on how to write your own document of Terms & Conditions.",
  },
  {
    title: "Privacy Policy - The Basics",
    content:
      "Terms and Conditions are a set of legally binding terms defined by you, as the owner of this website.",
  },
  {
    title: "What to Include in the T&C Document",
    content:
      "Generally speaking, Terms and Conditions often address issues such as who is allowed to use the website, payment methods, warranties, intellectual property, and the website owner's right to suspend or cancel accounts.",
  },
];

export const FALLBACK_SPECIAL_OFFER_TITLE = "Choose the Right VPN Plan";
export const FALLBACK_SPECIAL_OFFER_SUB_TITLE =
  "Choose your plan and enjoy secure, reliable VPN access with simple setup across your devices.";
export const FALLBACK_SPECIAL_OFFER_IMAGE =
  "https://static.wixstatic.com/media/b580c5_6478b14e3695449d97cfdb82a7547751~mv2.jpg";

export const FALLBACK_BRAND_NAME = "Your brand name";
export const FALLBACK_LOGO_URL =
  "https://static.wixstatic.com/media/b580c5_ba23dc82a21445d0926385cb53d35cf4~mv2.png";
export const EYE_OPEN_ICON =
  "wix:image://v1/b580c5_96ad2f9927cb455f944561dae8520a60~mv2.png/hidden.png#originWidth=512&originHeight=512";
export const EYE_CLOSED_ICON =
  "wix:image://v1/b580c5_dddd7404562d427b9d134716e58fc5a1~mv2.png/eye.png#originWidth=512&originHeight=512";
