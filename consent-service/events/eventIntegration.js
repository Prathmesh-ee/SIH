import { createRequire } from 'module';

const require = createRequire(import.meta.url);
let eventBus = null;
let connectPromise = null;

try {
  eventBus = require('../../event-bus/eventBus.js');
} catch (error) {
  console.warn('[Consent Service] Event bus unavailable. Consent service will keep running without Redis events.', error.message);
}

async function ensureEventBusConnected() {
  if (!eventBus?.connectRedis) return false;
  if (!connectPromise) {
    connectPromise = eventBus.connectRedis().catch((error) => {
      console.warn('[Consent Service] Redis event bus connection failed:', error.message);
      connectPromise = null;
      return false;
    });
  }
  await connectPromise;
  return true;
}

export const publishConsentEvent = async (eventName, payload) => {
  if (!eventBus?.publishEvent) {
    console.log(`[EVENT BUS FALLBACK] ${eventName}`, payload);
    return null;
  }

  const connected = await ensureEventBusConnected();
  if (!connected) {
    console.log(`[EVENT BUS FALLBACK] ${eventName}`, payload);
    return null;
  }

  try {
    return await eventBus.publishEvent(eventName, payload, { source: 'consent-service' });
  } catch (error) {
    console.error('[Consent Service] Failed to publish consent event:', error.message);
    return null;
  }
};
