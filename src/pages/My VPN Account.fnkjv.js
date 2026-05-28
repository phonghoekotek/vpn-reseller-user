import wixWindow from "wix-window";
import wixWindowFrontend from "wix-window-frontend";
import wixLocation from "wix-location";
import { findVpnSiteSettingsRecord } from "backend/settings/siteSettings";
import { VPN_STATUS, EYE_OPEN_ICON, EYE_CLOSED_ICON } from "public/config";

import {
  getVpnDashboardData,
  revealVpnPassword,
  changeVpnPassword,
  getVpnServerOptions,
  getVpnPortOptions,
  generateOpenvpnDownload,
  generateWireguardDownload,
} from "backend/vpn/vpnResellers";
import { session } from "wix-storage-frontend";

let pageState = {
  username: "",
  password: "",
  passwordRevealed: false,
  subscription: null,
  downloads: {},
  selectedWireguardServerId: "",
  selectedOpenvpnServerId: "",
  selectedOpenvpnPortId: "",
};

let infoTimer;
let siteSettings = null;

$w.onReady(async function () {
  session.removeItem("renewMode");

  safeShow("#loadingText");
  safeHide("#errorText");

  await bindActions();
  await loadDashboard();

  $w("#chooseSubBtn").onClick(() => {
    wixLocation.to("/pricing-plans/plans-pricing");
  });

  try {
    siteSettings = await findVpnSiteSettingsRecord();

    renderSupportLinks(siteSettings);
  } catch (error) {
    console.error("load settings error:", error);
    renderSupportLinks({});
  }
});

function renderSupportLinks(settings) {
  const setupUrl = settings?.setupGuideUrl || "/contact";

  const contactUrl = settings?.contactSupportUrl || "/contact";

  console.log("setupUrl:", setupUrl);
  console.log("contactUrl:", contactUrl);

  setButtonLink("#setupGuideButton", setupUrl, "_blank");
  setButtonLink("#contactSupportButton", contactUrl, "_self");

  console.log("settings support urls:", {
    setupGuideUrl: settings?.setupGuideUrl,
    contactSupportUrl: settings?.contactSupportUrl,
  });
}

function setButtonLink(selector, url, target = "_self") {
  const finalUrl = String(url || "/contact").trim();

  try {
    const button = $w(selector);

    button.link = finalUrl;
    button.target = target;
    button.show();

    console.log(`${selector} link set:`, {
      link: button.link,
      target: button.target,
    });
  } catch (error) {
    console.error(`setButtonLink error for ${selector}:`, error);
  }
}

async function loadDashboard() {
  try {
    safeShow("#loadingText");
    safeHide("#errorText");

    const res = await getVpnDashboardData({});

    safeHide("#accountContentBox");
    safeHide("#noAccountBox");

    const hasAccount = res?.ok && res?.data?.credentials?.username;

    if (!hasAccount) {
      safeHide("#loadingText");
      safeShow("#noAccountBox");
      return;
    }

    const { subscription, credentials, downloads } = res.data;

    pageState.username = credentials.username;
    pageState.subscription = subscription;
    pageState.downloads = downloads;

    renderSubscription(subscription);
    renderCredentials(credentials);
    renderDownloads(downloads);

    safeHide("#loadingText");
    safeShow("#accountContentBox");
  } catch (err) {
    console.error("loadDashboard error:", err);
    safeHide("#loadingText");
    safeHide("#accountContentBox");
    safeHide("#noAccountBox");
    safeShow("#errorText", "Unable to load your VPN dashboard right now.");
  }
}

