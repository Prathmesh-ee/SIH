import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import mongoose from 'mongoose';

import consentRoutes from './routes/consentRoutes.js';
import auditRoutes from './routes/auditRoutes.js';

dotenv.config();

const app = express();

app.use(cors());
app.use(express.json());

// Routes
app.use('/consent', consentRoutes);
app.use('/audit', auditRoutes);

app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'consent-service' });
});

// Avoid connecting to real DB during Jest tests
if (process.env.NODE_ENV !== 'test') {
  const PORT = process.env.PORT || 4000;
  const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/consent_service_db';
  
  mongoose.connect(MONGO_URI)
    .then(() => {
      console.log('Connected to MongoDB');
      app.listen(PORT, () => console.log(`Consent Service running on port ${PORT}`));
    })
    .catch((error) => console.error('MongoDB connection error:', error));
}

export default app;
