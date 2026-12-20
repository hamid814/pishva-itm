import express from 'express';
import path from 'node:path';
import connectDB from './config/db.js';
import dotenv from 'dotenv';
import cors from 'cors';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import 'colors';

import apiRoutes from './src/routes/index.js';
import { notFound, errorHandler } from './src/middlewares/errorHandler.js';

dotenv.config({ path: './config/config.env' });

const app = express();

// Database connection
connectDB();

// Middlewares
if (process.env.NODE_ENV !== 'production') {
  app.use(
    cors({
      origin: 'http://localhost:5173',
      credentials: true,
    }),
  );
}
app.use(express.json());
app.use(cookieParser());

// log reqs
app.use(morgan('dev'));

// API Routes
app.use('/api', apiRoutes);

if (process.env.NODE_ENV === 'production') {
  const dist = path.join(import.meta.dirname, 'client', 'dist');
  app.use('/api', notFound);
  app.use(express.static(dist));

  // Let React Router handle direct navigation and refreshes.
  app.get('/{*splat}', (req, res, next) => {
    if (path.extname(req.path) || !req.accepts('html')) return next();
    res.sendFile(path.join(dist, 'index.html'));
  });
}

// Error handling
app.use(notFound);
app.use(errorHandler);

// Server
const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`.bgMagenta);
});
