import AuditLog from '../models/AuditLog.js';

export const getAuditLogs = async (req, res) => {
  try {
    const { citizen_id, application_id } = req.query;
    
    const query = {};
    if (citizen_id) query.citizen_id = citizen_id;
    if (application_id) query.application_id = application_id;

    const logs = await AuditLog.find(query).sort({ timestamp: -1 });
    res.json(logs);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

export const getAuditLogById = async (req, res) => {
  try {
    const { audit_id } = req.params;
    const log = await AuditLog.findOne({ audit_id });
    
    if (!log) {
      return res.status(404).json({ error: "Audit log not found" });
    }
    
    res.json(log);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};
