import { v4 as uuidv4 } from 'uuid';
import Consent from '../models/Consent.js';
import AuditLog from '../models/AuditLog.js';
import { publishConsentEvent } from '../events/eventIntegration.js';

export const createConsent = async (req, res) => {
  try {
    const { citizen_id, application_id, from_department, to_department, data_types, purpose, expires_at } = req.body;

    const consent = new Consent({
      consent_id: `CONS-${uuidv4()}`,
      citizen_id,
      application_id,
      from_department,
      to_department,
      data_types,
      purpose,
      expires_at
    });

    await consent.save();

    const audit = new AuditLog({
      audit_id: `AUD-${uuidv4()}`,
      citizen_id,
      application_id,
      action: "CONSENT_CREATED",
      from_department,
      to_department,
      data_type: data_types,
      purpose,
      consent_id: consent.consent_id,
      status: "CREATED",
      reason: "Citizen created consent"
    });
    await audit.save();

    await publishConsentEvent("consentGranted", { consent_id: consent.consent_id, citizen_id });

    res.status(201).json(consent);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

export const checkConsent = async (req, res) => {
  try {
    const { consent_id, citizen_id, from_department, to_department, data_types, purpose, application_id } = req.body;

    let allowed = true;
    let reason = "Valid consent";
    let consent = null;

    if (!consent_id && !citizen_id) {
      allowed = false;
      reason = "Missing consent identification (consent_id or citizen_id)";
    } else {
      // Find consent
      const query = {};
      if (consent_id) query.consent_id = consent_id;
      if (citizen_id) query.citizen_id = citizen_id;
      
      consent = await Consent.findOne(query).sort({ created_at: -1 });

      if (!consent) {
        allowed = false;
        reason = "No matching consent found";
      } else if (consent.status !== "ACTIVE") {
        allowed = false;
        reason = `Consent is ${consent.status.toLowerCase()}`;
      } else if (new Date() > new Date(consent.expires_at)) {
        allowed = false;
        reason = "Consent has expired";
      } else if (citizen_id && consent.citizen_id !== citizen_id) {
        allowed = false;
        reason = "Citizen mismatch";
      } else if (from_department && consent.from_department !== from_department) {
        allowed = false;
        reason = "Source department not authorized";
      } else if (to_department && consent.to_department !== to_department) {
        allowed = false;
        reason = "Destination department not authorized";
      } else if (purpose && consent.purpose !== purpose) {
        allowed = false;
        reason = "Purpose mismatch";
      } else if (data_types && Array.isArray(data_types)) {
        // check if all requested data types are in the consent
        const hasAllDataTypes = data_types.every(dt => consent.data_types.includes(dt));
        if (!hasAllDataTypes) {
          allowed = false;
          reason = "Requested data type not covered by consent";
        }
      }
    }

    // Create Audit Log
    const audit = new AuditLog({
      audit_id: `AUD-${uuidv4()}`,
      citizen_id: citizen_id || (consent ? consent.citizen_id : null),
      application_id: application_id || (consent ? consent.application_id : null),
      action: "DATA_SHARE_ATTEMPT",
      from_department,
      to_department,
      data_type: data_types,
      purpose,
      consent_id: consent ? consent.consent_id : consent_id,
      status: allowed ? "ALLOWED" : "DENIED",
      reason
    });
    await audit.save();

    res.json({
      allowed,
      consent_id: consent ? consent.consent_id : null,
      reason
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

export const revokeConsent = async (req, res) => {
  try {
    const { consent_id } = req.params;
    const consent = await Consent.findOne({ consent_id });

    if (!consent) {
      return res.status(404).json({ error: "Consent not found" });
    }

    consent.status = "REVOKED";
    await consent.save();

    const audit = new AuditLog({
      audit_id: `AUD-${uuidv4()}`,
      citizen_id: consent.citizen_id,
      application_id: consent.application_id,
      action: "CONSENT_REVOKED",
      from_department: consent.from_department,
      to_department: consent.to_department,
      data_type: consent.data_types,
      purpose: consent.purpose,
      consent_id: consent.consent_id,
      status: "REVOKED",
      reason: "Citizen revoked consent"
    });
    await audit.save();

    await publishConsentEvent("consentRevoked", { consent_id: consent.consent_id });

    res.json({ message: "Consent revoked successfully" });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

export const getConsentsByCitizen = async (req, res) => {
  try {
    const { citizen_id } = req.params;
    const consents = await Consent.find({ citizen_id });
    res.json(consents);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};