function renderSubscription(subscription) {
  const isActive = subscription.status === VPN_STATUS.ACTIVE;
  const isExpired = subscription.status === VPN_STATUS.EXPIRED;
  const isSuspended = subscription.status === VPN_STATUS.SUSPENDED;
  const isPending = subscription.status === VPN_STATUS.PENDING;

  let statusText = "Unknown";
  let statusColor = "#4B5563";

  if (isActive) {
    statusText = "Active";
    statusColor = "#2F6B3C";
  } else if (isExpired) {
    statusText = "Expired";
    statusColor = "#A35D4F";
  } else if (isSuspended) {
    statusText = "Suspended";
    statusColor = "#8A6A3F";
  } else if (isPending) {
    statusText = "Pending";
    statusColor = "#5F7C7B";
  }

  $w("#statusText").text = statusText;
  $w("#statusText").style.color = statusColor;

  $w("#statusLabel").text = subscription.vpnStatusLabel || "VPN Status";
  $w("#topUsernameText").text = subscription.username || "-";
  $w("#expiryText").text = formatDate(subscription.expiryDate);
}

function renderCredentials(credentials) {
  $w("#credentialUsernameText").text = credentials.username || "-";
  $w("#credentialUsernameText").show();

  pageState.password = credentials.password || "";
  pageState.passwordRevealed = false;

  if (pageState.password) {
    $w("#credentialPasswordText").text = "••••••••••••";
    $w("#credentialPasswordText").show();
    $w("#togglePasswordIcon").src = EYE_OPEN_ICON;
    $w("#togglePasswordIcon").show();
  } else {
    $w("#credentialPasswordText").text = "No password available.";
    $w("#credentialPasswordText").show();
    $w("#togglePasswordIcon").hide();
  }

  $w("#lastPasswordUpdateText").text = `Last password update: ${formatDate(
    credentials.lastPasswordUpdate
  )}`;
}

function renderDownloads(downloads) {
  pageState.downloads = downloads || {};
}

function handleRevealPassword() {
  try {
    if (!pageState.password) {
      $w("#credentialPasswordText").text = "No password available.";
      $w("#togglePasswordIcon").hide();
      return;
    }

    if (pageState.passwordRevealed) {
      $w("#credentialPasswordText").text = "••••••••••••";
      $w("#togglePasswordIcon").src = EYE_OPEN_ICON;
      pageState.passwordRevealed = false;
      return;
    }

    $w("#credentialPasswordText").text = pageState.password;
    $w("#togglePasswordIcon").src = EYE_CLOSED_ICON;
    pageState.passwordRevealed = true;
  } catch (err) {
    console.error("handleRevealPassword error:", err);
    showInfo("Unable to reveal password right now.", "#D93025");
  }
}

async function handleChangePassword() {
  try {
    const result = await wixWindow.openLightbox("Change Vpn Pasword", {
      currentUsername: pageState.username,
    });

    if (!result || !result.newPassword) {
      return;
    }

    $w("#changePasswordBtn").disable();

    const res = await changeVpnPassword({ newPassword: result.newPassword });

    if (!res?.ok) {
      throw new Error(res?.message || "Failed to change password");
    }

    pageState.password = result.newPassword;
    pageState.passwordRevealed = false;
    $w("#credentialPasswordText").text = "••••••••••••";
    $w("#togglePasswordIcon").src = EYE_OPEN_ICON;
    $w("#lastPasswordUpdateText").text = `Last password update: ${formatDate(
      res.updatedAt
    )}`;

    showInfo(res.message || "Password updated.", "#17B31B");
  } catch (err) {
    console.error("handleChangePassword error:", err);
    showInfo(err.message || "Unable to change password.", "#D93025");
  } finally {
    $w("#changePasswordBtn").enable();
  }
}

// sau
async function copyText(text) {
  if (!text) {
    showCopied("Nothing to copy.");
    return;
  }
  try {
    await wixWindowFrontend.copyToClipboard(text);
    showCopied("Copied", "#17B31B");
  } catch (err) {
    console.error("copyText error:", err);
    console.error("copyText value:", text);
    showCopied("Copy failed", "#D93025");
  }
}

