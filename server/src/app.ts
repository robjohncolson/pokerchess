import express from 'express';
import cors from 'cors';
import { healthRouter } from './routes/health';
import { pokerRouter } from './routes/poker';
import { chessRouter } from './routes/chess';
import { profileRouter } from './routes/profile';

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
