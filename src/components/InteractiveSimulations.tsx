import { RotateCcw } from 'lucide-react';
import React, { useState } from 'react';
import type { Lang } from '../lib/i18n';

interface SimulationProps {
  type?: string;
  lang: Lang;
}

export const InteractiveSimulation: React.FC<SimulationProps> = ({ type = 'roti-fractions', lang }) => {
  if (type === 'roti-fractions') return <RotiFractionSim lang={lang} />;
  if (type === 'decimal-rupees') return <DecimalRupeeSim lang={lang} />;
  if (type === 'number-line-integers') return <NumberLineSim lang={lang} />;
  if (type === 'plant-photosynthesis') return <PhotosynthesisSim lang={lang} />;
  if (type === 'light-reflection') return <LightReflectionSim lang={lang} />;
  return null;
};

const RotiFractionSim: React.FC<{ lang: Lang }> = ({ lang }) => {
  const [denominator, setDenominator] = useState(4);
  const [selectedSlices, setSelectedSlices] = useState<number[]>([0]);

  const toggleSlice = (idx: number) => {
    setSelectedSlices((prev) =>
      prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx]
    );
  };

  const handleDenomChange = (next: number) => {
    setDenominator(next);
    setSelectedSlices((prev) => prev.filter((i) => i < next));
  };

  const numerator = selectedSlices.length;
  const pct = Math.round((numerator / denominator) * 100);

  // Build SVG wedge slices
  const slices = Array.from({ length: denominator }, (_, i) => {
    const startAngle = (i * 2 * Math.PI) / denominator - Math.PI / 2;
    const endAngle = ((i + 1) * 2 * Math.PI) / denominator - Math.PI / 2;
    const cx = 120;
    const cy = 120;
    const r = 96;
    const x1 = cx + r * Math.cos(startAngle);
    const y1 = cy + r * Math.sin(startAngle);
    const x2 = cx + r * Math.cos(endAngle);
    const y2 = cy + r * Math.sin(endAngle);
    const largeArc = endAngle - startAngle > Math.PI ? 1 : 0;
    const d = `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} Z`;
    const isChosen = selectedSlices.includes(i);
    return { i, d, isChosen };
  });

  return (
    <div className="rounded-2xl border border-[#20243A]/12 bg-[#FAFAF7] p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h4 className="text-base font-bold font-display text-[#20243A]">
            {lang === 'hi' ? 'इंटरैक्टिव रोटी भिन्न प्रयोगशाला' : 'Interactive Roti Fraction Slicer'}
          </h4>
          <p className="text-xs text-[#777B8C]">
            {lang === 'hi'
              ? 'टुकड़ों पर क्लिक करें और देखें कि अंश और हर कैसे बदलते हैं।'
              : 'Click roti slices to share them and watch numerator & denominator update live.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setDenominator(4);
            setSelectedSlices([0]);
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#20243A]/12 bg-white px-3 py-1.5 text-xs font-semibold text-[#20243A] hover:bg-[#FAFAF7]"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset</span>
        </button>
      </div>

      <div className="grid md:grid-cols-2 gap-6 items-center">
        {/* Interactive Stage */}
        <div className="flex justify-center">
          <svg viewBox="0 0 240 240" className="w-56 h-56 select-none" aria-label="Interactive Roti Fraction Circle">
            <circle cx="120" cy="120" r="106" fill="#E9D8A6" stroke="#B68D40" strokeWidth="3" />
            {slices.map((s) => (
              <path
                key={s.i}
                d={s.d}
                onClick={() => toggleSlice(s.i)}
                className="cursor-pointer transition-opacity hover:opacity-90"
                fill={s.isChosen ? '#5146E5' : '#F4DFB6'}
                stroke="#8B5E34"
                strokeWidth="2.5"
              />
            ))}
          </svg>
        </div>

        {/* Control & Concept Deck */}
        <div className="space-y-5 bg-white rounded-2xl p-5 border border-[#20243A]/10">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs font-semibold text-[#777B8C]">
                {lang === 'hi' ? 'चयनित भिन्न' : 'Fraction Selected'}
              </div>
              <div className="text-3xl font-extrabold font-mono text-[#5146E5] tabular-nums mt-0.5">
                {numerator}/{denominator}
              </div>
            </div>
            <div className="text-right">
              <div className="text-xs font-semibold text-[#777B8C]">
                {lang === 'hi' ? 'प्रतिशत' : 'Share %'}
              </div>
              <div className="text-2xl font-bold font-mono text-[#36B879] tabular-nums mt-0.5">
                {pct}%
              </div>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs font-semibold text-[#20243A] mb-2">
              <span>{lang === 'hi' ? 'कुल बराबर टुकड़े (हर)' : 'Total Equal Pieces (Denominator)'}</span>
              <span className="font-mono tabular-nums">{denominator} slices</span>
            </div>
            <input
              type="range"
              min={2}
              max={8}
              value={denominator}
              onChange={(e) => handleDenomChange(Number(e.target.value))}
              className="w-full accent-[#5146E5]"
            />
            <div className="flex justify-between text-[11px] font-mono text-[#777B8C] mt-1">
              <span>2</span>
              <span>4</span>
              <span>6</span>
              <span>8</span>
            </div>
          </div>

          <p className="text-xs text-[#20243A]/80 leading-relaxed pt-2 border-t border-[#20243A]/8">
            {lang === 'hi'
              ? `आपने ${denominator} बराबर टुकड़ों में से ${numerator} टुकड़े चुने हैं।`
              : `You selected ${numerator} piece(s) out of ${denominator} equal pieces of the roti.`}
          </p>
        </div>
      </div>
    </div>
  );
};

const DecimalRupeeSim: React.FC<{ lang: Lang }> = ({ lang }) => {
  const [rupees, setRupees] = useState(5);
  const [paise, setPaise] = useState(50);

  const totalValue = (rupees + paise / 100).toFixed(2);
  const tenths = Math.floor(paise / 10);
  const hundredths = paise % 10;

  return (
    <div className="rounded-2xl border border-[#20243A]/12 bg-[#FAFAF7] p-5 sm:p-6 space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h4 className="text-base font-bold font-display text-[#20243A]">
            {lang === 'hi' ? 'रुपये-पैसे दशमलव कैलकुलेटर' : 'Rupees & Paise Decimal Explorer'}
          </h4>
          <p className="text-xs text-[#777B8C]">
            {lang === 'hi' ? 'पैसे बदलकर दसवाँ और सौवाँ स्थान देखें।' : 'Adjust Rupees and Paise to see tenths and hundredths.'}
          </p>
        </div>
        <div className="text-2xl font-extrabold font-mono text-[#5146E5] tabular-nums">
          ₹{totalValue}
        </div>
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        <div className="bg-white p-4 rounded-xl border border-[#20243A]/10">
          <div className="flex justify-between text-xs font-semibold mb-2">
            <span>Whole Rupees</span>
            <span className="font-mono tabular-nums">₹{rupees}</span>
          </div>
          <input
            type="range"
            min={0}
            max={20}
            value={rupees}
            onChange={(e) => setRupees(Number(e.target.value))}
            className="w-full accent-[#5146E5]"
          />
        </div>

        <div className="bg-white p-4 rounded-xl border border-[#20243A]/10">
          <div className="flex justify-between text-xs font-semibold mb-2">
            <span>Paise (100 paise = ₹1)</span>
            <span className="font-mono tabular-nums">{paise} p</span>
          </div>
          <input
            type="range"
            min={0}
            max={95}
            step={5}
            value={paise}
            onChange={(e) => setPaise(Number(e.target.value))}
            className="w-full accent-[#36B879]"
          />
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3 text-center">
        <div className="bg-white p-3 rounded-xl border border-[#20243A]/10">
          <div className="text-xs text-[#777B8C]">Ones</div>
          <div className="text-xl font-bold font-mono text-[#20243A] tabular-nums">{rupees}</div>
        </div>
        <div className="bg-white p-3 rounded-xl border border-[#20243A]/10">
          <div className="text-xs text-[#777B8C]">Tenths (1/10)</div>
          <div className="text-xl font-bold font-mono text-[#5146E5] tabular-nums">{tenths}</div>
        </div>
        <div className="bg-white p-3 rounded-xl border border-[#20243A]/10">
          <div className="text-xs text-[#777B8C]">Hundredths (1/100)</div>
          <div className="text-xl font-bold font-mono text-[#36B879] tabular-nums">{hundredths}</div>
        </div>
      </div>
    </div>
  );
};

const NumberLineSim: React.FC<{ lang: Lang }> = ({ lang }) => {
  const [pos, setPos] = useState(-3);
  const ticks = Array.from({ length: 17 }, (_, i) => i - 8);

  return (
    <div className="rounded-2xl border border-[#20243A]/12 bg-[#FAFAF7] p-5 sm:p-6 space-y-4">
      <div className="flex items-center justify-between">
        <h4 className="text-base font-bold font-display text-[#20243A]">
          {lang === 'hi' ? 'संख्या रेखा अन्वेषक' : 'Interactive Integer Number Line'}
        </h4>
        <span className="text-xl font-extrabold font-mono text-[#5146E5] tabular-nums">
          {pos > 0 ? `+${pos}` : pos}
        </span>
      </div>

      <div className="flex items-center justify-between gap-1 overflow-x-auto py-3">
        {ticks.map((tVal) => {
          const active = tVal === pos;
          return (
            <button
              key={tVal}
              type="button"
              onClick={() => setPos(tVal)}
              className={`min-w-[34px] h-10 rounded-lg text-xs font-mono font-bold tabular-nums transition-colors ${
                active
                  ? 'bg-[#5146E5] text-white'
                  : tVal === 0
                    ? 'bg-[#FFC857]/35 text-[#20243A]'
                    : 'bg-white border border-[#20243A]/10 text-[#777B8C] hover:text-[#20243A]'
              }`}
            >
              {tVal}
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => setPos((p) => Math.max(-8, p - 1))}
          className="px-4 py-2 rounded-xl bg-white border border-[#20243A]/12 text-xs font-bold hover:bg-[#FAFAF7]"
        >
          -1 (Left)
        </button>
        <button
          type="button"
          onClick={() => setPos((p) => Math.min(8, p + 1))}
          className="px-4 py-2 rounded-xl bg-white border border-[#20243A]/12 text-xs font-bold hover:bg-[#FAFAF7]"
        >
          +1 (Right)
        </button>
        <span className="text-xs text-[#777B8C]">
          {pos < 0
            ? `${Math.abs(pos)} steps below zero`
            : pos === 0
              ? 'At neutral zero'
              : `${pos} steps above zero`}
        </span>
      </div>
    </div>
  );
};

const PhotosynthesisSim: React.FC<{ lang: Lang }> = ({ lang }) => {
  const [sunlight, setSunlight] = useState(70);
  const [water, setWater] = useState(60);
  const output = Math.round(Math.min(sunlight, water) * 0.95);

  return (
    <div className="rounded-2xl border border-[#20243A]/12 bg-[#FAFAF7] p-5 sm:p-6 space-y-4">
      <div className="flex items-center justify-between">
        <h4 className="text-base font-bold font-display text-[#20243A]">
          {lang === 'hi' ? 'पत्ती प्रकाश संश्लेषण सिम्युलेटर' : 'Leaf Solar Kitchen Simulator'}
        </h4>
        <span className="text-sm font-bold font-mono text-[#36B879] tabular-nums">
          Oxygen + Glucose: {output}%
        </span>
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        <div className="bg-white p-4 rounded-xl border border-[#20243A]/10">
          <div className="flex justify-between text-xs font-semibold mb-2">
            <span>Sunlight Intensity</span>
            <span className="font-mono tabular-nums">{sunlight}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={sunlight}
            onChange={(e) => setSunlight(Number(e.target.value))}
            className="w-full accent-[#FFC857]"
          />
        </div>
        <div className="bg-white p-4 rounded-xl border border-[#20243A]/10">
          <div className="flex justify-between text-xs font-semibold mb-2">
            <span>Root Water Supply</span>
            <span className="font-mono tabular-nums">{water}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={water}
            onChange={(e) => setWater(Number(e.target.value))}
            className="w-full accent-[#5146E5]"
          />
        </div>
      </div>

      <div className="p-3 rounded-xl bg-white border border-[#20243A]/10 text-xs text-[#20243A]">
        {output >= 50
          ? '● NOMINAL: Chlorophyll is actively producing glucose and releasing fresh oxygen!'
          : '▲ LOW OUTPUT: Increase both sunlight and water so the leaf can cook food efficiently.'}
      </div>
    </div>
  );
};

const LightReflectionSim: React.FC<{ lang: Lang }> = ({ lang }) => {
  const [angle, setAngle] = useState(35);
  const rad = (angle * Math.PI) / 180;
  const cx = 140;
  const cy = 120;
  const len = 85;
  const inX = cx - len * Math.sin(rad);
  const inY = cy - len * Math.cos(rad);
  const outX = cx + len * Math.sin(rad);
  const outY = cy - len * Math.cos(rad);

  return (
    <div className="rounded-2xl border border-[#20243A]/12 bg-[#FAFAF7] p-5 sm:p-6 space-y-4">
      <div className="flex items-center justify-between">
        <h4 className="text-base font-bold font-display text-[#20243A]">
          {lang === 'hi' ? 'दर्पण परावर्तन कोण प्रयोगशाला' : 'Mirror Reflection Angle Explorer'}
        </h4>
        <span className="text-sm font-mono font-bold text-[#5146E5] tabular-nums">
          ∠i = {angle}° · ∠r = {angle}°
        </span>
      </div>

      <div className="grid md:grid-cols-2 gap-4 items-center">
        <svg viewBox="0 0 280 140" className="w-full max-w-[280px] mx-auto bg-white rounded-xl border border-[#20243A]/10">
          <line x1="20" y1="120" x2="260" y2="120" stroke="#20243A" strokeWidth="4" />
          <line x1={cx} y1="20" x2={cx} y2="120" stroke="#777B8C" strokeDasharray="4 4" strokeWidth="1.5" />
          <line x1={inX} y1={inY} x2={cx} y2={cy} stroke="#FFC857" strokeWidth="3" />
          <line x1={cx} y1={cy} x2={outX} y2={outY} stroke="#5146E5" strokeWidth="3" />
        </svg>

        <div className="bg-white p-4 rounded-xl border border-[#20243A]/10 space-y-3">
          <div className="flex justify-between text-xs font-semibold">
            <span>Incident Ray Angle</span>
            <span className="font-mono tabular-nums">{angle}°</span>
          </div>
          <input
            type="range"
            min={10}
            max={75}
            value={angle}
            onChange={(e) => setAngle(Number(e.target.value))}
            className="w-full accent-[#5146E5]"
          />
          <p className="text-xs text-[#777B8C]">
            Notice that the angle of incidence always equals the angle of reflection.
          </p>
        </div>
      </div>
    </div>
  );
};
