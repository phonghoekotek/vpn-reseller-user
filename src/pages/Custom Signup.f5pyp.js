import { authentication } from 'wix-members-frontend';

$w.onReady(function () {
    $w('#signupButton').onClick(async () => {
        const email = $w('#email').value.trim();
        const password = $w('#password').value;
    
        $w('#errorText').text = '';
        $w('#errorText').hide();
    
        if (!email || !password) {
          $w('#errorText').text = 'Please enter email and password.';
          $w('#errorText').show();
          return;
        }
    
        try {
          const result = await authentication.register(email, password);
          console.log('Signup success:', result);
        } catch (err) {
          $w('#errorText').text = err?.message || 'Signup failed.';
          $w('#errorText').show();
        }
      });
});