// Catálogo do perfil, buscas (cidades, músicas, GIFs) e configuração da videochamada.
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { requireAuth } from '../lib.js';
import { searchCities, searchSongs, searchGifs, gifsEnabled, songsEnabled } from '../external.js';
import { cfg } from '../settings.js';

const r = Router();
const searchLimiter = rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: true, legacyHeaders: false });

// Tudo que o app precisa saber para se montar: vem da configuração do painel admin.
r.get('/catalog', (_req, res) => {
  const c = cfg();
  res.set('Cache-Control', 'public, max-age=30');
  res.json({
    prompts: c.catalog.prompts,
    interests: c.catalog.interests,
    lifestyle: c.catalog.lifestyle,
    enabled: c.enabled,
    features: { gifs: c.enabled.gifs && gifsEnabled(), songs: c.enabled.anthem && songsEnabled(), video: c.enabled.video },
    featurePlan: c.featurePlan,
    limits: {
      freeLikes: c.limits.freeLikes, likesWindowHours: c.limits.likesWindowHours, noteMaxChars: c.limits.noteMaxChars,
      minPhotos: c.limits.minPhotos, maxPhotos: c.limits.maxPhotos, bioMaxChars: c.limits.bioMaxChars,
      messageMaxChars: c.limits.messageMaxChars, maxDistanceKm: c.limits.maxDistanceKm, boostMinutes: c.limits.boostMinutes,
      superBoostHours: c.limits.superBoostHours, superBoostPeakStart: c.limits.superBoostPeakStart, superBoostPeakEnd: c.limits.superBoostPeakEnd,
      musicSongsMax: c.limits.musicSongsMax, doubleDateFriends: c.limits.doubleDateFriends,
      shareDateDaysAhead: c.limits.shareDateDaysAhead, matchmakerHours: c.limits.matchmakerHours, matchmakerMaxFriends: c.limits.matchmakerMaxFriends,
    },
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
  if (!cfg().enabled.gifs) return res.json([]);
  res.json(await searchGifs(String(req.query.q ?? '').trim().slice(0, 50)));
});

// STUN público do Google; TURN opcional (necessário em algumas redes móveis/corporativas).
r.get('/rtc-config', requireAuth, (_req, res) => {
  const iceServers: any[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
  if (process.env.TURN_URL) iceServers.push({ urls: process.env.TURN_URL.split(','), username: process.env.TURN_USERNAME, credential: process.env.TURN_CREDENTIAL });
  res.json({ iceServers });
});

export default r;
