import wixLocation from "wix-location";
import { session } from "wix-storage-frontend";

$w.onReady(function () {
  const query = wixLocation.query;
  const reason = query.reason || "";

  const username = query.username || session.getItem("username") || "";
  const status = query.status || session.getItem("status") || "--";
  const expiry = query.expiry || session.getItem("expiryDate");
  const expiryDate = expiry ? new Date(expiry) : null;

  const isExistingAccountWarning = reason === "existingAccount";

  if (isExistingAccountWarning) {
    $w("#warningTitle").text = "You already have a VPN account";
    $w("#warningDescription").text =
      "Your previous VPN account still exists. Please renew it or delete it before creating a new VPN account.";

    $w("#planNameText").text = username;
    $w("#cancelBtn").label = "Go to My VPN Account";
  } else {
    $w("#warningTitle").text = "You already have an active subscription";
    $w("#warningDescription").text =
      "To purchase a new VPN plan, please cancel your current subscription first.";

    $w("#planNameText").text = query.plan || "Current active plan";
    $w("#cancelBtn").label = "Cancel current plan";
  }

  $w("#statusText").text = `Status: ${status}`;

  $w("#expiryText").text =
    expiryDate && !Number.isNaN(expiryDate.getTime())
      ? `Expiry date: ${expiryDate.toLocaleDateString("en-US", {
          month: "short",
          day: "2-digit",
          year: "numeric",
        })}`
      : "Expiry date: --";

  $w("#cancelBtn").onClick(() => {
    if (isExistingAccountWarning) {
      wixLocation.to("/my-vpn-account");
      return;
    }

    wixLocation.to("/account/my-subscriptions");
  });

  $w("#backBtn").onClick(() => {
    wixLocation.to("/pricing-plans/plans-pricing");
  });
});
