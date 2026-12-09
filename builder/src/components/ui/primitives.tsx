import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/utils';

const primaryButton = 'bg-primary text-primary-foreground hover:bg-primary-hover data-[hovered]:bg-primary-hover';
const outlineButton = 'border border-input bg-background text-foreground shadow-sm hover:bg-accent hover:text-accent-foreground data-[hovered]:bg-accent';
const destructiveButton = 'bg-destructive text-destructive-foreground hover:bg-destructive-hover data-[hovered]:bg-destructive-hover';

export const buttonVariants = cva(
  'inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md border border-transparent text-sm font-medium leading-5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ring-offset-background disabled:pointer-events-none disabled:opacity-50 data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[focus-visible]:outline-none data-[focus-visible]:ring-2 data-[focus-visible]:ring-ring data-[focus-visible]:ring-offset-2 [&_svg]:pointer-events-none [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: primaryButton,
        primary: primaryButton,
        secondary: outlineButton,
        outline: outlineButton,
        destructive: destructiveButton,
        danger: destructiveButton,
        ghost: 'bg-transparent text-muted-foreground hover:bg-accent hover:text-accent-foreground data-[hovered]:bg-accent data-[hovered]:text-accent-foreground',
        link: 'bg-transparent text-primary underline-offset-4 hover:underline',
      },
      size: {
        xs: 'h-7 px-2 text-xs',
        sm: 'h-8 px-3 text-xs',
        md: 'h-9 px-4 py-2',
        icon: 'h-9 w-9 p-0',
      },
    },
    defaultVariants: { variant: 'secondary', size: 'md' },
  }
);

export interface ActionButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const ActionButton = React.forwardRef<HTMLButtonElement, ActionButtonProps>(
  ({ className, variant = 'secondary', size = 'md', type = 'button', ...props }, ref) => (
    <button
      {...props}
      ref={ref}
      type={type}
      data-slot="button"
      data-variant={variant ?? undefined}
      data-size={size ?? undefined}
      className={cn(buttonVariants({ variant, size }), className)}
    />
  )
);
ActionButton.displayName = 'ActionButton';

export const fieldClassName =
  'flex min-h-9 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ring-offset-background disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive data-[invalid]:border-destructive data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50 data-[focused]:outline-none data-[focused]:ring-2 data-[focused]:ring-ring data-[focused]:ring-offset-2';

// These native controls have their own dimensions and appearance.
const unstyledInputTypes = new Set(['checkbox', 'file', 'color', 'range', 'radio', 'hidden']);

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, type, ...props }, ref) => (
  <input
    {...props}
    ref={ref}
    type={type}
    data-slot={unstyledInputTypes.has(type || 'text') ? undefined : 'input'}
    className={cn(!unstyledInputTypes.has(type || 'text') && fieldClassName, className)}
  />
));
Input.displayName = 'Input';

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    {...props}
    ref={ref}
    data-slot="textarea"
    className={cn(fieldClassName, 'min-h-24 resize-y', className)}
  />
));
Textarea.displayName = 'Textarea';

export const NativeSelect = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(({ className, ...props }, ref) => (
  <select
    {...props}
    ref={ref}
    data-slot="native-select"
    className={cn(fieldClassName, 'pr-8', className)}
  />
));
NativeSelect.displayName = 'NativeSelect';
