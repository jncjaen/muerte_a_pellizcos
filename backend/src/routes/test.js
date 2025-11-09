import { Router } from 'express';
import {
  validate,
  testJudgingOptionsSchema,
  testJudgingPickSchema,
  testRoundStartSchema,
  testSubmissionSchema
} from '../utils/validation.js';
import { getRoomById } from '../repositories/roomsRepo.js';
import { getRoomState } from '../repositories/miscRepo.js';
import { startRound, submitPlay, computeOptionsForJudging, pickWinner } from '../services/roundService.js';

const router = Router();

router.get('/state/room/:id', async (req, res, next) => {
  try {
    const roomId = Number(req.params.id);
    if (!Number.isFinite(roomId)) {
      return res.status(400).json({ error: 'Invalid room id' });
    }
    const state = await getRoomState(roomId);
    if (!state) return res.status(404).json({ error: 'Room not found' });
    res.json(state);
  } catch (e) {
    next(e);
  }
});

router.post('/round/start', async (req, res, next) => {
  try {
    const { roomId } = validate(testRoundStartSchema, req.body);
    const room = await getRoomById(roomId);
    if (!room) return res.status(404).json({ error: 'Room not found' });
    const round = await startRound(room, room);
    res.json(round);
  } catch (e) {
    next(e);
  }
});

router.post('/submission', async (req, res, next) => {
  try {
    const data = validate(testSubmissionSchema, req.body);
    const submissionId = await submitPlay({
      roundId: data.roundId,
      playerNickname: data.nickname,
      chosenFillIds: data.fillIds
    });
    res.json({ submissionId });
  } catch (e) {
    next(e);
  }
});

router.post('/judging/options', async (req, res, next) => {
  try {
    const data = validate(testJudgingOptionsSchema, req.body);
    const options = await computeOptionsForJudging(data.roundId);
    res.json({ options });
  } catch (e) {
    next(e);
  }
});

router.post('/judging/pick', async (req, res, next) => {
  try {
    const data = validate(testJudgingPickSchema, req.body);
    const result = await pickWinner({
      roomId: data.roomId,
      roundId: data.roundId,
      submissionId: data.submissionId
    });
    res.json(result);
  } catch (e) {
    next(e);
  }
});

export default router;
