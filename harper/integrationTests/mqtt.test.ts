/**
 * Verifies the MQTT pub/sub messaging path — the core of this starter.
 *
 * The `Sensors` table is exported, so Harper maps the MQTT topic `Sensors/{id}`
 * to that record: publishing to `Sensors/102` upserts the record, and a
 * subscriber to the same topic receives the published payload. This test
 * connects two MQTT clients (one subscriber, one publisher) to the running
 * Harper instance and asserts the message is delivered end to end.
 */
import { suite, test, before, after } from 'node:test';
import { ok, deepStrictEqual } from 'node:assert/strict';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { connectAsync, type IClientOptions, type MqttClient } from 'mqtt';
import { setupHarperWithFixture, teardownHarper, type ContextWithHarper } from '@harperfast/integration-testing';

const require = createRequire(import.meta.url);
// harper's `exports` map only exposes ".", so 'harper/dist/bin/harper.js' is
// not resolvable; resolve the CLI from the package main entry instead.
const harperBinPath = resolve(dirname(require.resolve('harper')), 'bin/harper.js');

const FIXTURE_PATH = resolve(dirname(fileURLToPath(import.meta.url)), 'fixture');
const MQTT_PORT = 1883;

function mqttOptions(ctx: ContextWithHarper): IClientOptions {
	return {
		username: ctx.harper.admin.username,
		password: ctx.harper.admin.password,
		protocolVersion: 5 as const,
		reconnectPeriod: 0,
	};
}

suite('MQTT pub/sub', (ctx: ContextWithHarper) => {
	before(async () => {
		await setupHarperWithFixture(ctx, FIXTURE_PATH, { harperBinPath });
	});

	after(async () => {
		await teardownHarper(ctx);
	});

	test('subscriber receives a message published to Sensors/102', async () => {
		const brokerUrl = `mqtt://${ctx.harper.hostname}:${MQTT_PORT}`;
		const topic = 'Sensors/102';
		const payload = { id: '102', temp: 68.25, location: 'cold-storage' };

		let subscriber: MqttClient | undefined;
		let publisher: MqttClient | undefined;
		try {
			subscriber = await connectAsync(brokerUrl, mqttOptions(ctx));

			const received = new Promise<Buffer>((resolvePromise, reject) => {
				const timer = setTimeout(() => reject(new Error('timed out waiting for MQTT message')), 15000);
				subscriber!.on('message', (_topic, message) => {
					clearTimeout(timer);
					resolvePromise(message);
				});
			});

			await subscriber.subscribeAsync(topic, { qos: 1 });

			publisher = await connectAsync(brokerUrl, mqttOptions(ctx));
			await publisher.publishAsync(topic, JSON.stringify(payload), { qos: 1 });

			const message = await received;
			const decoded = JSON.parse(message.toString()) as Record<string, unknown>;
			deepStrictEqual(decoded.temp, payload.temp);
			deepStrictEqual(decoded.location, payload.location);
		} finally {
			await publisher?.endAsync();
			await subscriber?.endAsync();
		}
	});

	test('published MQTT message is persisted and readable over REST', async () => {
		const brokerUrl = `mqtt://${ctx.harper.hostname}:${MQTT_PORT}`;
		const topic = 'Sensors/103';
		const payload = { id: '103', temp: 70.0, location: 'lab' };

		let publisher: MqttClient | undefined;
		try {
			publisher = await connectAsync(brokerUrl, mqttOptions(ctx));
			await publisher.publishAsync(topic, JSON.stringify(payload), { qos: 1, retain: true });
		} finally {
			await publisher?.endAsync();
		}

		const token = Buffer.from(`${ctx.harper.admin.username}:${ctx.harper.admin.password}`).toString('base64');

		// Poll the REST surface until the upsert from the MQTT publish lands.
		let body: Record<string, unknown> | undefined;
		for (let attempt = 0; attempt < 20; attempt++) {
			const res = await fetch(`${ctx.harper.httpURL}/Sensors/103`, {
				headers: { Authorization: `Basic ${token}` },
			});
			if (res.status === 200) {
				body = (await res.json()) as Record<string, unknown>;
				break;
			}
			await new Promise((r) => setTimeout(r, 250));
		}

		ok(body, 'sensor record was not persisted from the MQTT publish');
		deepStrictEqual(body.temp, payload.temp);
		deepStrictEqual(body.location, payload.location);
	});
});
