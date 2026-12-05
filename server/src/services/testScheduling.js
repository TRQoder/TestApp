import { Test } from '../models/Test.js';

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

  return updated || Test.findById(test._id).populate('classroom', 'name subject joinCode');
};
