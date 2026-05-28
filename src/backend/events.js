import wixData from "wix-data";
import {
  disableVpnAccount,
  enableVpnAccount,
  expireVpnAccount,
} from "./vpn/vpnResellersCore";
import { deleteVpnAccount } from "./vpn/vpnResellersCore";
import { finalizePendingVpnAccount } from "./vpn/vpnResellersCore";
import { VPN_ACCOUNTS_COLLECTION, VPN_STATUS } from "../public/config";

/**
 * PURCHASED:
 * - if account exists in DB => reEnable + set Active
 * - if no DB row => skip
 */
export async function wixPricingPlans_onOrderPurchased(event) {
  console.log("[onOrderPurchased] raw event:", JSON.stringify(event, null, 2));

  try {
    const order = getOrderFromEvent(event);

    if (!order) {
      console.log("[onOrderPurchased] no order, skip");
      return;
    }

    console.log("[onOrderPurchased] parsed order:", {
      orderId: order?._id,
      subscriptionId: order?.subscriptionId,
      memberId: order?.buyer?.memberId,
      contactId: order?.buyer?.contactId,
      planId: order?.planId,
      planName: order?.planName,
      status: order?.status,
      endDate: order?.endDate,
    });

    const pendingAccount = await findPendingNewAccount(order);

    if (pendingAccount) {
      console.log(
        "[onOrderPurchased] pending account found, creating new VPN account:",
        {
          itemId: pendingAccount._id,
          vpnUsername: pendingAccount.vpnUsername,
        }
      );

      const result = await finalizePendingVpnAccount({
        memberId: order?.buyer?.memberId,
        crmContactId: order?.buyer?.contactId,
        pricingPlanOrderId: order?._id,
        subscriptionId: order?.subscriptionId,
        planId: order?.planId,
        planName: order?.planName || null,
        subscriptionExpiresAt: order?.endDate,
      });

      console.log("[onOrderPurchased] finalize result:", result);

      if (!result.ok) {
        throw new Error(
          result.message || "Failed to finalize pending VPN account"
        );
      }

      return;
    }

    const existingAccount = await findExistingAccountForRenew(order);

    if (!existingAccount) {
      console.log(
        "[onOrderPurchased] no pending or existing VPN account found, skip"
      );
      return;
    }

    console.log(
      "[onOrderPurchased] existing account found, renewing current VPN account:",
      {
        itemId: existingAccount._id,
        vpnUsername: existingAccount.vpnUsername,
        status: existingAccount.status,
        externalId: existingAccount.vpnAccountExternalId,
      }
    );

    await renewExistingVpnAccount({
      order,
      account: existingAccount,
    });
  } catch (error) {
    console.error("[onOrderPurchased] failed:", error?.message, error);
  }
}

/**
 * CANCEL:
 * - disable external account
 * - delete DB row
 */
export async function wixPricingPlans_onOrderCanceled(event) {
  console.log("[onOrderCanceled] raw event:", JSON.stringify(event, null, 2));

  try {
    const order = getOrderFromEvent(event);
    if (!order) return;

    const item = await findVpnAccountRecordStrict(order);

    if (!item) return;

    const externalId = String(item?.vpnAccountExternalId || "").trim();
    if (externalId) {
      try {
        await disableVpnAccount(externalId);
      } catch (error) {
        if (error?.message?.includes("Account not found")) {
          console.log(
            "[onOrderCanceled] External account already missing, skip disable.",
            externalId
          );
        } else {
          throw error;
        }
      }
    }

    try {
      await updateVpnAccountStatus(item, VPN_STATUS.SUSPENDED);
    } catch (error) {
      const message = String(error?.message || "");
      if (message.includes("WDE0073") || message.includes("does not exist")) {
        console.log(
          "[onOrderCanceled] Record already removed, skip.",
          item?._id
        );
        return;
      }
      throw error;
    }

    console.log("[onOrderCanceled] VPN disabled and DB marked Suspended:", {
      orderId: order?._id,
      subscriptionId: order?.subscriptionId,
      vpnUsername: item?.vpnUsername || null,
    });
  } catch (error) {
    console.error("[onOrderCanceled] failed:", error?.message, error);
  }
}

