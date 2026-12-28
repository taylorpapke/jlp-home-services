import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';

const ORIGIN = 'https://www.jlphomeservices.com';
const env = {
	ALLOWED_ORIGINS: ORIGIN, TURNSTILE_SECRET: 's', GOOGLE_FORM_ID: 'FORM',
	ENTRY_NAME: 'entry.1', ENTRY_EMAIL: 'entry.2', ENTRY_COMMENTS: 'entry.3',
};
const good = { name: 'Ann', email: 'ann@example.com', comments: 'Hi', hp_extra: '', 'cf-turnstile-response': 't' };
let calls, human, googleUrl, googleStatus;

beforeEach(() => {
	calls = []; human = true; googleStatus = 200;
	googleUrl = 'https://docs.google.com/forms/d/e/FORM/formResponse';
	globalThis.fetch = async (url, init) => {
		calls.push({ url, body: init.body });
		if (url.includes('siteverify')) return Response.json({ success: human });
		return { ok: googleStatus === 200, status: googleStatus, url: googleUrl };
	};
});
const send = (fields = {}, origin = ORIGIN) => {
	const body = new FormData();
	for (const [k, v] of Object.entries({ ...good, ...fields })) body.set(k, v);
	return worker.fetch(new Request('https://w.test/', { method: 'POST', headers: { Origin: origin }, body }), env);
};

test('forwards a verified submission', async () => {
	const res = await send();
	assert.equal(res.status, 200);
	assert.equal(res.headers.get('Access-Control-Allow-Origin'), ORIGIN);
	assert.equal(calls[1].url, googleUrl);
	assert.equal(calls[1].body.get('entry.2'), 'ann@example.com');
});
test('rejects before any network call', async () => {
	for (const f of [{ hp_extra: 'x' }, { 'cf-turnstile-response': '' }, { email: 'bad' }, { comments: 'x'.repeat(5001) }]) {
		assert.ok((await send(f)).status >= 400);
	}
	assert.equal((await send({}, 'https://evil.test')).status, 403);
	assert.equal(calls.length, 0);
});
test('does not forward when Turnstile fails', async () => {
	human = false;
	assert.equal((await send()).status, 403);
	assert.equal(calls.length, 1);
});
test('reports an error when Google rejects or the form is closed', async () => {
	googleStatus = 400;
	assert.equal((await send()).status, 502);
	googleStatus = 200;
	googleUrl = 'https://docs.google.com/forms/d/e/FORM/closedform';
	assert.equal((await send()).status, 502);
});
