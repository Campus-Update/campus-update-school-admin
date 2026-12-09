import { useState } from 'react';

// Password field with a show/hide eye toggle.
const Eye = () => (
  <svg viewBox="0 0 20 20" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M1.7 10S4.6 4.6 10 4.6 18.3 10 18.3 10 15.4 15.4 10 15.4 1.7 10 1.7 10Z" />
    <circle cx="10" cy="10" r="2.4" />
  </svg>
);

const EyeOff = () => (
  <svg viewBox="0 0 20 20" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M1.7 10S4.6 4.6 10 4.6 18.3 10 18.3 10 15.4 15.4 10 15.4 1.7 10 1.7 10Z" />
    <circle cx="10" cy="10" r="2.4" />
    <path d="M2.5 2.5l15 15" />
  </svg>
);

export default function PasswordInput({
  id, name, value, onChange, className = '', placeholder, autoComplete, required, minLength, readOnly, disabled,
}) {
  const [show, setShow] = useState(false);
  return (
    <span className="relative block">
      <input
        id={id}
        name={name}
        type={show ? 'text' : 'password'}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        autoComplete={autoComplete}
        required={required}
        minLength={minLength}
        readOnly={readOnly}
        disabled={disabled}
        className={`${className} pr-11`}
      />
      <button
        type="button"
        onClick={() => setShow((v) => !v)}
        aria-label={show ? 'Hide password' : 'Show password'}
        aria-pressed={show}
        title={show ? 'Hide password' : 'Show password'}
        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg text-[#6B7280] hover:text-[#374151] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]"
      >
        {show ? <EyeOff /> : <Eye />}
      </button>
    </span>
  );
}
