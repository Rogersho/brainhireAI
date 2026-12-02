import { Router } from 'express';
import { z } from 'zod';
import {
  getSurveys,
  createSurvey,
  updateSurvey,
  getSurveyQuestions,
  submitSurveyResponse,
  getRecognitions,
  createRecognition,
} from '../controllers/engagement.controller.js';
import { authenticate, requireRole, HR_ROLES, INTERNAL_ROLES } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';

const router = Router();

const surveySchema = z.object({
  title: z.string().min(3).max(200),
  description: z.string().max(2000).optional(),
  questions: z
    .array(
      z.object({
        prompt: z.string().min(3).max(500),
        questionType: z.enum(['nps', 'rating', 'text']),
      })
    )
    .min(1)
    .max(20),
});

const updateSurveySchema = z.object({
  status: z.enum(['Draft', 'Active', 'Closed']).optional(),
  startsAt: z.string().nullable().optional(),
  endsAt: z.string().nullable().optional(),
});

const responseSchema = z.object({
  answers: z
    .array(
      z.object({
        questionId: z.string().uuid(),
        numericValue: z.number().int().min(0).max(10).nullable().optional(),
        textValue: z.string().max(2000).nullable().optional(),
      })
    )
    .min(1),
});

const recognitionSchema = z.object({
  toEmployeeId: z.string().uuid(),
  category: z.enum(['Teamwork', 'Innovation', 'Leadership', 'Customer Focus', 'Going Above and Beyond']),
  message: z.string().min(3).max(1000),
});

router.get('/surveys', authenticate, requireRole(...INTERNAL_ROLES), getSurveys);
router.post('/surveys', authenticate, requireRole(...HR_ROLES), validateBody(surveySchema), createSurvey);
router.patch(
  '/surveys/:id',
  authenticate,
  requireRole(...HR_ROLES),
  validateBody(updateSurveySchema),
  updateSurvey
);
router.get('/surveys/:id/questions', authenticate, requireRole(...INTERNAL_ROLES), getSurveyQuestions);
router.post(
  '/surveys/:id/responses',
  authenticate,
  requireRole(...INTERNAL_ROLES),
  validateBody(responseSchema),
  submitSurveyResponse
);

router.get('/recognitions', authenticate, requireRole(...INTERNAL_ROLES), getRecognitions);
router.post(
  '/recognitions',
  authenticate,
  requireRole(...INTERNAL_ROLES),
  validateBody(recognitionSchema),
  createRecognition
);

export default router;