function showCopied(message, color = "#333333") {
  console.log(message);

  try {
    clearTimeout(infoTimer);

    $w("#copiedText").text = message;
    $w("#copiedText").style.color = color;
    $w("#copiedText").expand();
    $w("#copiedText").show();

    infoTimer = setTimeout(() => {
      try {
        $w("#copiedText").collapse();
        $w("#copiedText").hide();
      } catch (e) {}
    }, 2000);
  } catch (e) {}
}

function formatDate(input) {
  if (!input) return "-";

  const d = new Date(input);

  if (Number.isNaN(d.getTime())) {
    return input;
  }

  const day = String(d.getDate()).padStart(2, "0");
  const month = d.toLocaleString("en-GB", { month: "short" });
  const year = d.getFullYear();

  return `${day} ${month} ${year}`;
}

function safeShow(selector, text) {
  try {
    const el = $w(selector);

    if (text !== undefined && "text" in el) {
      el.text = text;
    }

    if (typeof el.expand === "function") {
      el.expand();
    }

    if (typeof el.show === "function") {
      el.show();
    }
  } catch (error) {
    console.warn("safeShow skipped:", selector, error?.message);
  }
}

function safeHide(selector) {
  try {
    const el = $w(selector);

    if (typeof el.collapse === "function") {
      el.collapse();
    }

    if (typeof el.hide === "function") {
      el.hide();
    }
  } catch (error) {
    console.warn("safeHide skipped:", selector, error?.message);
  }
}

function showInfo(message, color = "#333333") {
  console.log(message);

  try {
    clearTimeout(infoTimer);

    $w("#errorText").text = message;
    $w("#errorText").style.color = color;
    $w("#errorText").expand();
    $w("#errorText").show();

    infoTimer = setTimeout(() => {
      try {
        $w("#errorText").collapse();
        $w("#errorText").hide();
      } catch (e) {}
    }, 2000);
  } catch (e) {}
}

async function handleGetServerList() {
  try {
    const result = await getVpnServerOptions();

    if (!result?.ok) {
      console.log(
        "Failed to load server list:",
        result?.message || "Unknown error"
      );
      return [];
    }

    return (result.data || []).map((server) => ({
      label: `${server.city || "Unknown"} • ${server.name || "Unnamed server"}`,
      value: String(server.id),
    }));
  } catch (error) {
    console.log("handleGetServerList error:", error);
    return [];
  }
}

