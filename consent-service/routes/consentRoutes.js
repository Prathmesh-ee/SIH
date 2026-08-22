import express from 'express';
import { createConsent, checkConsent, revokeConsent, getConsentsByCitizen } from '../controllers/consentController.js';

const router = express.Router();

router.post('/', createConsent);
router.post('/check', checkConsent);
router.post('/:consent_id/revoke', revokeConsent);
router.get('/citizen/:citizen_id', getConsentsByCitizen);

export default router;
