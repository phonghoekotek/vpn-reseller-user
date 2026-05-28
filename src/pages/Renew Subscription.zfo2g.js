import wixLocation from "wix-location";
import { session } from "wix-storage-frontend";

let renewMode = "";

$w.onReady(function () {
  const username = session.getItem("username");
  const bullet = "•";

  $w("#newAccountFeaturesText").text = [
    `${bullet} Choose a new username`,
    `${bullet} Set a new password`,
    `${bullet} Use this for a fresh account`,
  ].join("\n");

  $w("#currentAccountFeaturesText").text = [
    `${bullet} Username: ${username}`,
    `${bullet} Password stays unchanged`,
    `${bullet} Best for simple renewal`,
  ].join("\n");

  $w("#useCurrentAccountBox").onClick(() => {
    renewMode = "current";
    selectRenewMode("current");
  });

  $w("#createNewAccountBox").onClick(() => {
    renewMode = "new";
    selectRenewMode("new");
  });

  $w("#renewCancelBtn").onClick(() => {
    wixLocation.to("/my-vpn-account");
  });

  $w("#renewContinueBtn").onClick(() => {
    if (renewMode === "current") {
      session.setItem("renewMode", "current");
      wixLocation.to("/pricing-plans/plans-pricing");
      return;
    }

    if (renewMode === "new") {
      session.setItem("renewMode", "new");
      wixLocation.to("/active-subscription-warning?reason=existingAccount");
      return;
    }
  });
});

function selectRenewMode(mode) {
  const activeColor = "#4F83F1";
  const inactiveColor = "#000000";

  $w("#useCurrentAccountBox").style.borderColor = inactiveColor;
  $w("#useCurrentAccountBox").style.borderWidth = "1px";

  $w("#createNewAccountBox").style.borderColor = inactiveColor;
  $w("#createNewAccountBox").style.borderWidth = "1px";

  if (mode === "current") {
    $w("#useCurrentAccountBox").style.borderColor = activeColor;
    $w("#useCurrentAccountBox").style.borderWidth = "2px";
  } else {
    $w("#createNewAccountBox").style.borderColor = activeColor;
    $w("#createNewAccountBox").style.borderWidth = "2px";
  }
}
