import { customPurchaseFlow } from "wix-pricing-plans-frontend";
import {
  checkUsername,
  registerMyVpnAccount,
  getMyExistingVpnAccountSummary,
} from "backend/vpn/vpnResellers";
import wixWindowFrontend from "wix-window-frontend";
import { triggeredEmails } from "wix-crm-frontend";
import { getPublicPricingPlans } from "backend/plans/pricingPlans";
import { authentication, currentMember } from "wix-members-frontend";
import { orders } from "wix-pricing-plans-frontend";
import wixLocation from "wix-location";
import { session } from "wix-storage-frontend";

let checkoutOptions;
let selectedPlanId = null;
let selectedPlanName = "";
let usernameCheckTimer;
let latestRequestId = 0;
let usernameIsValid = false;
let isCheckingUsername = false;

let selectedPlanPrice = "";
let selectedPlanValidText = "";
let selectedPlanDescription = "";
let selectedPlanBenefitsText = "";

let renewMode = "";
let isRenewCurrentFlow = false;
let isRenewNewFlow = false;

$w.onReady(async function () {
  renewMode =
    wixLocation.query?.renewMode || session.getItem("renewMode") || "";
  session.removeItem("renewMode");

  isRenewCurrentFlow = renewMode === "current";
  isRenewNewFlow = renewMode === "new";

  console.log("[plans-pricing] renewMode from session:", renewMode);
  console.log("[plans-pricing] isRenewCurrentFlow:", isRenewCurrentFlow);
  console.log("[plans-pricing] isRenewNewFlow:", isRenewNewFlow);

  try {
    await initForm();

    $w("#usernameInput").onBlur(handleUsernameInput);
    $w("#passwordInput").onInput(handlePasswordInput);
    $w("#passwordInput").onBlur(handlePasswordBlur); // ← thêm dòng này

    $w("#autoGenerateCheckbox").onChange(handleAutoGenerateChange);
    $w("#showPasswordCheckbox").onChange(handleShowPasswordChange);
    $w("#submitButton").onClick(handleSubmit);

    checkoutOptions = await customPurchaseFlow.getPricingPageOptions();

    const response = await getPublicPricingPlans({
      from: "plans-page",
      requestedAt: new Date().toISOString(),
    });

    console.log("[frontend] response:", response);

    if (!response?.ok) {
      console.error("[frontend] pricing plans failed:", response?.message);
      return;
    }

    const plans = response.normalizedPlans || [];

    const planNameWidthCh = Math.min(
      32,
      Math.max(...plans.map((p) => String(p.name || "").length)) + 2
    );

    // const taglineWidthCh = Math.min(
    //   46,
    //   Math.max(...plans.map((p) => String(p.tagline || "").length)) + 2
    // );

    // const maxTaglineLen = Math.max(
    //   ...plans.map((p) => String(p.tagline || "").length)
    // );
    // const charsPerLine = Math.max(1, taglineWidthCh);
    // const estimatedLines = Math.ceil(maxTaglineLen / charsPerLine);
    // const taglineHeightPx = Math.max(76, estimatedLines * 14 * 1.4 + 24);

    const TAGLINE_CONTAINER_WIDTH_PX = 220; // chiều rộng text area thực tế trong card
    const CHAR_WIDTH_PX = 7.5; // ~1ch ở font 14px
    const LINE_HEIGHT_PX = 14 * 1.35; // 18.9px/line
    const TAGLINE_PADDING_PX = 28;

    const maxTaglineLen = Math.max(
      ...plans.map((p) => String(p.tagline || "").length)
    );
    const charsPerLine = Math.floor(TAGLINE_CONTAINER_WIDTH_PX / CHAR_WIDTH_PX); // ~29
    const linesNeeded = Math.ceil(maxTaglineLen / charsPerLine);
    const taglineHeightPx = Math.max(
      80,
      Math.ceil(linesNeeded * LINE_HEIGHT_PX) + TAGLINE_PADDING_PX
    );

    console.log("[frontend] normalized plans:", plans);

    $w("#plansRepeater").onItemReady(($item, itemData) => {
      if (itemData.image) {
        $item("#planImage").src = itemData.image;
        $item("#planImage").show();
      } else {
        $item("#planImage").hide();
      }

      setFixedTextBlock($item, "#planNameText", itemData.name, {
        heightPx: 64,
        paddingX: 10,
        fontSizePx: 16,
        lineHeight: 1.25,
        fontWeight: 500,
        allowFullText: true,
        widthCh: planNameWidthCh,
      });

      $item("#priceText").text = formatPriceCustom(
        itemData.priceText,
        itemData.currency
      );

      const fullTagline = String(itemData.tagline || "").trim();

      // setFixedTextBlock($item, "#taglineText", fullTagline, {
      //   heightPx: taglineHeightPx,
      //   paddingX: 14,
      //   fontSizePx: 14,
      //   lineHeight: 1.35,
      //   fontWeight: 400,
      //   allowFullText: true,
      //   widthCh: taglineWidthCh,
      // });

      setFixedTextBlock($item, "#taglineText", fullTagline, {
        heightPx: taglineHeightPx,
        paddingX: 14,
        fontSizePx: 14,
        lineHeight: 1.35,
        fontWeight: 400,
        allowFullText: false,
        maxLines: linesNeeded,
      });

      setFixedTextBlock($item, "#validText", itemData.validText, {
        heightPx: 26,
        paddingX: 8,
        fontSizePx: 14,
        lineHeight: 1.2,
        fontWeight: 400,
        maxLines: 1,
      });

      $item("#benefitsText").text = (itemData.benefits || [])
        .map((b, i) => `${i + 1}. ${b}`)
        .join("\n");

      applyCardStyle($item, itemData.planId === selectedPlanId);

      const choosePlan = async () => {
        const member = await currentMember.getMember();

        if (!member) {
          await authentication.promptLogin();
          return;
        }

        const isSamePlan = selectedPlanId === itemData.planId;

        if (isSamePlan) {
          await resetSelectedPlan();
          return;
        }

        selectedPlanId = itemData.planId;
        selectedPlanName = itemData.name;
        selectedPlanPrice = formatPriceCustom(
          itemData.priceText,
          itemData.currency
        );
        selectedPlanValidText = itemData.validText || "";
        selectedPlanDescription = itemData.tagline || "";
        selectedPlanBenefitsText = (itemData.benefits || []).join(", ");

        updateSelectedCard();

        const currentRenewMode = wixLocation.query?.renewMode || renewMode;

        if (currentRenewMode === "current") {
          await handleSubmit();
          return;
        }

        if (currentRenewMode !== "new") {
          const existingAccount = await getMyExistingVpnAccountSummary();
          if (existingAccount?.ok && existingAccount?.hasAccount) {
            const account = existingAccount.data || {};
            wixLocation.to(
              `/active-subscription-warning?reason=existingAccount` +
                `&username=${encodeURIComponent(account.username || "")}` +
                `&status=${encodeURIComponent(account.status || "")}` +
                `&expiry=${encodeURIComponent(
                  account.subscriptionExpiresAt || ""
                )}`
            );
            return;
          }
        }

        await openAccountForm(itemData);
      };

      $item("#content").onClick(choosePlan);
      $item("#content").onMouseIn(() => {
        if (itemData.planId !== selectedPlanId) {
          $item("#content").style.backgroundColor = "#F7FAFF";
        }
      });

      $item("#content").onMouseOut(() => {
        if (itemData.planId !== selectedPlanId) {
          $item("#content").style.backgroundColor = "#FFFFFF";
        }
      });
    });

    $w("#plansRepeater").data = plans;
  } catch (err) {
    console.error("PAGE LOAD ERROR:", err);
  }
});

