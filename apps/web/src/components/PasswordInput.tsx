import { useState, type ComponentPropsWithoutRef } from "react";
import { FieldError } from "./FieldError";

type Props = Omit<ComponentPropsWithoutRef<"input">, "type"> & { id: string; error?: string };

export function PasswordInput({ id, disabled, error, ...props }: Props) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="credential-field">
      <div className="password-input">
        <input
          {...props}
          id={id}
          disabled={disabled}
          type={visible ? "text" : "password"}
          aria-invalid={error ? true : props["aria-invalid"]}
          aria-describedby={
            [props["aria-describedby"], error ? `${id}-error` : ""].filter(Boolean).join(" ") ||
            undefined
          }
        />
        <button
          className="password-toggle"
          type="button"
          aria-label={visible ? "Hide password" : "Show password"}
          aria-controls={id}
          aria-pressed={visible}
          title={visible ? "Hide password" : "Show password"}
          disabled={disabled}
          onClick={() => setVisible((current) => !current)}
        >
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
            focusable="false"
          >
            <path
              d={
                visible
                  ? "M12 7c2.76 0 5 2.24 5 5 0 .65-.13 1.26-.36 1.83l2.92 2.92A11.8 11.8 0 0 0 23 12C21.27 7.61 17 4.5 12 4.5c-1.4 0-2.74.25-3.98.7l2.16 2.16A5 5 0 0 1 12 7ZM2 4.27l2.28 2.28A11.8 11.8 0 0 0 1 12c1.73 4.39 6 7.5 11 7.5 1.55 0 3.03-.3 4.38-.84L19.73 22 21 20.73 3.27 3 2 4.27ZM7.53 9.8l1.55 1.55A3 3 0 0 0 12.65 14.92l1.55 1.55A5 5 0 0 1 7.53 9.8ZM11.84 9.02l3.14 3.14L15 12a3 3 0 0 0-3-3l-.16.02Z"
                  : "M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5C21.27 7.61 17 4.5 12 4.5Zm0 12.5a5 5 0 1 1 0-10 5 5 0 0 1 0 10Zm0-8a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z"
              }
            />
          </svg>
        </button>
      </div>
      {error && <FieldError id={`${id}-error`} message={error} />}
    </div>
  );
}
