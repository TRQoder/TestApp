import { VALID_RELEASE_POLICIES } from '../services/answerReview.js';

export const validateTestBase = ({ title, durationMinutes, subject, answerReleasePolicy }) => {
  const cleanTitle = typeof title === 'string' ? title.trim() : '';
  if (cleanTitle.length < 2 || cleanTitle.length > 150) {
    return { error: 'Test title must be between 2 and 150 characters' };
  }

  const parsedDuration = Number(durationMinutes);
  if (!Number.isInteger(parsedDuration) || parsedDuration < 1 || parsedDuration > 300) {
    return { error: 'Duration must be a whole number of minutes between 1 and 300' };
  }

  const cleanSubject = typeof subject === 'string' ? subject.trim() : '';
  if (cleanSubject.length > 60) {
    return { error: 'Subject must be at most 60 characters' };
  }

  let policy = 'manual';
  if (answerReleasePolicy !== undefined && answerReleasePolicy !== null) {
    if (!VALID_RELEASE_POLICIES.includes(answerReleasePolicy)) {
      return { error: 'Answer release policy must be immediate, manual, or disabled' };
    }
    policy = answerReleasePolicy;
  }

  return { cleanTitle, parsedDuration, cleanSubject, policy };
};

export const sanitizeDraftQuestions = (questions) => {
  if (questions === undefined) {
    return { sanitized: [] };
  }

  if (!Array.isArray(questions)) {
    return { error: 'Questions must be an array' };
  }

  if (questions.length > 200) {
    return { error: 'A test may contain at most 200 questions' };
  }

  const sanitized = [];
  for (let i = 0; i < questions.length; i += 1) {
    const q = questions[i];
    if (!q || typeof q !== 'object') {
      return { error: `Question ${i + 1} is invalid` };
    }

    const text = typeof q.text === 'string' ? q.text.trim() : '';
    const rawOptions = Array.isArray(q.options) ? q.options : ['', '', '', ''];
    if (rawOptions.length !== 4) {
      return { error: `Question ${i + 1} must have exactly 4 options` };
    }

    const options = rawOptions.map((opt) => (typeof opt === 'string' ? opt.trim() : ''));
    const correctOptionIndex = Number(q.correctOptionIndex);
    if (!Number.isInteger(correctOptionIndex) || correctOptionIndex < 0 || correctOptionIndex > 3) {
      return { error: `Question ${i + 1} must select a valid correct option (A–D)` };
    }

    sanitized.push({
      text,
      options,
      correctOptionIndex,
    });
  }

  return { sanitized };
};

export const validatePublishableTest = (test) => {
  const baseCheck = validateTestBase({
    title: test.title,
    durationMinutes: test.durationMinutes,
  });
  if (baseCheck.error) {
    return baseCheck.error;
  }

  if (!Array.isArray(test.questions) || test.questions.length < 1) {
    return 'A test must have at least one question before publishing';
  }

  for (let i = 0; i < test.questions.length; i += 1) {
    const q = test.questions[i];
    const qNum = i + 1;

    if (typeof q.text !== 'string' || q.text.trim().length === 0) {
      return `Question ${qNum} text cannot be empty`;
    }

    if (!Array.isArray(q.options) || q.options.length !== 4) {
      return `Question ${qNum} must have exactly 4 options`;
    }

    for (let j = 0; j < 4; j += 1) {
      if (typeof q.options[j] !== 'string' || q.options[j].trim().length === 0) {
        return `Question ${qNum}, option ${String.fromCharCode(65 + j)} cannot be empty`;
      }
    }

    if (!Number.isInteger(q.correctOptionIndex) || q.correctOptionIndex < 0 || q.correctOptionIndex > 3) {
      return `Question ${qNum} must have a valid correct option selected`;
    }
  }

  return null;
};
