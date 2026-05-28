import wixWindowFrontend from 'wix-window-frontend';

$w.onReady(function () {
  const context = wixWindowFrontend.lightbox.getContext() || {};

  $w('#successMessageText').text =
    context.message || 'Your account was deleted successfully.';

  $w('#gotItBtn').onClick(() => {
    wixWindowFrontend.lightbox.close({ deleted: true });
  });

  if ($w('#closeIcon')) {
    $w('#closeIcon').onClick(() => {
      wixWindowFrontend.lightbox.close({ deleted: true });
    });
  }
});