/**
 * ENDED / EXPIRED:
 * - disable external account
 * - keep DB row
 * - set status = Suspended
 *
 * If the cancel handler has already deleted the previous row, it will automatically skip.
 */
export async function wixPricingPlans_onOrderEnded(event) {
  console.log("[onOrderEnded] raw event:", JSON.stringify(event, null, 2));
  try {
    const order = event?.data?.order;
    if (!order) return;

    const item = await findVpnAccountRecordStrict(order);
    const eventSubscriptionId = String(order?.subscriptionId || "").trim();
    const itemSubscriptionId = String(item?.subscriptionId || "").trim();

    if (
      eventSubscriptionId &&
      itemSubscriptionId &&
      eventSubscriptionId !== itemSubscriptionId
    ) {
      console.log("[onOrderEnded] subscription mismatch, skip old event:", {
        eventSubscriptionId,
        itemSubscriptionId,
        itemId: item?._id,
        vpnUsername: item?.vpnUsername,
      });
      return;
    }
    if (!item) {
      console.log("[onOrderEnded] No DB record found, skip.", order?._id);
      return;
    }

    const vpnAccountExternalId = String(
      item?.vpnAccountExternalId || ""
    ).trim();

    if (vpnAccountExternalId) {
      try {
        await disableVpnAccount(vpnAccountExternalId);
      } catch (error) {
        if (error?.message?.includes("Account not found")) {
          console.log(
            "[onOrderEnded] External account already missing, skip disable.",
            vpnAccountExternalId
          );
        } else {
          throw error;
        }
      }
    }

    try {
      await updateVpnAccountStatus(item, VPN_STATUS.SUSPENDED);
    } catch (error) {
      const message = String(error?.message || "");
      if (message.includes("WDE0073") || message.includes("does not exist")) {
        console.log(
          "[onOrderEnded] Record already removed by cancel flow, skip.",
          item?._id
        );
        return;
      }
      throw error;
    }

    console.log("[onOrderEnded] VPN disabled and DB marked Suspended:", {
      orderId: order?._id,
      subscriptionId: order?.subscriptionId,
      memberId: order?.buyer?.memberId,
      vpnUsername: item?.vpnUsername || null,
    });
  } catch (error) {
    console.error("[onOrderEnded] failed:", error?.message, error);
  }
}

export async function extendVpnAccount({ vpnAccountExternalId, expiresAt }) {
  const accountValue = String(vpnAccountExternalId || "").trim();

  if (!accountValue) {
    throw new Error("vpnAccountExternalId is required");
  }

  return expireVpnAccount({ vpnAccountExternalId, expiresAt });
}

async function findPendingNewAccount(order) {
  const memberId = String(order?.buyer?.memberId || "").trim();

  if (!memberId) return null;

  const res = await wixData
    .query(VPN_ACCOUNTS_COLLECTION)
    .eq("memberId", memberId)
    .eq("status", VPN_STATUS.PENDING)
    .isEmpty("vpnAccountExternalId")
    .descending("_createdDate")
    .limit(1)
    .find({ suppressAuth: true });

  return res.items[0] || null;
}

async function findExistingAccountForRenew(order) {
  const memberId = String(order?.buyer?.memberId || "").trim();

  if (!memberId) return null;

  const res = await wixData
    .query(VPN_ACCOUNTS_COLLECTION)
    .eq("memberId", memberId)
    .isNotEmpty("vpnAccountExternalId")
    .descending("_createdDate")
    .limit(1)
    .find({ suppressAuth: true });

  return res.items[0] || null;
}

