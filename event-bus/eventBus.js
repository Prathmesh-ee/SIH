const redis = require('redis');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { registry } = require('./contracts/registry');

const publisher = redis.createClient();
const subscriber = redis.createClient();
const EVENT_LOG_PATH = process.env.EVENT_BUS_LOG_PATH || path.join(__dirname, '.event-log.ndjson');
let redisAvailable = false;
let redisConnectAttempted = false;

publisher.on('error', (err) => {
    if (!redisAvailable) return;
    console.error('❌ Redis publisher error:', err);
});
subscriber.on('error', (err) => {
    if (!redisAvailable) return;
    console.error('❌ Redis subscriber error:', err);
});

async function connectRedis() {
    if (redisAvailable) return true;
    if (redisConnectAttempted) return false;
    redisConnectAttempted = true;

    try {
        if (!publisher.isOpen) await publisher.connect();
        if (!subscriber.isOpen) await subscriber.connect();
        redisAvailable = true;
        console.log('✅ Redis connected');
        return true;
    } catch (err) {
        redisAvailable = false;
        console.warn(`⚠️ Redis unavailable, using file-backed event log: ${EVENT_LOG_PATH}`);
        return false;
    }
}

function buildEnvelope(event, data, options = {}) {
    const contract = registry[event];
    if (!contract) {
        throw new Error(
            `Unknown event "${event}". Add it to contracts/registry.js before publishing.`
        );
    }

    const result = contract.schema.safeParse(data);
    if (!result.success) {
        throw new Error(
            `Invalid payload for "${event}": ${JSON.stringify(result.error.format())}`
        );
    }

    return {
        event,
        version: contract.version,
        eventId: crypto.randomUUID(),
        correlationId: options.correlationId || crypto.randomUUID(),
        source: options.source || 'unknown',
        timestamp: new Date().toISOString(),
        data: result.data,
    };
}

function appendFallbackEvent(envelope) {
    fs.mkdirSync(path.dirname(EVENT_LOG_PATH), { recursive: true });
    fs.appendFileSync(EVENT_LOG_PATH, `${JSON.stringify(envelope)}\n`);
}

/**
 * Publish an event onto the bus.
 * Validates payload against the contract in contracts/registry.js before sending.
 *
 * @param {string} event - event name, e.g. 'application.submitted'
 * @param {object} data - payload matching that event's schema
 * @param {object} [options]
 * @param {string} [options.source] - which service is publishing (defaults to 'unknown')
 * @param {string} [options.correlationId] - ties events from one workflow together;
 *        generated automatically if omitted
 */
async function publishEvent(event, data, options = {}) {
    const envelope = buildEnvelope(event, data, options);

    if (!redisAvailable) await connectRedis();
    if (redisAvailable) {
        await publisher.publish(event, JSON.stringify(envelope));
    } else {
        appendFallbackEvent(envelope);
    }
    return envelope;
}

/**
 * Subscribe to an event. Callback receives the parsed envelope
 * ({ event, version, eventId, correlationId, source, timestamp, data }).
 */
async function subscribeEvent(event, callback) {
    if (!redisAvailable) await connectRedis();
    if (!redisAvailable) {
        let offset = 0;
        const poll = () => {
            if (!fs.existsSync(EVENT_LOG_PATH)) return;
            const lines = fs.readFileSync(EVENT_LOG_PATH, 'utf8').split('\n').filter(Boolean);
            for (const line of lines.slice(offset)) {
                offset += 1;
                try {
                    const envelope = JSON.parse(line);
                    if (envelope.event === event) callback(envelope);
                } catch (err) {
                    console.error('❌ Failed to parse fallback event:', err);
                }
            }
        };
        poll();
        return setInterval(poll, 1000);
    }

    await subscriber.subscribe(event, (message) => {
        let envelope;
        try {
            envelope = JSON.parse(message);
        } catch (err) {
            console.error(`❌ Failed to parse message on "${event}":`, err);
            return;
        }
        try {
            callback(envelope);
        } catch (err) {
            // A subscriber's own logic failing should never crash the process
            // or block other subscribers — log and move on.
            console.error(`❌ Subscriber for "${event}" threw an error:`, err);
        }
    });
}

module.exports = { connectRedis, publishEvent, subscribeEvent };
