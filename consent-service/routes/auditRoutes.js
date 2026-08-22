import express from 'express';
import { getAuditLogs, getAuditLogById } from '../controllers/auditController.js';

const router = express.Router();

router.get('/', getAuditLogs);
router.get('/:audit_id', getAuditLogById);

export default router;
