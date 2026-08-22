import express from 'express';
import axios from 'axios';
import { createRequire } from 'module';

const router = express.Router();
const require = createRequire(import.meta.url);

const SERVICE_TIMEOUT_MS = Number(process.env.INTEROP_SERVICE_TIMEOUT_MS || 15000);
const ADAPTERS = {
  municipal: {
    id: 'municipal',
    departmentId: 'mcgm',
    name: 'Municipal Corporation (MCGM)',
    baseUrl: process.env.MUNICIPAL_ADAPTER_URL || 'http://localhost:4001',
  },
  'fire-noc': {
    id: 'fire-noc',
    departmentId: 'fire_dept',
    name: 'State Fire & Emergency Services',
    baseUrl: process.env.FIRE_NOC_ADAPTER_URL || 'http://localhost:4002',
  },
  pollution: {
    id: 'pollution',
    departmentId: 'mpcb',
    name: 'Pollution Control Board (MPCB)',
    baseUrl: process.env.POLLUTION_ADAPTER_URL || 'http://localhost:4003',
  },
};

const REGULATORY_AGENT_URL = process.env.REGULATORY_AGENT_URL || 'http://localhost:8000';
const CONSENT_SERVICE_URL = process.env.CONSENT_SERVICE_URL || '';
const CONSENT_PURPOSE = 'Interop clearance data sharing';
let eventBus = null;
let eventBusConnectPromise = null;

try {
  eventBus = require('../../../event-bus/eventBus.js');
} catch (error) {
  console.warn('[interop] event-bus unavailable. Gateway will keep running without Redis events.', error.message);
}

