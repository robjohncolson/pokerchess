import express from 'express';
import cors from 'cors';
import { healthRouter } from './routes/health.js';
import { pokerRouter } from './routes/poker.js';
import { chessRouter } from './routes/chess.js';
import { profileRouter } from './routes/profile.js';

export const app = express();

app.use(
  cors({
    exposedHeaders: ['x-pokerchess-state'],
  })
);
app.use(express.json());

app.use('/api/health', healthRouter);
app.use('/api/poker', pokerRouter);
app.use('/api/chess', chessRouter);
app.use('/api/profile', profileRouter);
