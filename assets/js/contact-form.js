(function () {
	var form = document.querySelector('.quote-form');
	var status = document.getElementById('form-status');
	var button = form.querySelector('button[type="submit"]');

	form.addEventListener('submit', async function (event) {
		event.preventDefault();
		var data = new FormData(form);
		if (!data.get('cf-turnstile-response')) {
			status.textContent = 'Please wait for the spam check to finish, then try again.';
			return;
		}

		button.disabled = true;
		status.textContent = 'Sending…';
		try {
			var response = await fetch(form.dataset.endpoint, { method: 'POST', body: data });
			var result = await response.json();
			if (result.ok) {
				form.reset();
				status.textContent = 'Thank you! Your request has been sent.';
			} else {
				status.textContent = result.error;
			}
		} catch (err) {
			status.textContent = 'Something went wrong and we could not confirm your request was sent. Please try again.';
		}
		button.disabled = false;
		// Each token works only once, so get a new one for the next attempt.
		if (window.turnstile) window.turnstile.reset();
	});
})();
