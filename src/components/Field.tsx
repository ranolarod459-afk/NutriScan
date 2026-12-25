import type { InputHTMLAttributes } from "react";

interface FieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "onChange"> {
  label: string;
  unit?: string;
  badge?: string;
  onChange: (value: string) => void;
}

export default function Field({ label, unit, badge, onChange, ...inputProps }: FieldProps) {
  return (
    <label className="field">
      <span className="field-label">
        <span>{label}</span>
        {badge && <span className="badge badge-green">{badge}</span>}
      </span>
      <span className="input-wrap">
        <input {...inputProps} onChange={(event) => onChange(event.target.value)} />
        {unit && <span className="input-unit">{unit}</span>}
      </span>
    </label>
  );
}