async function handleGetPortList() {
  try {
    const result = await getVpnPortOptions();

    if (!result?.ok) {
      console.log(
        "Failed to load port list:",
        result?.message || "Unknown error"
      );
      return [];
    }

    return (result.data || []).map((port) => ({
      label:
        port.name ||
        `${String(port.protocol || "").toUpperCase()} ${
          port.number || ""
        }`.trim() ||
        `Port ${port.id}`,
      value: String(port.id),
    }));
  } catch (error) {
    console.log("handleGetPortList error:", error);
    return [];
  }
}
async function bindActions() {
  // $w("#copyUsernameBtn").onClick(() => {
  //   copyText($w("#credentialUsernameText").text || "");
  // });

  // $w("#copyPasswordBtn").onClick(async () => {
  //   let textToCopy = "";

  //   if (pageState.passwordRevealed) {
  //     textToCopy = $w("#credentialPasswordText").text || "";
  //   } else {
  //     const fresh = await revealVpnPassword();
  //     textToCopy = fresh?.ok ? fresh.password || "" : "";
  //   }

  //   console.log("password to copy:", textToCopy);
  //   copyText(textToCopy);
  // });

  $w("#copyUsernameIcon").onClick(() => {
    copyText($w("#credentialUsernameText").text || "");
  });

  $w("#copyPasswordIcon").onClick(async () => {
    let textToCopy = "";

    if (pageState.passwordRevealed) {
      textToCopy = $w("#credentialPasswordText").text || "";
    } else {
      const fresh = await revealVpnPassword();
      textToCopy = fresh?.ok ? fresh.password || "" : "";
    }

    console.log("password to copy:", textToCopy);
    copyText(textToCopy);
  });

  $w("#changePasswordBtn").onClick(async () => {
    await handleChangePassword();
  });

  $w("#togglePasswordIcon").onClick(async () => {
    await handleRevealPassword();
  });

  $w("#wgServerDropdown").onChange((event) => {
    pageState.selectedWireguardServerId = event.target.value || "";
  });

  $w("#ovpnServerDropdown").onChange((event) => {
    pageState.selectedOpenvpnServerId = event.target.value || "";
  });

  $w("#ovpnPortDropdown").onChange((event) => {
    pageState.selectedOpenvpnPortId = event.target.value || "";
  });

  $w("#downloadWireguardBox").onClick(async () => {
    const serverOptions = await handleGetServerList();
    $w("#wgServerDropdown").options = serverOptions;
  });

  $w("#downloadOpenvpnBox").onClick(async () => {
    const serverOptions = await handleGetServerList();
    const portOptions = await handleGetPortList();

    $w("#ovpnServerDropdown").options = serverOptions;
    $w("#ovpnPortDropdown").options = portOptions;
  });

  $w("#wgGenerateBtn").onClick(async () => {
    if (!pageState.selectedWireguardServerId) {
      showInfo("Please select a server.");
      return;
    }

    $w("#wgGenerateBtn").disable();

    try {
      const result = await generateWireguardDownload({
        serverId: pageState.selectedWireguardServerId,
        username: pageState.username,
      });

      if (!result?.ok) {
        throw new Error(
          result?.message || "Failed to generate WireGuard config"
        );
      }

      downloadDataUrl(
        result.data.url,
        result.data.filename || "wireguard.conf"
      );
    } catch (error) {
      console.error("WireGuard generate error:", error);
      showInfo(
        error?.message || "Failed to generate WireGuard config.",
        "#D93025"
      );
    } finally {
      $w("#wgGenerateBtn").enable();
    }
  });

  $w("#ovpnGenerateBtn").onClick(async () => {
    if (!pageState.selectedOpenvpnServerId) {
      showInfo("Please select a server.");
      return;
    }

    if (!pageState.selectedOpenvpnPortId) {
      showInfo("Please select a port.");
      return;
    }

    $w("#ovpnGenerateBtn").disable();

    try {
      const result = await generateOpenvpnDownload({
        serverId: pageState.selectedOpenvpnServerId,
        portId: pageState.selectedOpenvpnPortId,
        username: pageState.username,
      });

      if (!result?.ok) {
        throw new Error(result?.message || "Failed to generate OpenVPN config");
      }

      downloadDataUrl(result.data.url, result.data.filename || "openvpn.ovpn");
    } catch (error) {
      console.error("OpenVPN generate error:", error);
      showInfo(
        error?.message || "Failed to generate OpenVPN config.",
        "#D93025"
      );
    } finally {
      $w("#ovpnGenerateBtn").enable();
    }
  });

  // $w("#renewBtn").onClick(() => {
  //   const subscription = pageState.subscription || {};

  //   session.setItem("username", pageState.username);
  //   session.setItem("status", subscription.status);
  //   session.setItem("expiryDate", subscription.expiryDate);

  //   wixLocation.to(`/renew-subscription`);
  // });

  $w("#renewBtn").onClick(() => {
    const subscription = pageState.subscription || {};

    session.setItem("username", pageState.username);
    session.setItem("status", subscription.status);
    session.setItem("expiryDate", subscription.expiryDate);
   wixLocation.to("/pricing-plans/plans-pricing?renewMode=current");

  });
}

function downloadDataUrl(url, filename) {
  if (!url) {
    showInfo("Download link not available yet.");
    return;
  }

  $w("#downloadBridge").postMessage({
    type: "download",
    url,
    filename,
  });
}