const citizens = [
  {
    id: 'CITIZEN-001',
    name: 'Rajesh Kumar',
    company: 'Aditya Textiles Ltd',
    gstin: '27AABCA1234H1Z5',
    pan: 'AABCA1234H',
    verifiedFields: ['PAN Card Verification', 'GSTIN Registration', 'Corporate Identity', 'Land Record #402'],
    applications: [
      {
        id: 'APP-2026-8912',
        title: 'New Unit Setup (Manufacturing License)',
        sector: 'Textiles',
        submissionDate: '2026-08-10',
        lastUpdate: '2026-08-22',
        currentStatus: 'In Review',
        daysPending: 4,
        reusedFields: ['PAN Card Verification', 'GSTIN Registration'],
        overallProgress: 60,
        adapterRefs: { municipal: 'MUN-1001', 'fire-noc': 'FIRE-2001', pollution: 'POL-3001' },
        stages: [
          { name: 'Portal Submission', status: 'completed', date: '2026-08-10', dept: 'Single Window Portal' },
          { name: 'Municipal Clearance', status: 'completed', date: '2026-08-14', dept: 'MCGM (Mumbai)' },
          { name: 'Fire NOC Review', status: 'current', date: '2026-08-18', dept: 'Mumbai Fire Brigade' },
          { name: 'Pollution Control Clearance', status: 'pending', date: null, dept: 'MPCB' },
        ],
      },
      {
        id: 'APP-2026-3044',
        title: 'Fire NOC Renewal',
        sector: 'Textiles',
        submissionDate: '2026-08-01',
        lastUpdate: '2026-08-12',
        currentStatus: 'Approved',
        daysPending: 0,
        reusedFields: ['PAN Card Verification', 'Corporate Identity'],
        overallProgress: 100,
        adapterRefs: { 'fire-noc': 'FIRE-2002' },
        stages: [
          { name: 'Portal Submission', status: 'completed', date: '2026-08-01', dept: 'Single Window Portal' },
          { name: 'Fire Safety Inspection', status: 'completed', date: '2026-08-05', dept: 'Mumbai Fire Brigade' },
          { name: 'NOC Certificate Generation', status: 'completed', date: '2026-08-12', dept: 'Fire Services HQ' },
        ],
      },
      {
        id: 'APP-2026-7701',
        title: 'Pollution Clearance (Expansion Unit B)',
        sector: 'Textiles',
        submissionDate: '2026-08-20',
        lastUpdate: '2026-08-21',
        currentStatus: 'Pending',
        daysPending: 1,
        reusedFields: ['PAN Card Verification', 'GSTIN Registration', 'Land Record #402'],
        overallProgress: 35,
        adapterRefs: { pollution: 'POL-3003' },
        stages: [
          { name: 'Portal Submission', status: 'completed', date: '2026-08-20', dept: 'Single Window Portal' },
          { name: 'Initial Data Pre-fill Check', status: 'completed', date: '2026-08-21', dept: 'Auto-Verification Engine' },
          { name: 'State Pollution Review', status: 'current', date: '2026-08-22', dept: 'MPCB Technical Board' },
          { name: 'Final Consent Order', status: 'pending', date: null, dept: 'MPCB' },
        ],
      },
    ],
  },
  {
    id: 'CITIZEN-002',
    name: 'Sunita Deshmukh',
    company: 'Sahyadri Food Processing',
    gstin: '27BBBDE5678J1Z2',
    pan: 'BBBDE5678J',
    verifiedFields: ['PAN Card Verification', 'FSSAI License'],
    applications: [
      {
        id: 'APP-2026-5561',
        title: 'Factory Blueprint & Food Safety Permit',
        sector: 'Food Processing',
        submissionDate: '2026-08-05',
        lastUpdate: '2026-08-18',
        currentStatus: 'Approved',
        daysPending: 0,
        reusedFields: ['PAN Card Verification'],
        overallProgress: 100,
        adapterRefs: { municipal: 'MUN-1006' },
        stages: [
          { name: 'Portal Submission', status: 'completed', date: '2026-08-05', dept: 'Single Window Portal' },
          { name: 'FSSAI Audit', status: 'completed', date: '2026-08-12', dept: 'Food Safety Board' },
          { name: 'Final Approval', status: 'completed', date: '2026-08-18', dept: 'Pune Municipal Corp' },
        ],
      },
    ],
  },
  {
    id: 'CITIZEN-003',
    name: 'Amit Patel',
    company: 'Vanguard Manufacturing Corp',
    gstin: '24CCCFF9012K1Z9',
    pan: 'CCCFF9012K',
    verifiedFields: ['PAN Card Verification', 'GSTIN Registration'],
    applications: [
      {
        id: 'APP-2026-4410',
        title: 'Industrial Municipal Approval',
        sector: 'Manufacturing',
        submissionDate: '2026-08-20',
        lastUpdate: '2026-08-21',
        currentStatus: 'Pending',
        daysPending: 1,
        reusedFields: ['PAN Card Verification', 'GSTIN Registration'],
        overallProgress: 25,
        adapterRefs: { municipal: 'MUN-1002' },
        stages: [
          { name: 'Portal Submission', status: 'completed', date: '2026-08-20', dept: 'Single Window Portal' },
          { name: 'GIDC Clearance', status: 'current', date: '2026-08-21', dept: 'GIDC Gujarat' },
        ],
      },
    ],
  },
  {
    id: 'CITIZEN-004',
    name: 'Vikram Malhotra',
    company: 'Aura Pharmaceuticals',
    gstin: '27DDDGG3456L1Z4',
    pan: 'DDDGG3456L',
    verifiedFields: ['PAN Card Verification', 'Drug License'],
    applications: [
      {
        id: 'APP-2026-9022',
        title: 'Environmental Chemical NOC',
        sector: 'Pharmaceuticals',
        submissionDate: '2026-08-15',
        lastUpdate: '2026-08-18',
        currentStatus: 'Pending',
        daysPending: 5,
        reusedFields: ['PAN Card Verification'],
        overallProgress: 40,
        adapterRefs: { pollution: 'POL-3005' },
        stages: [
          { name: 'Portal Submission', status: 'completed', date: '2026-08-15', dept: 'Single Window Portal' },
          { name: 'Hazardous Chemical Audit', status: 'current', date: '2026-08-18', dept: 'State Pollution Board' },
        ],
      },
    ],
  },
];

const departmentConsents = [
  {
    id: 'mcgm',
    name: 'Municipal Corporation (MCGM)',
    desc: 'Primary municipal authority reviewing zoning and local clearances.',
    consents: { pan: true, gstin: true, pollution: false, fire: false, blueprint: true, electricity: false },
  },
  {
    id: 'fire_dept',
    name: 'State Fire & Emergency Services',
    desc: 'Verifying building fire safety and evacuation guidelines.',
    consents: { pan: true, gstin: false, pollution: false, fire: true, blueprint: true, electricity: false },
  },
  {
    id: 'mpcb',
    name: 'Pollution Control Board (MPCB)',
    desc: 'Regulating environmental emissions, disposal protocols, and ecological compliance.',
    consents: { pan: true, gstin: true, pollution: true, fire: false, blueprint: false, electricity: true },
  },
];

