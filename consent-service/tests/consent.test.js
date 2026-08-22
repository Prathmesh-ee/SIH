import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import app from '../server.js';
import Consent from '../models/Consent.js';
import AuditLog from '../models/AuditLog.js';

let mongoServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  const uri = mongoServer.getUri();
  await mongoose.connect(uri);
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

beforeEach(async () => {
  await Consent.deleteMany({});
  await AuditLog.deleteMany({});
});

describe('Consent & Audit Service API', () => {
  
  it('GET /health returns status ok', async () => {
    const res = await request(app).get('/health');
    expect(res.statusCode).toBe(200);
    expect(res.body.status).toBe('ok');
  });

  describe('Consent Creation', () => {
    it('should create valid consent successfully', async () => {
      const payload = {
        citizen_id: 'C001',
        application_id: 'APP-001',
        from_department: 'DEPT-FIRE',
        to_department: 'DEPT-POLLUTION',
        data_types: ['NOC_STATUS', 'INSPECTION_REPORT'],
        purpose: 'Compliance Verification',
        expires_at: new Date(Date.now() + 86400000).toISOString() // +1 day
      };

      const res = await request(app).post('/consent').send(payload);
      
      expect(res.statusCode).toBe(201);
      expect(res.body.consent_id).toBeDefined();
      expect(res.body.status).toBe('ACTIVE');

      // Check Audit Log
      const audits = await AuditLog.find({});
      expect(audits.length).toBe(1);
      expect(audits[0].action).toBe('CONSENT_CREATED');
    });
  });

  describe('Consent Checking', () => {
    let activeConsentId;

    beforeEach(async () => {
      // Seed a valid active consent
      const res = await request(app).post('/consent').send({
        citizen_id: 'C100',
        application_id: 'APP-100',
        from_department: 'FIRE',
        to_department: 'WATER',
        data_types: ['DOC_A'],
        purpose: 'TEST_PURPOSE',
        expires_at: new Date(Date.now() + 86400000).toISOString()
      });
      activeConsentId = res.body.consent_id;
    });

    it('Check valid consent -> allowed: true', async () => {
      const payload = {
        consent_id: activeConsentId,
        citizen_id: 'C100',
        from_department: 'FIRE',
        to_department: 'WATER',
        data_types: ['DOC_A'],
        purpose: 'TEST_PURPOSE'
      };

      const res = await request(app).post('/consent/check').send(payload);
      expect(res.statusCode).toBe(200);
      expect(res.body.allowed).toBe(true);

      const audits = await AuditLog.find({ action: 'DATA_SHARE_ATTEMPT' });
      expect(audits.length).toBe(1);
      expect(audits[0].status).toBe('ALLOWED');
    });

    it('Check with no consent -> allowed: false', async () => {
      const res = await request(app).post('/consent/check').send({
        consent_id: 'NON_EXISTENT'
      });
      expect(res.body.allowed).toBe(false);
      expect(res.body.reason).toContain('No matching consent found');
    });

    it('Check revoked consent -> allowed: false', async () => {
      await request(app).post(`/consent/${activeConsentId}/revoke`);
      
      const res = await request(app).post('/consent/check').send({ consent_id: activeConsentId });
      expect(res.body.allowed).toBe(false);
      expect(res.body.reason).toContain('revoked');
    });

    it('Check expired consent -> allowed: false', async () => {
      // Create expired consent
      const expiredPayload = {
        citizen_id: 'C200',
        from_department: 'FIRE',
        to_department: 'WATER',
        data_types: ['DOC_A'],
        purpose: 'TEST',
        expires_at: new Date(Date.now() - 86400000).toISOString() // -1 day
      };
      const created = await request(app).post('/consent').send(expiredPayload);
      
      const res = await request(app).post('/consent/check').send({ consent_id: created.body.consent_id });
      expect(res.body.allowed).toBe(false);
      expect(res.body.reason).toContain('expired');
    });

    it('Check wrong department -> allowed: false', async () => {
      const res = await request(app).post('/consent/check').send({
        consent_id: activeConsentId,
        to_department: 'WRONG_DEPT' // Should be WATER
      });
      expect(res.body.allowed).toBe(false);
      expect(res.body.reason).toContain('Destination department not authorized');
    });

    it('Check wrong data type -> allowed: false', async () => {
      const res = await request(app).post('/consent/check').send({
        consent_id: activeConsentId,
        data_types: ['DOC_B'] // Should be DOC_A
      });
      expect(res.body.allowed).toBe(false);
      expect(res.body.reason).toContain('Requested data type not covered by consent');
    });

    it('Check wrong purpose -> allowed: false', async () => {
      const res = await request(app).post('/consent/check').send({
        consent_id: activeConsentId,
        purpose: 'WRONG_PURPOSE'
      });
      expect(res.body.allowed).toBe(false);
      expect(res.body.reason).toContain('Purpose mismatch');
    });

    it('Denied request creates audit record', async () => {
      await request(app).post('/consent/check').send({
        consent_id: activeConsentId,
        purpose: 'HACKING'
      });

      const audits = await AuditLog.find({ action: 'DATA_SHARE_ATTEMPT' });
      expect(audits[0].status).toBe('DENIED');
      expect(audits[0].reason).toContain('Purpose mismatch');
    });
  });

  describe('Revocation', () => {
    it('Revoking consent creates audit record', async () => {
      const payload = {
        citizen_id: 'C002',
        from_department: 'A',
        to_department: 'B',
        data_types: ['X'],
        purpose: 'Y',
        expires_at: new Date(Date.now() + 86400000).toISOString()
      };
      const created = await request(app).post('/consent').send(payload);
      
      const res = await request(app).post(`/consent/${created.body.consent_id}/revoke`);
      expect(res.statusCode).toBe(200);

      const audits = await AuditLog.find({ action: 'CONSENT_REVOKED' });
      expect(audits.length).toBe(1);
      expect(audits[0].status).toBe('REVOKED');
      expect(audits[0].consent_id).toBe(created.body.consent_id);
    });
  });

});