async function resetSelectedPlan() {
  selectedPlanId = null;
  selectedPlanName = "";
  selectedPlanPrice = "";
  selectedPlanValidText = "";
  selectedPlanDescription = "";
  selectedPlanBenefitsText = "";

  updateSelectedCard();

  await $w("#box46").collapse();
  $w("#box46").hide();

  await $w("#arrowIcon").collapse();
  $w("#arrowIcon").hide();

  updateSubmitState();
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function setFixedTextBlock(
  $item,
  selector,
  fullText,
  {
    heightPx = 40,
    paddingX = 12,
    fontSizePx = 14,
    lineHeight = 1.35,
    fontWeight = 400,
    maxLines = 2,
    allowFullText = false,
    widthCh = null,
  } = {}
) {
  const safe = escapeHtml(fullText || "");

  $item(selector).html = `
    <div style="
      width:100%;
      height:${heightPx}px;
      overflow:hidden;
      box-sizing:border-box;
      padding-left:${paddingX}px;
      padding-right:${paddingX}px;
      display:flex;
      align-items:center;
      justify-content:center;
      text-align:center;
      overflow:visible;
    ">
      <span style="
        display:block;
        width:${widthCh ? `${widthCh}ch` : "100%"};
        max-width:100%;
        width:100%;
        margin:0 auto;
        font-size:${fontSizePx}px;
        line-height:${lineHeight};
        font-weight:${fontWeight};
        text-align:center;
        white-space:normal;
        word-break:normal;
        overflow-wrap:break-word;
        ${
          allowFullText
            ? ""
            : `max-height:${maxLines * lineHeight}em; overflow:hidden;`
        }
      ">${safe}</span>
    </div>
  `;
}

async function initForm() {
  usernameIsValid = false;
  isCheckingUsername = false;

  $w("#usernameInput").value = "";
  $w("#passwordInput").value = "";
  $w("#autoGenerateCheckbox").checked = false;
  $w("#showPasswordCheckbox").checked = false;

  $w("#usernameMessage").text = "";
  await $w("#errorMsg").collapse();

  $w("#submitButton").disable();

  await $w("#box46").collapse();
  $w("#box46").hide();

  await $w("#arrowIcon").collapse();
  $w("#arrowIcon").hide();
}

async function openAccountForm(plan) {
  await $w("#arrowIcon").expand();
  $w("#arrowIcon").show();

  await $w("#box46").expand();
  $w("#box46").show();
  await $w("#box46").scrollTo();

  updateSubmitState();
}

async function handleSubmit() {
  try {
    const username = ($w("#usernameInput").value || "").trim();
    const password = $w("#passwordInput").value || "";

    if (!selectedPlanId) {
      throw new Error("Please select a plan first.");
    }

    const currentRenewMode = wixLocation.query?.renewMode || renewMode;
    if (currentRenewMode === "current") {
      customPurchaseFlow.navigateToCheckout({
        planId: selectedPlanId,
        ...checkoutOptions.checkout,
      });
      return;
    }

    if (currentRenewMode !== "new") {
      const existingAccount = await getMyExistingVpnAccountSummary();

      if (existingAccount?.ok && existingAccount?.hasAccount) {
        const account = existingAccount.data || {};
        wixLocation.to(
          `/active-subscription-warning?reason=existingAccount` +
            `&username=${encodeURIComponent(account.username || "")}` +
            `&status=${encodeURIComponent(account.status || "")}` +
            `&expiry=${encodeURIComponent(account.subscriptionExpiresAt || "")}`
        );
        return;
      }
    }

    session.removeItem("renewMode");

    if (!username) {
      await showUsernameMessage("Username is required.", true);
      return;
    }

    if (!isUsernameFormatValid(username)) {
      await showUsernameMessage(
        "Only letters, numbers, dot, underscore, hyphen. Min 3 chars.",
        true
      );
      return;
    }

    if (!usernameIsValid || isCheckingUsername) {
      throw new Error("Please use a valid username.");
    }

    if (!password) {
      throw new Error("Password is required.");
    }

    $w("#submitButton").disable();

    const result = await registerMyVpnAccount({
      username,
      password,
      planId: selectedPlanId,
      planName: selectedPlanName,
    });

    if (!result?.ok) {
      throw new Error(result?.message || "Unable to save pending VPN request.");
    }

    await sendSignupSubmittedEmail({
      username,
      password,
      planName: selectedPlanName,
      price: selectedPlanPrice,
      validText: selectedPlanValidText,
      description: selectedPlanDescription,
      benefitsText: selectedPlanBenefitsText,
    });

    customPurchaseFlow.navigateToCheckout({
      planId: selectedPlanId,
      ...checkoutOptions.checkout,
    });
  } catch (error) {
    console.error("handleSubmit error:", error);
    await wixWindowFrontend.openLightbox("Register Fail", {
      message: error?.message || "Something went wrong.",
    });
  } finally {
    updateSubmitState();
  }
}

async function sendSignupSubmittedEmail({
  username,
  password,
  planName,
  price,
  validText,
  description,
  benefitsText,
}) {
  const member = await currentMember.getMember();
  if (!member?._id) return;

  await triggeredEmails.emailMember("vpnSignupSubmitted", member._id, {
    variables: {
      username: String(username || ""),
      password: String(password || ""),
      planName: String(planName || ""),
      price: String(price || ""),
      validText: String(validText || ""),
      description: String(description || ""),
      benefitsText: String(benefitsText || ""),
    },
  });
}

function handlePasswordBlur() {
  const password = $w("#passwordInput").value || "";
  if (password && password.length < 6) {
    $w("#passwordErrorText").text =
      "The password must be at least 6 characters.";
    $w("#passwordErrorBox").expand();
    $w("#passwordErrorBox").show();
    $w("#passwordErrorText").show();
  } else {
    $w("#passwordErrorText").text = "";
    $w("#passwordErrorText").hide();
    $w("#passwordErrorBox").collapse();
    $w("#passwordErrorBox").hide();
  }
}

function handlePasswordInput() {
  $w("#passwordErrorText").text = "";
  $w("#passwordErrorText").hide();
  $w("#passwordErrorBox").collapse();
  $w("#passwordErrorBox").hide();
  updateSubmitState();
}

async function handleUsernameInput() {
  const username = ($w("#usernameInput").value || "").trim();

  clearTimeout(usernameCheckTimer);
  usernameIsValid = false;

  if (!username) {
    isCheckingUsername = false;
    await hideUsernameMessage();
    updateSubmitState();
    return;
  }

  isCheckingUsername = true;
  await showUsernameMessage("Checking username...", false, "#666666");
  updateSubmitState();

  usernameCheckTimer = setTimeout(async () => {
    const requestId = ++latestRequestId;
    const result = await checkUsername(username);

    if (requestId !== latestRequestId) return;

    isCheckingUsername = false;

    if (!result.ok) {
      await showUsernameMessage(
        result.message || "Unable to check username.",
        true
      );
      usernameIsValid = false;
      updateSubmitState();
      return;
    }

    if (result.exists) {
      await showUsernameMessage(
        result.message || "The username has already been taken.",
        true
      );
      usernameIsValid = false;
    } else {
      await hideUsernameMessage();
      usernameIsValid = true;
    }

    updateSubmitState();
  }, 500);
}

function handleAutoGenerateChange(event) {
  const checked = event.target.checked;

  if (checked) {
    $w("#passwordInput").value = generateStrongPassword(14);
  } else {
    $w("#passwordInput").value = "";
  }

  updateSubmitState();
}

function handleShowPasswordChange(event) {
  $w("#passwordInput").inputType = event.target.checked ? "text" : "password";
}

function updateSubmitState() {
  const username = ($w("#usernameInput").value || "").trim();
  const password = $w("#passwordInput").value || "";

  const canSubmit =
    !!selectedPlanId &&
    !!username &&
    !!password &&
    isUsernameFormatValid(username) &&
    isPasswordFormatValid(password) &&
    usernameIsValid &&
    !isCheckingUsername;

  if (canSubmit) {
    $w("#submitButton").enable();
  } else {
    $w("#submitButton").disable();
  }
}

function updateSelectedCard() {
  $w("#plansRepeater").forEachItem(($item, itemData) => {
    const isActive = itemData.planId === selectedPlanId;
    applyCardStyle($item, isActive);
  });
}

function applyCardStyle($item, isActive) {
  if (isActive) {
    $item("#content").style.borderColor = "#2D5BBA";
    $item("#content").style.borderWidth = "2px";
    $item("#content").style.backgroundColor = "#EAF2FF";
  } else {
    $item("#content").style.borderColor = "rgba(0, 0, 0, 0.5)";
    $item("#content").style.borderWidth = "1px";
    $item("#content").style.backgroundColor = "#FFFFFF";
  }
}

function formatPriceCustom(price, currency) {
  const number = new Intl.NumberFormat("en-US").format(Number(price) || 0);
  return currency ? `${number} ${currency}` : number;
}

function isUsernameFormatValid(username) {
  return /^[A-Za-z0-9._@-]{3,50}$/.test(username);
}

function isPasswordFormatValid(password) {
  const value = String(password || "");
  return value.length >= 6;
}

async function showUsernameMessage(message, isError = false, color = null) {
  $w("#usernameMessage").text = message || "";
  $w("#usernameMessage").style.color =
    color || (isError ? "#D93025" : "#188038");
  await $w("#errorMsg").expand();
  $w("#errorMsg").show();
}

async function hideUsernameMessage() {
  $w("#usernameMessage").text = "";
  await $w("#errorMsg").collapse();
}

function generateStrongPassword(length = 14) {
  const safeLength = Math.min(50, Math.max(3, Number(length) || 14));

  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnopqrstuvwxyz";
  const nums = "23456789";
  const special = "!@#$%&*";
  const all = upper + lower + nums + special;

  let result = "";
  result += upper[Math.floor(Math.random() * upper.length)];
  result += lower[Math.floor(Math.random() * lower.length)];
  result += nums[Math.floor(Math.random() * nums.length)];
  result += special[Math.floor(Math.random() * special.length)];

  for (let i = result.length; i < safeLength; i++) {
    result += all[Math.floor(Math.random() * all.length)];
  }

  return result
    .split("")
    .sort(() => Math.random() - 0.5)
    .join("");
}

// function toValidDate(value) {
//   if (!value) return null;
//   const date = new Date(value);
//   return Number.isNaN(date.getTime()) ? null : date;
// }

// function getOrderEndDate(order) {
//   return (
//     toValidDate(order?.endDate) ||
//     toValidDate(order?.subscriptionExpiresAt) ||
//     toValidDate(order?.validUntil) ||
//     null
//   );
// }

// function isCanceledOrder(order) {
//   const cancellationEffective = String(
//     order?.cancellationEffective || ""
//   ).trim();
//   const canceledAt = order?.canceledAt || order?.cancelledAt;

//   return !!canceledAt || cancellationEffective === "IMMEDIATELY";
// }

// async function getBlockingActiveSubscription() {
//   const member = await currentMember.getMember();
//   if (!member?._id) return null;

//   const memberOrders = await orders.listCurrentMemberOrders();
//   const now = new Date();

//   return (
//     (memberOrders || []).find((order) => {
//       const status = String(order?.status || "").toUpperCase();
//       const endDate = getOrderEndDate(order);

//       return (
//         status === "ACTIVE" &&
//         endDate &&
//         endDate > now &&
//         !isCanceledOrder(order)
//       );
//     }) || null
//   );
// }
