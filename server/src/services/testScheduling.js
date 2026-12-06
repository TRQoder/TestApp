import { Test } from '../models/Test.js';
import { emitToClassroom, emitToTeacher, emitToTest } from './realtime.js';

const notifyScheduledPublish = (test) => {
  if (!test) return;
  const classroomIdStr = test.classroom?._id
    ? test.classroom._id.toString()
    : test.classroom?.toString();
  const testIdStr = test._id.toString();
  if (classroomIdStr) {
    emitToClassroom(classroomIdStr, 'test:published', {
      classroomId: classroomIdStr,
      testId: testIdStr,
      title: test.title,
    });
  }
  emitToTest(testIdStr, 'test:updated', {
    classroomId: classroomIdStr,
    testId: testIdStr,
    status: 'published',
  });
  if (test.teacher) {
    emitToTeacher(test.teacher, 'test:published', {
      classroomId: classroomIdStr,
      testId: testIdStr,
    });
  }
};

export const reconcileScheduledTests = async (now = new Date()) => {
  const dueTests = await Test.find({
    status: 'scheduled',
    scheduledPublishAt: { $ne: null, $lte: now },
  })
    .select('_id scheduledPublishAt')
    .limit(100);

  let publishedCount = 0;
  for (const due of dueTests) {
    const updated = await Test.findOneAndUpdate(
      {
        _id: due._id,
        status: 'scheduled',
        scheduledPublishAt: { $ne: null, $lte: now },
      },
      {
        $set: {
          status: 'published',
          publishedAt: due.scheduledPublishAt || now,
        },
      },
      { new: true }
    );
    if (updated) {
      publishedCount += 1;
      notifyScheduledPublish(updated);
    }
  }

  return publishedCount;
};

export const reconcileSingleScheduledTest = async (test, now = new Date()) => {
  if (!test || test.status !== 'scheduled' || !test.scheduledPublishAt) {
    return test;
  }

  if (test.scheduledPublishAt > now) {
    return test;
  }

  const updated = await Test.findOneAndUpdate(
    {
      _id: test._id,
      status: 'scheduled',
      scheduledPublishAt: { $ne: null, $lte: now },
    },
    {
      $set: {
        status: 'published',
        publishedAt: test.scheduledPublishAt,
      },
    },
    { new: true }
  ).populate('classroom', 'name subject joinCode');

  if (updated) {
    notifyScheduledPublish(updated);
    return updated;
  }

  return Test.findById(test._id).populate('classroom', 'name subject joinCode');
};
