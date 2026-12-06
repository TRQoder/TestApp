import { VALID_RELEASE_POLICIES } from '../services/answerReview.js';

export const VALID_TEST_TYPES = ['MANUAL', 'PDF'];

export const normalizeTestType = (value) => {
  if (value === undefined || value === null || value === '') return 'MANUAL';
  if (VALID_TEST_TYPES.includes(value)) return value;
  return null;
};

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

export const buildPdfDraftQuestions = ({ totalQuestions, answerKey, questions, existingQuestions = [] }) => {
  if (questions !== undefined && answerKey === undefined && totalQuestions === undefined) {
    return sanitizeDraftQuestions(questions, { testType: 'PDF' });
  }

  let count = totalQuestions;
  if (count === undefined || count === null || count === '') {
    count = Array.isArray(answerKey) ? answerKey.length : existingQuestions.length;
  }
  const parsedCount = Number(count);
  if (!Number.isInteger(parsedCount) || parsedCount < 0 || parsedCount > 200) {
    return { error: 'Total number of questions must be a whole number between 0 and 200' };
  }

  if (answerKey !== undefined && !Array.isArray(answerKey)) {
    return { error: 'answerKey must be an array' };
  }

  const sourceAnswers = Array.isArray(answerKey)
    ? answerKey
    : Array.isArray(questions)
    ? questions.map((q) => (q && typeof q === 'object' ? q.correctOptionIndex : null))
    : existingQuestions.map((q) => q.correctOptionIndex ?? null);

  const sanitized = [];
  for (let i = 0; i < parsedCount; i += 1) {
    const rawAns = i < sourceAnswers.length ? sourceAnswers[i] : null;
    let correctOptionIndex = null;
    if (rawAns !== null && rawAns !== undefined && rawAns !== '') {
      const parsedAns = Number(rawAns);
      if (!Number.isInteger(parsedAns) || parsedAns < 0 || parsedAns > 3) {
        return { error: `Question ${i + 1} must select a valid correct option (A–D)` };
      }
      correctOptionIndex = parsedAns;
    }

    const prevDoc = existingQuestions[i];
    const item = {
      text: '',
      options: ['A', 'B', 'C', 'D'],
      correctOptionIndex,
    };
    if (prevDoc?._id) {
      item._id = prevDoc._id;
    }
    sanitized.push(item);
  }

  return { sanitized };
};

export const sanitizeDraftQuestions = (questions, { testType = 'MANUAL' } = {}) => {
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

    if (testType === 'PDF') {
      const rawAns = q.correctOptionIndex;
      let correctOptionIndex = null;
      if (rawAns !== null && rawAns !== undefined && rawAns !== '') {
        const parsedAns = Number(rawAns);
        if (!Number.isInteger(parsedAns) || parsedAns < 0 || parsedAns > 3) {
          return { error: `Question ${i + 1} must select a valid correct option (A–D)` };
        }
        correctOptionIndex = parsedAns;
      }
      sanitized.push({
        text: '',
        options: ['A', 'B', 'C', 'D'],
        correctOptionIndex,
      });
      continue;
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

  const testType = typeof test.getNormalizedTestType === 'function'
    ? test.getNormalizedTestType()
    : test.testType === 'PDF'
    ? 'PDF'
    : 'MANUAL';

  if (testType === 'PDF') {
    if (!test.pdf?.fileId) {
      return 'Please upload a question paper PDF before scheduling or publishing';
    }

    if (!Array.isArray(test.questions) || test.questions.length < 1) {
      return 'Total number of questions must be at least 1 before scheduling or publishing';
    }

    const missingNumbers = [];
    for (let i = 0; i < test.questions.length; i += 1) {
      const q = test.questions[i];
      if (!Number.isInteger(q.correctOptionIndex) || q.correctOptionIndex < 0 || q.correctOptionIndex > 3) {
        missingNumbers.push(`Q${i + 1}`);
      }
    }

    if (missingNumbers.length > 0) {
      const previewList = missingNumbers.slice(0, 8).join(', ');
      const suffix = missingNumbers.length > 8 ? ` (+${missingNumbers.length - 8} more)` : '';
      return `All questions must have a correct answer (A–D) configured before scheduling or publishing. Missing: ${previewList}${suffix}`;
    }

    return null;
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
