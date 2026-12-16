// Catálogo do perfil, buscas (cidades, músicas, GIFs) e configuração da videochamada.
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { requireAuth } from '../lib.js';
import { PROMPTS, LIFESTYLE } from '../catalog.js';
import { searchCities, searchSongs, searchGifs, gifsEnabled, songsEnabled } from '../external.js';
import { FEATURE_PLAN, FREE_LIKES_PER_12H } from '../plans.js';

const r = Router();
const searchLimiter = rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: true, legacyHeaders: false });

r.get('/catalog', (_req, res) => {
  res.set('Cache-Control', 'public, max-age=300');
  res.json({
    prompts: PROMPTS,
    lifestyle: LIFESTYLE,
    features: { gifs: gifsEnabled(), songs: songsEnabled(), video: true },
    featurePlan: FEATURE_PLAN,
    freeLikesPer12h: FREE_LIKES_PER_12H,
  });
});

r.get('/places', requireAuth, searchLimiter, async (req, res) => {
  const qs = String(req.query.q ?? '').trim();
  res.json(qs.length < 2 ? [] : await searchCities(qs));
});

r.get('/music', requireAuth, searchLimiter, async (req, res) => {
  const qs = String(req.query.q ?? '').trim();
  res.json(qs.length < 2 ? [] : await searchSongs(qs));
});

r.get('/gifs', requireAuth, searchLimiter, async (req, res) => {
  res.json(await searchGifs(String(req.query.q ?? '').trim().slice(0, 50)));
});

// STUN público do Google; TURN opcional (necessário em algumas redes móveis/corporativas).
r.get('/rtc-config', requireAuth, (_req, res) => {
  const iceServers: any[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
  if (process.env.TURN_URL) iceServers.push({ urls: process.env.TURN_URL.split(','), username: process.env.TURN_USERNAME, credential: process.env.TURN_CREDENTIAL });
  res.json({ iceServers });
});

export default r;
