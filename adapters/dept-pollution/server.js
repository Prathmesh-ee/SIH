const express = require('express');
const app = express();
const port = 4003;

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
        await publishEvent(eventName, payload, { source: 'dept-pollution-adapter' });
    } catch (err) {
        console.error('[Adapter] Failed to publish event:', err.message);
    }
}

app.use(express.json());

// In-memory records
let records = [
    { id: 'POL-3001', name: 'ChemCorp India', project_type: 'Chemical Plant', location: 'Taloja MIDC', status: 'UnderReview' },
    { id: 'POL-3002', name: 'Sneha Patel', project_type: 'Commercial Complex', location: 'Bandra East, Mumbai', status: 'Approved' },
    { id: 'POL-3003', name: 'Textile Hub Ltd', project_type: 'Manufacturing Unit', location: 'Bhiwandi', status: 'Pending' },
    { id: 'POL-3004', name: 'Green Energy Solutions', project_type: 'Solar Panel Factory', location: 'Pune MIDC', status: 'Approved' },
    { id: 'POL-3005', name: 'Global Tech Park', project_type: 'IT Park', location: 'Navi Mumbai', status: 'Pending' },
    { id: 'POL-3006', name: 'AutoMakers Co', project_type: 'Automobile Assembly', location: 'Chakan MIDC', status: 'UnderReview' }
];

app.post('/fetch_record', (req, res) => {
    res.json({ success: true, data: records });
});

app.post('/submit_record', (req, res) => {
    const { name, project_type, location } = req.body;
    
    if (!name || !project_type || !location) {
        return res.status(400).json({ detail: 'Missing required fields (name, project_type, location)' });
    }

    const newId = `POL-${3000 + records.length + 1}`;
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
        departmentId: 'pollution',
        status: 'received',
        updatedAt: new Date().toISOString()
    });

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
            departmentId: 'pollution',
            status: toContractStatus(record.status),
            updatedAt: now
        });

        if (record.status === 'Approved') {
            publishAdapterEvent('application.approved', {
                applicationId: record.id,
                departmentId: 'pollution',
                approvedAt: now,
                remarks: 'Automatically approved'
            });
        } else if (record.status === 'Rejected') {
            publishAdapterEvent('application.rejected', {
                applicationId: record.id,
                departmentId: 'pollution',
                rejectedAt: now,
                reason: 'Automatically rejected'
            });
        }
    }

    res.json({ success: true, data: { id: record.id, status: record.status } });
});

app.listen(port, () => {
    console.log(`Pollution Department mock adapter running on port ${port}`);
});
