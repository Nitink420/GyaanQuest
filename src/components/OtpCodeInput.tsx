import React, { useRef } from 'react';

interface OtpCodeInputProps {
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  autoFocus?: boolean;
  label?: string;
}

export const OtpCodeInput: React.FC<OtpCodeInputProps> = ({
  value,
  onChange,
  disabled = false,
  autoFocus = false,
  label = '6-digit verification code',
}) => {
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length: 6 }, (_, idx) => value[idx] || '');

  const setDigitAt = (idx: number, char: string) => {
    const next = Array.from({ length: 6 }, (_, i) => (i === idx ? char : value[i] || ''));
    onChange(next.join('').replace(/\D/g, '').slice(0, 6));
  };

  const handleChange = (idx: number, raw: string) => {
    const cleaned = raw.replace(/\D/g, '');
    if (!cleaned) {
      setDigitAt(idx, '');
      return;
    }

    // Handle multi-character paste or autofill into a box
    if (cleaned.length > 1) {
      const merged = cleaned.slice(0, 6);
      onChange(merged);
      const focusIdx = Math.min(5, merged.length - 1);
      inputsRef.current[focusIdx]?.focus();
      return;
    }

    setDigitAt(idx, cleaned);
    if (idx < 5) {
      inputsRef.current[idx + 1]?.focus();
    }
  };

  const handleKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      if (digits[idx]) {
        setDigitAt(idx, '');
      } else if (idx > 0) {
        setDigitAt(idx - 1, '');
        inputsRef.current[idx - 1]?.focus();
      }
      e.preventDefault();
    } else if (e.key === 'ArrowLeft' && idx > 0) {
      inputsRef.current[idx - 1]?.focus();
    } else if (e.key === 'ArrowRight' && idx < 5) {
      inputsRef.current[idx + 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (pasted.length > 0) {
      e.preventDefault();
      onChange(pasted);
      const focusIdx = Math.min(5, pasted.length - 1);
      inputsRef.current[focusIdx]?.focus();
    }
  };

  return (
    <div className="grid grid-cols-6 gap-2 sm:gap-2.5" role="group" aria-label={label}>
      {digits.map((digit, idx) => (
        <input
          key={idx}
          ref={(el) => {
            inputsRef.current[idx] = el;
          }}
          type="text"
          inputMode="numeric"
          autoComplete={idx === 0 ? 'one-time-code' : 'off'}
          maxLength={6}
          autoFocus={autoFocus && idx === 0}
          disabled={disabled}
          value={digit}
          aria-label={`OTP digit ${idx + 1}`}
          onChange={(e) => handleChange(idx, e.target.value)}
          onKeyDown={(e) => handleKeyDown(idx, e)}
          onPaste={handlePaste}
          onFocus={(e) => e.currentTarget.select()}
          className={`h-12 sm:h-13 w-full rounded-xl border-2 text-center text-lg sm:text-xl font-mono font-extrabold transition-all focus:outline-none tabular-nums ${
            digit
              ? 'border-[#5146E5] bg-white text-[#20243A] shadow-sm'
              : 'border-[#20243A]/15 bg-[#FAFAF7] text-[#20243A] focus:border-[#5146E5] focus:bg-white'
          }`}
        />
      ))}
    </div>
  );
};
