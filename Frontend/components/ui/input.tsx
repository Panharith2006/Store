import * as React from 'react'

import { cn } from '@/lib/utils'

function Input({ className, type, value, ...props }: React.ComponentProps<'input'>) {
  // Normalize undefined value -> empty string to avoid uncontrolled -> controlled warnings
  // Avoid setting `value` on file inputs (read-only) so they remain uncontrolled
  const inputProps: any = { ...props }
  // Always provide a defined `value` for non-file inputs to avoid the
  // uncontrolled -> controlled React warning when value transitions from
  // undefined to defined. Coerce `undefined` to empty string and also
  // coerce numeric NaN to empty string so React never receives `NaN`.
  // Only set a controlled `value` when the caller explicitly provided one.
  // If `value` is not provided, leave the input uncontrolled so `register()`
  // from react-hook-form can manage it. This prevents overwriting user input
  // with an empty string and stops uncontrolled->controlled warnings.
  if (type !== 'file' && Object.prototype.hasOwnProperty.call(props, 'value')) {
    let v: any = value
    try {
      if (typeof v === 'number' && Number.isNaN(v)) v = ''
      if (v === undefined || v === null) v = ''
    } catch (e) {
      // ignore
    }
    inputProps.value = v
  }

  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        'file:text-foreground placeholder:text-muted-foreground selection:bg-primary selection:text-primary-foreground dark:bg-input/30 border-input h-9 w-full min-w-0 rounded-md border bg-transparent px-3 py-1 text-base shadow-xs transition-[color,box-shadow] outline-none file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm',
        'focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]',
        'aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive',
        className,
      )}
      {...inputProps}
    />
  )
}

export { Input }
