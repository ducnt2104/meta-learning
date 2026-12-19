import { z } from 'zod';

export const trueFalseItemSchema = z.object({
  id: z.string().min(1),
  content: z.string().min(1, 'Nội dung mệnh đề không được để trống'),
  is_true: z.boolean().optional(),
});

export const rubricCriterionSchema = z.object({
  id: z.string().min(1),
  description: z.string().min(1, 'Mô tả tiêu chí không được để trống'),
  max_score_centi: z.number().int().min(5).max(10000),
});

export const questionV2Schema = z.object({
  id: z.string().min(1),
  question_type: z.enum(['MCQ_SINGLE', 'TRUE_FALSE_GROUP', 'SHORT_ANSWER', 'ESSAY']).default('MCQ_SINGLE'),
  section: z.enum(['PART_I', 'PART_II', 'PART_III', 'PART_IV']).default('PART_I'),
  content: z.string().trim().min(1, 'Nội dung câu hỏi không được để trống'),
  options: z.array(z.string()).default([]),
  correct_index: z.number().int().min(0).nullable().optional(),
  true_false_items: z.array(trueFalseItemSchema).default([]),
  accepted_answers: z.array(z.string()).default([]),
  numeric_tolerance: z.number().min(0).nullable().optional(),
  sample_answer: z.string().nullable().optional(),
  rubric_criteria: z.array(rubricCriterionSchema).default([]),
  points_centi: z.number().int().min(5).max(10000).nullable().optional(),
  cognitive_level: z.enum(['REMEMBER', 'UNDERSTAND', 'APPLY', 'HIGH_APPLY']).default('UNDERSTAND'),
  explanation: z.string().optional(),
  topic_tag: z.string().optional(),
  chapter: z.string().optional(),
});

export const examCreateSchema = z.object({
  title: z.string().trim().min(1, 'Vui lòng nhập tiêu đề đề thi'),
  duration_minutes: z.number().int().min(1).max(300),
  max_attempts: z.number().int().min(0).max(100), // 0 = unlimited
  visibility: z.enum(['PRIVATE', 'LINK_ONLY', 'CLASS_ASSIGNED', 'PUBLIC_COMMUNITY']),
  exam_mode: z.enum(['EXAM', 'PRACTICE']),
  review_policy: z.enum(['IMMEDIATE_FULL', 'SCORE_ONLY', 'AFTER_DEADLINE', 'DISABLED']),
  leaderboard_mode: z.enum(['BEST_ATTEMPT', 'FIRST_ATTEMPT', 'LATEST_ATTEMPT']),
  questions: z.array(questionV2Schema).min(1, 'Đề thi cần ít nhất 1 câu hỏi'),
});

export const bankCreateSchema = z.object({
  name: z.string().trim().min(1, 'Tên ngân hàng câu hỏi không được để trống'),
  subject: z.string().trim().optional(),
  grade: z.string().trim().optional(),
  visibility: z.enum(['PRIVATE', 'LINK_ONLY', 'CLASS_ASSIGNED', 'PUBLIC_COMMUNITY']),
});

export const shortAnswerInputSchema = z.string().max(120);
