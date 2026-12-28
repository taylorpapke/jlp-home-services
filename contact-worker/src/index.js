// Checks contact form submissions with Turnstile, then forwards them to Google Forms.
const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const MAX_BODY_BYTES = 64 * 1024;
const LIMITS = { name: 200, email: 254, comments: 5000 };

export default {
	async fetch(request, env) {
		const origin = request.headers.get('Origin') || '';
		const allowed = env.ALLOWED_ORIGINS.split(',').map((o) => o.trim());
		if (!allowed.includes(origin)) return new Response('Forbidden', { status: 403 });

		const reply = (status, error) =>
			Response.json(error ? { ok: false, error } : { ok: true }, {
				status,
				headers: { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' },
			});

		if (request.method !== 'POST') return reply(405, 'Method not allowed.');
		if (Number(request.headers.get('Content-Length')) > MAX_BODY_BYTES) {
			return reply(413, 'Your message is too long.');
		}

		let form;
		try {
			form = await request.formData();
		} catch {
			return reply(400, 'Invalid submission.');
		}
		const field = (key) => {
			const value = form.get(key);
			return typeof value === 'string' ? value.trim() : '';
		};

		// Honeypot. Report an error instead of faking success, so a real
		// customer whose browser autofilled the field knows it wasn't sent.
		if (field('hp_extra')) return reply(400, 'We could not verify your request. Please reload the page and try again.');

		const name = field('name');
		const email = field('email');
		const comments = field('comments');
		if (!name || !comments || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
			return reply(400, 'Please fill in your name, a valid email and a message.');
		}
		if (name.length > LIMITS.name || email.length > LIMITS.email || comments.length > LIMITS.comments) {
			return reply(400, 'Your message is too long.');
		}

		const token = field('cf-turnstile-response');
		if (!token || token.length > 2048) return reply(403, 'Please complete the spam check and try again.');

		try {
			const check = await fetch(SITEVERIFY_URL, {
				method: 'POST',
				body: new URLSearchParams({
					secret: env.TURNSTILE_SECRET,
					response: token,
					remoteip: request.headers.get('CF-Connecting-IP') || '',
				}),
			});
			const result = await check.json();
			if (!result.success) {
				console.warn('Turnstile rejected', result['error-codes']);
				return reply(403, 'The spam check failed. Please try again.');
			}

			const sent = await fetch(`https://docs.google.com/forms/d/e/${env.GOOGLE_FORM_ID}/formResponse`, {
				method: 'POST',
				body: new URLSearchParams({
					[env.ENTRY_NAME]: name,
					[env.ENTRY_EMAIL]: email,
					[env.ENTRY_COMMENTS]: comments,
				}),
			});
			// Closed or sign-in-only forms redirect elsewhere and still return 200.
			if (!sent.ok || !new URL(sent.url).pathname.endsWith('/formResponse')) {
				throw new Error(`Google Forms did not accept the response (status ${sent.status})`);
			}
		} catch (err) {
			console.error(err.message);
			return reply(502, 'Something went wrong and your request was not sent. Please try again.');
		}
		return reply(200);
	},
};
