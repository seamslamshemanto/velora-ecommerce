require('dotenv').config();
const path = require('path');
const express = require('express');
const cookieParser = require('cookie-parser');

// Initialize SQLite database & seed data
require('./src/db');

const authRoutes = require('./src/routes/auth');
const productRoutes = require('./src/routes/products');
const uploadRoutes = require('./src/routes/upload');
const orderRoutes = require('./src/routes/orders');

const app = express();
const PORT = Number(process.env.PORT || 8099);
const HOST = process.env.HOST || '0.0.0.0';

app.use(express.json());
app.use(cookieParser());

// Serve uploaded product images & frontend static files
app.use(express.static(path.join(__dirname, 'public')));

// API routes
app.use('/api/auth', authRoutes);
app.use('/api/products', productRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/orders', orderRoutes);

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'VELORA API' });
});

// Error handler (including Multer upload errors)
app.use((err, _req, res, _next) => {
  console.error('Server error:', err);
  res.status(err.status || 400).json({ error: err.message || 'Unexpected server error.' });
});

app.listen(PORT, HOST, () => {
  console.log(`VELORA server running at http://${HOST}:${PORT}`);
});