async function updateVpnAccountStatus(item, nextStatus, extra = {}) {
  return wixData.update(
    VPN_ACCOUNTS_COLLECTION,
    {
      ...item,
      status: nextStatus,
      accountSuspendedAt: new Date(),
      ...extra,
    },
    { suppressAuth: true }
  );
}

async function removeVpnAccountRecord(itemId) {
  return wixData.remove(VPN_ACCOUNTS_COLLECTION, itemId, {
    suppressAuth: true,
  });
}

async function findVpnAccountRecordStrict(order) {
  const subscriptionId = String(order?.subscriptionId || "").trim();
  const pricingPlanOrderId = String(order?._id || "").trim();

  console.log("[findVpnAccountRecordStrict] input:", {
    orderId: pricingPlanOrderId,
    subscriptionId,
    planId: order?.planId,
    planName: order?.planName,
  });

  if (subscriptionId) {
    const bySubscription = await wixData
      .query(VPN_ACCOUNTS_COLLECTION)
      .eq("subscriptionId", subscriptionId)
      .descending("_createdDate")
      .limit(1)
      .find({ suppressAuth: true });

    if (bySubscription.items.length) {
      return bySubscription.items[0];
    }
  }

  if (pricingPlanOrderId) {
    const byOrder = await wixData
      .query(VPN_ACCOUNTS_COLLECTION)
      .eq("pricingPlanOrderId", pricingPlanOrderId)
      .descending("_createdDate")
      .limit(1)
      .find({ suppressAuth: true });

    if (byOrder.items.length) {
      return byOrder.items[0];
    }
  }

  console.log("[findVpnAccountRecordStrict] no strict record found");
  return null;
}

async function renewExistingVpnAccount({ order, account }) {
  const externalId = String(account?.vpnAccountExternalId || "").trim();

  if (!externalId) {
    throw new Error("Missing VPN external account ID");
  }

  const oldStatus = String(account.status || "")
    .trim()
    .toLowerCase();
  const newExpiry = order?.endDate ? new Date(order.endDate) : null;

  let apiResult = null;

  if (oldStatus === "active") {
    console.log("[renewExistingVpnAccount] old status Active → call /expire:", {
      externalId,
      newExpiry,
    });

    apiResult = await expireVpnAccount({
      vpnAccountExternalId: externalId,
      expiresAt: newExpiry,
    });
  } else {
    console.log(
      "[renewExistingVpnAccount] old status not Active → call enable:",
      {
        externalId,
        oldStatus,
        newExpiry,
      }
    );

    apiResult = await enableVpnAccount(externalId);
  }

  console.log("[renewExistingVpnAccount] API result:", apiResult);

  const apiData = apiResult?.data || {};
  const apiExpiry = apiData?.expired_at ? new Date(apiData.expired_at) : null;

  const updated = await wixData.update(
    VPN_ACCOUNTS_COLLECTION,
    {
      ...account,

      status: VPN_STATUS.ACTIVE,
      apiAccountStatus: apiData?.status || "Active",

      pricingPlanOrderId: order?._id ? String(order._id) : null,
      subscriptionId: order?.subscriptionId
        ? String(order.subscriptionId)
        : null,
      planId: order?.planId ? String(order.planId) : account.planId || null,
      planName: order?.planName || account.planName || null,

      subscriptionExpiresAt:
        apiExpiry && !Number.isNaN(apiExpiry.getTime()) ? apiExpiry : newExpiry,

      accountSuspendedAt: null,
      apiUpdatedAt: new Date(),
    },
    { suppressAuth: true }
  );

  console.log(
    "[renewExistingVpnAccount] DB updated after successful API call:",
    {
      itemId: updated._id,
      vpnUsername: updated.vpnUsername,
      oldStatus,
      newStatus: updated.status,
      apiAccountStatus: updated.apiAccountStatus,
      subscriptionId: updated.subscriptionId,
      subscriptionExpiresAt: updated.subscriptionExpiresAt,
    }
  );

  return updated;
}

function getOrderFromEvent(event) {
  return event?.data?.order || event?.order || event || null;
}
