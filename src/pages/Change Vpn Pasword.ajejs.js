import wixWindowFrontend from "wix-window-frontend";
import { changeMyVpnPassword } from "backend/vpn/vpnResellers";

$w.onReady(function () {
  initPopup();

  $w("#showPasswordCheckbox").onChange(handleShowPasswordChange);
  $w("#newPasswordInput").onInput(clearMessages);
  $w("#newPasswordInput").onBlur(handlePasswordBlur);
  $w("#confirmPasswordInput").onInput(clearMessages);
  $w("#changePasswordBtn").onClick(handleChangePassword);

  if ($w("#closeIcon")) {
    $w("#closeIcon").onClick(() => {
      wixWindowFrontend.lightbox.close();
    });
  }
});

function initPopup() {
  hideError();
  hideSuccess();
  $w("#newPasswordInput").inputType = "password";
  $w("#confirmPasswordInput").inputType = "password";
}

function handleShowPasswordChange(event) {
  const type = event.target.checked ? "text" : "password";
  $w("#newPasswordInput").inputType = type;
  $w("#confirmPasswordInput").inputType = type;
}

function clearMessages() {
  hideError();
  hideSuccess();
}

function handlePasswordBlur() {
  const password = ($w("#newPasswordInput").value || "").trim();
  if (password && password.length < 6) {
    showError("Password must be at least 6 characters.");
  } else {
    hideError();
  }
}



async function handleChangePassword() {
  const newPassword = ($w("#newPasswordInput").value || "").trim();
  const confirmPassword = ($w("#confirmPasswordInput").value || "").trim();

  hideError();
  hideSuccess();

  if (!newPassword) {
    showError("New password is required.");
    return;
  }

  if (newPassword.length < 6) {
    showError("Password must be at least 6 characters.");
    return;
  }

  if (!confirmPassword) {
    showError("Please confirm your new password.");
    return;
  }

  if (newPassword !== confirmPassword) {
    showError("Passwords do not match.");
    return;
  }

  $w("#changePasswordBtn").disable();

  try {
    const result = await changeMyVpnPassword({ newPassword });

    if (!result?.ok) {
      showError("Failed to change the password.");
      return;
    }

    resetChangePasswordForm();
    wixWindowFrontend.lightbox.close({ refreshed: true });

    await openSuccessPopup(
      result?.message || "Your password was changed successfully."
    );
  } catch (error) {
    console.error("handleChangePassword error:", error);
    showError("Failed to change the password.");
  } finally {
    $w("#changePasswordBtn").enable();
  }
}

function resetChangePasswordForm() {
  $w("#newPasswordInput").value = "";
  $w("#confirmPasswordInput").value = "";
  $w("#showPasswordCheckbox").checked = false;
  $w("#newPasswordInput").inputType = "password";
  $w("#confirmPasswordInput").inputType = "password";
}

function showError(message) {
  $w("#errorText").text = message || "";
  $w("#errorText").expand();
  $w("#errorText").show();

  $w("#successText").collapse();
  $w("#successText").hide();
}

function hideError() {
  $w("#errorText").text = "";
  $w("#errorText").collapse();
  $w("#errorText").hide();
}

function hideSuccess() {
  $w("#successText").text = "";
  $w("#successText").collapse();
  $w("#successText").hide();
}

async function openSuccessPopup(message) {
  await wixWindowFrontend.openLightbox("Change Password Success", { message });
}