const departmentLookup = Object.fromEntries(departmentConsents.map((department) => [department.id, department]));

const consentStateByCitizen = new Map();

function getCitizen(citizenId) {
  return citizens.find((citizen) => citizen.id === citizenId) || citizens[0];
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function getConsentState(citizenId) {
  if (!consentStateByCitizen.has(citizenId)) {
    consentStateByCitizen.set(citizenId, clone(departmentConsents));
  }
  return consentStateByCitizen.get(citizenId);
}

async function publishGatewayEvent(eventName, payload) {
  if (!eventBus?.publishEvent) return null;

  try {
    if (eventBus.connectRedis) {
      if (!eventBusConnectPromise) {
        eventBusConnectPromise = eventBus.connectRedis().catch((error) => {
          eventBusConnectPromise = null;
          throw error;
        });
      }
      await eventBusConnectPromise;
    }
    return await eventBus.publishEvent(eventName, payload, { source: 'gateway' });
  } catch (error) {
    console.warn(`[interop] failed to publish ${eventName}: ${error.message}`);
    return null;
  }
}

function normalizeConsentServiceRows(rows, citizenId) {
  const state = clone(departmentConsents);
  if (!Array.isArray(rows)) return getConsentState(citizenId);

  for (const row of rows) {
    const target = state.find((department) => department.id === row.to_department);
    if (!target || row.status !== 'ACTIVE') continue;

    const dataTypes = Array.isArray(row.data_types) ? row.data_types : [];
    for (const field of Object.keys(target.consents)) {
      target.consents[field] = dataTypes.includes(field);
    }
  }

  consentStateByCitizen.set(citizenId, state);
  return state;
}

function statusToFrontend(status) {
  const normalized = String(status || '').toLowerCase();
  if (normalized === 'approved') return 'Approved';
  if (normalized === 'rejected') return 'Rejected';
  if (normalized === 'underreview' || normalized === 'under_review' || normalized === 'in review') return 'In Review';
  return 'Pending';
}

function statusToStage(status) {
  const frontendStatus = statusToFrontend(status);
  if (frontendStatus === 'Approved') return 'completed';
  if (frontendStatus === 'Pending') return 'pending';
  return 'current';
}

function computeProgress(statuses, fallbackProgress) {
  if (!statuses.length) return fallbackProgress;
  const score = statuses.reduce((total, status) => {
    const mapped = statusToFrontend(status);
    if (mapped === 'Approved') return total + 1;
    if (mapped === 'In Review') return total + 0.6;
    if (mapped === 'Rejected') return total + 0.25;
    return total + 0.25;
  }, 0);
  return Math.round((score / statuses.length) * 100);
}

async function fetchAdapterRecords(adapter) {
  const response = await axios.post(`${adapter.baseUrl}/fetch_record`, {}, { timeout: SERVICE_TIMEOUT_MS });
  return Array.isArray(response.data?.data) ? response.data.data : [];
}

async function fetchAllAdapterRecords() {
  const entries = await Promise.all(
    Object.values(ADAPTERS).map(async (adapter) => {
      try {
        return [adapter.id, await fetchAdapterRecords(adapter)];
      } catch (error) {
        console.warn(`[interop] ${adapter.id} adapter unavailable: ${error.message}`);
        return [adapter.id, []];
      }
    })
  );
  return Object.fromEntries(entries);
}

function mergeAdapterState(application, adapterRecords) {
  const app = clone(application);
  const refs = app.adapterRefs || {};
  const linked = Object.entries(refs)
    .map(([adapterId, recordId]) => {
      const adapter = ADAPTERS[adapterId];
      const record = (adapterRecords[adapterId] || []).find((item) => item.id === recordId);
      return record && adapter ? { adapter, record } : null;
    })
    .filter(Boolean);

  if (!linked.length) {
    delete app.adapterRefs;
    return app;
  }

  const statuses = linked.map(({ record }) => record.status);
  app.currentStatus = statuses.every((status) => statusToFrontend(status) === 'Approved')
    ? 'Approved'
    : statuses.some((status) => statusToFrontend(status) === 'In Review')
      ? 'In Review'
      : statusToFrontend(statuses[0]);
  app.overallProgress = computeProgress(statuses, app.overallProgress);
  app.lastUpdate = new Date().toISOString().slice(0, 10);
  app.departmentRecords = linked.map(({ adapter, record }) => ({
    departmentId: adapter.departmentId,
    department: adapter.name,
    recordId: record.id,
    status: statusToFrontend(record.status),
  }));

  const existingPortalStage = app.stages?.[0] || {
    name: 'Portal Submission',
    status: 'completed',
    date: app.submissionDate,
    dept: 'Single Window Portal',
  };
  app.stages = [
    existingPortalStage,
    ...linked.map(({ adapter, record }) => ({
      name: `${adapter.name} Review`,
      status: statusToStage(record.status),
      date: statusToFrontend(record.status) === 'Pending' ? null : app.lastUpdate,
      dept: adapter.name,
    })),
  ];

  delete app.adapterRefs;
  return app;
}

function normalizeAssistantResponse(data, sessionId) {
  const rawSources = data?.sources || data?.data?.sources || data?.contexts || [];
  const sources = rawSources.map((source) => {
    if (typeof source === 'string') return source;
    return source.source || source.title || source.url || JSON.stringify(source);
  });

  return {
    session_id: data?.session_id || data?.data?.session_id || sessionId,
    answer: data?.answer || data?.data?.answer || data?.response || 'No answer returned by regulatory knowledge engine.',
    sources,
    grounded: data?.grounded ?? data?.data?.grounded ?? sources.length > 0,
  };
}

async function proxyRequest(req, res, targetUrl, options = {}) {
  try {
    const response = await axios({
      method: options.method || req.method,
      url: targetUrl,
      data: req.body,
      params: options.params || req.query,
      timeout: SERVICE_TIMEOUT_MS,
      validateStatus: () => true,
    });
    return res.status(response.status).json(response.data);
  } catch (error) {
    return res.status(502).json({
      success: false,
      error: 'Downstream service unavailable',
      service: options.service || targetUrl,
      detail: error.message,
    });
  }
}

router.get('/health', async (req, res) => {
  const adapterHealth = await Promise.all(
    Object.values(ADAPTERS).map(async (adapter) => {
      try {
        await axios.post(`${adapter.baseUrl}/fetch_record`, {}, { timeout: 3000 });
        return { id: adapter.id, url: adapter.baseUrl, status: 'ok' };
      } catch (error) {
        return { id: adapter.id, url: adapter.baseUrl, status: 'unavailable', detail: error.message };
      }
    })
  );

  res.json({
    success: true,
    gateway: 'interop',
    services: {
      adapters: adapterHealth,
      regulatoryAgent: REGULATORY_AGENT_URL,
      consentService: CONSENT_SERVICE_URL || 'in-memory fallback',
    },
  });
});

router.get('/citizens/:citizenId/applications', async (req, res) => {
  const citizen = getCitizen(req.params.citizenId);
  const adapterRecords = await fetchAllAdapterRecords();
  const applications = citizen.applications.map((app) => mergeAdapterState(app, adapterRecords));

  res.json({
    success: true,
    data: {
      citizen: { ...clone(citizen), applications },
      applications,
    },
  });
});

router.get('/applications/all', async (req, res) => {
  const adapterRecords = await fetchAllAdapterRecords();
  const applications = citizens.flatMap((citizen) =>
    citizen.applications.map((app) => ({
      ...mergeAdapterState(app, adapterRecords),
      applicant: `${citizen.name} (${citizen.company})`,
      citizenId: citizen.id,
    }))
  );

  res.json({ success: true, data: applications });
});

router.post('/applications', async (req, res) => {
  const citizen = getCitizen(req.body?.citizenId || 'CITIZEN-001');
  const projectType = req.body?.projectType || 'Manufacturing License';
  const location = req.body?.location || 'Navi Mumbai';
  const departments = Array.isArray(req.body?.departments) && req.body.departments.length
    ? req.body.departments
    : Object.keys(ADAPTERS);
  const applicationId = req.body?.applicationId || `APP-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;

  const submittedRecords = {};
  const adapterResults = await Promise.all(
    departments.map(async (department) => {
      const adapter = ADAPTERS[department];
      if (!adapter) return { department, success: false, error: 'Unknown department adapter' };

      try {
        const response = await axios.post(`${adapter.baseUrl}/submit_record`, {
          name: req.body?.applicantName || citizen.name,
          project_type: projectType,
          location,
        }, { timeout: SERVICE_TIMEOUT_MS });

        const referenceId = response.data?.data?.reference_id;
        if (referenceId) submittedRecords[department] = referenceId;
        return { department, success: true, referenceId, response: response.data };
      } catch (error) {
        return { department, success: false, error: error.message };
      }
    })
  );

  const nowDate = new Date().toISOString().slice(0, 10);
  const newApplication = {
    id: applicationId,
    title: req.body?.title || `New ${projectType}`,
    sector: req.body?.sector || 'Manufacturing',
    submissionDate: nowDate,
    lastUpdate: nowDate,
    currentStatus: 'Pending',
    daysPending: 0,
    reusedFields: ['PAN Card Verification', 'GSTIN Registration'],
    overallProgress: 20,
    adapterRefs: submittedRecords,
    stages: [
      { name: 'Portal Submission', status: 'completed', date: nowDate, dept: 'Single Window Portal' },
      ...departments.map((department) => ({
        name: `${ADAPTERS[department]?.name || department} Review`,
        status: 'pending',
        date: null,
        dept: ADAPTERS[department]?.name || department,
      })),
    ],
  };

  citizen.applications.unshift(newApplication);

  const event = await publishGatewayEvent('application.submitted', {
    applicationId,
    citizenId: citizen.id,
    projectType,
    location,
  });

  res.status(201).json({
    success: true,
    data: {
      application: mergeAdapterState(newApplication, await fetchAllAdapterRecords()),
      adapterResults,
      event,
    },
  });
});

router.get('/citizens/:citizenId/consents', async (req, res) => {
  if (CONSENT_SERVICE_URL) {
    try {
      const response = await axios.get(`${CONSENT_SERVICE_URL}/consent/citizen/${encodeURIComponent(req.params.citizenId)}`, {
        timeout: SERVICE_TIMEOUT_MS,
      });
      return res.json({
        success: true,
        data: normalizeConsentServiceRows(response.data, req.params.citizenId),
      });
    } catch (error) {
      console.warn(`[interop] consent-service unavailable, using in-memory consent state: ${error.message}`);
    }
  }

  res.json({ success: true, data: getConsentState(req.params.citizenId) });
});

router.put('/citizens/:citizenId/consents/:departmentId', async (req, res) => {
  const state = getConsentState(req.params.citizenId);
  const dept = state.find((item) => item.id === req.params.departmentId);
  if (!dept) return res.status(404).json({ success: false, error: 'Department consent configuration not found' });

  dept.consents = { ...(req.body?.consents || {}) };

  if (CONSENT_SERVICE_URL) {
    try {
      const enabledFields = Object.entries(dept.consents)
        .filter(([, enabled]) => Boolean(enabled))
        .map(([field]) => field);

      await axios.post(`${CONSENT_SERVICE_URL}/consent`, {
        citizen_id: req.params.citizenId,
        application_id: req.body?.applicationId || 'APP-2026-8912',
        from_department: 'citizen',
        to_department: req.params.departmentId,
        data_types: enabledFields,
        purpose: CONSENT_PURPOSE,
        expires_at: req.body?.expiresAt || '2026-12-31T23:59:59Z',
      }, { timeout: SERVICE_TIMEOUT_MS });
    } catch (error) {
      console.warn(`[interop] consent-service write failed, keeping in-memory consent state: ${error.message}`);
    }
  }

  res.json({
    success: true,
    message: `Consent rules updated successfully for ${departmentLookup[req.params.departmentId]?.name || dept.name}`,
    data: dept,
  });
});

router.post('/chat/ask', async (req, res) => {
  const sessionId = req.body?.session_id || req.body?.sessionId || 'interop_session_1';
  const question = req.body?.question;
  if (!question || !String(question).trim()) {
    return res.status(400).json({ success: false, error: 'question is required' });
  }

  const candidates = [
    {
      url: `${REGULATORY_AGENT_URL}/rag-query`,
      payload: { question, session_id: sessionId, citizen_id: req.body?.citizen_id },
    },
    {
      url: `${REGULATORY_AGENT_URL}/interop/chat/ask`,
      payload: { question, session_id: sessionId, citizen_id: req.body?.citizen_id },
    },
  ];

  for (const candidate of candidates) {
    try {
      const response = await axios.post(candidate.url, candidate.payload, {
        timeout: SERVICE_TIMEOUT_MS,
        validateStatus: (status) => status < 500,
      });
      if (response.status < 400) {
        return res.json({ success: true, data: normalizeAssistantResponse(response.data, sessionId) });
      }
    } catch (error) {
      console.warn(`[interop] chat candidate unavailable ${candidate.url}: ${error.message}`);
    }
  }

  return res.status(502).json({
    success: false,
    error: 'Regulatory knowledge engine unavailable',
    service: REGULATORY_AGENT_URL,
  });
});

router.post('/adapters/:department/fetch-records', (req, res) => {
  const adapter = ADAPTERS[req.params.department];
  if (!adapter) return res.status(404).json({ success: false, error: 'Unknown department adapter' });
  return proxyRequest(req, res, `${adapter.baseUrl}/fetch_record`, { method: 'POST', service: adapter.id });
});

router.post('/adapters/:department/submit-record', (req, res) => {
  const adapter = ADAPTERS[req.params.department];
  if (!adapter) return res.status(404).json({ success: false, error: 'Unknown department adapter' });
  return proxyRequest(req, res, `${adapter.baseUrl}/submit_record`, { method: 'POST', service: adapter.id });
});

router.get('/adapters/:department/status/:recordId', (req, res) => {
  const adapter = ADAPTERS[req.params.department];
  if (!adapter) return res.status(404).json({ success: false, error: 'Unknown department adapter' });
  return proxyRequest(req, res, `${adapter.baseUrl}/status/${encodeURIComponent(req.params.recordId)}`, {
    method: 'GET',
    service: adapter.id,
  });
});

router.post('/regulatory/sync-docs', (req, res) => {
  const token = process.env.INTEROP_INTERNAL_TOKEN;
  if (token && req.headers['x-internal-token'] !== token) {
    return res.status(403).json({ success: false, error: 'Forbidden' });
  }
  return proxyRequest(req, res, `${REGULATORY_AGENT_URL}/sync-docs`, {
    method: 'POST',
    service: 'regulatory-agent',
  });
});

const regulatoryEndpoints = new Set(['intake', 'select-approvals', 'prevalidate', 'rag-query']);

router.post(['/intake', '/select-approvals', '/prevalidate', '/rag-query'], (req, res) => {
  const endpoint = req.path.slice(1);
  return proxyRequest(req, res, `${REGULATORY_AGENT_URL}/${endpoint}`, {
    method: 'POST',
    service: 'regulatory-agent',
  });
});

router.post('/regulatory/:endpoint', (req, res) => {
  if (!regulatoryEndpoints.has(req.params.endpoint)) {
    return res.status(404).json({ success: false, error: 'Unknown regulatory endpoint' });
  }
  return proxyRequest(req, res, `${REGULATORY_AGENT_URL}/${req.params.endpoint}`, {
    method: 'POST',
    service: 'regulatory-agent',
  });
});

router.get('/events', async (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const send = (event, data) => {
    res.write(`event: ${event}\n`);
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };

  send('ready', { status: 'connected', timestamp: new Date().toISOString() });

  let cleanup = () => {};
  const subscriptions = [];
  try {
    const { connectRedis, subscribeEvent } = require('../../../event-bus/eventBus.js');
    const { registry } = require('../../../event-bus/contracts/registry.js');
    await connectRedis();
    const handles = await Promise.all(
      Object.keys(registry).map((eventName) =>
        subscribeEvent(eventName, (envelope) => send(eventName, envelope))
      )
    );
    subscriptions.push(...handles.filter(Boolean));
  } catch (error) {
    send('warning', {
      message: 'Redis event bus unavailable; streaming heartbeat only.',
      detail: error.message,
    });
  }

  const heartbeat = setInterval(() => {
    send('heartbeat', { timestamp: new Date().toISOString() });
  }, 30000);

  cleanup = () => {
    clearInterval(heartbeat);
    subscriptions.forEach((subscription) => clearInterval(subscription));
  };

  req.on('close', cleanup);
});

export default router;
