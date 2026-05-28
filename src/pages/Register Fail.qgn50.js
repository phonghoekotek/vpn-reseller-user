import wixWindow from 'wix-window';

$w.onReady(function () {
    const data = wixWindow.lightbox.getContext();
    const rawMessage = (data?.message || '').trim();
  
    if (rawMessage) {
      $w('#errorDetailText').text = rawMessage;
    } else {
      $w('#errorDetailText').text = 'An error occurred during registration.';
    }
  
    $w('#retryBtn').onClick(() => {
      wixWindow.lightbox.close();
    });
  
    $w('#closeIcon').onClick(() => {
      wixWindow.lightbox.close();
    });
  });