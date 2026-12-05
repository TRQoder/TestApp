import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

export function PerformanceTrendChart({ trend = [] }) {
  if (!trend || trend.length === 0) {
    return (
      <div className="py-8 text-center font-body text-body-md text-light-on-surface-variant">
        No completed tests yet to plot a performance trend.
      </div>
    );
  }

  const chartData = trend.map((item, idx) => ({
    label: `T${idx + 1}`,
    title: item.title,
    percentage: item.percentage,
    scoreText: `${item.score} / ${item.totalQuestions}`,
  }));

  return (
    <div className="w-full h-48">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={chartData} margin={{ top: 10, right: 12, left: -18, bottom: 0 }}>
          <defs>
            <linearGradient id="performanceTrendFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#4338CA" stopOpacity={0.24} />
              <stop offset="100%" stopColor="#4338CA" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 11, fill: '#475569' }}
            axisLine={{ stroke: '#E2E8F0' }}
            tickLine={false}
          />
          <YAxis
            domain={[0, 100]}
            ticks={[0, 25, 50, 75, 100]}
            tick={{ fontSize: 11, fill: '#475569' }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: '#FFFFFF',
              borderColor: '#E2E8F0',
              borderRadius: '8px',
              fontSize: '12px',
            }}
            formatter={(value, _name, props) => [
              `${value}% (${props.payload.scoreText})`,
              props.payload.title,
            ]}
          />
          <Area
            type="monotone"
            dataKey="percentage"
            stroke="#4338CA"
            strokeWidth={2.5}
            fill="url(#performanceTrendFill)"
            dot={{ r: 4, fill: '#FFFFFF', stroke: '#4338CA', strokeWidth: 2 }}
            activeDot={{ r: 5, fill: '#7C3AED', stroke: '#FFFFFF', strokeWidth: 2 }}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function AnswerDistributionChart({
  correctCount = 0,
  incorrectCount = 0,
  skippedCount = 0,
  overallAccuracy = null,
}) {
  const total = correctCount + incorrectCount + skippedCount;

  if (total === 0) {
    return (
      <div className="py-6 text-center font-body text-body-md text-light-on-surface-variant">
        No evaluated questions yet.
      </div>
    );
  }

  const data = [
    { name: 'Correct', value: correctCount, color: '#15803D' },
    { name: 'Incorrect', value: incorrectCount, color: '#DC2626' },
    { name: 'Skipped', value: skippedCount, color: '#CBD5E1' },
  ].filter((entry) => entry.value > 0);

  const pct = (count) => Math.round((count / total) * 100);

  return (
    <div className="flex flex-col sm:flex-row items-center gap-5">
      <div className="relative w-32 h-32 shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              innerRadius={38}
              outerRadius={54}
              paddingAngle={data.length > 1 ? 2 : 0}
              startAngle={90}
              endAngle={-270}
              isAnimationActive={false}
            >
              {data.map((entry) => (
                <Cell key={entry.name} fill={entry.color} stroke="none" />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <span className="font-mono text-mono-md text-light-on-surface tabular-nums">
            {overallAccuracy !== null ? `${overallAccuracy}%` : '—'}
          </span>
          <span className="font-body text-[10px] text-light-on-surface-variant">accuracy</span>
        </div>
      </div>

      <div className="flex-1 w-full flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 font-body text-body-sm text-light-on-surface">
            <span className="w-2.5 h-2.5 rounded-full bg-success shrink-0" />
            Correct
          </span>
          <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
            {correctCount} ({pct(correctCount)}%)
          </span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 font-body text-body-sm text-light-on-surface">
            <span className="w-2.5 h-2.5 rounded-full bg-light-error shrink-0" />
            Incorrect
          </span>
          <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
            {incorrectCount} ({pct(incorrectCount)}%)
          </span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 font-body text-body-sm text-light-on-surface">
            <span className="w-2.5 h-2.5 rounded-full bg-light-surface-container-highest shrink-0" />
            Skipped
          </span>
          <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
            {skippedCount} ({pct(skippedCount)}%)
          </span>
        </div>
      </div>
    </div>
  );
}
