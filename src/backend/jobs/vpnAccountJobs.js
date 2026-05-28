import wixData from "wix-data";
import { deleteVpnAccount } from "../vpn/vpnResellersCore";
import { triggeredEmails } from "wix-crm-backend";
import {
  VPN_ACCOUNTS_COLLECTION,
  VPN_SITE_SETTINGS,
  DEFAULT_DELETE_AFTER_DAYS,
  DEFAULT_WARNING_BEFORE_DAYS,
  PAGE_SIZE,
  VPN_STATUS,
} from "../../public/config";

export async function findVpnEmailSettings() {
  const res = await wixData
    .query(VPN_SITE_SETTINGS)
    .limit(1)
    .find({ suppressAuth: true });

  const settings = res.items?.[0] || {};

  const deleteAfterSuspendedDays = Number(settings.deleteAfterSuspendedDays);
  const deleteWarningLeadTimeDays = Number(settings.deleteWarningLeadTimeDays);

  return {
    deleteAfterSuspendedDays:
      Number.isFinite(deleteAfterSuspendedDays) && deleteAfterSuspendedDays > 0
        ? deleteAfterSuspendedDays
        : DEFAULT_DELETE_AFTER_DAYS,

    deleteWarningLeadTimeDays:
      Number.isFinite(deleteWarningLeadTimeDays) &&
      deleteWarningLeadTimeDays > 0
        ? deleteWarningLeadTimeDays
        : DEFAULT_WARNING_BEFORE_DAYS,
  };
}

