import React, { useEffect, useRef, useState } from "react";

const H = 210, LEFT = 46, RIGHT = 12, TOP = 12, BOTTOM = 28;

function niceMax(value) {
  const step = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000].find((s) => s * 4 >= value) || 10000;
  return Math.max(step * 4, 40);
}

const clock = (at) => new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

export default function LatencyChart({ samples }) {
  const box = useRef(null);
  const [width, setWidth] = useState(640);
  const [active, setActive] = useState(null);

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(260, entry.contentRect.width)));
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);

  const ready = samples.length > 1;
  const max = niceMax(Math.max(0, ...samples.map(({ ms }) => ms)));
  const first = samples[0]?.at, last = samples.at(-1)?.at;
  const x = (at) => LEFT + ((at - first) / (last - first || 1)) * (width - LEFT - RIGHT);
  const y = (ms) => TOP + (1 - ms / max) * (H - TOP - BOTTOM);
  const line = samples.map(({ at, ms }, i) => `${i ? "L" : "M"}${x(at).toFixed(1)},${y(ms).toFixed(1)}`).join("");
  const point = active !== null && samples[Math.min(active, samples.length - 1)];

  function track(event) {
    const px = event.clientX - box.current.getBoundingClientRect().left;
    let best = 0;
    samples.forEach(({ at }, i) => { if (Math.abs(x(at) - px) < Math.abs(x(samples[best].at) - px)) best = i; });
    setActive(best);
  }

  return (
    <div className="chart" ref={box} onPointerMove={ready ? track : undefined} onPointerLeave={() => setActive(null)}>
      {!ready ? <p className="empty">Collecting measurements…</p> : (
        <>
          <svg width={width} height={H} role="img"
            aria-label={`API response time, latest ${samples.at(-1).ms} milliseconds`}>
            {[0, 0.25, 0.5, 0.75, 1].map((f) => (
              <g key={f}>
                <line className="grid" x1={LEFT} x2={width - RIGHT} y1={y(max * f)} y2={y(max * f)} />
                <text x={LEFT - 9} y={y(max * f) + 4} textAnchor="end">{max * f}</text>
              </g>
            ))}
            <text x={LEFT} y={H - 6}>{clock(first)}</text>
            <text x={width - RIGHT} y={H - 6} textAnchor="end">{clock(last)}</text>
            <path className="area" d={`${line}L${x(last)},${y(0)}L${x(first)},${y(0)}Z`} />
            <path className="line" d={line} />
            {point && <line className="cursor" x1={x(point.at)} x2={x(point.at)} y1={TOP} y2={y(0)} />}
            {(() => { const p = point || samples.at(-1); return <circle cx={x(p.at)} cy={y(p.ms)} r="4" />; })()}
          </svg>
          {point && (
            <div className="tooltip" style={{ left: Math.min(Math.max(x(point.at), 60), width - 60), top: y(point.ms) }}>
              <strong>{point.ms} ms</strong>{clock(point.at)}
            </div>
          )}
        </>
      )}
    </div>
  );
}
