import wixWindowFrontend from 'wix-window-frontend';

$w.onReady(function () {
  const context = wixWindowFrontend.lightbox.getContext() || {};
  const message = context.message || 'Action completed successfully.';

  $w('#successMessageText').text = message;

  if ($w('#closeIcon')) {
    $w('#closeIcon').onClick(() => {
      wixWindowFrontend.lightbox.close();
    });
  }
});