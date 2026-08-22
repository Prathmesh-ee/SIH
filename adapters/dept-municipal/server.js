const express = require('express');
const app = express();
const port = 4001;

// Graceful import of event-bus
let publishEvent = async () => {};
let connectRedis = async () => {};
try {
    const eventBus = require('../../event-bus/eventBus.js');
    if (eventBus && eventBus.publishEvent) {
        publishEvent = eventBus.publishEvent;
        connectRedis = eventBus.connectRedis;
        connectRedis().catch((err) => {
            console.warn('[Adapter] Warning: Redis event bus unavailable. HTTP adapter will keep running.', err.message);
        });
    }
} catch (error) {
    console.warn('[Adapter] Warning: event-bus/eventBus.js not found or invalid. Running in standalone mode.');
}

function toContractStatus(status) {
    if (status === 'UnderReview') return 'under_review';
    return String(status || 'pending').toLowerCase();
}

async function publishAdapterEvent(eventName, payload) {
    try {
        await publishEvent(eventName, payload, { source: 'dept-municipal-adapter' });
    } catch (err) {
        console.error('[Adapter] Failed to publish event:', err.message);
    }
}

app.use(express.json());

// In-memory records
let records = [
    { id: 'MUN-1001', name: 'Ravi Kumar', project_type: 'Residential Construction', location: 'Andheri West, Mumbai', status: 'Approved' },
    { id: 'MUN-1002', name: 'Sneha Patel', project_type: 'Commercial Complex', location: 'Bandra East, Mumbai', status: 'Pending' },
    { id: 'MUN-1003', name: 'Amit Singh', project_type: 'Shop Renovation', location: 'Dadar, Mumbai', status: 'UnderReview' },
    { id: 'MUN-1004', name: 'Priya Sharma', project_type: 'Residential Construction', location: 'Juhu, Mumbai', status: 'Pending' },
    { id: 'MUN-1005', name: 'Vikram Joshi', project_type: 'Hospital Extension', location: 'Borivali, Mumbai', status: 'UnderReview' },
    { id: 'MUN-1006', name: 'Neha Gupta', project_type: 'School Building', location: 'Malad, Mumbai', status: 'Approved' }
];

app.post('/fetch_record', (req, res) => {
    // Envelope pattern matching Agents: { success: true, data: ... }
    res.json({ success: true, data: records });
});

app.post('/submit_record', (req, res) => {
    const { name, project_type, location } = req.body;
    
    if (!name || !project_type || !location) {
        // FastAPI standard error format: { detail: "..." } with appropriate HTTP status
        return res.status(400).json({ detail: 'Missing required fields (name, project_type, location)' });
    }

    const newId = `MUN-${1000 + records.length + 1}`;
    const newRecord = {
        id: newId,
        name,
        project_type,
        location,
        status: 'Pending'
    };
    
    records.push(newRecord);
    
    // Publish event
    publishAdapterEvent('department.status_changed', {
        applicationId: newRecord.id,
        departmentId: 'municipal',
        status: 'received',
        updatedAt: new Date().toISOString()
    });

    // Success response wrapped in data envelope
    res.json({ success: true, data: { reference_id: newId, message: 'Record submitted successfully' } });
});

app.get('/status/:id', (req, res) => {
    const recordId = req.params.id;
    const record = records.find(r => r.id === recordId);
    
    if (!record) {
        return res.status(404).json({ detail: 'Record not found' });
    }

    const oldStatus = record.status;
    
    // Cycle the status
    if (record.status === 'Pending') {
        record.status = 'UnderReview';
    } else if (record.status === 'UnderReview') {
        record.status = 'Approved';
    }
    
    if (oldStatus !== record.status) {
        const now = new Date().toISOString();
        publishAdapterEvent('department.status_changed', {
            applicationId: record.id,
            departmentId: 'municipal',
            status: toContractStatus(record.status),
            updatedAt: now
        });

        if (record.status === 'Approved') {
            publishAdapterEvent('application.approved', {
                applicationId: record.id,
                departmentId: 'municipal',
                approvedAt: now,
                remarks: 'Automatically approved'
            });
        } else if (record.status === 'Rejected') {
            publishAdapterEvent('application.rejected', {
                applicationId: record.id,
                departmentId: 'municipal',
                rejectedAt: now,
                reason: 'Automatically rejected'
            });
        }
    }

    res.json({ success: true, data: { id: record.id, status: record.status } });
});

app.listen(port, () => {
    console.log(`Municipal Department mock adapter running on port ${port}`);
});
