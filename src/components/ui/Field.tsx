import {
  forwardRef,
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { cn } from '@/lib/utils';

/** The shared look of every text control. */
 
export const CONTROL_CLASS =
  'w-full rounded-lg border border-line bg-surface px-3 text-sm text-fg placeholder:text-fg-subtle ' +
  'transition-colors hover:border-line-strong focus:border-accent-text disabled:cursor-not-allowed disabled:opacity-60';

/**
 * Tells password managers a field is not theirs. Without it 1Password,
 * LastPass, Bitwarden and Dashlane offer to fill ordinary fields ("Name",
 * "When?") and their pop-up sits on top of what the user is typing.
 */
export const NO_PASSWORD_MANAGER = {
  autoComplete: 'off',
  'data-1p-ignore': true,
  'data-lpignore': 'true',
  'data-bwignore': true,
  'data-form-type': 'other',
} as const;

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    // A password field is the one place a password manager belongs.
    <input
      ref={ref}
      className={cn(CONTROL_CLASS, 'h-9', className)}
      {...(props.type === 'password' ? {} : NO_PASSWORD_MANAGER)}
      {...props}
    />
  ),
);
Input.displayName = 'Input';

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => (
    <textarea ref={ref} className={cn(CONTROL_CLASS, 'py-2 leading-relaxed', className)} {...NO_PASSWORD_MANAGER} {...props} />
  ),
);
Textarea.displayName = 'Textarea';

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, ...props }, ref) => (
    <select ref={ref} className={cn(CONTROL_CLASS, 'h-9 cursor-pointer pr-8', className)} {...props} />
  ),
);
Select.displayName = 'Select';

interface FieldProps {
  label: string;
  hint?: ReactNode;
  error?: ReactNode;
  className?: string;
  /** Receives the ids to wire the control to its label and its description. */
  children: (ids: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }) => ReactNode;
}

/** A labelled control with an optional hint and error message. */
export function Field({ label, hint, error, className, children }: FieldProps) {
  const id = useId();
  const noteId = `${id}-note`;
  const note = error ?? hint;
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-sm font-medium text-fg">
        {label}
      </label>
      {children({ id, 'aria-describedby': note ? noteId : undefined, 'aria-invalid': error ? true : undefined })}
      {note && (
        <p id={noteId} className={cn('text-xs', error ? 'text-danger-text' : 'text-fg-subtle')}>
          {note}
        </p>
      )}
    </div>
  );
}
