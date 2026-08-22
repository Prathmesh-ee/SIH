import mongoose from "mongoose";

const auditLogSchema = new mongoose.Schema({
  audit_id: { type: String, required: true, unique: true },
  timestamp: { type: Date, default: Date.now },
  citizen_id: { type: String },
  application_id: { type: String },
  action: { type: String, required: true },
  from_department: { type: String },
  to_department: { type: String },
  data_type: { type: [String] },
  purpose: { type: String },
  consent_id: { type: String },
  status: { type: String, enum: ["ALLOWED", "DENIED", "CREATED", "REVOKED"], required: true },
  reason: { type: String }
});

const AuditLog = mongoose.model("AuditLog", auditLogSchema);

export default AuditLog;
