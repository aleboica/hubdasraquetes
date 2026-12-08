import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-bold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#84CC16] focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 cursor-pointer',
  {
    variants: {
      variant: {
        default:
          'bg-[#0F2922] text-white shadow-xs hover:bg-[#15382f] active:scale-[0.99]',
        lime:
          'bg-[#A3E635] text-[#0F172A] shadow-xs hover:bg-[#84CC16] active:scale-[0.99]',
        accent:
          'bg-[#A3E635] text-[#0F172A] shadow-xs hover:bg-[#84CC16] active:scale-[0.99]',
        navy:
          'bg-[#0F172A] text-white shadow-xs hover:bg-slate-800 active:scale-[0.99]',
        outline:
          'border border-slate-200 bg-white text-[#0F172A] hover:bg-slate-50 hover:border-slate-300',
        secondary:
          'bg-slate-100 text-[#0F172A] hover:bg-slate-200',
        ghost:
          'text-slate-700 hover:bg-slate-100 hover:text-[#0F172A]',
        destructive:
          'bg-red-600 text-white shadow-xs hover:bg-red-700',
        link:
          'text-[#0F2922] underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-10 px-4 py-2',
        sm: 'h-8.5 rounded-lg px-3 text-xs',
        lg: 'h-11 rounded-xl px-6 text-sm sm:text-base',
        icon: 'h-10 w-10',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => {
    return (
      <button
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';

// eslint-disable-next-line react-refresh/only-export-components
export { Button, buttonVariants };
