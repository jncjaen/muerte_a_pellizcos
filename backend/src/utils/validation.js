// Zod schemas and tiny helpers
import { z } from 'zod';

const nicknameSchema = z.string().min(1).max(50);
const passwordSchema = z.string().min(1).max(100);
const positiveInt = z.coerce.number().int().min(1);

export const createRoomSchema = z.object({
  nickname: nicknameSchema,
  pointsToWin: positiveInt.max(100),
  cardsPerHand: positiveInt.max(12),
  password: passwordSchema
});

export const joinRoomSchema = z.object({
  nickname: nicknameSchema,
  token: z.string().regex(/^\d{6}$/),
  password: passwordSchema
});

export const testRoundStartSchema = z.object({
  roomId: positiveInt
});

export const testSubmissionSchema = z.object({
  roundId: positiveInt,
  nickname: nicknameSchema,
  fillIds: z.array(positiveInt).min(1).max(12)
});

export const testJudgingOptionsSchema = z.object({
  roundId: positiveInt
});

export const testJudgingPickSchema = z.object({
  roomId: positiveInt,
  roundId: positiveInt,
  submissionId: positiveInt
});

export function validate(schema, data) {
  const result = schema.safeParse(data);
  if (!result.success) {
    const message = result.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; ');
    const err = new Error(message);
    err.status = 400;
    throw err;
  }
  return result.data;
}
