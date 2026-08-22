import mongoose from "mongoose";

const consentSchema = new mongoose.Schema({
  consent_id: { type: String, required: true, unique: true },
  citizen_id: { type: String, required: true },
  application_id: { type: String, default: null },
  from_department: { type: String, required: true },
  to_department: { type: String, required: true },
  data_types: { type: [String], required: true },
  purpose: { type: String, required: true },
  status: { type: String, enum: ["ACTIVE", "REVOKED", "EXPIRED"], default: "ACTIVE" },
  created_at: { type: Date, default: Date.now },
  expires_at: { type: Date, required: true }
});

const Consent = mongoose.model("Consent", consentSchema);

export default Consent;
