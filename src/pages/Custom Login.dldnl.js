import wixLocation from 'wix-location';
import wixWindow from 'wix-window';
import wixData from 'wix-data';

$w.onReady(function () {
  $w('#generalErrMsg').hide();

  $w('#submit').onClick(async () => {
    const username = $w('#email').value?.trim();
    const password = $w('#password').value?.trim();

    const result = await wixData.query('UserLogin')
      .eq('username', username)
      .eq('password', password)
      .find({ suppressAuth: true });

    if (result.items.length > 0) {
      wixWindow.lightbox.close();
      wixLocation.to('/home');
    } else {
      $w('#generalErrMsg').text = 'Wrong username or password';
      $w('#generalErrMsg').show();
    }
  });
});