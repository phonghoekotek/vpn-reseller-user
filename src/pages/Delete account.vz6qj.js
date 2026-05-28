import wixWindowFrontend from "wix-window-frontend";
import { deleteMyVpnAccount } from "backend/vpn/vpnResellers";

$w.onReady(function () {
  if ($w("#closeIcon")) {
    $w("#closeIcon").onClick(() => {
      wixWindowFrontend.lightbox.close();
    });
  }

  $w("#deleteBtn").onClick(async () => {
    try {
      $w("#deleteBtn").disable();

      const res = await deleteMyVpnAccount();
      console.log("[deleteBtn] deleteMyVpnAccount res:", res);

      wixWindowFrontend.lightbox.close();

      if (res?.ok) {
        await wixWindowFrontend.openLightbox("Delete account successfully", {
          message: "Your account was deleted successfully.",
        });
      } else {
        await wixWindowFrontend.openLightbox("Delete account fail", {
          message: "Failed to delete the account.",
        });
      }
    } catch (error) {
      console.error("[deleteBtn] error:", error);

      wixWindowFrontend.lightbox.close();

      await wixWindowFrontend.openLightbox("Delete account fail", {
        message: "Failed to delete the account.",
      });
    } finally {
      $w("#deleteBtn").enable();
    }
  });
});
