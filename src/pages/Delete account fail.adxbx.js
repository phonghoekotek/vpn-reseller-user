import wixWindowFrontend from 'wix-window-frontend';

$w.onReady(function () {
  const context = wixWindowFrontend.lightbox.getContext() || {};

  $w('#failMessageText').text =
    context.message || 'Failed to delete the account.';

  if ($w('#closeIcon')) {
    $w('#closeIcon').onClick(() => {
      wixWindowFrontend.lightbox.close();
    });
  }
});