function startOfDay(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

function addDays(date, days) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

async function removeVpnAccountRecord(itemId) {
  return wixData.remove(VPN_ACCOUNTS_COLLECTION, itemId, {
    suppressAuth: true,
  });
}

async function deleteExternalAccount(item) {
  const externalId = String(item?.vpnAccountExternalId || "").trim();

  if (!externalId) {
    return {
      ok: true,
      skipped: true,
      reason: "Missing vpnAccountExternalId",
    };
  }

  try {
    const deleteRes = await deleteVpnAccount({
      vpnAccountExternalId: externalId,
    });

    return {
      ok: true,
      skipped: false,
      deleteRes,
    };
  } catch (error) {
    const message = String(error?.message || "");

    if (
      message.includes("Account not found") ||
      message.includes("not found") ||
      message.includes("404")
    ) {
      return {
        ok: true,
        skipped: false,
        alreadyMissing: true,
      };
    }

    throw error;
  }
}

async function processDueSuspendedAccount(item) {
  await deleteExternalAccount(item);
  await removeVpnAccountRecord(item._id);
}

async function updateVpnAccountRecord(item, extra = {}) {
  return wixData.update(
    VPN_ACCOUNTS_COLLECTION,
    {
      ...item,
      ...extra,
      apiUpdatedAt: new Date(),
    },
    { suppressAuth: true }
  );
}

function getDaysBetween(fromDate, toDate) {
  const from = startOfDay(fromDate);
  const to = startOfDay(toDate);
  const diffMs = to.getTime() - from.getTime();
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

export async function cleanupSuspendedVpnAccountsJob() {
  const startedAt = new Date();

  let scanned = 0;
  let deleted = 0;
  let failed = 0;
  let warned = 0;

  try {
    console.log("[cleanupSuspendedVpnAccountsJob] start");

    const today = startOfDay(startedAt);

    const { deleteAfterSuspendedDays, deleteWarningLeadTimeDays } =
      await findVpnEmailSettings();

    console.log("[cleanupSuspendedVpnAccountsJob] email settings:", {
      deleteAfterSuspendedDays,
      deleteWarningLeadTimeDays,
    });

    let result = await wixData
      .query(VPN_ACCOUNTS_COLLECTION)
      .eq("status", VPN_STATUS.SUSPENDED)
      .ascending("accountSuspendedAt")
      .limit(PAGE_SIZE)
      .find({ suppressAuth: true });

    console.log("[cleanupSuspendedVpnAccountsJob] result", result);

    while (true) {
      const items = result.items || [];

      if (!items.length) {
        break;
      }

      for (const item of items) {
        scanned += 1;

        try {
          if (!item?._id) {
            console.log(
              "[cleanupSuspendedVpnAccountsJob] Skip item without _id"
            );
            continue;
          }

          if (!item?.accountSuspendedAt) {
            console.log(
              "[cleanupSuspendedVpnAccountsJob] Skip missing accountSuspendedAt:",
              item._id
            );
            continue;
          }

          const suspendedAt = new Date(item.accountSuspendedAt);

          if (Number.isNaN(suspendedAt.getTime())) {
            console.log(
              "[cleanupSuspendedVpnAccountsJob] Skip invalid accountSuspendedAt:",
              item._id
            );
            continue;
          }

          const daysSinceSuspended = getDaysBetween(suspendedAt, today);
          const daysUntilDelete = deleteAfterSuspendedDays - daysSinceSuspended;

          console.log("[cleanupSuspendedVpnAccountsJob] item check:", {
            recordId: item._id,
            vpnUsername: item?.vpnUsername || null,
            accountSuspendedAt: item.accountSuspendedAt,
            daysSinceSuspended,
            daysUntilDelete,
            deleteAfterSuspendedDays,
            willDelete: daysSinceSuspended >= deleteAfterSuspendedDays,
          });

          if (
            daysUntilDelete <= deleteWarningLeadTimeDays &&
            daysUntilDelete > 0 &&
            !item?.deleteWarningEmailSentAt
          ) {
            try {
              const memberId = String(item?.memberId || "").trim();

              if (!memberId) {
                console.log(
                  "[cleanupSuspendedVpnAccountsJob] Skip warning email, missing memberId:",
                  item._id
                );
                continue;
              }

              const deleteDate = addDays(suspendedAt, deleteAfterSuspendedDays);
              const formattedDeleteDate = deleteDate.toLocaleDateString(
                "en-US",
                {
                  year: "numeric",
                  month: "long",
                  day: "numeric",
                }
              );

              await triggeredEmails.emailMember(
                "vpnDeleteWarning3Days",
                memberId,
                {
                  variables: {
                    daysLeft: String(daysUntilDelete),
                    deleteDate: formattedDeleteDate,
                    vpnUsername: String(item?.vpnUsername || ""),
                    name: String(item?.planName || ""),
                  },
                }
              );

              await updateVpnAccountRecord(item, {
                deleteWarningEmailSentAt: new Date(),
              });

              warned += 1;

              console.log(
                "[cleanupSuspendedVpnAccountsJob] Warning email sent:",
                {
                  recordId: item._id,
                  vpnUsername: item?.vpnUsername || null,
                  daysUntilDelete,
                }
              );
            } catch (warningError) {
              console.error(
                "[cleanupSuspendedVpnAccountsJob] Warning email failed:",
                {
                  recordId: item._id,
                  message: warningError?.message || "Unknown error",
                }
              );
            }
          }

          if (daysSinceSuspended >= deleteAfterSuspendedDays) {
            await processDueSuspendedAccount(item);
            deleted += 1;

            console.log("[cleanupSuspendedVpnAccountsJob] Deleted account:", {
              recordId: item._id,
              memberId: item?.memberId || null,
              vpnUsername: item?.vpnUsername || null,
              accountSuspendedAt: item?.accountSuspendedAt || null,
            });
          }
        } catch (itemError) {
          failed += 1;

          console.error("[cleanupSuspendedVpnAccountsJob] Item failed:", {
            recordId: item?._id || null,
            message: itemError?.message || "Unknown error",
          });
        }
      }

      if (!result.hasNext()) {
        break;
      }

      result = await result.next();
    }

    console.log("[cleanupSuspendedVpnAccountsJob] Done:", {
      startedAt,
      scanned,
      deleted,
      failed,
    });
  } catch (error) {
    console.error("[cleanupSuspendedVpnAccountsJob] failed:", {
      message: error?.message || "Unknown error",
      scanned,
      deleted,
      failed,
    });
  }
}
