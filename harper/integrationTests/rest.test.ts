/**
 * Verifies the REST publish/retrieve path that the pub/sub app is built on.
 *
 * The app exports the `Sensors` and `Topics` tables (schema.graphql) over REST.
 * Publishing a sensor reading is a PUT to /Sensors/{id}; subscribers read it
 * back over the same REST surface. This exercises the table-export backbone that
 * the MQTT/WS/SSE pub/sub layer shares.
 */
import { suite, test, before, after } from 'node:test';
import { strictEqual, deepStrictEqual } from 'node:assert/strict';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setupHarperWithFixture, teardownHarper, type ContextWithHarper } from '@harperfast/integration-testing';

const require = createRequire(import.meta.url);
// harper's `exports` map only exposes ".", so 'harper/dist/bin/harper.js' is
// not resolvable; resolve the CLI from the package main entry instead.
const harperBinPath = resolve(dirname(require.resolve('harper')), 'bin/harper.js');

const FIXTURE_PATH = resolve(dirname(fileURLToPath(import.meta.url)), 'fixture');

function authHeaders(ctx: ContextWithHarper): Record<string, string> {
	const { username, password } = ctx.harper.admin;
	const token = Buffer.from(`${username}:${password}`).toString('base64');
	return {
		'Authorization': `Basic ${token}`,
		'Content-Type': 'application/json',
	};
}

suite('REST pub/sub backbone', (ctx: ContextWithHarper) => {
	before(async () => {
		await setupHarperWithFixture(ctx, FIXTURE_PATH, { harperBinPath });
	});

	after(async () => {
		await teardownHarper(ctx);
	});

	test('PUT a sensor reading and read it back', async () => {
		const url = `${ctx.harper.httpURL}/Sensors/101`;
		const reading = { id: '101', temp: 72.5, location: 'warehouse' };

		const putRes = await fetch(url, {
			method: 'PUT',
			headers: authHeaders(ctx),
			body: JSON.stringify(reading),
		});
		strictEqual(putRes.ok, true, `PUT failed: ${putRes.status} ${await putRes.text()}`);

		const getRes = await fetch(url, { headers: authHeaders(ctx) });
		strictEqual(getRes.status, 200);
		const body = (await getRes.json()) as Record<string, unknown>;
		strictEqual(body.id, '101');
		strictEqual(body.temp, 72.5);
		strictEqual(body.location, 'warehouse');
	});

	test('PUT to Topics stores arbitrary message data', async () => {
		const url = `${ctx.harper.httpURL}/Topics/room-1`;
		const message = { id: 'room-1', data: { hello: 'world', n: 42 } };

		const putRes = await fetch(url, {
			method: 'PUT',
			headers: authHeaders(ctx),
			body: JSON.stringify(message),
		});
		strictEqual(putRes.ok, true, `PUT failed: ${putRes.status} ${await putRes.text()}`);

		const getRes = await fetch(url, { headers: authHeaders(ctx) });
		strictEqual(getRes.status, 200);
		const body = (await getRes.json()) as Record<string, unknown>;
		deepStrictEqual(body.data, { hello: 'world', n: 42 });
	});
});
