import express from 'express';
import cors from 'cors';
import { healthRouter } from './routes/health.js';
import { pokerRouter } from './routes/poker.js';
import { chessRouter } from './routes/chess.js';
import { profileRouter } from './routes/profile.js';
import { liveRouter } from './routes/live.js';

export const app = express();

app.use(cors());
app.use(express.json({ limit: '1mb' }));

app.use('/api/health', healthRouter);
app.use('/api/poker', pokerRouter);
app.use('/api/chess', chessRouter);
app.use('/api/profile', profileRouter);
app.use('/api/live', liveRouter);
