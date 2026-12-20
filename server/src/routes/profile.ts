import { Router } from 'express';
import { loadProfile, resetProfile } from '../services/profileStore.js';

export const profileRouter = Router();

profileRouter.get('/', (_req, res) => {
  res.json(loadProfile());
});

profileRouter.post('/reset', (_req, res) => {
  res.json(resetProfile());
});
